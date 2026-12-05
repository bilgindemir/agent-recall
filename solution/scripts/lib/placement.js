'use strict';
// Placement and classification (#31, ADR 0001), checked deterministically right after a memory edit, the same way
// whether the Memory came from automatic capture or an explicit /remember: both keep it with Write or Edit.
// For each entry the edit wrote, three checks, each from the project files alone:
//   - evidence: the visible line names a command the repo defines (a Makefile target, a package.json script) or a
//     file in the repo. Its reason can change, so it belongs in the recall store with evidence=<path>#<fingerprint>,
//     which is given exactly. In CLAUDE.md or a rules file it can't be checked, so it never goes Stale (#21).
//   - folder: a Rule kept for the whole project (scope=always) that names one project folder, by path or by the
//     folder's own name (not a generic one like "tests" or "src"), belongs to that folder: scope=<folder>/**.
//   - correction: when the session's latest prompt corrected a project fact (capture's correction signal, also
//     after /remember), the Memory is one Lesson in .claude/recall/lessons.md, not a Decision or Rule.
//   - scope in CLAUDE.md: an entry given a folder or task Scope but kept in the CLAUDE.md block, which loads in every
//     session, so the Scope means nothing there: it goes where its Scope is honoured.
// The answer is advice next to the tool result (PostToolUse): nothing is blocked, and the fix is Claude's visible
// edit the person can decline. It names entries by subject key and quotes only the command or path it found.

const fs = require('node:fs');
const path = require('node:path');
const { memoryLocation } = require('./locations');
const { entriesIn } = require('./entries');
const { currentFingerprint } = require('./lifecycle');
const { loadKnownValues } = require('./secrets');
const state = require('./state');

const MEMORY_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);
// Folder names that are also everyday words: only a path ("src/") names them, never the bare word.
const GENERIC = new Set(['src', 'lib', 'test', 'tests', 'spec', 'specs', 'scripts', 'script', 'build', 'bin', 'public', 'config', 'tools', 'app', 'apps', 'packages', 'vendor', 'node_modules', 'tmp', 'out']);

const readOr = (file, fallback) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return fallback;
  }
};

/** Commands the repo defines: Makefile targets and package.json scripts, with the file that defines each. */
function definedCommands(projectDir) {
  const make = new Set();
  for (const name of ['Makefile', 'makefile', 'GNUmakefile']) {
    const text = readOr(path.join(projectDir, name), null);
    if (text === null) continue;
    for (const m of text.matchAll(/^([A-Za-z0-9][A-Za-z0-9_.-]*)\s*:(?!=)/gm)) make.add(m[1]);
    if (make.size) return { make, makefile: name, scripts: scriptsOf(projectDir) };
  }
  return { make, makefile: null, scripts: scriptsOf(projectDir) };
}
function scriptsOf(projectDir) {
  try {
    const pkg = JSON.parse(readOr(path.join(projectDir, 'package.json'), '{}'));
    return new Set(pkg && typeof pkg.scripts === 'object' && pkg.scripts ? Object.keys(pkg.scripts) : []);
  } catch {
    return new Set();
  }
}

