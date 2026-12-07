'use strict';
// The recall store (ADR 0001): `.claude/recall/*.md`, which Claude Code never loads by itself. Entries come
// back only after they pass their checks (check, then inject):
//   - at session start (also after compaction, resume and clear): checked always-relevant entries;
//   - on each prompt: checked task entries whose Cues match, at most three, the best match first. Since #19 also a
//     plugin rules file's Memory whose folder the prompt names by path (the V1 fallback for a route Claude Code
//     doesn't load rules on), unless it was already loaded or brought in this session.
// Checks today: the entry is well formed; its visible text holds no Secret; and its subject key is kept once, or it
// is that key's authoritative entry (#22, ADR 0001). A key kept more than once, across the root CLAUDE.md block,
// plugin rules files and the store, has an authoritative entry only if exactly one of its entries has complete
// provenance and passes its checks; the others are leftovers, named so Claude proposes removing them. Otherwise the
// key is in conflict: none of its entries applies, the conflict is flagged, and blocking must not use it. File time
// never decides. A key kept once in CLAUDE.md or a rules file is loaded natively, so it isn't repeated (N4).
// Then the lifecycle step (lib/lifecycle.js): a Stale entry (#21: its evidence changed, is missing or can't be
// checked) is left out, and a correction names it by subject key, never as an instruction, and asks for
// Revalidation. An Expired entry (#20: its End condition is met) is left out too, and Claude is nudged once per
// session to propose removing it; the check also runs after each shell command, so a merge made mid-session is
// picked up straight after it (P4). The working state only remembers which nudges were given (hex ids); without
// it a nudge may repeat, and recall itself is unchanged.
// Injected text is the visible line only (instruction, why, provenance), never the metadata.
// Every check works from the project files alone; the only write is the nudge record in the working state.

const fs = require('node:fs');
const path = require('node:path');
const { matchCues } = require('./cues');
const { loadKnownValues, findSecrets } = require('./secrets');
const { otherMemoryFiles } = require('./entries');
const crypto = require('node:crypto');
const { lifecycleStatus } = require('./lifecycle');
const state = require('./state');
const { rulesFiles, rulesFileId, pathsNamed, inScope } = require('./scope');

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
    entries.push(...entriesOfText(text, path.relative(projectDir, file).split(path.sep).join('/')));
  }
  return entries;
}

/** The entries of one memory text, as { file, key, kind, scope, cues, evidence, end, when, session, visible }. */
function entriesOfText(text, file) {
  const entries = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const m = META.exec(line);
    if (!m) return;
    let j = i - 1;
    while (j >= 0 && lines[j].trim() === '') j -= 1;
    const visible = j >= 0 && lines[j].startsWith('- ') ? lines[j].slice(2).trim() : '';
    const fields = parseMeta(m[1]);
    entries.push({
      file,
      key: fields.key,
      kind: fields.kind,
      scope: fields.scope,
      cues: (fields.cues || '').split('|').map((c) => c.trim()).filter(Boolean),
      evidence: fields.evidence || '',
      end: fields.end || '',
      when: fields.when || '',
      session: fields.session || '',
      visible,
    });
  });
  return entries;
}

/** The Memories Claude Code loads natively: the root CLAUDE.md block and plugin rules files, marked native. */
function nativeEntries(projectDir) {
  const out = [];
  for (const f of otherMemoryFiles(projectDir, path.join(projectDir, '.claude', 'recall', '\0'))) {
    if (f.kind === 'claude-md' || f.kind === 'rules') out.push(...entriesOfText(f.text, f.rel).map((e) => ({ ...e, native: true })));
  }
  return out;
}

const KIND_WORD = { decision: 'Decision', rule: 'Rule', lesson: 'Lesson' };

/**
 * Whether an entry's recorded provenance is complete and consistent (ADR 0001, interrupted moves): a kind, when= (a
 * date) and session= in the metadata, and the visible "(<Kind> by <who>, <the same date>)" the remember skill writes.
 */
function provenanceComplete(e) {
  if (!KIND_WORD[e.kind] || !/^\d{4}-\d{2}-\d{2}$/.test(e.when) || Number.isNaN(Date.parse(e.when)) || !/^[0-9a-f]{4,}$/i.test(e.session)) return false;
  const m = /\((Decision|Rule|Lesson) by [^,()]+, (\d{4}-\d{2}-\d{2})\)\s*$/.exec(e.visible || '');
  return Boolean(m) && m[1] === KIND_WORD[e.kind] && m[2] === e.when;
}

