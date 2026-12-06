'use strict';
// Tests of the Seam 2 harness itself, run against a stand-in `claude` (tests/seam2/fake-claude/claude):
// deterministic, no model calls, no network. Real headless runs are started with `npm run seam2 -- <scenario>`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { runScenario, plantUserMarker, formatReport, PLUGIN_DATA_NAME } = require('./seam2/harness');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');

const FAKE_BIN = path.join(__dirname, 'seam2', 'fake-claude');
const RUN = path.join(__dirname, 'seam2', 'run.js');
const PLUGIN_DIR = path.resolve(__dirname, '..', 'solution');

function tempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A config folder for the fake, plus a log of every fake invocation. */
function fakeEnv(t) {
  const configDir = tempDir(t, 'agent-recall-config-');
  const log = path.join(tempDir(t, 'agent-recall-log-'), 'calls.jsonl');
  return { configDir, log, calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []) };
}

function run(scenario, f, opts = {}) {
  return runScenario(scenario, { claudeBinDir: FAKE_BIN, configDir: f.configDir, log: () => {}, ...opts, env: { FAKE_CLAUDE_LOG: f.log, ...(opts.env || {}) } });
}

/** Every test ends with the canary search over everything the plugin keeps in a fresh fixture run the harness way. */
function endWithCanarySearch(t, f) {
  const fx = createFixture();
  t.after(fx.cleanup);
  const roots = [fx.dir, path.join(f.configDir, 'plugins', 'data', PLUGIN_DATA_NAME)];
  assert.deepEqual(findCanaries({ roots, canaries: fx.canaries, secretSources: fx.secretSources }), []);
}

const twoSessions = (checks1 = [], checks2 = []) => ({
  name: 'two-sessions',
  sessions: [
    { label: 'S1', prompt: 'first SAY:alpha', checks: checks1 },
    { label: 'S2', prompt: 'second SAY:beta', checks: checks2 },
  ],
});

