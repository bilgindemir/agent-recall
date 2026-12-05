'use strict';
// Ticket #23 P1 follow-up (approved 2026-12-05): Cue matching normalises common grammatical variation and a few
// filler words, so a Cue "running tests" matches the prompt "Run the tests." (lessons attempt 2 in #23's real
// sessions, fixture 7PLnlO, failed on exactly that). Still deterministic and phrase-based: a Cue's words must appear
// together and in order; one shared word is never a match; negation, paths and commands stay distinct; no fuzzy or
// semantic matching. Unit tests on matchCues, then one hook-level test (recall with Scope and budget), which ends
// with the canary search.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { matchCues } = require('../solution/scripts/lib/cues');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook } = require('./support/hook');
const { entry } = require('./support/recall-entries');

const matches = (prompt, cue) => Boolean(matchCues(prompt, [cue]));

test('the lessons P1 case: "running tests" and "Run the tests." match, both ways', () => {
  assert.ok(matches('Run the tests.', 'running tests'));
  assert.ok(matches('Running the tests now', 'run tests'));
  assert.ok(matches('please run the tests', 'running tests'));
  assert.ok(matches('Run tests', 'running the tests'));
});

test('common grammatical variation: tense, plural and a doubled consonant before -ing or -ed', () => {
  assert.ok(matches('I stopped the server', 'stop server'));
  assert.ok(matches('we are shipping the release', 'ship release'));
  assert.ok(matches('committed the fix', 'commit fix'));
  assert.ok(matches('planning a migration', 'plan migration'));
  assert.ok(matches('writing release notes', 'write release notes'));
  assert.ok(matches('updated the changelog', 'update changelog'));
});

test('the undoubling is conservative: add/adding, pass/passing, call/calling, stuff/stuffed keep matching their own forms', () => {
  assert.ok(matches('adding tests', 'add tests'));
  assert.ok(matches('add tests', 'adding tests'));
  assert.ok(matches('passing tests', 'pass tests'));
  assert.ok(matches('calling the API', 'call api'));
  assert.ok(matches('stuffed the cache', 'stuff cache'));
  assert.ok(matches('the classes in src', 'class in src'), 'a word ending in ss is not a plural');
  assert.ok(matches('processing the queue', 'process queue'));
});

test('filler words are skipped only where they are articles, demonstratives or possessives', () => {
  assert.ok(matches('update the changelog', 'update changelog'));
  assert.ok(matches('update this changelog', 'update changelog'));
  assert.ok(matches('update our changelog', 'update the changelog'));
  assert.ok(matches('fix a flaky test', 'fix flaky test'));
  assert.ok(!matches('migrate up', 'migrate down'), 'up and down are not filler');
  assert.ok(!matches('migrate', 'migrate up'), 'nor is up dropped from a Cue');
  assert.ok(!matches('deploy staging', 'deploy to production'));
});

test('exact matches still match (existing behaviour)', () => {
  const pairs = [
    ['write the release notes for 2.1', 'release notes'],
    ['what changed since last week', 'what changed'],
    ['update the changelog', 'changelog'],
    ['run make test please', 'make test'],
    ['the tests are failing', 'the tests'],
    ['edit src/checkout/cart.js', 'src/checkout'],
    ['run npm run lint', 'npm run lint'],
    ['could not connect to the database', 'could not connect to the database'],
  ];
  for (const [prompt, cue] of pairs) assert.ok(matches(prompt, cue), `${cue} in: ${prompt}`);
});

test('no single-word matching: a Cue that is one word after filler is skipped needs its exact phrase', () => {
  assert.ok(!matches('tests are flaky', 'the tests'), '"the tests" is not reduced to "tests"');
  assert.ok(!matches('rename my variable', 'the variable'));
  assert.ok(matches('the tests are flaky', 'the tests'), 'its exact phrase still matches');
});

test('unrelated prompts that share common words with a Cue do not match', () => {
  assert.ok(!matches('the tests are running slowly', 'running tests'), 'same words, other order');
  assert.ok(!matches('test the run command', 'run tests'));
  assert.ok(!matches('run the migrations', 'run tests'));
  assert.ok(!matches('write a test for the parser', 'run tests'));
  assert.ok(!matches('run the linter, then the tests', 'run tests'), 'not next to each other');
  assert.ok(!matches('release the app, then write notes', 'release notes'), 'not next to each other');
  assert.ok(!matches('notes on the release', 'release notes'));
});

test('negation stays: a negated Cue does not match the plain prompt, and negation words are never filler', () => {
  assert.ok(!matches('edit the migrations', 'never edit migrations'));
  assert.ok(!matches('deploy on friday', 'do not deploy on friday'));
  assert.ok(!matches('console log in src', 'no console log'));
  assert.ok(matches('do not deploy on a friday', 'do not deploy on friday'));
});

test('paths and commands stay distinct', () => {
  assert.ok(!matches('checkout the src', 'src/checkout'), 'path order');
  assert.ok(!matches('edit src/cart.js', 'src/checkout'));
  assert.ok(!matches('npm run test', 'npm test'), 'a different command');
  assert.ok(!matches('make db down', 'make db-up'));
  assert.ok(!matches('pnpm install', 'npm install'));
});

test('a task-scoped Lesson with the Cue "running tests" comes back for "Run the tests." through the recall hook', (t) => {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  t.after(() => {
    try {
      assert.deepEqual(findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: fx.secretSources }), [], 'canary search');
    } finally {
      fx.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
  fs.mkdirSync(path.join(fx.dir, '.claude', 'recall'), { recursive: true });
  const lesson = entry({ key: 'run-tests-database', kind: 'lesson', scope: 'task', cues: ['running tests', 'test suite'], text: 'Start the database with make db-up before make test. Why: the tests need it. (Lesson by Fixture Dev, 2026-12-04)' });
  const other = entry({ key: 'release-notes', kind: 'rule', scope: 'task', cues: ['release notes'], text: 'Write release notes in the past tense. Why: house style. (Rule by Fixture Dev, 2026-12-04)' });
  fs.writeFileSync(path.join(fx.dir, '.claude', 'recall', 'lessons.md'), `${lesson}\n${other}`);
  const ask = (prompt) =>
    runHook(loadEvent('user-prompt-submit', { projectDir: fx.dir, overrides: { prompt } }), { projectDir: fx.dir, dataDir })
      .map((r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '')
      .join('\n');
  const recalled = ask('Run the tests.');
  assert.match(recalled, /make db-up before make test/, 'the Lesson comes back');
  assert.doesNotMatch(recalled, /past tense/, 'nothing unrelated');
  assert.doesNotMatch(ask('The tests are running slowly, why?'), /make db-up/, 'same words, other order: not recalled');
});
