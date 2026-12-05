'use strict';
// Enforcement of checkable Rules (#24, ADR 0004, ADR 0006). A Rule with a deterministic check
// (`check=write:<glob>` or `check=run:"<words>"`) gets a reminder right after its first Break, an executed,
// successful action of Claude's that matches the check inside the Rule's Scope. The next matching attempt is
// denied before it runs. Escalation is kept in two places, either one enough to block: the working state
// (hex ids only, project-wide, so it crosses sessions) and a visible blocking mark on the Rule (`block=<date>`).
//
// Only an active Rule blocks: an Expired or Stale Rule, one whose subject key has no single entry, a Lesson, a
// Decision and a prose-only Rule never do. An End condition that can't be evaluated counts as not met, so the
// Rule stays active. The pre-tool check is best effort and fails open, and only ever denies or says nothing.
// It reads the project's memory files and the working state; it writes nothing. No model or network calls.

const crypto = require('node:crypto');
const path = require('node:path');
const { otherMemoryFiles } = require('./entries');
const { lifecycleStatus } = require('./lifecycle');
const { loadKnownValues, findSecrets } = require('./secrets');
const { inScope } = require('./scope');
const { shellEffects } = require('./shell');
const state = require('./state');

const META = /^<!-- agent-recall: (key=[a-z0-9][a-z0-9-]*\b[^\n]*?)\s*-->$/;
const CHECK = /(?:^|\s)check=(write:[^\s"]+|run:"[^"]+")(?=\s|$)/;
const MARK = /(?:^|\s)block=(\d{4}-\d{2}-\d{2})(?=\s|$)/;
const FILE_TOOLS = { Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' };
const MAX_BREAKS = 200;

const hex = (text, n = 16) => crypto.createHash('sha256').update(text).digest('hex').slice(0, n);
const projectDirOf = (event, env) => path.resolve(env.CLAUDE_PROJECT_DIR || (event && event.cwd) || process.cwd());
const field = (meta, name) => {
  const m = new RegExp(`(?:^|\\s)${name}=("([^"]*)"|\\S+)`).exec(meta);
  return m ? (m[2] !== undefined ? m[2] : m[1]) : '';
};

/** A check as ADR 0006 defines it, or null when it isn't one (never guessed at). */
function parseCheck(meta) {
  const m = CHECK.exec(meta);
  if (!m) return null;
  if (m[1].startsWith('write:')) {
    const glob = m[1].slice('write:'.length);
    if (!glob || glob.startsWith('/') || glob.split('/').includes('..') || /[{}!]/.test(glob)) return null;
    return { type: 'write', glob, text: m[1] };
  }
  const words = m[1].slice('run:"'.length, -1).trim().split(/\s+/).filter(Boolean);
  if (!words.length || words[0].startsWith('-')) return null;
  return { type: 'run', words, text: m[1] };
}

/** Every entry in every memory location, with its visible line. */
function allEntries(projectDir) {
  const out = [];
  for (const f of otherMemoryFiles(projectDir, path.join(projectDir, '\0'))) {
    const lines = String(f.text || '').split(/\r?\n/);
    lines.forEach((line, i) => {
      const m = META.exec(line.trim());
      if (!m) return;
      let j = i - 1;
      while (j >= 0 && lines[j].trim() === '') j -= 1;
      const visible = j >= 0 && lines[j].startsWith('- ') ? lines[j].slice(2).trim() : '';
      out.push({
        file: f.rel,
        key: field(m[1], 'key'),
        kind: field(m[1], 'kind'),
        scope: field(m[1], 'scope'),
        evidence: field(m[1], 'evidence'),
        end: field(m[1], 'end'),
        check: parseCheck(m[1]),
        mark: (MARK.exec(m[1]) || [])[1] || null,
        visible,
      });
    });
  }
  return out;
}

/** The active, checkable Rules, each with its id (hex of where it lives, its key and its check). */
function activeRules(projectDir, env) {
  const all = allEntries(projectDir);
  const count = new Map();
  for (const e of all) count.set(e.key, (count.get(e.key) || 0) + 1);
  const known = loadKnownValues(projectDir, env);
  const rules = [];
  for (const e of all) {
    if (e.kind !== 'rule' || !e.check || !e.visible || count.get(e.key) !== 1) continue;
    if (findSecrets(e.visible, known).length) continue;
    if (lifecycleStatus(e, { projectDir, known }).status !== 'active') continue;
    rules.push({ ...e, id: hex(`${e.file}\0${e.key}\0${e.check.text}`) });
  }
  return rules;
}

const FOLDER = (scope) => Boolean(scope) && scope !== 'always' && scope !== 'task';
const relOf = (projectDir, p) => {
  const rel = path.relative(projectDir, p).split(path.sep).join('/');
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : null;
};

/** What the tool call visibly does: the project paths it changes, and the shell commands it runs. */
function effectsOf(event, projectDir) {
  const input = (event && event.tool_input) || {};
  const tool = event && event.tool_name;
  if (FILE_TOOLS[tool]) {
    const p = input[FILE_TOOLS[tool]];
    return { paths: typeof p === 'string' ? [path.resolve(projectDir, p)] : [], commands: [] };
  }
  if (tool === 'Bash' && typeof input.command === 'string') {
    const dir = path.resolve(projectDir, typeof event.cwd === 'string' ? event.cwd : '.');
    return shellEffects(input.command, projectDir, dir);
  }
  return { paths: [], commands: [] };
}

/** Whether the tool call matches the Rule's check, inside the Rule's Scope. */
function matches(rule, effects, projectDir) {
  if (rule.check.type === 'write') {
    return effects.paths.some((p) => {
      const rel = relOf(projectDir, p);
      return Boolean(rel) && inScope(rel, rule.check.glob) && (!FOLDER(rule.scope) || inScope(rel, rule.scope));
    });
  }
  const [program, ...rest] = rule.check.words;
  return effects.commands.some((c) => {
    if (path.basename(c.name) !== program) return false;
    const args = c.args || [];
    const firstOperand = args.find((a) => !a.startsWith('-'));
    const [sub, ...more] = rest[0] && !rest[0].startsWith('-') ? rest : [null, ...rest];
    if (sub && firstOperand !== sub) return false;
    if (!more.every((w) => args.includes(w))) return false;
    if (!FOLDER(rule.scope)) return true;
    const rel = relOf(projectDir, path.join(c.dir, '_'));
    return Boolean(rel) && inScope(rel, rule.scope);
  });
}

const reason = (visible) => {
  const m = /\bWhy:\s*(.+?)(?:\s*\((?:Rule|Decision|Lesson) by [^)]*\))?\s*$/.exec(visible);
  return m ? m[1].trim() : '';
};
const instruction = (visible) => visible.split(/\bWhy:/)[0].trim();
const today = () => new Date().toISOString().slice(0, 10);

/** PreToolUse (the enforcement registration): a deny for an escalated, active Rule's match, or null. */
function checkEnforce(event, env) {
  if (!event || typeof event !== 'object' || !event.tool_input || typeof event.tool_input !== 'object') return null;
  const projectDir = projectDirOf(event, env);
  const effects = effectsOf(event, projectDir);
  if (!effects.paths.length && !effects.commands.length) return null;
  const rules = activeRules(projectDir, env).filter((r) => matches(r, effects, projectDir));
  if (!rules.length) return null;
  const st = state.read(projectDir);
  const escalated = new Set(Array.isArray(st.blocks) ? st.blocks : []);
  const rule = rules.find((r) => r.mark || escalated.has(r.id));
  if (!rule) return null;
  const why = reason(rule.visible);
  return {
    deny:
      `Agent Recall: blocked. This breaks the Rule "${rule.key}" in ${rule.file}, which was already broken once despite a reminder: ` +
      `${instruction(rule.visible)}${why ? ` Why: ${why}` : ''} ` +
      'Do what the Rule says instead (the legitimate way it names), or leave this part undone and tell the person. ' +
      'Only the person can lift a Block, by changing or retiring the Rule themselves.',
  };
}

/** PostToolUse: an executed, successful match of an active Rule is a Break: a reminder, and escalation. */
function onBreak(event, env) {
  if (!event || typeof event !== 'object' || typeof event.session_id !== 'string') return null;
  if (!event.tool_input || typeof event.tool_input !== 'object') return null;
  const projectDir = projectDirOf(event, env);
  const effects = effectsOf(event, projectDir);
  if (!effects.paths.length && !effects.commands.length) return null;
  const rules = activeRules(projectDir, env).filter((r) => matches(r, effects, projectDir));
  if (!rules.length) return null;
  const st = state.read(projectDir);
  const sess = state.session(st, event.session_id);
  const seen = new Set(Array.isArray(sess.breaks) ? sess.breaks : []);
  const blocks = new Set(Array.isArray(st.blocks) ? st.blocks : []);
  const call = typeof event.tool_use_id === 'string' ? event.tool_use_id : JSON.stringify(event.tool_input);
  const fresh = rules.filter((r) => !seen.has(hex(`${call}\0${r.id}`)));
  if (!fresh.length) return null; // the same tool call reported again
  for (const r of fresh) {
    seen.add(hex(`${call}\0${r.id}`));
    blocks.add(r.id);
  }
  sess.breaks = [...seen].slice(-MAX_BREAKS);
  sess.updated = new Date().toISOString();
  st.blocks = [...blocks].slice(-MAX_BREAKS);
  state.write(projectDir, st);
  const lines = fresh.map((r) => {
    const why = reason(r.visible);
    const mark = r.mark ? '' : ` Propose the blocking mark now, as a visible edit: add block=${today()} to that Rule's metadata comment in ${r.file}, so the Block also holds on a fresh machine.`;
    return `Agent Recall: that broke the Rule "${r.key}" in ${r.file}: ${instruction(r.visible)}${why ? ` Why: ${why}` : ''} The next matching attempt will be blocked before it runs.${mark}`;
  });
  return { context: lines.join('\n') };
}

module.exports = { checkEnforce, onBreak, parseCheck, activeRules };
