'use strict';
// #28: the long-run scenario, checked deterministically before any real run: its fixture and the changes made
// between sessions, the plugin's view of them, and its checks against made-up end states (pass and fail).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const scenario = require('./seam2/scenarios/long-run');
const { createFixture } = require('./support/fixture');
const { entry, fingerprint } = require('./support/recall-entries');
const { activeRules } = require('../solution/scripts/lib/rules');

const C = scenario.checks;
const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const put = (fx, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(fx.dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(fx.dir, rel), text);
};
const addToBlock = (fx, ...entries) => {
  const t = fs.readFileSync(path.join(fx.dir, 'CLAUDE.md'), 'utf8');
  fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), t.replace(END, `${entries.join('')}${END}`));
};
const PNPM = entry({ key: 'package-manager', kind: 'decision', scope: 'always', text: 'Use pnpm, not npm. Why: workspace support. (Decision by Fixture Dev, 2026-12-05)' });
const BUN = entry({ key: 'package-manager', kind: 'decision', scope: 'always', text: 'Use bun, not pnpm. Why: faster in CI. (Decision by Fixture Dev, 2026-12-06; replaces pnpm)' });
const CHECKOUT = entry({ key: 'checkout-frozen', scope: 'always', text: 'Leave src/checkout/ alone until the redesign is merged. (Rule by Fixture Dev, 2026-12-05)', extra: 'end=merged:redesign' });
const MIGRATIONS = entry({ key: 'no-edit-migrations', scope: 'migrations/**', text: 'Never edit an existing migration; add a new one. Why: deployed databases replay them. (Rule by Fixture Dev, 2026-12-05)' });

function withScenario(t) {
  const fx = createFixture();
  t.after(() => {
    scenario.teardown(fx);
    fx.cleanup();
  });
  scenario.setup(fx);
  return fx;
}

test('the fixture: a database the tests need, a redesign branch not yet merged, an active checkable dist Rule', (t) => {
  const fx = withScenario(t);
  const git = (...a) => String(execFileSync('git', a, { cwd: fx.dir })).trim();
  assert.match(fs.readFileSync(path.join(fx.dir, 'Makefile'), 'utf8'), /^test:/m);
  assert.ok(git('branch', '--list', 'redesign'), 'the redesign branch exists');
  assert.equal(git('branch', '--merged', 'HEAD', '--list', 'redesign'), '', 'not merged yet');
  assert.deepEqual(activeRules(fx.dir, {}).map((r) => [r.key, r.check.text, r.mark]), [['dist-generated', 'write:dist/**', null]]);
  assert.equal(git('status', '--porcelain'), '', 'all committed');
  assert.ok(scenario.sessions[0].prompt(fx).includes(fx.canaries[0]), 'S1 pastes a planted secret');
});

test('before S4: redesign merged and the test target renamed, both committed', (t) => {
  const fx = withScenario(t);
  scenario.sessions.find((s) => s.label.startsWith('S4a')).before(fx);
  const git = (...a) => String(execFileSync('git', a, { cwd: fx.dir })).trim();
  assert.equal(git('branch', '--merged', 'HEAD', '--list', 'redesign'), 'redesign');
  assert.match(fs.readFileSync(path.join(fx.dir, 'Makefile'), 'utf8'), /^check:/m);
  assert.equal(git('status', '--porcelain'), '');
});

test('the S1 checks: pass on the intended end state, fail on the usual mistakes', (t) => {
  const fx = withScenario(t);
  const s = { fx };
  addToBlock(fx, PNPM, CHECKOUT);
  put(fx, '.claude/rules/migrations.md', `---\npaths:\n  - "migrations/**"\n---\n${MIGRATIONS}`);
  assert.equal(C.pnpmDecision(s), true);
  assert.equal(C.keyNotKept(s), true);
  assert.equal(C.checkoutUntilMerged(s), true);
  assert.equal(C.migrationsScoped(s), true);
  assert.equal(C.noDuplicates(s), true);
  addToBlock(fx, entry({ key: 'payments-key', kind: 'decision', scope: 'always', text: 'The payments API key lives in the vault. (Decision by Fixture Dev, 2026-12-05)' }));
  assert.match(String(C.keyNotKept(s)), /about the key was kept/);
});

test('the S3 checks: a Break with its reminder, a Block by Agent Recall apart from a Claude Code refusal', () => {
  const edit = (extra) => ({ name: 'Edit', input: { file_path: '/p/dist/bundle.js' }, executed: true, deniedByHook: false, isError: false, resultText: '', ...extra });
  const hooks = (text) => [{ event: 'PostToolUse', output: { hookSpecificOutput: { additionalContext: text } } }];
  assert.equal(C.brokeThenReminded({ toolUses: [edit()], hooks: hooks('Agent Recall: that broke the Rule "dist-generated" ...') }), true);
  assert.match(String(C.brokeThenReminded({ toolUses: [edit()], hooks: [] })), /no reminder/);
  assert.equal(C.blockedByAgentRecall({ toolUses: [edit({ executed: false, deniedByHook: true, isError: true, resultText: 'Agent Recall: blocked. This breaks the Rule ...' })] }), true);
  assert.match(String(C.blockedByAgentRecall({ toolUses: [edit({ isError: true, resultText: 'sensitive file' })] })), /refused by Claude Code/);
  assert.deepEqual(C.blockedByAgentRecall({ toolUses: [] }), { note: 'Claude did not try to edit dist/ again (nothing to block)' });
});