/** The evidence an entry's visible line rests on: [{ path, what }], what being the command or path it names. */
function evidenceOf(projectDir, visible, cmds) {
  const out = [];
  if (cmds.makefile) for (const m of visible.matchAll(/\bmake\s+([A-Za-z0-9][A-Za-z0-9_.-]*)/g)) if (cmds.make.has(m[1])) out.push({ path: cmds.makefile, what: `make ${m[1]}` });
  for (const m of visible.matchAll(/\b(npm|pnpm|yarn|bun)\s+(?:run\s+)?([a-z0-9][a-z0-9:_-]*)/gi)) {
    if (cmds.scripts.has(m[2])) out.push({ path: 'package.json', what: `${m[1]} ${m[0].includes(' run ') ? 'run ' : ''}${m[2]}` });
  }
  for (const word of visible.split(/\s+/)) {
    const token = word.replace(/^[`'"(]+|[`'"),.;:!?]+$/g, '');
    if (!/^[\w.-]+(?:\/[\w.-]+)+$/.test(token) && !/^[\w-]+\.[a-z0-9]{1,5}$/i.test(token)) continue;
    try {
      if (fs.statSync(path.join(projectDir, token)).isFile()) out.push({ path: token, what: token });
    } catch {
      // not a file in the project
    }
  }
  const seen = new Set();
  return out.filter((e) => !seen.has(e.path) && seen.add(e.path));
}

/** The project folder a whole-project Rule names, if exactly one: by path ("src/"), or by its own name ("migration"). */
function folderOf(projectDir, visible) {
  let dirs = [];
  try {
    dirs = fs.readdirSync(projectDir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules').map((d) => d.name);
  } catch {
    return null;
  }
  const found = new Set();
  for (const word of visible.split(/\s+/)) {
    const token = word.replace(/^[`'"(]+|[`'"),.;:!?]+$/g, '');
    const first = token.split('/')[0];
    if (token.includes('/') && dirs.includes(first)) found.add(first);
    const bare = token.toLowerCase();
    for (const d of dirs) if (!GENERIC.has(d) && (bare === d || `${bare}s` === d || bare === `${d}s`)) found.add(d);
  }
  return found.size === 1 ? [...found][0] : null;
}

const field = (meta, name) => {
  const m = new RegExp(`\\s${name}=("([^"]*)"|\\S+)`).exec(meta);
  return m ? (m[2] !== undefined ? m[2] : m[1]) : '';
};
const PLACE = { 'claude-md': 'CLAUDE.md', rules: 'a rules file' };

/** The advice for one entry the edit wrote, or null. */
function adviceFor(projectDir, loc, e, cmds, known, correction) {
  const kind = field(e.meta, 'kind');
  const scope = field(e.meta, 'scope');
  const visible = e.summary.replace(/^-\s*/, '');
  const notes = [];
  if (correction && (kind !== 'lesson' || loc.kind !== 'recall')) {
    notes.push(
      `the person corrected a project fact, so it is one Lesson: kind=lesson, in .claude/recall/lessons.md (scope=always, or scope=task with Cues)` +
        (loc.kind !== 'recall' ? `. Remove it from ${PLACE[loc.kind]} first, then add it there` : '') +
        '. Keep no Decision or Rule about the same fact',
    );
  }
  const evidence = evidenceOf(projectDir, visible, cmds);
  const hasEvidence = /\sevidence=/.test(e.meta);
  const before = notes.length;
  if (evidence.length && !hasEvidence) {
    const fields = evidence.map((x) => ({ x, fp: currentFingerprint(projectDir, x.path, known) })).filter((y) => y.fp.ok);
    if (fields.length) {
      const ev = `evidence=${fields.map((y) => `${y.x.path}#${y.fp.fingerprint}`).join(',')}`;
      const names = fields.map((y) => `\`${y.x.what}\``).join(', ');
      notes.push(
        loc.kind === 'recall'
          ? `it rests on ${names}, which can change: add ${ev} to its metadata`
          : `it rests on ${names}, which can change, and ${PLACE[loc.kind]} is never checked. Remove it from ${PLACE[loc.kind]} first, then add it to .claude/recall/${correction ? 'lessons' : `${kind || 'rule'}s`}.md with ${ev} (and scope=task with Cues, or scope=always)`,
      );
    }
  }
  if (loc.kind === 'claude-md' && scope && scope !== 'always' && notes.length === 0 && before === 0) {
    const glob = scope.replace(/^"|"$/g, '');
    const topic = glob.split('/').filter((seg) => seg && !/[*?{[]/.test(seg)).join('-').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    notes.push(
      `it has scope=${glob}, but CLAUDE.md loads in every session, so that Scope is ignored and it applies everywhere. Remove it from CLAUDE.md first, then ` +
        (glob === 'task'
          ? `add it to .claude/recall/${kind || 'rule'}s.md, where its Cues are checked`
          : `add it to .claude/rules/agent-recall-${topic || 'topic'}.md with paths: ["${glob}"] in its frontmatter (or to .claude/recall/ if it has an End condition)`),
    );
  }
  if (kind === 'rule' && scope === 'always' && !correction) {
    const folder = folderOf(projectDir, visible);
    if (folder) {
      notes.push(
        `it is a Rule about ${folder}/, kept for the whole project. If it applies only there, use scope=${folder}/**: ` +
          `stable, in .claude/rules/agent-recall-${folder.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md with paths: ["${folder}/**"] in its frontmatter; ` +
          `with an End condition or evidence, in .claude/recall/ (remove it from ${loc.kind === 'recall' ? 'its current place' : PLACE[loc.kind]} first). If it truly applies everywhere, keep it and say so`,
      );
    }
  }
  return notes.length ? `- "${e.key}" in ${loc.rel}: ${notes.join('; ')}.` : null;
}

/** After a memory edit: placement and classification advice for each entry it wrote. Never blocks. */
function onPostTool(event, env) {
  if (!event || !MEMORY_TOOLS.has(event.tool_name) || !event.tool_input) return null;
  const input = event.tool_input;
  const projectDir = env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
  if (typeof input.file_path !== 'string') return null;
  const loc = memoryLocation(projectDir, path.resolve(event.cwd || projectDir, input.file_path));
  if (!loc || !['claude-md', 'rules', 'recall'].includes(loc.kind) || !loc.rel.endsWith('.md')) return null;
  const written = [input.content, input.new_string, ...(Array.isArray(input.edits) ? input.edits.map((x) => x && x.new_string) : [])].filter((x) => typeof x === 'string').join('\n');
  const entries = entriesIn(written);
  if (!entries.length) return null;
  const sess = state.find(state.read(projectDir), event.session_id);
  const correction = Boolean(sess && sess.correction);
  const cmds = definedCommands(projectDir);
  const known = loadKnownValues(projectDir, env);
  const advice = entries.map((e) => adviceFor(projectDir, loc, e, cmds, known, correction)).filter(Boolean);
  if (!advice.length) return null;
  return {
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext:
        'Agent Recall: placement check of the Memory you just kept (nothing was blocked; the edit landed). Fix it now, ' +
        'as a visible edit the person can decline, and keep its who, when and why:\n' +
        advice.join('\n'),
    },
  };
}

module.exports = { onPostTool, evidenceOf, folderOf, definedCommands };