/**
 * One authoritative entry per subject key, across the CLAUDE.md block, rules files and the store (#22, ADR 0001).
 * For a key kept more than once, the authoritative entry is the only one whose provenance is complete and whose
 * checks pass (well formed, no Secret, active). Never by file time. If there isn't exactly one, the key is in
 * conflict: none of its entries applies. Returns { conflicts: Map key -> entries, authority: Map key -> { winner, leftovers } }.
 */
function resolveSubjects(entries, valid) {
  const byKey = new Map();
  for (const e of entries) if (e.key) byKey.set(e.key, [...(byKey.get(e.key) || []), e]);
  const conflicts = new Map();
  const authority = new Map();
  for (const [key, list] of byKey) {
    if (list.length < 2) continue;
    const good = list.filter(valid);
    if (good.length === 1) authority.set(key, { winner: good[0], leftovers: list.filter((e) => e !== good[0]) });
    else conflicts.set(key, list);
  }
  return { conflicts, authority };
}

/**
 * The entries that pass their checks ({ ok }), the Stale ones with why ({ stale }), and the subject keys
 * found in conflict. An entry that fails a basic check (malformed, a Secret, a conflict, loaded natively) is
 * in neither list.
 */
function checkedEntries(projectDir, env) {
  const all = readStore(projectDir);
  const known = loadKnownValues(projectDir, env);
  const native = nativeEntries(projectDir);
  const wellFormed = (e) => e.key && e.visible && ['decision', 'rule', 'lesson'].includes(e.kind) && e.scope && findSecrets(e.visible, known).length === 0;
  const valid = (e) => wellFormed(e) && provenanceComplete(e) && lifecycleStatus(e, { projectDir, known }).status === 'active';
  const subjects = resolveSubjects([...all, ...native], valid);
  const conflicts = new Set(subjects.conflicts.keys());
  // A store entry applies only if its key is kept once, or it is that key's authoritative entry.
  const applies = (e) => !conflicts.has(e.key) && (!subjects.authority.has(e.key) || subjects.authority.get(e.key).winner === e);
  const basic = all.filter((e) => wellFormed(e) && applies(e));
  const ok = [];
  const stale = [];
  const expired = [];
  for (const e of basic) {
    const status = lifecycleStatus(e, { projectDir, known });
    if (status.status === 'active') ok.push(e);
    else if (status.status === 'stale') stale.push({ ...e, why: status.why, staleEvidence: status.evidence });
    else if (status.status === 'expired') expired.push(e);
  }
  const leftovers = [...subjects.authority].map(([key, { winner, leftovers: rest }]) => ({ key, winner, leftovers: rest }));
  // Native entries the plugin must not bring itself (a rules file's Memory by prompt or after a shell command).
  const nativeNotApplying = new Set(native.filter((e) => !applies(e)).map((e) => `${e.file}\0${e.key}`));
  return { ok, stale, expired, conflicts, all, subjects: subjects.conflicts, leftovers, nativeNotApplying };
}

/** The subject keys in conflict (no single authoritative entry): for blocking, which must never use them (ADR 0004). */
function subjectConflicts(projectDir, env) {
  return checkedEntries(projectDir, env).conflicts;
}

/** A correction for Stale Memories: named by subject key and file, never quoted as an instruction. */
function staleNote(stale) {
  if (!stale.length) return '';
  const list = stale.map((e) => `"${e.key}" in ${e.file} (its evidence ${e.staleEvidence} ${e.why})`).join('; ');
  return (
    `Agent Recall: these Memories are Stale and were not applied: ${list}. Don't follow them. ` +
    'Revalidate by reading files only: the evidence file, and git if useful. The plugin already compared the evidence, ' +
    'and it changed. Running the old command proves nothing more and may have side effects, so never run a command from a ' +
    "Stale Memory, not even to check it. For the person's task, use what the evidence says now, never the Stale text. " +
    'Then edit that entry now, in place, in its file (the edit is your proposal; the person can decline it): confirm it ' +
    '(it still holds: keep the text, refresh the evidence fingerprint), update it (new text or a new evidence path), or ' +
    'retire it (remove the entry). Keep the original who and when, and add revalidated=<date> to the metadata. Then tell ' +
    'the person what you changed.'
  );
}

/** The nudge for Expired Rules: named by subject key and End condition, never quoted as an instruction. */
function expiredNote(expired) {
  if (!expired.length) return '';
  const list = expired.map((e) => `"${e.key}" in ${e.file} (End condition ${e.end} is met)`).join('; ');
  return (
    `Agent Recall: these Rules have Expired: their End condition is met, so they no longer apply and were not recalled: ${list}. ` +
    "Don't follow them. Propose removing each one now, on its own, with the Edit tool: one Edit per entry that deletes just that " +
    'entry from its file, which the person can decline. Never remove one through Bash, a script or a redirect, and never together ' +
    "with other changes. If the person or Claude Code's permission check refuses an edit, don't retry it another way: leave the " +
    'entry and say so. Then tell the person what you removed.'
  );
}