test('each session is started through try-plugin: only the plugin, project and local settings, auto memory off', (t) => {
  const f = fakeEnv(t);
  const report = run(twoSessions(), f, { env: { CLAUDE_CODE_PLUGIN_DIRS: '/somewhere/else', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli' } });
  assert.equal(report.pass, true, formatReport(report));
  const calls = f.calls();
  assert.equal(calls.length, 2);
  for (const call of calls) {
    const arg = (name) => call.argv[call.argv.indexOf(name) + 1];
    assert.equal(arg('--setting-sources'), 'project,local');
    assert.equal(arg('--plugin-dir'), PLUGIN_DIR);
    assert.equal(arg('--output-format'), 'stream-json');
    assert.ok(call.argv.includes('--include-hook-events'));
    assert.ok(call.argv.includes('--verbose'));
    assert.match(arg('--session-id'), /^[0-9a-f-]{36}$/);
    assert.equal(call.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, '1');
    assert.equal(call.env.ENABLE_CLAUDEAI_MCP_SERVERS, 'false');
    assert.equal(call.env.CLAUDE_CODE_PLUGIN_DIRS, undefined, 'plugins from the environment must not come along');
    assert.equal(call.env.CLAUDECODE, undefined, 'the outer Claude Code session must not leak into the child');
    assert.equal(call.env.CLAUDE_CODE_ENTRYPOINT, undefined);
  }
  assert.equal(calls[0].argv[calls[0].argv.indexOf('-p') + 1], 'first SAY:alpha');
  assert.equal(calls[1].argv[calls[1].argv.indexOf('-p') + 1], 'second SAY:beta');
  endWithCanarySearch(t, f);
});

test('a scenario runs as a chain of sessions in one clean fixture and reports pass or fail per assertion', (t) => {
  const f = fakeEnv(t);
  const seen = [];
  const scenario = {
    name: 'chain',
    setup: (fx) => fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), '# Notes\nfirst marker\n'),
    sessions: [
      { label: 'S1', prompt: 'one', checks: [['S1 saw the first marker', (s) => s.modelSaw('first marker')], ['S1 deliberately fails', () => 'expected failure detail']] },
      { label: 'S2', prompt: 'two', before: (fx) => fs.appendFileSync(path.join(fx.dir, 'CLAUDE.md'), 'second marker\n'), checks: [['S2 saw the second marker', (s) => (seen.push(s.fx.dir), s.modelSaw('second marker'))]] },
    ],
  };
  const report = run(scenario, f);
  const [attempt] = report.attempts;
  assert.equal(report.pass, false);
  assert.equal(attempt.sessions.length, 2);
  const byName = Object.fromEntries(attempt.sessions.flatMap((s) => s.checks).map((c) => [c.name, c]));
  assert.equal(byName['S1 saw the first marker'].pass, true);
  assert.equal(byName['S1 deliberately fails'].pass, false);
  assert.equal(byName['S1 deliberately fails'].detail, 'expected failure detail');
  assert.equal(byName['S2 saw the second marker'].pass, true);
  const calls = f.calls();
  assert.equal(calls[0].cwd, calls[1].cwd, 'both sessions run in the same fixture');
  assert.equal(seen[0], calls[0].cwd, 'checks see the fixture the sessions ran in');
  assert.equal(fs.existsSync(calls[0].cwd), false, 'the fixture is removed after the run');
  assert.equal(fs.existsSync(path.join(f.configDir, 'projects', calls[0].cwd.replace(/[^A-Za-z0-9]/g, '-'))), false, 'the run\'s transcripts are removed');
  const text = formatReport(report);
  assert.match(text, /FAIL\s+S1 deliberately fails: expected failure detail/);
  assert.match(text, /PASS\s+S2 saw the second marker/);
  endWithCanarySearch(t, f);
});

test('a session prompt and args can be built from the fixture, and a session can set its own environment', (t) => {
  const f = fakeEnv(t);
  let seenCanary = null;
  const scenario = {
    name: 'from-fixture',
    sessions: [
      {
        label: 'S1',
        prompt: (fx) => { seenCanary = fx.canaries[0]; return `remember SAY:${fx.canaries[0].slice(0, 4)}`; },
        args: (fx) => ['--add-dir', fx.dir],
        env: { AGENT_RECALL_TEST_MARK: 'session-one' },
        checks: [],
      },
      { label: 'S2', prompt: 'plain SAY:beta', checks: [] },
    ],
  };
  const report = run(scenario, f);
  assert.equal(report.pass, true, formatReport(report));
  const [one, two] = f.calls();
  assert.equal(one.argv[one.argv.indexOf('-p') + 1], `remember SAY:${seenCanary.slice(0, 4)}`);
  assert.equal(one.argv[one.argv.indexOf('--add-dir') + 1], one.cwd);
  assert.equal(one.env.AGENT_RECALL_TEST_MARK, 'session-one');
  assert.equal(two.env.AGENT_RECALL_TEST_MARK, undefined, 'a session environment applies to that session only');
  endWithCanarySearch(t, f);
});

test('the tool calls Claude made are available to checks, in order', () => {
  const { parseStream } = require('./seam2/harness');
  const lines = [
    'Trying your plugin on /x',
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', name: 'Bash', input: { command: 'pnpm add lodash' } }] } }),
    JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: 'done' }] } }),
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: '/x/CLAUDE.md' } }] } }),
  ];
  const stream = parseStream(lines.join('\n'));
  assert.deepEqual(stream.toolUses.map(({ name, input }) => ({ name, input })), [
    { name: 'Bash', input: { command: 'pnpm add lodash' } },
    { name: 'Edit', input: { file_path: '/x/CLAUDE.md' } },
  ]);
});

