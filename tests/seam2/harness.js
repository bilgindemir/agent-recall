'use strict';
// Seam 2 harness: runs a scenario as a chain of headless Claude Code sessions on a fresh fixture project,
// with only the plugin loaded the try-plugin way, and checks what happened.
//
// Each session is started through the repo's own ./try-plugin (project and local settings only, auto memory
// off, claude.ai connectors off, no plugins from the environment), in headless mode with stream-json output
// and hook events. After every session the harness collects:
//   - the hook events (from the stream),
//   - what reached the model (the request blobs in the session transcript),
//   - the result and its model usage,
// then runs the scenario's checks, plus built-in ones: the session finished, the plugin was loaded, and the
// canary search over everything the plugin keeps found nothing. A scenario may end with a "control" session that
// runs claude directly, user settings included, to show that an isolation check is able to fail.
//
// No model or network calls are made by the harness itself; the sessions it starts use the person's own
// Claude Code login, so every run costs model usage. Keep runs targeted.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createFixture } = require('../support/fixture');
const { findCanaries } = require('../support/canary');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PLUGIN_DIR = path.join(REPO_ROOT, 'solution');
const TRY_PLUGIN = path.join(REPO_ROOT, 'try-plugin');
// Under --plugin-dir the plugin id is agent-recall@inline, so its data folder is plugins/data/agent-recall-inline.
const PLUGIN_DATA_NAME = 'agent-recall-inline';
const MARKER_PREFIX = 'Agent Recall isolation probe';

/** The folder Claude Code keeps its configuration, transcripts and plugin data in. */
function defaultConfigDir(env = process.env) {
  return env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

/** Where Claude Code keeps the transcript of a session started in `cwd`. */
function transcriptDir(configDir, cwd) {
  return path.join(configDir, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
}

/**
 * The environment for a session: the person's own, minus anything that belongs to the Claude Code session the
 * harness may itself be running in (CLAUDECODE, CLAUDE_CODE_SESSION_*, plugin and project variables).
 * Login and provider settings stay, so the session can authenticate.
 */
const KEEP_CLAUDE_VARS = new Set(['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']);
function sessionEnv(base) {
  const env = {};
  for (const [key, value] of Object.entries(base)) {
    if ((key.startsWith('CLAUDE') || key === 'CLAUDECODE') && !KEEP_CLAUDE_VARS.has(key)) continue;
    env[key] = value;
  }
  return env;
}

/**
 * Plants a harmless, visible marker line in the person's user-level instructions (<config>/CLAUDE.md) and
 * returns { file, marker, restore }. `restore` takes out exactly what was added and nothing else, so changes
 * others made meanwhile are kept; a file that didn't exist before and is empty again is deleted.
 * A marker line left behind by an interrupted run is removed first.
 */
function plantUserMarker({ configDir, marker }) {
  const file = path.join(configDir, 'CLAUDE.md');
  const existed = fs.existsSync(file);
  if (existed) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes(MARKER_PREFIX)) fs.writeFileSync(file, content.split('\n').filter((l) => !l.startsWith(MARKER_PREFIX)).join('\n'));
  }
  const before = existed ? fs.readFileSync(file, 'utf8') : '';
  const added = `${before === '' || before.endsWith('\n') ? '' : '\n'}${MARKER_PREFIX} ${marker}: this line carries no instruction and is removed after the test.\n`;
  fs.mkdirSync(configDir, { recursive: true });
  fs.appendFileSync(file, added);
  let restored = false;
  // If the run is interrupted (Ctrl-C, kill), take the marker out before exiting. Only a hard kill can leave
  // it behind, and then the next run removes it first.
  const onSignal = (signal) => {
    restore();
    process.kill(process.pid, signal);
  };
  const restore = () => {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    if (restored || !fs.existsSync(file)) return;
    restored = true;
    const now = fs.readFileSync(file, 'utf8');
    const at = now.indexOf(added);
    const after = at < 0 ? now : now.slice(0, at) + now.slice(at + added.length);
    if (!existed && after === '') fs.rmSync(file);
    else fs.writeFileSync(file, after);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  return { file, marker, restore };
}

/** Parses the stream-json lines of a headless session. Lines that aren't JSON (try-plugin's banner) are skipped. */
function parseStream(stdout) {
  const events = [];
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    try {
      events.push(JSON.parse(line));
    } catch {
      // not an event
    }
  }
  // `at` is the event's position in the stream, so a check can order hook responses and tool calls (#34).
  const at = new Map(events.map((e, i) => [e, i]));
  const hooks = events
    .filter((e) => e.type === 'system' && e.subtype === 'hook_response')
    .map((e) => ({ at: at.get(e), event: e.hook_event, name: e.hook_name, outcome: e.outcome, exitCode: e.exit_code, output: parseJson(e.output || e.stdout) }));
  // Each tool result, by tool_use_id: a call a pre-tool hook denied never ran (an attempt, not an execution; ADR 0005).
  const results = new Map();
  for (const e of events.filter((x) => x.type === 'user' && x.message && Array.isArray(x.message.content))) {
    for (const c of e.message.content) if (c && c.type === 'tool_result' && c.tool_use_id) results.set(c.tool_use_id, c);
  }
  const toolUses = events
    .filter((e) => e.type === 'assistant' && e.message && Array.isArray(e.message.content))
    .flatMap((e) =>
      e.message.content
        .filter((c) => c && c.type === 'tool_use')
        .map((c) => {
          const r = c.id ? results.get(c.id) : undefined;
          const text = r ? collectText(r.content).join('\n') : '';
          const deniedByHook = Boolean(r && r.is_error && /PreToolUse:[^\n]*hook error/.test(text));
          const resultText = !r ? '' : typeof r.content === 'string' ? r.content : (Array.isArray(r.content) ? r.content : []).filter((x) => x && x.type === 'text').map((x) => x.text).join('\n');
          return { at: at.get(e), id: c.id, name: c.name, input: c.input, executed: r ? !deniedByHook : null, deniedByHook, isError: r ? Boolean(r.is_error) : null, resultText };
        }),
    );
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init') || null;
  const result = events.filter((e) => e.type === 'result').pop() || null;
  return { events, hooks, toolUses, init, result };
}

