'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook, snapshot } = require('./support/hook');

function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  t.after(() => {
    fx.cleanup();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  return { fx, dataDir };
}

function assertNoCanaries(fx, dataDir) {
  assert.deepEqual(findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: fx.secretSources }), []);
}

for (const source of ['startup', 'resume', 'clear', 'compact']) {
  test(`session start (${source}) adds nothing, changes nothing and keeps no secret`, (t) => {
    const { fx, dataDir } = setup(t);
    const before = snapshot(fx.dir);
    const event = loadEvent('session-start', { projectDir: fx.dir, overrides: { source } });
    const [result] = runHook(event, { projectDir: fx.dir, dataDir });
    assert.equal(result.status, 0, result.stderr);
    // Since #26 the only answer on a clean project is the watch list for the file-change watch:
    // no context for Claude and no notice for the person.
    assert.deepEqual(result.json, { hookSpecificOutput: { hookEventName: 'SessionStart', watchPaths: [path.join(fx.dir, 'CLAUDE.md')] } });
    assert.deepEqual(snapshot(fx.dir), before);
    assert.deepEqual(fs.readdirSync(dataDir), []);
    assertNoCanaries(fx, dataDir);
  });
}

test('malformed or empty input never breaks a session start', (t) => {
  const { fx, dataDir } = setup(t);
  const event = loadEvent('session-start', { projectDir: fx.dir });
  for (const input of ['', 'not json', '{"hook_event_name":', '[]']) {
    const [result] = runHook(event, { projectDir: fx.dir, dataDir, input });
    assert.equal(result.status, 0, `input ${JSON.stringify(input)}: ${result.stderr}`);
    assert.equal(result.stdout, '');
  }
  assertNoCanaries(fx, dataDir);
});

test('an unknown hook event is ignored', (t) => {
  const { fx, dataDir } = setup(t);
  const event = loadEvent('session-start', { projectDir: fx.dir });
  const [result] = runHook(event, { projectDir: fx.dir, dataDir, input: JSON.stringify({ ...event, hook_event_name: 'NoSuchEvent' }) });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
});

test('V11: without Node on PATH the registered command fails visibly instead of silently', (t) => {
  const { fx, dataDir } = setup(t);
  const emptyBin = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-nopath-'));
  t.after(() => fs.rmSync(emptyBin, { recursive: true, force: true }));
  const event = loadEvent('session-start', { projectDir: fx.dir });
  const [result] = runHook(event, { projectDir: fx.dir, dataDir, env: { PATH: emptyBin } });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /node/i);
});
