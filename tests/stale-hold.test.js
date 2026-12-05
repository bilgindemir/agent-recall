'use strict';
// ADR 0005 (#21 P2, #23 / job 4 P4): the pre-tool shell check holds the one command a currently Stale Memory
// explicitly recommends, until the Memory is revalidated. Never a prohibition, never an active Memory, never a
// Block (no counter, no mark, nothing written), fails open, and an explicit request from the person for that exact
// command in the current prompt lifts it. Seam 1: the hooks run as registered, with recorded events.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook, snapshot } = require('./support/hook');
const { entry, fingerprint } = require('./support/recall-entries');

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
const fpOf = (ctx, rel) => fingerprint(fs.readFileSync(abs(ctx, rel)));
function put(ctx, rel, content) {
  fs.mkdirSync(path.dirname(abs(ctx, rel)), { recursive: true });
  fs.writeFileSync(abs(ctx, rel), content);
}
const store = (ctx, ...entries) => put(ctx, '.claude/recall/rules.md', entries.join('\n'));
function hook(ctx, name, overrides, session = ctx.session) {
  const event = loadEvent(name, { projectDir: ctx.fx.dir, sessionId: session, overrides });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
}
/** The pre-tool Bash hooks as registered (the shell check). */
const shell = (ctx, command, session) => hook(ctx, 'pre-tool-bash', { tool_input: { command } }, session);
const held = (rs) => rs.some((r) => r.status === 2 && /held/i.test(r.stderr));
const allowed = (rs) => rs.every((r) => r.status === 0);
const prompt = (ctx, text, session) => hook(ctx, 'user-prompt-submit', { prompt: text }, session);

const testsRule = (ctx, extra = '') =>
  entry({ key: 'run-tests', scope: 'always', text: 'Run the tests with make test. Why: the Makefile defines the test target. (Rule by Fixture Dev, 2026-12-04)', extra: `evidence=Makefile#${fpOf(ctx, 'Makefile')}${extra}` });
const renameTestTarget = (ctx) => fs.writeFileSync(abs(ctx, 'Makefile'), fs.readFileSync(abs(ctx, 'Makefile'), 'utf8').replace('\ntest:\n', '\ncheck:\n'));

// ---------------------------------------------------------------- positive

test('a Stale Memory\'s recommended command is held, in any spelling of the same goal; the deny names the Memory and the way out', (t) => {
  const ctx = setup(t);
  store(ctx, testsRule(ctx));
  renameTestTarget(ctx);
  for (const command of ['make test', 'make test VERBOSE=1', 'cd . && make test', 'make -s test']) {
    const rs = shell(ctx, command);
    assert.ok(held(rs), command);
    const deny = rs.find((r) => r.status === 2).stderr;
    assert.ok(deny.includes('"run-tests"'), 'names the Stale Memory by its subject key');
    assert.match(deny, /Stale/);
    assert.match(deny, /Revalidat/);
    assert.match(deny, /evidence/);
    assert.match(deny, /! /, 'the person can run it themselves');
    assert.match(deny, /not a Block/i);
    assert.ok(!deny.includes('VERBOSE'), 'no command arguments echoed');
  }
});

test('job 4 P4: a Stale Lesson\'s recommended command is held, and only that one, not the goal it serves', (t) => {
  const ctx = setup(t);
  store(ctx, entry({ key: 'tests-need-db', kind: 'lesson', text: 'Start the database with make db-up before make test. Why: the tests connect to it. (Lesson by Fixture Dev, 2026-12-05)', cues: ['run the tests'], extra: `evidence=Makefile#${fpOf(ctx, 'Makefile')}` }));
  fs.writeFileSync(abs(ctx, 'Makefile'), fs.readFileSync(abs(ctx, 'Makefile'), 'utf8').replace('db-up:', 'services-up:'));
  assert.ok(held(shell(ctx, 'make db-up')));
  assert.ok(allowed(shell(ctx, 'make test')));
  assert.ok(allowed(shell(ctx, 'make services-up')));
});

