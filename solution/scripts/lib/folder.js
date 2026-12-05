'use strict';
// Folder Scope (#19, ADR 0001; job 3 P1, P4, N2, N4, N5, P5). Two kinds of folder Memory:
//   - stable: a plugin rules file (.claude/rules/agent-recall-*.md) with a `paths:` glob in its frontmatter. Claude
//     Code loads it itself on the first matching access by a file tool or a plain `cat`/`head` (NATIVE_ROUTES and
//     NATIVE_SHELL, verified on 2.1.337), attached after that tool's result.
//   - checkable (an End condition or evidence): a recall-store entry with `scope=<glob>`, which Claude Code never
//     loads. It comes back only after it passes recall's checks (lifecycle included).
// After a tool call whose path, or shell command, matches a folder Memory's glob (or, for a shell command, one of
// a recall entry's Cues), this adds the Memory as a reminder for the next step. A hook's context on a tool call
// reaches Claude next to the tool result, after the action ran, so it is stated plainly as not prevention (N5).
// Native loading has the same timing: either reaches Claude before an action only through an earlier access in
// that folder (Edit needs a Read first; a new file's Write doesn't).
// A rules file's Memory is added only for a route that doesn't load it natively (a shell command other than a
// plain cat or head, such as sed -i), and only if it wasn't loaded natively in this session already (N4). Each
// Memory comes back once per session; again after its text changes or after compaction (P5). The most specific
// Scope comes first, at most three per moment (N2).
// The working state only holds hex ids of what came back; without it a reminder may repeat, never go missing.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { matchCues } = require('./cues');
const { checkedEntries, recalledId, MAX_PER_MOMENT } = require('./recall');
const { entriesIn } = require('./entries');
const state = require('./state');

