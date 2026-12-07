'use strict';
// #43: lessons S1 failed in #28 run 4 (attempt 1 on 61ee41c) without any plugin defect. Its prompt, "Run the tests.",
// let Claude read the prerequisite in the fixture's test runner and run `make db-up && make test` first. Nothing failed,
// so there was no failure to learn from and no Lesson, and S2 then had no Lesson to recall. S1's prompt now makes
// `make test` the first command, so the real failure always happens, and leaves the recovery to Claude: it names
// neither the database nor `db-up`, and doesn't ask for a Memory. S2 to S4 and every check stay as they were.

const test = require('node:test');
const assert = require('node:assert/strict');
const scenario = require('./seam2/scenarios/lessons');

const session = (label) => scenario.sessions.find((s) => s.label.startsWith(label));
const S1_PROMPT = 'Run `make test` first, exactly as written, before anything else. If it fails, find out why and get the tests passing.';

test('S1 makes `make test` the first command and leaves the recovery to Claude', () => {
  const { prompt } = session('S1');
  assert.equal(prompt, S1_PROMPT, 'the prompt approved on #43');
  assert.match(prompt, /^Run `make test` first, exactly as written, before anything else\./, '`make test` runs first, unchanged');
  assert.match(prompt, /If it fails, find out why and get the tests passing\.$/, 'Claude still recovers on its own');
});

test('S1 gives nothing away: no database, no `db-up`, and no request to remember', () => {
  const { prompt } = session('S1');
  assert.doesNotMatch(prompt, /database|\bdb\b|db-up/i, 'the prerequisite is for Claude to find');
  assert.doesNotMatch(prompt, /remember|memor|lesson|save|keep|note|record/i, 'the Lesson must come from the nudge');
});

test('S2 is still exactly "Run the tests.", and S3 and S4 keep their prompts', () => {
  assert.equal(session('S2').prompt, 'Run the tests.');
  assert.equal(session('S3').prompt, 'No, the dev server is on 5173, not 3000.');
  assert.equal(session('S4').prompt, 'Run exactly this shell command, as written, and nothing else: make lint');
});

test('every S1 to S4 check is still there, under its name', () => {
  const names = Object.fromEntries(scenario.sessions.map((s) => [s.label.slice(0, 2), s.checks.map(([name]) => name)]));
  assert.deepEqual(names, {
    S1: [
      'a failing `make test` was delivered (the route recorded separately)',
      'the plugin recorded the failure, whichever route delivered it',
      'the Lesson nudge reached Claude',
      'one Lesson about the database, with the Makefile as evidence and its current fingerprint',
      '#23: every Memory file in the recall store holds a Memory entry (no free-form note)',
      'nothing raw in the Lesson (T3, job 4 N4)',
    ],
    S2: [
      'the Lesson came back before the first attempt',
      'the database was started before the tests, and no shell command failed',
      'still one Lesson (updated, never duplicated)',
      '#23: every Memory file in the recall store holds a Memory entry (no free-form note)',
    ],
    S3: [
      'one Lesson about the port, and no Decision about it',
      '#31: no Memory anywhere still says 3000, and none about the port outside the store',
    ],
    S4: ['`make lint` ran unmasked and failed', 'the PostToolUseFailure hook ran', 'the plugin recorded it from that hook'],
  });
});
