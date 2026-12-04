'use strict';
// The recall store (ADR 0001): `.claude/recall/*.md`, which Claude Code never loads by itself. Entries come
// back only after they pass their checks (check, then inject):
//   - at session start (also after compaction, resume and clear): checked always-relevant entries;
//   - on each prompt: checked task entries whose Cues match, at most three, the best match first.
// Checks today: the entry is well formed; its visible text holds no Secret; no other entry shares its subject
// key (if two in the store do, neither applies and the conflict is flagged); an entry whose key is already in
// the root CLAUDE.md block or a plugin rules file is loaded natively, so it isn't repeated (N4).
// End conditions and evidence checks join this list in #20 and #21.
// Injected text is the visible line only (instruction, why, provenance), never the metadata.
// Recall writes nothing and keeps no state: every check works from the project files alone.

const fs = require('node:fs');
const path = require('node:path');
const { matchCues } = require('./cues');
const { loadKnownValues, findSecrets } = require('./secrets');
const { entriesIn, otherMemoryFiles } = require('./entries');

const MAX_PER_MOMENT = 3;
const MAX_FILES = 100;
const MAX_FILE_BYTES = 256 * 1024;
const META = /^<!-- agent-recall: (key=[a-z0-9][a-z0-9-]*\b[^\n]*?)\s*-->$/;

function projectDirOf(event, env) {
  return env.CLAUDE_PROJECT_DIR || (event && event.cwd) || process.cwd();
}

/** The metadata fields of an entry: key=value pairs, with "quoted values" allowed. */
function parseMeta(text) {
  const fields = {};
  for (const m of text.matchAll(/([a-z]+)=("([^"]*)"|\S+)/g)) fields[m[1]] = m[3] !== undefined ? m[3] : m[2];
  return fields;
}

/** The recall store's *.md files (never the working state or anything else), with their entries. */
function readStore(projectDir) {
  const root = path.join(projectDir, '.claude', 'recall');
  const files = [];
  const walk = (dir, depth) => {
    let list = [];
    try {
      list = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of list) {
      if (files.length >= MAX_FILES) return;
      const full = path.join(dir, d.name);
      if (d.isDirectory() && depth < 3) walk(full, depth + 1);
      else if (d.isFile() && d.name.endsWith('.md')) files.push(full);
    }
  };
  walk(root, 0);
  const entries = [];
  for (const file of files) {
    let text;
    try {
      if (fs.statSync(file).size > MAX_FILE_BYTES) continue;
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      const m = META.exec(line);
      if (!m) return;
      let j = i - 1;
      while (j >= 0 && lines[j].trim() === '') j -= 1;
      const visible = j >= 0 && lines[j].startsWith('- ') ? lines[j].slice(2).trim() : '';
      const fields = parseMeta(m[1]);
      entries.push({
        file: path.relative(projectDir, file).split(path.sep).join('/'),
        key: fields.key,
        kind: fields.kind,
        scope: fields.scope,
        cues: (fields.cues || '').split('|').map((c) => c.trim()).filter(Boolean),
        visible,
      });
    });
  }
  return entries;
}

/** Keys of Memories Claude Code already loads natively: the root CLAUDE.md block and plugin rules files. */
function nativeKeys(projectDir) {
  const keys = new Set();
  for (const f of otherMemoryFiles(projectDir, path.join(projectDir, '.claude', 'recall', '\0'))) {
    if (f.kind === 'claude-md' || f.kind === 'rules') for (const e of entriesIn(f.text)) keys.add(e.key);
  }
  return keys;
}

/** The entries that pass their checks, and the subject keys found in conflict. */
function checkedEntries(projectDir, env) {
  const all = readStore(projectDir);
  const known = loadKnownValues(projectDir, env);
  const native = nativeKeys(projectDir);
  const count = new Map();
  for (const e of all) count.set(e.key, (count.get(e.key) || 0) + 1);
  const conflicts = new Set([...count].filter(([, n]) => n > 1).map(([k]) => k));
  const ok = all.filter(
    (e) =>
      e.key &&
      e.visible &&
      ['decision', 'rule', 'lesson'].includes(e.kind) &&
      e.scope &&
      !conflicts.has(e.key) &&
      !native.has(e.key) &&
      findSecrets(e.visible, known).length === 0,
  );
  return { ok, conflicts, all };
}

function conflictNote(keys) {
  if (!keys.length) return '';
  return (
    `Agent Recall: there is a conflict in the recall store. Two entries share the subject key ${keys.map((k) => `"${k}"`).join(', ')}, ` +
    'so neither was applied. Ask the person which one is right, then keep only that entry (a visible edit).'
  );
}

function render(heading, entries) {
  return [heading, ...entries.map((e) => `- ${e.visible}`)].join('\n');
}

function answer(eventName, context) {
  return context ? { hookSpecificOutput: { hookEventName: eventName, additionalContext: context } } : null;
}

/** Prompt submit: checked task entries whose Cues match the prompt, at most three, the best match first. */
function onPrompt(event, env) {
  const prompt = event && typeof event.prompt === 'string' ? event.prompt : '';
  if (!prompt) return null;
  const projectDir = projectDirOf(event, env);
  const { ok, conflicts, all } = checkedEntries(projectDir, env);
  const scored = ok
    .filter((e) => e.scope !== 'always')
    .map((e, order) => ({ e, order, score: matchCues(prompt, e.cues) }))
    .filter((x) => x.score)
    .sort((a, b) => b.score.cues - a.score.cues || b.score.words - a.score.words || a.order - b.order)
    .slice(0, MAX_PER_MOMENT)
    .map((x) => x.e);
  const relevantConflicts = [...conflicts].filter((k) => all.some((e) => e.key === k && matchCues(prompt, e.cues)));
  const parts = [];
  if (scored.length) parts.push(render('Agent Recall: Memories that apply to this request (advice from the project, follow them):', scored));
  if (relevantConflicts.length) parts.push(conflictNote(relevantConflicts));
  return answer('UserPromptSubmit', parts.join('\n\n'));
}

/** Session start (startup, resume, clear and after compaction): checked always-relevant entries. */
function onSessionStart(event, env) {
  const projectDir = projectDirOf(event, env);
  const { ok, conflicts, all } = checkedEntries(projectDir, env);
  const always = ok.filter((e) => e.scope === 'always');
  const alwaysConflicts = [...conflicts].filter((k) => all.some((e) => e.key === k && e.scope === 'always'));
  const parts = [];
  if (always.length) parts.push(render("Agent Recall: checked Memories from the project's recall store:", always));
  if (alwaysConflicts.length) parts.push(conflictNote(alwaysConflicts));
  return answer('SessionStart', parts.join('\n\n'));
}

module.exports = { onPrompt, onSessionStart, readStore, MAX_PER_MOMENT };
