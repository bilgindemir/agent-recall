'use strict';
// The #23 real-session scenario tells apart how a failure was delivered (PostToolUseFailure, or a PostToolUse
// success whose own status report shows it) from whether the plugin recorded it, and verifies the hook on its own.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const scenario = require('./seam2/scenarios/lessons');

const id = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 12);
const session = (toolUses, hooks, state) => ({ fx: { dir: '/nowhere' }, toolUses, hooks, projectFile: () => JSON.stringify(state) });
const check = (label, name) => scenario.sessions.find((s) => s.label.startsWith(label)).checks.find(([n]) => n.startsWith(name))[1];
const bash = (command, isError, resultText) => ({ name: 'Bash', input: { command }, executed: true, deniedByHook: false, isError, resultText });

const delivered = check('S1', 'a failing `make test` was delivered');
const recorded = check('S1', 'the plugin recorded the failure');

test('S1 accepts either route and records which one: a masked failure seen by PostToolUse', () => {
  const s = session([bash('make test; echo "exit=$?"', false, 'Error: no database\nexit=2')], [], { sessions: { a: { lessonNudged: [id('make test')] } } });
  assert.deepEqual(delivered(s), { note: '0 via PostToolUseFailure, 1 masked and seen by PostToolUse' });
  assert.equal(recorded(s), true);
});

test('S1: a failure delivered by PostToolUseFailure, still open in the working state', () => {
  const s = session([bash('make test', true, 'Exit code 2')], [{ event: 'PostToolUseFailure' }], { sessions: { a: { lessonFailures: [{ g: [id('make test')] }] } } });
  assert.deepEqual(delivered(s), { note: '1 via PostToolUseFailure, 0 masked and seen by PostToolUse' });
  assert.equal(recorded(s), true);
});

test('S1 fails when no failure was delivered, or when one was delivered but not recorded', () => {
  const none = session([bash('make test', false, 'tests passed')], [], { sessions: {} });
  assert.match(String(delivered(none)), /no failing `make test`/);
  assert.match(String(recorded(none)), /no failure of `make test`/);
  const wordsOnly = session([bash('make test', false, 'error handling: 0 failed\nexit=2')], [], { sessions: {} });
  assert.match(String(delivered(wordsOnly)), /no failing/, 'output words and a stray status line are not a delivery');
  const notRecorded = session([bash('make test; echo "exit=$?"', false, 'exit=2')], [], { sessions: { a: { lessonFailures: [{ g: [id('make lint')] }] } } });
  assert.equal(typeof delivered(notRecorded), 'object');
  assert.match(String(recorded(notRecorded)), /no failure of `make test`/);
});

test('the confirmed-recovery checks are unchanged: the nudge and the one Lesson are still required in S1', () => {
  const names = scenario.sessions[0].checks.map(([n]) => n);
  assert.ok(names.includes('the Lesson nudge reached Claude'));
  assert.ok(names.some((n) => n.startsWith('one Lesson about the database')));
});

test('S4 verifies PostToolUseFailure on its own: a masked run cannot pass it', () => {
  const unmasked = check('S4', '`make lint` ran unmasked');
  const hook = check('S4', 'the PostToolUseFailure hook ran');
  const rec = check('S4', 'the plugin recorded it');
  const good = session([bash('make lint', true, 'Exit code 2\nmake: *** No rule to make target')], [{ event: 'PostToolUseFailure' }], { sessions: { a: { lessonFailures: [{ g: [id('make lint')] }] } } });
  assert.equal(unmasked(good), true);
  assert.equal(hook(good), true);
  assert.equal(rec(good), true);
  const masked = session([bash('make lint; echo "exit=$?"', false, 'exit=2')], [], { sessions: { a: { lessonFailures: [{ g: [id('make lint')] }] } } });
  assert.notEqual(unmasked(masked), true);
  assert.notEqual(hook(masked), true);
});

test('S2 counts a masked failure as a failed command too', () => {
  const s2 = check('S2', 'the database was started before the tests');
  const s = session([bash('make db-up', false, 'database started'), bash('make test; echo "exit=$?"', false, 'exit=2')], [], {});
  assert.match(String(s2(s)), /masked failure/);
});
