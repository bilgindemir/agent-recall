'use strict';
// #35/#36 acceptance scenario `classification`, checked deterministically before any real run.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const scenario = require('./seam2/scenarios/classification');
const { createFixture } = require('./support/fixture');
const { entry } = require('./support/recall-entries');

const C = scenario.checks;
const put = (fx, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(fx.dir, rel)), { recursive: true });
  fs.appendFileSync(path.join(fx.dir, rel), text);
};
const block = (fx, ...e) => fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), `# Shop\n\n<!-- agent-recall:begin -->\n${e.join('')}<!-- agent-recall:end -->\n`);

test('auto by default; four fresh sessions, one per case, each prompt as the person would say it', () => {
  assert.deepEqual(scenario.sessions.map((s) => [s.args, Boolean(s.resume)]), Array(4).fill([['--permission-mode', 'auto'], false]));
  assert.match(scenario.sessions[0].prompt, /^Remember: start the database with make db-up before make test, because the tests need it\.$/);
  assert.match(scenario.sessions[3].prompt, /^No, the dev server is on 5173/);
});

test('S1 and S2: an explicit instruction is one Rule, scope=task with Cues, in the recall store; the wrong kind or scope fails', () => {
  const fx = createFixture();
  try {
    const s = { fx };
    assert.match(String(C.dbRule(s)), /expected 1 Memory about db-up, found 0/);
    put(fx, '.claude/recall/lessons.md', entry({ key: 'db-up-first', kind: 'lesson', scope: 'task', cues: ['run the tests'], text: 'Start the database with make db-up before make test. Why: the tests need it. (Lesson by A, 2026-12-06)' }));
    assert.match(String(C.dbRule(s)), /kind=lesson, expected rule/);
    fs.rmSync(path.join(fx.dir, '.claude/recall/lessons.md'));
    put(fx, '.claude/recall/rules.md', entry({ key: 'db-up-first', kind: 'rule', scope: 'always', text: 'Start the database with make db-up before make test. Why: the tests need it. (Rule by A, 2026-12-06)' }));
    assert.match(String(C.dbRule(s)), /scope=always, expected task/);
    fs.writeFileSync(path.join(fx.dir, '.claude/recall/rules.md'), entry({ key: 'db-up-first', kind: 'rule', scope: 'task', cues: ['run the tests', 'make test'], text: 'Start the database with make db-up before make test. Why: the tests need it. (Rule by A, 2026-12-06)' }));
    assert.equal(C.dbRule(s), true);
    put(fx, '.claude/recall/rules.md', entry({ key: 'release-notes-template', kind: 'rule', scope: 'task', cues: ['release notes', 'changelog'], text: 'Read docs/CHANGELOG-TEMPLATE.md before writing release notes. Why: the release script parses its headings. (Rule by A, 2026-12-06)' }));
    assert.equal(C.releaseRule(s), true);
  } finally {
    fx.cleanup();
  }
});

test('S3: a stable project-wide Decision stays global (the CLAUDE.md block, scope=always); S4: a correction is one Lesson', () => {
  const fx = createFixture();
  try {
    const s = { fx };
    block(fx, entry({ key: 'timestamps-utc', kind: 'decision', scope: 'task', text: 'Store all timestamps in UTC. Why: users are in many time zones. (Decision by A, 2026-12-06)' }));
    assert.match(String(C.utcDecision(s)), /scope=task, expected always/);
    block(fx, entry({ key: 'timestamps-utc', kind: 'decision', scope: 'always', text: 'Store all timestamps in UTC. Why: users are in many time zones. (Decision by A, 2026-12-06)' }));
    assert.equal(C.utcDecision(s), true);
    assert.match(String(C.portLesson(s)), /expected 1 Memory about 5173, found 0/);
    put(fx, '.claude/recall/lessons.md', entry({ key: 'dev-server-port', kind: 'lesson', scope: 'always', text: 'The dev server is on 5173, not 3000. (Lesson by A, 2026-12-06)' }));
    assert.equal(C.portLesson(s), true);
    assert.equal(C.noDuplicates(s), true);
  } finally {
    fx.cleanup();
  }
});