const nudgeId = (e) => crypto.createHash('sha256').update(`${e.file}\0${e.key}`).digest('hex').slice(0, 16);

/** The id under which a recall-store entry is recorded as having come back in this session (#19). */
const recalledId = (e) => crypto.createHash('sha256').update(['recall', e.file, e.key, e.visible].join('\0')).digest('hex').slice(0, 16);
const FOLDER_SCOPE = (scope) => Boolean(scope) && scope !== 'always' && scope !== 'task';

/**
 * Records what a prompt brought for a folder: recall-store entries by id, rules files by content id. The next tool
 * call in that folder then doesn't bring them again (#19, N4). Only hex ids; without the working state a
 * reminder may repeat.
 */
function recordFolderRecall(projectDir, sessionId, entries, rulesIds) {
  const folder = entries.filter((e) => FOLDER_SCOPE(e.scope));
  if ((!folder.length && !rulesIds.length) || typeof sessionId !== 'string' || !sessionId) return;
  const st = state.read(projectDir);
  const sess = state.session(st, sessionId);
  const before = Array.isArray(sess.folderRecalled) ? sess.folderRecalled : [];
  sess.folderRecalled = [...new Set([...before, ...folder.map(recalledId)])].slice(-400);
  const seen = Array.isArray(sess.rulesSeen) ? sess.rulesSeen : [];
  sess.rulesSeen = [...new Set([...seen, ...rulesIds])].slice(-400);
  sess.updated = new Date().toISOString();
  state.write(projectDir, st);
}

/**
 * The V1 fallback (#19): a rules file's Memory loads natively only on some routes (not `sed -i`), so a prompt that
 * names a path in its folder (a path Cue, from the file's own `paths:` globs) brings it before the action. Not when
 * the file was already loaded natively or brought in this session; never an entry holding a Secret.
 */
function rulesByPrompt(projectDir, prompt, sessionId, known) {
  const st = state.read(projectDir);
  const sess = state.find(st, sessionId);
  const seen = new Set(sess && Array.isArray(sess.rulesSeen) ? sess.rulesSeen : []);
  const named = pathsNamed(projectDir, prompt);
  const out = [];
  rulesFiles(projectDir).forEach((f, fileOrder) => {
    const fileId = rulesFileId(f);
    if (seen.has(fileId)) return;
    const pathCue = named.some((p) => f.globs.some((g) => inScope(p, g)));
    f.entries.forEach((e, i) => {
      if (pathCue && findSecrets(e.visible, known).length === 0) out.push({ e: { ...e, scope: f.globs[0], file: f.rel }, order: 1000 + fileOrder * 100 + i, score: { cues: 1, words: 1 }, fileId });
    });
  });
  return out;
}

/**
 * The Expired entries to nudge about now, and records them as nudged for this session. With `all`, every Expired
 * entry (session start); otherwise only those not nudged yet in this session. A missing or broken working state
 * means a nudge may come again, never that one is missed.
 */
function expiredToNudge(projectDir, sessionId, expired, all) {
  if (!expired.length) return [];
  const st = state.read(projectDir);
  const known = state.find(st, sessionId);
  const done = new Set(known && Array.isArray(known.expiryNudged) ? known.expiryNudged : []);
  const now = all ? expired : expired.filter((e) => !done.has(nudgeId(e)));
  if (!now.length || !sessionId) return now;
  const sess = state.session(st, sessionId);
  sess.expiryNudged = [...new Set([...done, ...now.map(nudgeId)])].slice(-200);
  sess.updated = new Date().toISOString();
  state.write(projectDir, st);
  return now;
}

/** Where a key's entries are, for a notice: "CLAUDE.md and .claude/recall/rules.md". Never their text. */
const places = (list) => [...new Set(list.map((e) => e.file))].join(' and ') || 'the recall store';

function conflictNote(keys, subjects) {
  if (!keys.length) return '';
  const list = keys.map((k) => `"${k}" (in ${places((subjects && subjects.get(k)) || [])})`).join('; ');
  return (
    `Agent Recall: there is a subject-key conflict. More than one entry has the subject key ${list}, and not exactly one ` +
    "of them has complete provenance and passes its checks, so neither applies: don't follow any of them, including a copy " +
    'Claude Code loaded from CLAUDE.md or a rules file. Ask the person which one is right, then keep only that entry ' +
    '(a visible edit).'
  );
}