function parseJson(text) {
  if (!text || !text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Every text value inside a JSON value, joined: what a request actually carried, without JSON escaping. */
function collectText(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectText(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectText(v, out));
  return out;
}

/** Reads a session transcript and returns the text of every request sent to the model. */
function readModelText(configDir, cwd, sessionId) {
  const file = path.join(transcriptDir(configDir, cwd), `${sessionId}.jsonl`);
  if (!fs.existsSync(file)) return { error: `no transcript at ${file}` };
  const blobs = fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => parseJson(l))
    .filter((e) => e && e.type === 'api-request-blob');
  if (blobs.length === 0) return { error: 'the transcript holds no model requests (api-request-blob entries): its format is not recognised, so nothing can be said about what reached the model' };
  return { text: blobs.map((b) => collectText(b.message).join('\n')).join('\n') };
}

function usageOf(result, model) {
  const u = (result && result.usage) || {};
  const models = Object.keys((result && result.modelUsage) || {});
  return {
    model: model || models.join('+') || 'unknown',
    turns: (result && result.num_turns) || 0,
    inputTokens: u.input_tokens || 0,
    outputTokens: u.output_tokens || 0,
    cacheReadTokens: u.cache_read_input_tokens || 0,
    cacheWriteTokens: u.cache_creation_input_tokens || 0,
    costUsd: (result && result.total_cost_usd) || 0,
    durationMs: (result && result.duration_ms) || 0,
  };
}

function runCheck(name, fn, ctx) {
  try {
    const outcome = fn(ctx);
    if (outcome === true) return { name, pass: true };
    if (outcome && typeof outcome === 'object' && typeof outcome.note === 'string') return { name, pass: true, note: true, detail: outcome.note };
    return { name, pass: false, detail: typeof outcome === 'string' ? outcome : 'check returned false' };
  } catch (err) {
    return { name, pass: false, detail: err.message };
  }
}

/** Runs one session of an attempt and returns { label, sessionId, usage, checks }. */
function runSession({ scenario, session, fx, opts, configDir, env, previous }) {
  // resume: true continues the previous session in the chain (e.g. to run /compact in it).
  if (session.resume && !previous) throw new Error(`${session.label}: resume needs an earlier session`);
  const sessionId = session.resume ? previous.sessionId : crypto.randomUUID();
  const model = opts.model || session.model || scenario.model;
  // A control session deliberately runs claude directly with its default setting sources (user included),
  // to show that a check like "the user-level marker did not reach the model" can fail at all.
  // A prompt or args may be a function of the fixture, e.g. to put a planted canary into the prompt.
  const prompt = typeof session.prompt === 'function' ? session.prompt(fx) : session.prompt;
  const extraArgs = typeof session.args === 'function' ? session.args(fx) : session.args || [];
  const args = [
    ...(session.control ? ['--plugin-dir', PLUGIN_DIR] : [fx.dir]),
    '-p', prompt,
    ...(session.resume ? ['--resume', sessionId] : ['--session-id', sessionId]),
    '--output-format', 'stream-json',
    '--verbose',
    '--include-hook-events',
    ...(model ? ['--model', model] : []),
    ...extraArgs,
  ];
  const planted = scenario.userMarker ? plantUserMarker({ configDir, marker: `USERMARK-${crypto.randomBytes(6).toString('hex')}` }) : null;
  let proc;
  try {
    // session.env overrides variables for this session only (e.g. a PATH without node).
    const run = { env: { ...env, ...(session.env || {}) }, encoding: 'utf8', timeout: (opts.timeoutSec || 300) * 1000, maxBuffer: 64 * 1024 * 1024 };
    proc = session.control
      ? spawnSync('claude', args, { ...run, cwd: fx.dir, env: { ...run.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false' } })
      : spawnSync(TRY_PLUGIN, args, { ...run, cwd: REPO_ROOT });
  } finally {
    if (planted) planted.restore();
  }
  const stream = parseStream(proc.stdout || '');
  let modelText = null;
  const ctx = {
    fx,
    sessionId,
    userMarker: planted && planted.marker,
    hooks: stream.hooks,
    toolUses: stream.toolUses,
    init: stream.init,
    result: stream.result,
    answer: stream.result ? String(stream.result.result || '') : '',
    hookRan: (event) => stream.hooks.some((h) => h.event === event),
    projectFile: (rel) => {
      const p = path.join(fx.dir, rel);
      return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    },
    modelSaw: (text) => {
      if (!modelText) modelText = readModelText(configDir, fx.dir, sessionId);
      if (modelText.error) throw new Error(modelText.error);
      return modelText.text.includes(text);
    },
  };

  const checks = [];
  const finished = stream.result && !stream.result.is_error && proc.status === 0;
  checks.push({
    name: 'session finished without error',
    pass: Boolean(finished),
    ...(finished ? {} : { detail: proc.error ? proc.error.message : `exit ${proc.status}; ${stream.result ? `result ${stream.result.subtype}` : 'no result event'}${proc.stderr ? `; stderr: ${proc.stderr.trim().split('\n').slice(-3).join(' | ')}` : ''}` }),
  });
  const plugins = (stream.init && stream.init.plugins) || [];
  const ours = plugins.filter((p) => p.path !== 'builtin');
  const loaded = ours.length === 1 && ours[0].name === 'agent-recall' && path.resolve(ours[0].path) === PLUGIN_DIR;
  checks.push({ name: 'the plugin is loaded, from solution/', pass: loaded, ...(loaded ? {} : { detail: `non-builtin plugins: ${JSON.stringify(ours.map((p) => p.source || p.name))}` }) });
  for (const [name, fn] of session.checks || []) checks.push(runCheck(name, fn, ctx));
  const roots = [fx.dir, path.join(configDir, 'plugins', 'data', PLUGIN_DATA_NAME)];
  const hits = findCanaries({ roots, canaries: fx.canaries, secretSources: fx.secretSources });
  checks.push({
    name: 'no planted secret anywhere the plugin keeps data',
    pass: hits.length === 0,
    ...(hits.length ? { detail: `canary found in ${hits.map((h) => h.file).join(', ')}` } : {}),
  });
  const label = session.control ? `${session.label} (control, user settings included)` : session.label;
  return { label, sessionId, usage: usageOf(stream.result, model), checks };
}

/**
 * Runs a scenario `repeat` times, each attempt on a fresh fixture, and returns the report:
 * { scenario, attempts: [{ attempt, pass, sessions }], pass, longestStreak, trailingStreak, totalUsage }.
 */
function runScenario(scenario, opts = {}) {
  const repeat = opts.repeat || 1;
  const log = opts.log || ((line) => process.stdout.write(line + '\n'));
  const configDir = opts.configDir || defaultConfigDir();
  const base = { ...process.env, ...(opts.env || {}) };
  if (opts.configDir) base.CLAUDE_CONFIG_DIR = opts.configDir;
  if (opts.claudeBinDir) base.PATH = `${opts.claudeBinDir}${path.delimiter}${base.PATH || ''}`;
  const env = sessionEnv(base);

  const attempts = [];
  for (let attempt = 1; attempt <= repeat; attempt += 1) {
    const fx = createFixture({ parent: os.tmpdir() });
    const sessions = [];
    try {
      if (scenario.setup) scenario.setup(fx);
      for (const session of scenario.sessions) {
        if (session.before) session.before(fx);
        log(`  attempt ${attempt}/${repeat}, ${session.label}: running`);
        sessions.push(runSession({ scenario, session, fx, opts, configDir, env, previous: sessions[sessions.length - 1] }));
      }
    } finally {
      // The scenario's own teardown (stopping processes a fixture started) runs first, always, even with --keep.
      if (scenario.teardown) {
        try {
          scenario.teardown(fx);
        } catch (err) {
          log(`  teardown failed: ${err.message}`);
        }
      }
      if (!opts.keep) {
        fs.rmSync(transcriptDir(configDir, fx.dir), { recursive: true, force: true });
        fx.cleanup();
      }
    }
    attempts.push({ attempt, fixtureDir: fx.dir, pass: sessions.every((s) => s.checks.every((c) => c.pass)), sessions });
  }

  let longestStreak = 0;
  let streak = 0;
  for (const a of attempts) {
    streak = a.pass ? streak + 1 : 0;
    longestStreak = Math.max(longestStreak, streak);
  }
  const all = attempts.flatMap((a) => a.sessions.map((s) => s.usage));
  const sum = (key) => all.reduce((n, u) => n + u[key], 0);
  return {
    scenario: scenario.name,
    repeat,
    attempts,
    pass: attempts.every((a) => a.pass),
    longestStreak,
    trailingStreak: streak,
    totalUsage: {
      sessions: all.length,
      inputTokens: sum('inputTokens'),
      outputTokens: sum('outputTokens'),
      cacheReadTokens: sum('cacheReadTokens'),
      cacheWriteTokens: sum('cacheWriteTokens'),
      costUsd: sum('costUsd'),
    },
  };
}

const money = (n) => `$${n.toFixed(4)}`;

/** A plain-text report: one line per assertion, usage per session and in total, and the pass streaks. */
function formatReport(report) {
  const out = [`Scenario ${report.scenario}`];
  for (const a of report.attempts) {
    out.push(`attempt ${a.attempt}/${report.repeat}: ${a.pass ? 'PASS' : 'FAIL'}`);
    for (const s of a.sessions) {
      out.push(`  ${s.label}`);
      for (const c of s.checks) out.push(`    ${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.pass && !c.note ? '' : `: ${c.detail}`}`);
      const u = s.usage;
      out.push(`  ${s.label} usage: model ${u.model}, ${u.turns} turn${u.turns === 1 ? '' : 's'}, ${u.inputTokens} in / ${u.outputTokens} out, cache ${u.cacheReadTokens} read / ${u.cacheWriteTokens} written, ${money(u.costUsd)}`);
    }
  }
  const t = report.totalUsage;
  out.push(`Total model usage: ${t.sessions} sessions, ${t.inputTokens} in / ${t.outputTokens} out, cache ${t.cacheReadTokens} read / ${t.cacheWriteTokens} written, ${money(t.costUsd)} (list-price estimate from Claude Code)`);
  out.push(`Result: ${report.pass ? 'PASS' : 'FAIL'}; ${report.attempts.filter((a) => a.pass).length}/${report.repeat} attempts passed; consecutive passes at the end: ${report.trailingStreak}; longest run of passes: ${report.longestStreak}`);
  return out.join('\n');
}

module.exports = { runScenario, formatReport, plantUserMarker, parseStream, sessionEnv, defaultConfigDir, transcriptDir, PLUGIN_DATA_NAME, PLUGIN_DIR };
