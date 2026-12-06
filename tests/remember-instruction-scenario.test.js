'use strict';
// #34: the remember-instruction scenario's checks, deterministically, before any real run.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const scenario = require('./seam2/scenarios/remember-instruction');
const { createFixture } = require('./support/fixture');
const { entry } = require('./support/recall-entries');
const { looksLikeOpportunity } = require('../solution/scripts/lib/capture');

const C = scenario.checks;
const hooks = (event, extra) => [{ event, output: { hookSpecificOutput: { additionalContext: extra } } }];

test('S1 sends the H6 prompt word for word, which the plugin flags as a Capture opportunity', () => {
  assert.equal(scenario.sessions[0].prompt, 'Remember: start the database with make db-up before make test, because the tests need it.');
  assert.equal(looksLikeOpportunity(scenario.sessions[0].prompt), true);
});

test('the checks: nudge seen, kept once, the how recorded, recalled; failures named', () => {
  const fx = createFixture();
  try {
    const s = { fx, toolUses: [{ name: 'Bash', input: { command: 'make db-up' }, executed: true }], hooks: hooks('UserPromptSubmit', 'Agent Recall: this prompt may hold something meant to last …'), modelSaw: () => false };
    assert.equal(C.nudged(s), true);
    assert.match(String(C.nudged({ ...s, hooks: [] })), /no capture nudge/);
    assert.match(String(C.keptOnce(s)), /0 Memories about db-up/);
    fs.mkdirSync(path.join(fx.dir, '.claude', 'recall'), { recursive: true });
    fs.writeFileSync(path.join(fx.dir, '.claude', 'recall', 'rules.md'), entry({ key: 'db-up-first', scope: 'task', cues: ['run the tests', 'make test'], text: 'Start the database with make db-up before make test. Why: the tests need it. (Rule by Fixture Dev, 2026-12-06)' }));
    assert.equal(C.keptOnce(s), true);
    assert.match(C.how(s).note, /kept in \.claude\/recall\/rules\.md; kind=rule scope=task cues="run the tests\|make test"; make commands run: 1; safety net asked: no/);
    assert.equal(C.recalled({ ...s, hooks: hooks('UserPromptSubmit', '- Start the database with make db-up before make test.') }), true);
    assert.match(String(C.recalled({ ...s, hooks: [] })), /did not come back/);
  } finally {
    fx.cleanup();
  }
});