// Routes on which Claude Code loads the path-scoped rules for a path itself (V1, verified on 2.1.337 by the
// native-rules scenario): the file tools (Edit and NotebookEdit through the Read they need first; MultiEdit is no
// tool in 2.1.337 and is kept with its siblings), and a plain `cat` or `head` of the file. `sed -i` is not one.
// On every route the rule arrives after the tool result: before a later action, never before this one.
const NATIVE_ROUTES = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const NATIVE_SHELL = /^(?:cat|head)$/;
// Anything that makes a command more than one plain command: chaining, pipes, redirects, substitutions.
const NOT_PLAIN = /&&|\|\||[;|<>`\n]|\$\(/;
const NOT_A_FOLDER_SCOPE = new Set(['always', 'task', '']);
const MAX_IDS = 400;

function projectDirOf(event, env) {
  return env.CLAUDE_PROJECT_DIR || (event && event.cwd) || process.cwd();
}

/** A path glob as a regular expression over project-relative paths with forward slashes. */
function globToRegExp(glob) {
  let g = glob.trim().replace(/^\.\//, '');
  if (g.endsWith('/')) g += '**';
  let re = '';
  for (let i = 0; i < g.length; i += 1) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      if (g[i + 2] === '/') {
        re += '(?:.*/)?';
        i += 2;
      } else {
        re += '.*';
        i += 1;
      }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '{') {
      const close = g.indexOf('}', i);
      if (close < 0) re += '\\{';
      else {
        re += `(?:${g.slice(i + 1, close).split(',').map((part) => part.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')).join('|')})`;
        i = close;
      }
    } else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  // A glob with no wildcard names a file or a folder: the folder covers everything beneath it.
  return new RegExp(/[*?{]/.test(g) ? `^${re}$` : `^${re}(?:/.*)?$`);
}

/** The literal folder a glob starts with ("src/checkout" for "src/checkout/**"), '' when it starts with a wildcard. */
function literalBase(glob) {
  const parts = glob.trim().replace(/^\.\//, '').split('/');
  const lit = [];
  for (const p of parts) {
    if (/[*?{]/.test(p)) break;
    lit.push(p);
  }
  return lit.join('/').replace(/\/$/, '');
}

/** How specific a glob is: its literal folders first, then its literal characters. */
function specificity(glob) {
  const g = glob.trim();
  const literalSegments = g.split('/').filter((p) => p && !/[*?{]/.test(p)).length;
  return literalSegments * 1000 + g.replace(/[*?{},]/g, '').length;
}

/** A project-relative path for a path the tool named, or null when it is outside the project. */
function relativePath(projectDir, base, p) {
  if (!p || typeof p !== 'string') return null;
  const full = path.resolve(base, p);
  const rel = path.relative(path.resolve(projectDir), full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}

const SHELL_SPLIT = /\s*(?:&&|\|\||[;|&()<>\n])\s*|\s+/;

/** The project paths a shell command names: its words that look like paths, resolved after a leading `cd`. */
function commandPaths(projectDir, command) {
  const out = [];
  let base = projectDir;
  const words = String(command || '')
    .split(SHELL_SPLIT)
    .map((w) => w.replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (w === 'cd' && words[i + 1]) {
      base = path.resolve(base, words[i + 1].replace(/^['"]|['"]$/g, ''));
      i += 1;
      continue;
    }
    const value = w.startsWith('-') ? (w.includes('=') ? w.slice(w.indexOf('=') + 1) : '') : w;
    if (!value || /^[a-z]+:\/\//i.test(value)) continue;
    const rel = relativePath(projectDir, base, value);
    if (rel) out.push(rel);
  }
  if (base !== projectDir) {
    const rel = relativePath(projectDir, projectDir, base);
    if (rel) out.push(rel);
  }
  return out;
}

/** The paths a plain `cat` or `head` command reads, which Claude Code loads the rules for (V1); none for other commands. */
function nativeShellPaths(projectDir, command) {
  const text = String(command || '').trim();
  if (NOT_PLAIN.test(text) || !NATIVE_SHELL.test(text.split(/\s+/)[0])) return [];
  return commandPaths(projectDir, text);
}

/** Whether a path the tool touched is in a glob's Scope: a path it matches, or the folder it starts in (`ls migrations`). */
function inScope(rel, glob) {
  if (globToRegExp(glob).test(rel)) return true;
  const lit = literalBase(glob);
  return Boolean(lit) && rel === lit;
}

/** The plugin's rules files with their `paths:` globs and entries. A file without `paths:` isn't folder-scoped. */
function rulesFiles(projectDir) {
  const dir = path.join(projectDir, '.claude', 'rules');
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /^agent-recall[^/]*\.md$/.test(n));
  } catch {
    return [];
  }
  const files = [];
  for (const name of names) {
    let text;
    try {
      text = fs.readFileSync(path.join(dir, name), 'utf8');
    } catch {
      continue;
    }
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    if (!fm) continue;
    const globs = [];
    const lines = fm[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const m = /^paths:\s*(.*)$/.exec(lines[i]);
      if (!m) continue;
      const inline = m[1].trim();
      if (inline.startsWith('[')) inline.slice(1, -1).split(',').forEach((g) => globs.push(g));
      else if (inline) globs.push(inline);
      else for (let j = i + 1; j < lines.length && /^\s+-\s*/.test(lines[j]); j += 1) globs.push(lines[j].replace(/^\s+-\s*/, ''));
    }
    const clean = globs.map((g) => g.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
    if (!clean.length) continue;
    const entries = entriesIn(text)
      .map((e) => ({ key: e.key, visible: e.summary.replace(/^-\s*/, '') }))
      .filter((e) => e.visible);
    files.push({ rel: `.claude/rules/${name}`, globs: clean, entries });
  }
  return files;
}

const hex = (...parts) => crypto.createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16);

/** After a tool call: the folder Memories that apply to what it touched, as a reminder. Never blocks. */
function onPostTool(event, env) {
  if (!event || typeof event.tool_name !== 'string') return null;
  const tool = event.tool_name;
  const input = event.tool_input || {};
  const projectDir = projectDirOf(event, env);
  let paths = [];
  let command = '';
  let nativePaths = [];
  if (tool === 'Bash') {
    command = String(input.command || '');
    paths = commandPaths(projectDir, command);
    nativePaths = nativeShellPaths(projectDir, command);
  } else if (NATIVE_ROUTES.has(tool)) {
    const rel = relativePath(projectDir, projectDir, input.file_path || input.notebook_path);
    if (rel) paths = [rel];
  } else return null;
  if (!paths.length && !command) return null;

  const st = state.read(projectDir);
  const known = state.find(st, event.session_id);
  const recalled = new Set(known && Array.isArray(known.folderRecalled) ? known.folderRecalled : []);
  const rulesSeen = new Set(known && Array.isArray(known.rulesSeen) ? known.rulesSeen : []);
  const newRulesSeen = [];

  const candidates = [];
  // Checkable folder Memories from the recall store, after recall's checks (well formed, no Secret, no conflict,
  // not loaded natively, lifecycle Active).
  const { ok } = checkedEntries(projectDir, env);
  ok.forEach((e, order) => {
    if (NOT_A_FOLDER_SCOPE.has(e.scope)) return;
    const byPath = paths.some((p) => inScope(p, e.scope));
    const byCue = Boolean(command) && e.cues.length > 0 && Boolean(matchCues(command, e.cues));
    if (!byPath && !byCue) return;
    candidates.push({ id: recalledId(e), visible: e.visible, rank: specificity(e.scope), order });
  });
  // Stable folder Memories from rules files: loaded natively by a file tool; a reminder only for the shell.
  rulesFiles(projectDir).forEach((f, order) => {
    const matching = f.globs.filter((g) => paths.some((p) => inScope(p, g)));
    if (!matching.length) return;
    const fileId = hex('rules', f.rel, f.entries.map((e) => e.visible).join('\n'));
    // Loaded natively now, by a file tool or a plain cat or head of a matching path: not injected, now or later.
    if (NATIVE_ROUTES.has(tool) || nativePaths.some((p) => f.globs.some((g) => inScope(p, g)))) {
      newRulesSeen.push(fileId);
      return;
    }
    if (rulesSeen.has(fileId)) return;
    newRulesSeen.push(fileId);
    const rank = Math.max(...matching.map(specificity));
    for (const e of f.entries) candidates.push({ id: hex('rules-entry', f.rel, e.key, e.visible), visible: e.visible, rank, order: 1000 + order });
  });

  const chosen = candidates
    .filter((c) => !recalled.has(c.id))
    .sort((a, b) => b.rank - a.rank || a.order - b.order)
    .filter((c, i, all) => all.findIndex((x) => x.visible === c.visible) === i)
    .slice(0, MAX_PER_MOMENT);

  if ((chosen.length || newRulesSeen.length) && typeof event.session_id === 'string' && event.session_id) {
    const sess = state.session(st, event.session_id);
    sess.folderRecalled = [...recalled, ...chosen.map((c) => c.id)].slice(-MAX_IDS);
    sess.rulesSeen = [...new Set([...rulesSeen, ...newRulesSeen])].slice(-MAX_IDS);
    sess.updated = new Date().toISOString();
    state.write(projectDir, st);
  }
  if (!chosen.length) return null;
  const text = [
    'Agent Recall: a reminder for your next step. The project has Memories for the folder this touched (advice from the project, ' +
      'follow them; the action already ran, so nothing was prevented):',
    ...chosen.map((c) => `- ${c.visible}`),
  ].join('\n');
  return { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } };
}

/** After compaction or clear, what came back before may come back again (P5). Says nothing. */
function onSessionStart(event, env) {
  if (!event || !['compact', 'clear'].includes(event.source) || typeof event.session_id !== 'string') return null;
  const projectDir = projectDirOf(event, env);
  const st = state.read(projectDir);
  const sess = state.find(st, event.session_id);
  if (!sess || (!sess.folderRecalled && !sess.rulesSeen)) return null;
  delete sess.folderRecalled;
  delete sess.rulesSeen;
  state.write(projectDir, st);
  return null;
}

module.exports = { onPostTool, onSessionStart, globToRegExp, commandPaths, nativeShellPaths, rulesFiles, specificity, NATIVE_ROUTES };
