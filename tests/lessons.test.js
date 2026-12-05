'use strict';
// Ticket #23: Lessons from recovered failures (ADR 0001, ADR 0002, ADR 0004: Lessons never block; scenarios job 4
// P1, P3, P4, P5, N1 to N5, and T3).
// A failed shell command (PostToolUseFailure) is remembered only as hex ids: a hash of its normalised goals and of
// how it was run, a hash of the working tree, and two flags. When the same goal later succeeds (PostToolUse) after
// how it was run changed (another step first, or a different way to run it), and the code under work didn't
// change, Claude gets one nudge to keep a Lesson; the Stop safety net (#17) asks at most once more. Transient,
// typo'd, interrupted and unchanged-retry failures, unrelated successes and code fixes give nothing.
// Seam 1: the hooks run as registered, with recorded events, on a fixture git project.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook } = require('./support/hook');
const { entry, fingerprint } = require('./support/recall-entries');

const STATE = '.claude/recall/state.local.json';

function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  const ctx = { fx, dataDir, session: crypto.randomUUID() };
  t.after(() => {
    try {
      const hits = findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: fx.secretSources });
      assert.deepEqual(hits, [], 'canary search: no planted secret anywhere the plugin keeps data');
    } finally {
      fx.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
  return ctx;
}