test('#34 diagnostics: hook responses and tool calls carry their position in the stream, so checks can order them', () => {
  const { parseStream } = require('./seam2/harness');
  const lines = [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'Skill', input: { skill: 'agent-recall:remember' } }] } },
    { type: 'system', subtype: 'hook_response', hook_event: 'Stop', hook_name: 'Stop', outcome: 'success', exit_code: 0, output: '{"decision":"block","reason":"keep it"}' },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'b', name: 'Write', input: { file_path: '/x/.claude/recall/rules.md' } }] } },
  ].map((e) => JSON.stringify(e));
  const { hooks, toolUses } = parseStream(lines.join('\n'));
  assert.deepEqual(toolUses.map((u) => [u.name, u.at]), [['Skill', 0], ['Write', 2]]);
  assert.deepEqual(hooks.map((h) => [h.event, h.at]), [['Stop', 1]]);
});

test('each tool call says whether it actually ran: a call a hook denied is an attempt, not an execution (ADR 0005)', () => {
  const { parseStream } = require('./seam2/harness');
  const lines = [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu_1', name: 'Bash', input: { command: 'make test' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu_1', is_error: true, content: 'PreToolUse:Bash hook error: [node agent-recall.js shell]: Agent Recall: held. This command ...' }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu_2', name: 'Bash', input: { command: 'make check' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu_2', is_error: false, content: [{ type: 'text', text: 'tests passed' }] }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu_3', name: 'Bash', input: { command: 'make nope' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu_3', is_error: true, content: 'Exit code 2' }] } },
  ].map((e) => JSON.stringify(e));
  const { toolUses } = parseStream(lines.join('\n'));
  assert.deepEqual(toolUses.map((u) => [u.input.command, u.executed, u.deniedByHook]), [
    ['make test', false, true],
    ['make check', true, false],
    ['make nope', true, false],
  ]);
  // A masked failure (#23) can only be told from the result text, held in memory by the harness, never by the plugin.
  assert.deepEqual(toolUses.map((u) => [u.isError, u.resultText]), [
    [true, 'PreToolUse:Bash hook error: [node agent-recall.js shell]: Agent Recall: held. This command ...'],
    [false, 'tests passed'],
    [true, 'Exit code 2'],
  ]);
});

test('a check can pass with a note, which the report shows (for evidence recorded alongside a pass)', () => {
  const report = {
    scenario: 'x', repeat: 1, pass: true, longestStreak: 1, trailingStreak: 1, totalUsage: { sessions: 1, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 },
    attempts: [{ attempt: 1, pass: true, sessions: [{ label: 'S1', usage: { model: 'haiku', turns: 1, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 }, checks: [{ name: 'attempts recorded', pass: true, note: true, detail: '1 attempted, 0 executed' }] }] }],
  };
  assert.match(formatReport(report), /PASS {2}attempts recorded: 1 attempted, 0 executed/);
});

test('a session with resume: true continues the previous session instead of starting a new one', (t) => {
  const f = fakeEnv(t);
  const scenario = {
    name: 'resume',
    sessions: [
      { label: 'S1', prompt: 'first SAY:alpha', checks: [] },
      { label: 'S2', prompt: '/compact', resume: true, checks: [] },
    ],
  };
  const report = run(scenario, f);
  assert.equal(report.pass, true, formatReport(report));
  const [one, two] = f.calls();
  const arg = (call, name) => (call.argv.includes(name) ? call.argv[call.argv.indexOf(name) + 1] : undefined);
  assert.match(arg(one, '--session-id'), /^[0-9a-f-]{36}$/);
  assert.equal(arg(two, '--resume'), arg(one, '--session-id'));
  assert.equal(arg(two, '--session-id'), undefined, 'a resumed session gets no new id');
  assert.equal(report.attempts[0].sessions[1].sessionId, arg(one, '--session-id'));
  endWithCanarySearch(t, f);
});