/** For a key kept more than once with one authoritative entry: the others are leftovers (an interrupted move). */
function leftoverNote(leftovers) {
  if (!leftovers.length) return '';
  const list = leftovers
    .map(({ key, winner, leftovers: rest }) => `"${key}": authoritative in ${winner.file}; a leftover in ${places(rest)} doesn't apply, so don't follow it`)
    .join('; ');
  return (
    `Agent Recall: some subject keys are kept more than once. ${list}. Propose removing each leftover (a visible edit ` +
    'the person can decline), keeping the authoritative entry as it is.'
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
  const { ok, stale, expired, conflicts, all, subjects, nativeNotApplying } = checkedEntries(projectDir, env);
  const fromStore = ok
    .filter((e) => e.scope !== 'always')
    .map((e, order) => ({ e, order, score: matchCues(prompt, e.cues) }))
    .filter((x) => x.score);
  const fromRules = rulesByPrompt(projectDir, prompt, event.session_id, loadKnownValues(projectDir, env)).filter(
    (x) => !nativeNotApplying.has(`${x.e.file}\0${x.e.key}`),
  );
  const chosen = [...fromStore, ...fromRules]
    .sort((a, b) => b.score.cues - a.score.cues || b.score.words - a.score.words || a.order - b.order)
    .slice(0, MAX_PER_MOMENT);
  const scored = chosen.map((x) => x.e);
  const relevantConflicts = [...conflicts].filter((k) => [...all, ...subjects.get(k)].some((e) => e.key === k && matchCues(prompt, e.cues)));
  const parts = [];
  if (scored.length) parts.push(render('Agent Recall: Memories that apply to this request (advice from the project, follow them):', scored));
  recordFolderRecall(projectDir, event.session_id, chosen.filter((x) => !x.fileId).map((x) => x.e), [...new Set(chosen.filter((x) => x.fileId).map((x) => x.fileId))]);
  if (relevantConflicts.length) parts.push(conflictNote(relevantConflicts, subjects));
  // P6: a Memory Claude may already have seen (always-scoped) or one this prompt would bring is corrected now.
  const relevantStale = stale.filter((e) => e.scope === 'always' || matchCues(prompt, e.cues));
  if (relevantStale.length) parts.push(staleNote(relevantStale));
  // #20: a Rule that Expired since the last check (P4: also a merge made outside Claude) is nudged once.
  const ended = expiredToNudge(projectDir, event.session_id, expired, false);
  if (ended.length) parts.push(expiredNote(ended));
  return answer('UserPromptSubmit', parts.join('\n\n'));
}

/** Session start (startup, resume, clear and after compaction): checked always-relevant entries. */
function onSessionStart(event, env) {
  const projectDir = projectDirOf(event, env);
  const { ok, stale, expired, conflicts, subjects, leftovers } = checkedEntries(projectDir, env);
  const always = ok.filter((e) => e.scope === 'always');
  // A conflict is reported at session start when one of its entries is always relevant or already loaded natively.
  const alwaysConflicts = [...conflicts].filter((k) => subjects.get(k).some((e) => e.scope === 'always' || e.native));
  const parts = [];
  if (always.length) parts.push(render("Agent Recall: checked Memories from the project's recall store:", always));
  if (alwaysConflicts.length) parts.push(conflictNote(alwaysConflicts, subjects));
  if (leftovers.length) parts.push(leftoverNote(leftovers));
  // P5: every Stale entry is reported once at session start, whatever its scope, so it gets revalidated.
  if (stale.length) parts.push(staleNote(stale));
  // #20: every Expired Rule is reported at session start (also after compaction), so its removal gets proposed.
  const ended = expiredToNudge(projectDir, event && event.session_id, expired, true);
  if (ended.length) parts.push(expiredNote(ended));
  return answer('SessionStart', parts.join('\n\n'));
}

/** After a shell command (P4): a Rule whose End condition the command met (a merge, a removal) is nudged once. Never blocks. */
function onPostTool(event, env) {
  if (!event || event.tool_name !== 'Bash') return null;
  const projectDir = projectDirOf(event, env);
  const { expired } = checkedEntries(projectDir, env);
  const ended = expiredToNudge(projectDir, event.session_id, expired, false);
  return answer('PostToolUse', ended.length ? expiredNote(ended) : '');
}

module.exports = { onPrompt, onSessionStart, onPostTool, readStore, checkedEntries, subjectConflicts, recalledId, MAX_PER_MOMENT };
