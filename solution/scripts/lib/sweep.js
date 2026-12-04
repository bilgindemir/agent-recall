'use strict';
// Defence in depth (ADR 0003, #26): finds and cleans a Secret that already landed in what the plugin keeps.
// This is detection and remediation after the fact, not prevention: the secret guard prevents a Memory edit
// holding a Secret; anything that got past it (a shell write, an outside process, a hand edit) was on disk
// until this runs. It runs at every session start (the sweep) and when Claude Code reports a change to one of
// the literal memory files it was asked to watch (the file-change watch).
//
// It cleans only plugin-managed content: the plugin block of the root CLAUDE.md, the plugin's own rules files
// and everything under .claude/recall/. A Secret in the person's own text is reported, never edited.
// Notices name the kind of Secret and the file, never the value (and never a file name holding one).
// Files are rewritten atomically (a temporary file in the same folder, then a rename), links are not followed,
// and nothing is written outside the project. It makes no model or network calls.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { BLOCK_BEGIN, BLOCK_END, memoryLocation, pluginBlock } = require('./locations');
const { MARKER, loadKnownValues, findSecrets, redactSecrets } = require('./secrets');

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_FILES = 500;
const MAX_DEPTH = 6;

function realOrNull(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

function inside(base, target) {
  const rel = path.relative(base, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** A regular file (not a link) whose real location is inside the project, or null. */
function regularFileInProject(projectReal, file) {
  let stat;
  try {
    stat = fs.lstatSync(file);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null;
  const real = realOrNull(file);
  return real && inside(projectReal, real) ? stat : null;
}

/** A real directory (not a link) inside the project. */
function directoryInProject(projectReal, dir) {
  try {
    if (!fs.lstatSync(dir).isDirectory()) return false;
  } catch {
    return false;
  }
  const real = realOrNull(dir);
  return Boolean(real && inside(projectReal, real));
}

/**
 * The literal memory files: the root CLAUDE.md (listed even before it exists, so a write that creates it
 * is seen), the plugin's own rules files, and every file under .claude/recall/. Links are left out.
 */
function memoryFiles(projectDir) {
  const root = path.resolve(projectDir);
  const projectReal = realOrNull(root) || root;
  const files = [path.join(root, 'CLAUDE.md')];
  const rulesDir = path.join(root, '.claude', 'rules');
  if (directoryInProject(projectReal, rulesDir)) {
    for (const entry of safeList(rulesDir)) {
      const file = path.join(rulesDir, entry.name);
      if (entry.isFile() && memoryLocation(root, file)) files.push(file);
    }
  }
  const walk = (dir, depth) => {
    if (depth > MAX_DEPTH || files.length >= MAX_FILES || !directoryInProject(projectReal, dir)) return;
    for (const entry of safeList(dir)) {
      if (files.length >= MAX_FILES) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile()) files.push(full);
    }
  };
  walk(path.join(root, '.claude', 'recall'), 0);
  return files;
}

function safeList(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/** Replaces a file's content atomically, keeping its mode. The temporary file holds only the clean text. */
function rewrite(file, text, mode) {
  const tmp = path.join(path.dirname(file), `.agent-recall-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, text, { mode });
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * Checks one memory file. Returns { rel, cleaned: kinds[], reported: kinds[] }, or null when the file is not
 * the plugin's, is missing, is a link or is too large to be one of its files.
 */
function checkFile(projectDir, file, known) {
  const root = path.resolve(projectDir);
  const projectReal = realOrNull(root) || root;
  const location = memoryLocation(root, file);
  if (!location) return null;
  const stat = regularFileInProject(projectReal, file);
  if (!stat) return null;
  const text = fs.readFileSync(file, 'utf8');

  if (location.kind === 'claude-md') {
    const block = pluginBlock(text);
    const own = block ? text.replace(block, '') : text;
    const reported = findSecrets(own, known);
    // Only the text between the markers is cleaned, so cleaning can never remove a marker.
    const ended = block.endsWith(BLOCK_END);
    const inner = block.slice(BLOCK_BEGIN.length, ended ? block.length - BLOCK_END.length : block.length);
    const { text: cleanInner, kinds } = block ? redactSecrets(inner, known) : { text: '', kinds: [] };
    const cleanBlock = BLOCK_BEGIN + cleanInner + (ended ? BLOCK_END : '');
    if (kinds.length) rewrite(file, text.replace(block, () => cleanBlock), stat.mode);
    return { rel: location.rel, cleaned: kinds, reported };
  }
  const { text: clean, kinds } = redactSecrets(text, known);
  if (kinds.length) rewrite(file, clean, stat.mode);
  return { rel: location.rel, cleaned: kinds, reported: [] };
}

/** Whether a memory file's own name looks like it holds a Secret: such a name is never repeated anywhere. */
function nameHoldsSecret(rel, known) {
  return findSecrets(rel, known).length > 0;
}

/** How a file is named in a notice: its project path, or a description when the name itself holds a Secret. */
function shown(rel, known) {
  return nameHoldsSecret(rel, known) ? 'a memory file whose name also looks like a Secret (rename it)' : rel;
}

/** The notices for the person (systemMessage) and for Claude (context), or null when there is nothing to say. */
function notices(results, known) {
  const cleaned = results.filter((r) => r.cleaned.length);
  const reported = results.filter((r) => r.reported.length);
  if (!cleaned.length && !reported.length) return null;
  const person = [];
  const claude = [];
  if (cleaned.length) {
    const list = cleaned.map((r) => `${shown(r.rel, known)} (${r.cleaned.join('; ')})`).join(', ');
    person.push(`Agent Recall cleaned a Secret out of what it keeps: ${list}. Each value was replaced by ${MARKER}.`);
    claude.push(`Agent Recall cleaned a Secret out of ${list}: each value is now ${MARKER}. Memories never hold the value of a Secret, only where it lives.`);
  }
  if (reported.length) {
    const list = reported.map((r) => `${shown(r.rel, known)} (${r.reported.join('; ')})`).join(', ');
    person.push(`Agent Recall found what looks like a Secret in your own text in ${list}. It was left unchanged: the plugin never edits your own text. Remove it yourself if it is real.`);
    claude.push(`The person's own text in ${list} seems to hold a Secret. It was left unchanged and reported to the person. Never copy it into a Memory.`);
  }
  return { person: person.join(' '), claude: claude.join(' ') };
}

function projectDirOf(event, env) {
  return env.CLAUDE_PROJECT_DIR || (event && event.cwd) || process.cwd();
}

/** The session-start sweep: check every memory file, then ask Claude Code to watch them. */
function onSessionStart(event, env) {
  const projectDir = projectDirOf(event, env);
  const known = loadKnownValues(projectDir, env);
  const files = memoryFiles(projectDir);
  const results = files.map((file) => checkFile(projectDir, file, known)).filter(Boolean);
  const said = notices(results, known);
  const root = path.resolve(projectDir);
  return {
    ...(said ? { systemMessage: said.person } : {}),
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      ...(said ? { additionalContext: said.claude } : {}),
      watchPaths: files.filter((file) => !nameHoldsSecret(path.relative(root, file), known)),
    },
  };
}

/** The file-change watch: check the changed file if it is one of the plugin's. */
function onFileChanged(event, env) {
  if (!event || typeof event.file_path !== 'string' || event.event === 'unlink') return null;
  const projectDir = projectDirOf(event, env);
  const file = path.resolve(projectDir, event.file_path);
  if (!memoryLocation(projectDir, file)) return null;
  const known = loadKnownValues(projectDir, env);
  const result = checkFile(projectDir, file, known);
  const said = result && notices([result], known);
  return said ? { systemMessage: said.person } : null;
}

module.exports = { memoryFiles, onSessionStart, onFileChanged };