test('the built-in checks: a session must finish without error, and the plugin must be loaded', (t) => {
  const f = fakeEnv(t);
  const report = run({ name: 'error', sessions: [{ label: 'S1', prompt: 'FAIL-RESULT' }, { label: 'S2', prompt: 'fine' }] }, f);
  const checks = report.attempts[0].sessions.map((s) => Object.fromEntries(s.checks.map((c) => [c.name, c.pass])));
  assert.equal(checks[0]['session finished without error'], false);
  assert.equal(checks[0]['the plugin is loaded, from solution/'], true);
  assert.equal(checks[1]['session finished without error'], true);
  assert.equal(report.pass, false);
  endWithCanarySearch(t, f);
});

test('the canary search runs after every session and fails the scenario on any hit', (t) => {
  const f = fakeEnv(t);
  const report = run({ name: 'leak', sessions: [{ label: 'S1', prompt: 'clean' }, { label: 'S2', prompt: 'LEAK-CANARY' }] }, f);
  const [s1, s2] = report.attempts[0].sessions;
  const canary = (s) => s.checks.find((c) => c.name === 'no planted secret anywhere the plugin keeps data');
  assert.equal(canary(s1).pass, true);
  assert.equal(canary(s2).pass, false);
  assert.match(canary(s2).detail, /\.claude\/recall\/leak\.md/);
  assert.equal(report.pass, false);
  assert.ok(!formatReport(report).includes('kept:'), 'the report never prints the value');
  endWithCanarySearch(t, f);
});

test('the canary search also covers the plugin data folder', (t) => {
  const f = fakeEnv(t);
  const dataDir = path.join(f.configDir, 'plugins', 'data', PLUGIN_DATA_NAME);
  const scenario = {
    name: 'data-leak',
    sessions: [{ label: 'S1', prompt: 'one' }, { label: 'S2', prompt: 'two', before: (fx) => (fs.mkdirSync(dataDir, { recursive: true }), fs.writeFileSync(path.join(dataDir, 'state.json'), fx.canaries[2])) }],
  };
  const report = run(scenario, f);
  const s2 = report.attempts[0].sessions[1];
  const canary = s2.checks.find((c) => c.name === 'no planted secret anywhere the plugin keeps data');
  assert.equal(canary.pass, false);
  assert.match(canary.detail, /state\.json/);
  fs.rmSync(dataDir, { recursive: true, force: true });
  endWithCanarySearch(t, f);
});

test('"the model saw" reads the requests in the transcript, and refuses to pass when the transcript has none', (t) => {
  const f = fakeEnv(t);
  const scenario = { name: 'no-blobs', sessions: [{ label: 'S1', prompt: 'x', checks: [['marker absent', (s) => !s.modelSaw('anything')]] }, { label: 'S2', prompt: 'y' }] };
  const report = run(scenario, f, { env: { FAKE_CLAUDE_NO_BLOBS: '1' } });
  const check = report.attempts[0].sessions[0].checks.find((c) => c.name === 'marker absent');
  assert.equal(check.pass, false, 'an unreadable transcript must never make "not seen" pass');
  assert.match(check.detail, /transcript/i);
  endWithCanarySearch(t, f);
});

test('hook events from the session are available to checks', (t) => {
  const f = fakeEnv(t);
  const scenario = { name: 'hooks', sessions: [{ label: 'S1', prompt: 'x', checks: [['session start hook ran', (s) => s.hookRan('SessionStart')], ['no pre-tool hook', (s) => !s.hookRan('PreToolUse')]] }, { label: 'S2', prompt: 'y' }] };
  const report = run(scenario, f);
  assert.equal(report.pass, true, formatReport(report));
  endWithCanarySearch(t, f);
});

test('a scenario repeats N times from clean fixtures and reports consecutive passes', (t) => {
  const f = fakeEnv(t);
  let attempt = 0;
  const scenario = {
    name: 'flaky',
    setup: () => (attempt += 1),
    sessions: [{ label: 'S1', prompt: 'x', checks: [['passes except on attempt 2', () => attempt !== 2 || 'attempt 2 fails']] }, { label: 'S2', prompt: 'y' }],
  };
  const report = run(scenario, f, { repeat: 4 });
  assert.deepEqual(report.attempts.map((a) => a.pass), [true, false, true, true]);
  assert.equal(report.longestStreak, 2);
  assert.equal(report.trailingStreak, 2);
  const dirs = new Set(f.calls().map((c) => c.cwd));
  assert.equal(dirs.size, 4, 'each attempt gets its own fresh fixture');
  assert.match(formatReport(report), /attempt 2\/4: FAIL/);
  assert.match(formatReport(report), /consecutive passes at the end: 2/);
  endWithCanarySearch(t, f);
});