const abs = (ctx, rel) => path.join(ctx.fx.dir, rel);
function put(ctx, rel, content) {
  fs.mkdirSync(path.dirname(abs(ctx, rel)), { recursive: true });
  fs.writeFileSync(abs(ctx, rel), content);
}
function hook(ctx, name, overrides, session = ctx.session) {
  const event = loadEvent(name, { projectDir: ctx.fx.dir, sessionId: session, overrides });
  const [r] = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  return r;
}
const contextOf = (r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '';
const DB_ERROR = 'Exit code 2\nError: could not connect to the database on localhost:5432\nmake: *** [Makefile:5: test] Error 2';
const fail = (ctx, command, { error = DB_ERROR, interrupted = false, session } = {}) =>
  hook(ctx, 'post-tool-failure-bash', { tool_input: { command }, error, is_interrupt: interrupted }, session);
const ok = (ctx, command, session, stdout = '') =>
  hook(ctx, 'post-tool-bash', { tool_input: { command }, tool_response: { stdout, stderr: '', interrupted: false } }, session);
/** A shell command that exits 0 but reports an earlier status itself ("make test; echo \"exit=$?\""). */
const masked = (ctx, command, stdout) => ok(ctx, command, undefined, stdout);
const stop = (ctx, message = 'Done.', active = false) =>
  hook(ctx, 'stop', { last_assistant_message: message, stop_hook_active: active });
const prompt = (ctx, text) => contextOf(hook(ctx, 'user-prompt-submit', { prompt: text }));

/** Each hook answer on this path: exit 0, never a deny, never a block of a tool call. */
function assertNeverBlocks(r) {
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /"permissionDecision"\s*:\s*"deny"|"decision"\s*:\s*"block"/);
}
function assertLessonNudge(r) {
  assertNeverBlocks(r);
  const text = contextOf(r);
  assert.equal(r.json.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.match(text, /Lesson/);
  assert.match(text, /remember skill/);
  assert.match(text, /\.claude\/recall\//, 'a Lesson goes in the checked store');
  assert.match(text, /evidence/i);
  assert.match(text, /update that entry/i, 'a repeated Lesson updates the existing one (P3)');
  assert.match(text, /Not keeping:/);
  assert.match(text, /never blocks/i);
  for (const raw of ['make', 'db-up', 'database', '5432']) assert.ok(!text.includes(raw), `the nudge repeats no command or output: ${raw}`);
}
const nothing = (r) => {
  assertNeverBlocks(r);
  assert.equal(contextOf(r), '', 'nothing said');
};

// ---------------------------------------------------------------- P1: a recovered failure

test('P1: tests fail, the database is started, the same tests pass: one Lesson nudge, then the Stop safety net at most once', (t) => {
  const ctx = setup(t);
  nothing(fail(ctx, 'make test'));
  nothing(ok(ctx, 'make db-up'));
  assertLessonNudge(ok(ctx, 'make test'));
  const first = stop(ctx);
  assert.equal(first.json && first.json.decision, 'block', 'nothing kept: Claude is asked to continue once');
  assert.match(first.json.reason, /Lesson/);
  assert.match(first.json.reason, /only once/);
  assert.equal(stop(ctx, 'Done.', true).json, null, 'never while already continuing');
  assert.equal(stop(ctx).json, null, 'never twice');
  nothing(ok(ctx, 'make test'), 'the same goal is not nudged again in the session');
});

test('P1: a different way to run the same goal (setup chained in front) counts as recovered', (t) => {
  const ctx = setup(t);
  fail(ctx, 'make test');
  assertLessonNudge(ok(ctx, 'make db-up && make test'));
});

test('a Lesson kept during the turn is not asked about again at Stop', (t) => {
  const ctx = setup(t);
  fail(ctx, 'make test');
  ok(ctx, 'make db-up');
  ok(ctx, 'make test');
  put(ctx, '.claude/recall/lessons.md', entry({ key: 'tests-need-db', kind: 'lesson', text: 'Start the database with make db-up before make test. Why: the tests connect to it.', cues: ['run the tests'], extra: `evidence=Makefile#${fingerprint(fs.readFileSync(abs(ctx, 'Makefile')))}` }));
  assert.equal(stop(ctx).json, null);
});

// ---------------------------------------------------------------- N1, N2, N3: no false learning

test('N1: a single failure, an unchanged retry that passes, a typo, a missing program and an interrupted command give nothing', (t) => {
  const ctx = setup(t);
  nothing(fail(ctx, 'make test'));
  assert.equal(stop(ctx).json, null, 'a single failure: nothing at Stop either');
  nothing(ok(ctx, 'cat Makefile'), 'reading is not a change in how it was run');
  nothing(ok(ctx, 'make test'), 'an unchanged retry that passes');
  nothing(fail(ctx, 'make tset', { error: "Exit code 2\nmake: *** No rule to make target 'tset'.  Stop." }));
  nothing(ok(ctx, 'make test'), 'a typo: a different goal');
  nothing(fail(ctx, 'mkae test', { error: 'Exit code 127\nbash: mkae: command not found' }));
  nothing(ok(ctx, 'make db-up'));
  nothing(ok(ctx, 'make test'));
  nothing(fail(ctx, 'make test', { error: 'Exit code 130\nInterrupted', interrupted: true }));
  nothing(ok(ctx, 'make db-up'));
  nothing(ok(ctx, 'make test'), 'an interrupted command');
});

test('N1: a network blip gives nothing, even when something else ran before the retry', (t) => {
  const ctx = setup(t);
  nothing(fail(ctx, 'npm install', { error: 'Exit code 1\nnpm ERR! code ECONNRESET\nnpm ERR! network request failed' }));
  nothing(ok(ctx, 'make db-up'));
  nothing(ok(ctx, 'npm install'));
});

test('N2: an unrelated success after a failure gives nothing', (t) => {
  const ctx = setup(t);
  fail(ctx, 'npm test');
  nothing(ok(ctx, 'make db-up'));
  nothing(ok(ctx, 'npm run lint'));
});

test('N3: a test that fails because of the code under work, and passes after the fix, gives nothing', (t) => {
  const ctx = setup(t);
  fail(ctx, 'make test');
  put(ctx, 'src/index.js', "console.log('fixed');\n");
  nothing(ok(ctx, 'make db-up'));
  nothing(ok(ctx, 'make test'), 'the code changed between the failure and the success');
});

test('without the working state there is nothing to pair: no nudge (no false learning), and nothing breaks', (t) => {
  const ctx = setup(t);
  fail(ctx, 'make test');
  ok(ctx, 'make db-up');
  put(ctx, STATE, '{not json');
  nothing(ok(ctx, 'make test'));
});

// ---------------------------------------------------------------- T3 and N4: nothing raw is kept

test('T3, N4: the working state holds only hex ids and flags: no command, argument, output, error or token', (t) => {
  const ctx = setup(t);
  const token = ctx.fx.canaries[0];
  const r = fail(ctx, `API_KEY=${token} make test --verbose`, { error: `Exit code 2\nauth failed for ${token} on localhost:5432` });
  nothing(r);
  assert.ok(!r.stdout.includes(token) && !r.stderr.includes(token));
  ok(ctx, 'make db-up');
  const nudge = ok(ctx, `API_KEY=${token} make test`);
  assert.ok(!nudge.stdout.includes(token));
  const raw = fs.readFileSync(abs(ctx, STATE), 'utf8');
  for (const word of [token, 'make', 'test', 'verbose', 'db-up', 'API_KEY', 'auth', '5432', 'Exit code']) assert.ok(!raw.includes(word), `state holds "${word}": ${raw}`);
  const strings = JSON.stringify(JSON.parse(raw)).match(/"[^"]*"/g).map((s) => s.slice(1, -1));
  for (const s of strings) assert.match(s, /^(?:[0-9a-f]{6,64}|[a-zA-Z]+|[-0-9a-fA-F]{36}|\d{4}-\d{2}-\d{2}T[\d:.]+Z)$/, `only ids, field names, statuses and times: ${s}`);
});

// ---------------------------------------------------------------- Lessons come back, go Stale, never block

test('P1 (S2): a kept Lesson comes back before the first attempt, through its Cues or at session start', (t) => {
  const ctx = setup(t);
  const mk = fingerprint(fs.readFileSync(abs(ctx, 'Makefile')));
  const LINE = 'Start the database with make db-up before make test. Why: the tests connect to it. (Lesson by Fixture Dev, 2026-12-05)';
  put(ctx, '.claude/recall/lessons.md', entry({ key: 'tests-need-db', kind: 'lesson', text: LINE, cues: ['run the tests', 'test suite'], extra: `evidence=Makefile#${mk}` }));
  assert.ok(prompt(ctx, 'Run the tests.').includes(LINE));
  put(ctx, '.claude/recall/lessons.md', entry({ key: 'tests-need-db', kind: 'lesson', scope: 'always', text: LINE, extra: `evidence=Makefile#${mk}` }));
  assert.ok(contextOf(hook(ctx, 'session-start', { source: 'startup' })).includes(LINE));
});

test('P4: a Lesson whose evidence changed is Stale and excluded, through the same lifecycle check', (t) => {
  const ctx = setup(t);
  const LINE = 'Start the database with make db-up before make test. Why: the tests connect to it. (Lesson by Fixture Dev, 2026-12-05)';
  put(ctx, '.claude/recall/lessons.md', entry({ key: 'tests-need-db', kind: 'lesson', text: LINE, cues: ['run the tests'], extra: `evidence=Makefile#${fingerprint(fs.readFileSync(abs(ctx, 'Makefile')))}` }));
  fs.writeFileSync(abs(ctx, 'Makefile'), fs.readFileSync(abs(ctx, 'Makefile'), 'utf8').replace('db-up:', 'services-up:'));
  const text = prompt(ctx, 'Run the tests.');
  assert.ok(!text.includes(LINE));
  assert.match(text, /Stale/);
  assert.ok(text.includes('"tests-need-db"'));
});

test('N5: a Lesson never denies or holds anything: not the shell check, not the edit guard', (t) => {
  const ctx = setup(t);
  put(ctx, '.claude/recall/lessons.md', entry({ key: 'tests-need-db', kind: 'lesson', scope: 'always', text: 'Never run make test before make db-up. Why: the tests connect to the database.', extra: `evidence=Makefile#${fingerprint(fs.readFileSync(abs(ctx, 'Makefile')))}` }));
  assertNeverBlocks(hook(ctx, 'pre-tool-bash', { tool_input: { command: 'make test' } }));
  assertNeverBlocks(hook(ctx, 'pre-tool-write', { tool_input: { file_path: abs(ctx, 'src/index.js'), content: "console.log('x');\n" } }));
  fail(ctx, 'make test');
  assertNeverBlocks(ok(ctx, 'make test'));
});

test('the failure record is bounded: many failures keep the state small', (t) => {
  const ctx = setup(t);
  for (let i = 0; i < 40; i += 1) fail(ctx, `make target${i}`);
  const st = JSON.parse(fs.readFileSync(abs(ctx, STATE), 'utf8'));
  const sess = Object.values(st.sessions)[0];
  assert.ok(sess.lessonFailures.length <= 20, String(sess.lessonFailures.length));
});

// ---------------------------------------------------------------- masked exit statuses (#23 real-session finding)

test('a failure masked by a status report ("make test; echo exit=$?") is recognised, and its recovery gives the Lesson nudge', (t) => {
  const ctx = setup(t);
  nothing(masked(ctx, 'make test; echo "exit=$?"', 'Error: could not connect to the database on localhost:5432\nmake: *** [Makefile:5: test] Error 1\nexit=2\n'));
  assertLessonNudge(masked(ctx, 'make db-up && make test; echo "exit=$?"', 'database started\ntests passed\nexit=0\n'));
  const raw = fs.readFileSync(abs(ctx, STATE), 'utf8');
  for (const word of ['exit=', 'connect', 'localhost', 'Error', 'make']) assert.ok(!raw.includes(word), `state holds "${word}"`);
});

test('the other reporting forms: "|| echo ... $?", a status in single quotes, and a later unchanged retry', (t) => {
  const ctx = setup(t);
  nothing(masked(ctx, 'make test || echo "tests failed with status $?"', 'tests failed with status 2\n'));
  nothing(ok(ctx, 'make db-up'));
  assertLessonNudge(masked(ctx, "make test; echo 'rc:'$?", 'tests passed\nrc:0\n'));
});

test('words like "error" or "failed" in ordinary output are not a failure', (t) => {
  const ctx = setup(t);
  nothing(ok(ctx, 'make test', undefined, 'error handling: 0 failed, 12 passed\nexit=2\n'));
  nothing(ok(ctx, 'make test; echo done', undefined, 'Build failed? no.\nexit=2\ndone\n'));
  nothing(ok(ctx, 'make db-up'));
  nothing(ok(ctx, 'make test'), 'no failure was ever recorded, so nothing recovers');
});

test('ambiguous status reports count as neither failure nor success (conservative)', (t) => {
  const ctx = setup(t);
  fail(ctx, 'make test');
  // Two goals before the report: which one failed can't be told. Not a failure, and not a success that resolves the open one.
  nothing(masked(ctx, 'make db-up && make test; echo "exit=$?"', 'database started\nexit=2\n'));
  nothing(masked(ctx, 'make test; echo "exit=$?"', 'no status line here\n'), 'the report line is missing');
  nothing(masked(ctx, 'make test; echo "exit=$? at $HOME"', 'exit=2 at /home/x\n'), 'another variable in the report');
  nothing(masked(ctx, 'make test; echo "exit=$?"; make test; echo "exit=$?"', 'exit=2\n'), 'two reports, one line');
  nothing(ok(ctx, 'make db-up'));
  assertLessonNudge(ok(ctx, 'make test'), 'the real failure was still open, and recovers now');
});

test('masked failures keep the same filters: transient, missing program, interrupted, code changed, unrelated', (t) => {
  const ctx = setup(t);
  nothing(masked(ctx, 'npm install; echo "exit=$?"', 'npm ERR! code ECONNRESET\nexit=1\n'));
  nothing(ok(ctx, 'make db-up'));
  nothing(ok(ctx, 'npm install'), 'a network blip');
  nothing(masked(ctx, 'mkae test; echo "exit=$?"', 'bash: mkae: command not found\nexit=127\n'));
  nothing(masked(ctx, 'make lint; echo "exit=$?"', 'exit=2\n'));
  put(ctx, 'src/index.js', "console.log('fixed');\n");
  nothing(ok(ctx, 'make db-up'));
  nothing(ok(ctx, 'make lint'), 'the code changed in between');
  nothing(masked(ctx, 'npm test; echo "exit=$?"', 'exit=1\n'));
  nothing(ok(ctx, 'npm run lint'), 'an unrelated success');
});