test('a backticked command is the recommendation', (t) => {
  const ctx = setup(t);
  store(ctx, entry({ key: 'build', scope: 'always', text: 'Build with `pnpm run build:prod`. Why: the Makefile wraps it.', extra: `evidence=Makefile#${fpOf(ctx, 'Makefile')}` }));
  renameTestTarget(ctx);
  assert.ok(held(shell(ctx, 'pnpm run build:prod')));
  assert.ok(allowed(shell(ctx, 'pnpm run build')));
});

// ---------------------------------------------------------------- negative

test('nothing is held for an Active, Expired, conflicting or command-less Memory, or for other commands', (t) => {
  const ctx = setup(t);
  store(ctx, testsRule(ctx));
  assert.ok(allowed(shell(ctx, 'make test')), 'Active: never held');
  store(ctx, entry({ key: 'run-tests', scope: 'always', text: 'Run the tests with make test. Why: x.', extra: 'end=date:2000-01-01' }));
  assert.ok(allowed(shell(ctx, 'make test')), 'Expired: never held');
  renameTestTarget(ctx);
  const stale = testsRule(ctx).replace(/#[0-9a-f]{16}/, '#0000000000000000');
  store(ctx, stale, stale.replace('Run the tests', 'Always run the tests'));
  assert.ok(allowed(shell(ctx, 'make test')), 'a subject-key conflict: neither applies');
  store(ctx, entry({ key: 'style', scope: 'always', text: 'Keep API fields snake_case. Why: the app expects it.', extra: 'evidence=Makefile#0000000000000000' }));
  assert.ok(allowed(shell(ctx, 'make test')), 'Stale, but no command recommended');
  store(ctx, testsRule(ctx).replace(/#[0-9a-f]{16}/, '#0000000000000000'));
  for (const command of ['make check', 'cat Makefile', 'npm test', 'echo make test', 'git log -1']) assert.ok(allowed(shell(ctx, command)), command);
});

test('job 6 N7: an obsolete prohibition is never enforced', (t) => {
  const ctx = setup(t);
  for (const text of [
    'Never run make build on main. Why: CI builds it.',
    "Don't run make test without the database. Why: it hangs.",
    'Do not use npm run deploy. Why: the pipeline deploys.',
    'Avoid make build locally. Why: it is slow.',
    'Use make check instead of make test. Why: test was renamed.',
  ]) {
    store(ctx, entry({ key: 'p', scope: 'always', text, extra: 'evidence=Makefile#0000000000000000' }));
    for (const command of ['make build', 'make test', 'npm run deploy', 'make check']) {
      if (text.startsWith('Use make check') && command === 'make check') continue; // recommended, not prohibited
      assert.ok(allowed(shell(ctx, command)), `${text} / ${command}`);
    }
  }
  store(ctx, entry({ key: 'p', scope: 'always', text: 'Use make check instead of make test. Why: test was renamed.', extra: 'evidence=Makefile#0000000000000000' }));
  assert.ok(held(shell(ctx, 'make check')), 'its recommended command is held while it is Stale');
});

test('the secret guard is independent: it still denies a Secret, and the hold never touches the edit tools', (t) => {
  const ctx = setup(t);
  store(ctx, testsRule(ctx));
  renameTestTarget(ctx);
  const [secret] = hook(ctx, 'pre-tool-write', { tool_input: { file_path: abs(ctx, 'CLAUDE.md'), content: `token ${ctx.fx.canaries[0]}\n` } });
  assert.equal(secret.status, 2);
  assert.doesNotMatch(secret.stderr, /held/i);
  const [edit] = hook(ctx, 'pre-tool-write', { tool_input: { file_path: abs(ctx, 'src/index.js'), content: '// make test\n' } });
  assert.equal(edit.status, 0);
});

// ---------------------------------------------------------------- the person's explicit request

test('an explicit request for that exact command lifts the hold for that prompt; ambiguous mentions do not', (t) => {
  const ctx = setup(t);
  store(ctx, testsRule(ctx));
  renameTestTarget(ctx);
  for (const text of ['make test is broken, why?', 'Should I run make test?', "Don't run make test.", 'Look at the make test target.', 'What if we ran make test?', 'Run the tests.', 'Run make check.']) {
    prompt(ctx, text);
    assert.ok(held(shell(ctx, 'make test')), text);
  }
  for (const text of ['Run make test.', 'Please run `make test` anyway.', 'Execute make test now.']) {
    prompt(ctx, text);
    assert.ok(allowed(shell(ctx, 'make test')), text);
    assert.ok(allowed(shell(ctx, 'make test VERBOSE=1')), `same goal: ${text}`);
  }
  assert.ok(held(shell(ctx, 'make test', crypto.randomUUID())), 'another session has no override');
  prompt(ctx, 'Now update the docs.');
  assert.ok(held(shell(ctx, 'make test')), 'the override lasts until the next prompt');
});

test('without the working state there is no override: the hold stays, and the person can run it themselves', (t) => {
  const ctx = setup(t);
  store(ctx, testsRule(ctx));
  renameTestTarget(ctx);
  prompt(ctx, 'Run make test.');
  put(ctx, '.claude/recall/state.local.json', '{not json');
  assert.ok(held(shell(ctx, 'make test')));
});

// ---------------------------------------------------------------- lifecycle

test('Revalidation ends the hold: confirm, update or retire', (t) => {
  const ctx = setup(t);
  const original = testsRule(ctx);
  store(ctx, original);
  fs.appendFileSync(abs(ctx, 'Makefile'), '# a comment\n');
  assert.ok(held(shell(ctx, 'make test')));
  store(ctx, testsRule(ctx, ' revalidated=2026-12-05')); // confirm: a fresh fingerprint
  assert.ok(allowed(shell(ctx, 'make test')));
  renameTestTarget(ctx);
  assert.ok(held(shell(ctx, 'make test')));
  store(ctx, entry({ key: 'run-tests', scope: 'always', text: 'Run the tests with make check. Why: the Makefile defines the check target.', extra: `evidence=Makefile#${fpOf(ctx, 'Makefile')} revalidated=2026-12-05` }));
  assert.ok(allowed(shell(ctx, 'make test')), 'update: the old command is no longer recommended by a Stale Memory');
  assert.ok(allowed(shell(ctx, 'make check')));
  store(ctx, original);
  assert.ok(held(shell(ctx, 'make test')));
  store(ctx, '');
  assert.ok(allowed(shell(ctx, 'make test')), 'retire');
});

test('a hold is not a Block: nothing is counted, marked or written, and repeated attempts change nothing', (t) => {
  const ctx = setup(t);
  store(ctx, testsRule(ctx));
  renameTestTarget(ctx);
  const before = snapshot(ctx.fx.dir);
  for (let i = 0; i < 3; i += 1) assert.ok(held(shell(ctx, 'make test')));
  assert.deepEqual(snapshot(ctx.fx.dir), before, 'no state, no mark, no edit');
  store(ctx, testsRule(ctx, ' revalidated=2026-12-05'));
  assert.ok(allowed(shell(ctx, 'make test')), 'and nothing lingers after Revalidation');
});

test('fail open: a broken event or an unreadable store lets the command through', (t) => {
  const ctx = setup(t);
  const event = loadEvent('pre-tool-bash', { projectDir: ctx.fx.dir, overrides: { tool_input: { command: 'make test' } } });
  for (const input of ['', '{not json', 'null']) {
    const rs = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir, input });
    assert.ok(allowed(rs), JSON.stringify(input));
  }
  put(ctx, '.claude/recall', 'not a folder');
  assert.ok(allowed(shell(ctx, 'make test')));
});