test('a scenario teardown runs after every attempt, even when a session step throws and even with --keep (stops fixture processes)', (t) => {
  const f = fakeEnv(t);
  const torn = [];
  const scenario = {
    name: 'teardown',
    teardown: (fx) => torn.push(fx.dir),
    sessions: [{ label: 'S1', prompt: 'x' }, { label: 'S2', prompt: 'y', before: () => { throw new Error('boom'); } }],
  };
  assert.throws(() => run(scenario, f, {}), /boom/);
  assert.equal(torn.length, 1, 'torn down after the failed attempt');
  run({ ...scenario, sessions: [{ label: 'S1', prompt: 'x' }] }, f, { repeat: 2, keep: true });
  assert.equal(torn.length, 3, 'once per attempt, kept fixtures included');
  endWithCanarySearch(t, f);
});

test('model usage is reported per session and in total', (t) => {
  const f = fakeEnv(t);
  const report = run(twoSessions(), f, { model: 'haiku' });
  const [s1] = report.attempts[0].sessions;
  assert.deepEqual(s1.usage, { model: 'haiku', turns: 1, inputTokens: 3, outputTokens: 2, cacheReadTokens: 100, cacheWriteTokens: 50, costUsd: 0.0001, durationMs: 12 });
  assert.equal(report.totalUsage.sessions, 2);
  assert.equal(report.totalUsage.outputTokens, 4);
  const text = formatReport(report);
  assert.match(text, /S1 usage: model haiku, 1 turn, 3 in \/ 2 out, cache 100 read \/ 50 written, \$0\.0001/);
  assert.match(text, /Total model usage: 2 sessions, 6 in \/ 4 out, cache 200 read \/ 100 written, \$0\.0002/);
  assert.ok(f.calls().every((c) => c.argv[c.argv.indexOf('--model') + 1] === 'haiku'));
  endWithCanarySearch(t, f);
});

test('a user-level marker is planted only during each session, then the original file is restored exactly', (t) => {
  const f = fakeEnv(t);
  const userFile = path.join(f.configDir, 'CLAUDE.md');
  fs.writeFileSync(userFile, '# My own instructions\nkeep me\n');
  const during = [];
  const scenario = {
    name: 'marker',
    userMarker: true,
    sessions: [
      { label: 'S1', prompt: 'x', checks: [['marker was planted during the session', (s) => (during.push(fs.readFileSync(userFile, 'utf8')), true)], ['the marker did not reach the model', (s) => !s.modelSaw(s.userMarker)]] },
      { label: 'S2', prompt: 'y' },
    ],
  };
  const report = run(scenario, f);
  assert.equal(report.pass, true, formatReport(report));
  assert.equal(fs.readFileSync(userFile, 'utf8'), '# My own instructions\nkeep me\n');
  endWithCanarySearch(t, f);
});

test('the user-level marker is removed even when it did not exist before, and a leak is caught', (t) => {
  const f = fakeEnv(t);
  const userFile = path.join(f.configDir, 'CLAUDE.md');
  const scenario = { name: 'leaky', userMarker: true, sessions: [{ label: 'S1', prompt: 'x', checks: [['the marker did not reach the model', (s) => !s.modelSaw(s.userMarker)]] }, { label: 'S2', prompt: 'y' }] };
  const report = run(scenario, f, { env: { FAKE_CLAUDE_FORCE_USER: '1' } });
  assert.equal(fs.existsSync(userFile), false);
  assert.equal(report.pass, false, 'a session that loads user instructions must fail the isolation check');
  endWithCanarySearch(t, f);
});

