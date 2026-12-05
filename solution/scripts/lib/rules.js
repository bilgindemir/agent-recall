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
const fs = require('node:fs');
const path = require('node:path');
const { memoryLocation, pluginBlock } = require('./locations');
const { otherMemoryFiles } = require('./entries');
const { lifecycleStatus } = require('./lifecycle');
const { loadKnownValues, findSecrets } = require('./secrets');
const { inScope } = require('./scope');
const { shellEffects } = require('./shell');
const { readCheck, readMark } = require('./checks');
const state = require('./state');

const META = /^<!-- agent-recall: (key=[a-z0-9][a-z0-9-]*\b[^\n]*?)\s*-->$/;
const FILE_TOOLS = { Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' };
const MAX_BREAKS = 200;

const hex = (text, n = 16) => crypto.createHash('sha256').update(text).digest('hex').slice(0, n);
const projectDirOf = (event, env) => path.resolve(env.CLAUDE_PROJECT_DIR || (event && event.cwd) || process.cwd());
const field = (meta, name) => {
  const m = new RegExp(`(?:^|\\s)${name}=("([^"]*)"|\\S+)`).exec(meta);
  return m ? (m[2] !== undefined ? m[2] : m[1]) : '';
};

const parseCheck = (meta) => readCheck(meta).check || null;

/** The entries of one memory file's managed text, with their visible lines. */
function entriesOfText(rel, text) {
  const out = [];
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((line, i) => {
    const m = META.exec(line.trim());
    if (!m) return;
    let j = i - 1;
    while (j >= 0 && lines[j].trim() === '') j -= 1;
    const visible = j >= 0 && lines[j].startsWith('- ') ? lines[j].slice(2).trim() : '';
    out.push({
      file: rel,
      key: field(m[1], 'key'),
      kind: field(m[1], 'kind'),
      scope: field(m[1], 'scope'),
      evidence: field(m[1], 'evidence'),
      end: field(m[1], 'end'),
      check: parseCheck(m[1]),
      mark: readMark(m[1]).mark || null,
      visible,
    });
  });
  return out;
}

/** Every entry in every memory location, with its visible line. */
function allEntries(projectDir) {
  return otherMemoryFiles(projectDir, path.join(projectDir, '\0')).flatMap((f) => entriesOfText(f.rel, f.text));
}

/** The active, checkable Rules, each with its id (hex of where it lives, its key and its check). */
function activeRules(projectDir, env) {
  const all = allEntries(projectDir);
  // Subject keys as #22 decides them (ADR 0001, ADR 0004): a key with no single authoritative entry is a conflict and
  // never blocks; for a key kept more than once with one authoritative entry, only that entry can block.
  const { conflicts, leftovers } = require('./recall').checkedEntries(projectDir, env);
  const winnerOf = new Map(leftovers.map((l) => [l.key, l.winner && l.winner.file]));
  const count = new Map();
  for (const e of all) count.set(e.key, (count.get(e.key) || 0) + 1);
  const known = loadKnownValues(projectDir, env);
  const rules = [];
  for (const e of all) {
    if (e.kind !== 'rule' || !e.check || !e.visible || conflicts.has(e.key)) continue;
    if (count.get(e.key) > 1 && winnerOf.get(e.key) !== e.file) continue; // a leftover, or no authority known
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

// Weakening edits (#25, ADR 0004, ADR 0006). The approval path is disabled: no permission mode is verified to reach
// the person until #27 does so, so the list is empty and every weakening edit by Claude is denied. Nothing Claude
// writes or says counts as the person's approval.
const VERIFIED_MODES = new Set();

function readCurrent(file) {
  try {
    return fs.lstatSync(file).isFile() ? fs.readFileSync(file, 'utf8') : null;
  } catch {
    return null;
  }
}
/** The file as it would be after a Write or Edit (the same reading as the secret guard's). */
function resultingText(tool, input, file) {
  if (tool === 'Write') return typeof input.content === 'string' ? input.content : null;
  if (tool !== 'Edit' || typeof input.old_string !== 'string' || typeof input.new_string !== 'string') return null;
  const current = readCurrent(file);
  if (current === null || input.old_string === '' || !current.includes(input.old_string)) return null;
  return input.replace_all ? current.split(input.old_string).join(input.new_string) : current.replace(input.old_string, () => input.new_string);
}

const { execFileSync } = require('node:child_process');
const { parseEvidence } = require('./lifecycle');
const { endMet, parseEnd } = require('./endconditions');
const FINGERPRINT = /^[0-9a-f]{16}$/;

/** The committed bytes of a project path at HEAD, null when it has none there, undefined when git can't tell. */
function atHead(projectDir, rel) {
  try {
    execFileSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], { cwd: projectDir, stdio: 'pipe', timeout: 3000 });
  } catch {
    return undefined;
  }
  try {
    return execFileSync('git', ['show', `HEAD:${rel}`], { cwd: projectDir, stdio: 'pipe', timeout: 3000, maxBuffer: 4 * 1024 * 1024 });
  } catch {
    return null;
  }
}

/**
 * Whether a Rule that isn't active now would still be active in the committed project (HEAD): its evidence holds there,
 * and an exists:/gone: End condition isn't met there. So a lifecycle exception can't be manufactured by an uncommitted
 * change (editing the evidence, creating or deleting the End-condition path) to weaken a Block. merged: and date: are
 * judged as they are. When git can't tell, false: the lifecycle exception applies as before.
 */
function activeAtHead(e, projectDir) {
  for (const item of parseEvidence(e.evidence)) {
    if (!item.fingerprint || !FINGERPRINT.test(item.fingerprint)) return false;
    const bytes = atHead(projectDir, item.path);
    if (!bytes) return false;
    if (crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16) !== item.fingerprint) return false;
  }
  if (e.end) {
    const end = parseEnd(e.end);
    if (end && (end.type === 'exists' || end.type === 'gone')) {
      const bytes = atHead(projectDir, end.value);
      if (bytes === undefined) return false;
      let tree = false;
      if (bytes === null) {
        try {
          tree = Boolean(String(execFileSync('git', ['ls-tree', '-d', '--name-only', 'HEAD', end.value.replace(/\/+$/, '')], { cwd: projectDir, stdio: 'pipe', timeout: 3000 })).trim());
        } catch {
          tree = false;
        }
      }
      const existsAtHead = bytes !== null || tree;
      if (end.type === 'exists' ? existsAtHead : !existsAtHead) return false;
    } else if (endMet(e.end, projectDir)) return false;
  }
  return true;
}