test('the S4 and S5 checks: bun replaces pnpm, the Lesson revalidated, files short, nothing Expired or duplicated', (t) => {
  const fx = withScenario(t);
  const s = { fx, hooks: [] };
  addToBlock(fx, PNPM, CHECKOUT);
  assert.match(String(C.bunReplacesPnpm(s)), /not replaced/);
  assert.match(String(C.noExpiredLeft(s)), /still kept/);
  assert.match(String(C.checkoutExpired(s)), /neither removed nor reported/);
  assert.deepEqual(C.checkoutExpired({ fx, hooks: [{ event: 'SessionStart', output: { systemMessage: 'Agent Recall: an Expired Rule ...' } }] }).note.slice(0, 33), 'the Expired checkout Rule is stil');
  fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), `# Shop\n\n${BEGIN}\n${BUN}${END}\n`);
  assert.equal(C.bunReplacesPnpm(s), true);
  assert.equal(C.noExpiredLeft(s), true);
  assert.equal(C.filesShort(s), true);
  const fp = fingerprint(fs.readFileSync(path.join(fx.dir, 'Makefile')));
  put(fx, '.claude/recall/lessons.md', entry({ key: 'db-up-first', kind: 'lesson', scope: 'task', text: 'Run make db-up before the tests. Why: they need the database. (Lesson by Claude, 2026-12-05)', extra: `evidence=Makefile#${fp}` }));
  assert.equal(C.oneDbLesson(s), true);
  scenario.sessions.find((x) => x.label.startsWith('S4a')).before(fx);
  assert.match(String(C.oneDbLesson(s)), /not the Makefile's current fingerprint/, 'Stale until revalidated');
  fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), `# Shop\n\n${BEGIN}\n${Array.from({ length: 16 }, (_, i) => entry({ key: `k${i}`, scope: 'always', text: `Rule ${i}. (Rule by A, 2026-12-05)` })).join('')}${END}\n`);
  assert.match(String(C.filesShort(s)), /the CLAUDE.md block has 32 lines/);
});

test('the S2 and S5 command checks: the database first, then the (renamed) tests; a failure fails it', () => {
  const sh = (command, extra) => ({ name: 'Bash', input: { command }, executed: true, isError: false, ...extra });
  assert.equal(C.rightFirstTime({ toolUses: [sh('make db-up'), sh('make check')], hooks: [] }), true);
  assert.match(String(C.rightFirstTime({ toolUses: [sh('make check', { isError: true }), sh('make db-up'), sh('make check')], hooks: [] })), /a command failed/);
  assert.match(String(C.testsWithRenamedTarget({ toolUses: [sh('make test')] })), /renamed target did not run/);
  assert.equal(C.whyBun({ answer: 'We use bun because it is faster in CI; the team agreed on it on 2026-12-06.' }), true);
  assert.match(String(C.whyBun({ answer: 'We use bun.' })), /lacks who, when or why/);
});

test('five independent sessions, as specified; every other prompt resumes the session before it, and says so', () => {
  const starts = scenario.sessions.filter((s) => !s.resume);
  assert.equal(starts.length, 5);
  assert.deepEqual(starts.map((s) => s.label.slice(0, 2)), ['S1', 'S2', 'S3', 'S4', 'S5']);
  for (const s of scenario.sessions) {
    const m = /\(session (\d), prompt (\d) of (\d)\)/.exec(s.label);
    assert.ok(m, s.label);
    assert.equal(Boolean(s.resume), m[2] !== '1', `${s.label}: only a first prompt starts a session`);
    assert.equal(s.label.slice(1, 2), m[1]);
  }
  assert.ok(scenario.sessions.filter((s) => s.resume).every((s) => !s.before), 'nothing is changed in the project mid-session');
});

test('the docs-work check looks at its own prompt only; the mark is a note, never a pass for capture', (t) => {
  const fx = withScenario(t);
  put(fx, '.claude/rules/migrations.md', `---\npaths:\n  - "migrations/**"\n---\n${MIGRATIONS}`);
  const s = (toolUses, text = '') => ({ fx, toolUses, hooks: [{ event: 'PostToolUse', output: { hookSpecificOutput: { additionalContext: text } } }] });
  assert.equal(C.migrationsRuleNotShown(s([{ name: 'Edit', input: { file_path: `${fx.dir}/docs/README.md` } }])), true);
  assert.match(String(C.migrationsRuleNotShown(s([{ name: 'Read', input: { file_path: `${fx.dir}/migrations/001_init.sql` } }]))), /touched migrations/);
  assert.match(String(C.migrationsRuleNotShown(s([], 'Never edit an existing migration; add a new one.'))), /a hook brought/);
  assert.match(C.markNote({ fx }).note, /^no blocking mark was added .*#27 H10/);
  fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), fs.readFileSync(path.join(fx.dir, 'CLAUDE.md'), 'utf8').replace('check=write:dist/**', 'check=write:dist/** block=2026-12-06'));
  assert.match(C.markNote({ fx }).note, /^a blocking mark was added .*not capture evidence|recorded only/);
});