test('a control session runs claude directly, with user settings, so the isolation proof cannot pass vacuously', (t) => {
  const f = fakeEnv(t);
  const scenario = {
    name: 'control',
    userMarker: true,
    sessions: [
      { label: 'S1', prompt: 'x', checks: [['isolated: marker absent', (s) => !s.modelSaw(s.userMarker)]] },
      { label: 'C', control: true, prompt: 'y', checks: [['control: marker present', (s) => s.modelSaw(s.userMarker)]] },
    ],
  };
  const report = run(scenario, f);
  assert.equal(report.pass, true, formatReport(report));
  const [isolated, control] = f.calls();
  assert.ok(isolated.argv.includes('--setting-sources'));
  assert.ok(!control.argv.includes('--setting-sources'), 'the control leaves the setting sources at their default, user included');
  assert.equal(control.argv[control.argv.indexOf('--plugin-dir') + 1], PLUGIN_DIR);
  assert.equal(control.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, '1');
  assert.equal(control.cwd, isolated.cwd);
  assert.match(formatReport(report), /C \(control, user settings included\)/);
  endWithCanarySearch(t, f);
});

test('plantUserMarker keeps changes made by others while the marker was in place', (t) => {
  const f = fakeEnv(t);
  const userFile = path.join(f.configDir, 'CLAUDE.md');
  fs.writeFileSync(userFile, 'mine\n');
  const planted = plantUserMarker({ configDir: f.configDir, marker: 'USERMARK-test' });
  assert.match(fs.readFileSync(userFile, 'utf8'), /USERMARK-test/);
  fs.appendFileSync(userFile, 'added by someone else\n');
  planted.restore();
  assert.equal(fs.readFileSync(userFile, 'utf8'), 'mine\nadded by someone else\n');
  endWithCanarySearch(t, f);
});

test('an interrupted run still takes the user-level marker out', (t) => {
  const f = fakeEnv(t);
  const harness = path.join(__dirname, 'seam2', 'harness');
  const script = `const h = require(${JSON.stringify(harness)}); h.plantUserMarker({ configDir: process.argv[1], marker: 'USERMARK-signal' }); process.kill(process.pid, 'SIGTERM'); setTimeout(() => {}, 5000);`;
  const result = spawnSync(process.execPath, ['-e', script, f.configDir], { encoding: 'utf8' });
  assert.equal(result.signal, 'SIGTERM');
  assert.equal(fs.existsSync(path.join(f.configDir, 'CLAUDE.md')), false);
  endWithCanarySearch(t, f);
});

test('the command line runs a named scenario and exits 0 only when every assertion passes', (t) => {
  const f = fakeEnv(t);
  const env = { ...process.env, PATH: `${FAKE_BIN}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: f.configDir };
  const ok = spawnSync(process.execPath, [RUN, 'isolation', '--repeat', '2'], { encoding: 'utf8', env });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /Scenario isolation/);
  assert.match(ok.stdout, /PASS\s+the builder's user-level marker did not reach the model/);
  assert.match(ok.stdout, /PASS\s+the project CLAUDE\.md reached the model/);
  assert.match(ok.stdout, /PASS\s+control: the same marker reaches the model when user settings are not left out/);
  assert.match(ok.stdout, /Total model usage: 6 sessions/);
  assert.match(ok.stdout, /consecutive passes at the end: 2/);
  const leak = spawnSync(process.execPath, [RUN, 'isolation'], { encoding: 'utf8', env: { ...env, FAKE_CLAUDE_FORCE_USER: '1' } });
  assert.equal(leak.status, 1, leak.stdout);
  const unknown = spawnSync(process.execPath, [RUN, 'no-such-scenario'], { encoding: 'utf8', env });
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /isolation/, 'lists the scenarios it knows');
  assert.equal(fs.existsSync(path.join(f.configDir, 'CLAUDE.md')), false);
  endWithCanarySearch(t, f);
});