/**
 * The deny for an edit that weakens a Block, or null. A Block is an active Rule with a check that is marked or
 * escalated. Weakening: the mark removed, the check, kind or Scope changed, the entry removed (unless kept with the
 * same check and mark in another memory file), or an End condition or evidence that would end it now. A Rule the
 * plugin already finds Expired or Stale isn't active, so retiring or revising it is the lifecycle path, not this.
 */
function weakening(event, projectDir, env) {
  const tool = event.tool_name;
  if (tool !== 'Write' && tool !== 'Edit') return null;
  const target = event.tool_input.file_path;
  if (typeof target !== 'string') return null;
  const file = path.resolve(projectDir, target);
  const loc = memoryLocation(projectDir, file);
  if (!loc) return null;
  const st = state.read(projectDir);
  const escalated = new Set(Array.isArray(st.blocks) ? st.blocks : []);
  const active = activeRules(projectDir, env);
  const rules = active.filter((r) => r.file === loc.rel && (r.mark || escalated.has(r.id)));
  // Not active now only because of uncommitted changes: still protected (the exceptions can't be manufactured).
  const { conflicts } = require('./recall').checkedEntries(projectDir, env);
  const activeIds = new Set(active.map((r) => `${r.file}\0${r.key}`));
  for (const e of allEntries(projectDir)) {
    if (e.file !== loc.rel || e.kind !== 'rule' || !e.check || conflicts.has(e.key) || activeIds.has(`${e.file}\0${e.key}`)) continue;
    const id = hex(`${e.file}\0${e.key}\0${e.check.text}`);
    if ((e.mark || escalated.has(id)) && activeAtHead(e, projectDir)) rules.push({ ...e, id, uncommitted: true });
  }
  if (!rules.length) return null;
  const after = resultingText(tool, event.tool_input, file);
  if (after === null) return null;
  const managed = loc.kind === 'claude-md' ? pluginBlock(after) : after;
  const afterEntries = entriesOfText(loc.rel, managed);
  const elsewhere = allEntries(projectDir).filter((e) => e.file !== loc.rel);
  const known = loadKnownValues(projectDir, env);
  for (const r of rules) {
    const same = afterEntries.filter((e) => e.key === r.key);
    let how = null;
    if (!same.length) {
      const kept = elsewhere.some((e) => e.key === r.key && e.kind === 'rule' && e.check && e.check.text === r.check.text && (!r.mark || e.mark));
      if (!kept) how = 'removes it';
    } else if (same.length > 1) how = 'leaves two entries for it, so neither would block';
    else {
      const a = same[0];
      if (a.kind !== 'rule') how = 'changes its kind';
      else if (!a.check || a.check.text !== r.check.text) how = 'changes its check';
      else if (r.mark && !a.mark) how = 'removes its blocking mark';
      else if (a.scope !== r.scope) how = 'changes its Scope';
      else if (lifecycleStatus(a, { projectDir, known }).status !== 'active' && !(r.uncommitted && a.end === r.end && a.evidence === r.evidence && a.visible === r.visible)) {
        how = 'gives it an End condition or evidence that would end it now';
      }
    }
    if (!how) continue;
    if (VERIFIED_MODES.has(event.permission_mode)) continue; // disabled until #27 verifies a mode
    const why = r.uncommitted
      ? ' The Rule looks Stale or Expired only because of uncommitted changes in the working tree; in the committed project it still holds, so it is not the plugin\'s staleness or expiry path.'
      : '';
    return {
      deny:
        `Agent Recall: blocked.${why} This edit ${how}, which would weaken the Block of the Rule "${r.key}" in ${r.file}. ` +
        'Only the person can weaken or lift a Block: they change, narrow or retire the Rule, or remove its mark, themselves ' +
        '(in their editor, or with ! in this session). Leave the Rule as it is and tell the person what you would change and why.',
    };
  }
  return null;
}

/** PreToolUse (the enforcement registration): a deny for an escalated, active Rule's match, or null. */
function checkEnforce(event, env) {
  if (!event || typeof event !== 'object' || !event.tool_input || typeof event.tool_input !== 'object') return null;
  const projectDir = projectDirOf(event, env);
  const weak = weakening(event, projectDir, env);
  if (weak) return weak;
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

/**
 * A Block that lapsed (#25 review, options A and B): a Rule that was blocking (marked, or escalated in the working
 * state) and is now Stale or Expired. N7 stands, so it no longer blocks; the person is told once per lifecycle
 * transition, in a message they see, which Rule and which condition changed. Nothing is inferred about why or by
 * whom, nothing blocks, no Memory or evidence file is touched; only hex ids go in the working state.
 */
function onLapse(event, env) {
  if (!event || typeof event !== 'object') return null;
  const projectDir = projectDirOf(event, env);
  const st = state.read(projectDir);
  const escalated = new Set(Array.isArray(st.blocks) ? st.blocks : []);
  const candidates = allEntries(projectDir).filter((e) => e.kind === 'rule' && e.check && (e.mark || escalated.has(hex(`${e.file}\0${e.key}\0${e.check.text}`))));
  if (!candidates.length) return null;
  const { conflicts } = require('./recall').checkedEntries(projectDir, env);
  const known = loadKnownValues(projectDir, env);
  const told = new Set(Array.isArray(st.lapsed) ? st.lapsed : []);
  const lines = [];
  for (const e of candidates) {
    if (conflicts.has(e.key)) continue;
    const status = lifecycleStatus(e, { projectDir, known });
    if (status.status === 'active') continue;
    const transition = hex(['lapse', e.file, e.key, e.check.text, status.status, e.evidence, e.end].join('\0'));
    if (told.has(transition)) continue;
    told.add(transition);
    const what =
      status.status === 'expired'
        ? `is Expired: its End condition ${e.end} is met`
        : `is Stale: its evidence ${status.evidence} ${status.why}`;
    lines.push(
      `Agent Recall: the Block of the Rule "${e.key}" in ${e.file} is no longer active, because the Rule ${what}. ` +
        'A Stale or Expired Rule does not block. To keep the Block, revalidate the Rule (confirm or update it); to end it for good, retire the Rule.',
    );
  }
  if (!lines.length) return null;
  st.lapsed = [...told].slice(-MAX_BREAKS);
  state.write(projectDir, st);
  return { systemMessage: lines.join(' ') };
}

module.exports = { checkEnforce, onBreak, onLapse, parseCheck, activeRules };
