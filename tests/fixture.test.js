'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createFixture, isForbiddenLocation } = require('./support/fixture');
const { findCanaries } = require('./support/canary');

test('fixture generator refuses scratchpad and .artifact-work locations', () => {
  assert.equal(isForbiddenLocation('/tmp/claude-1000/s/123456789012/scratchpad'), true);
  assert.equal(isForbiddenLocation('/tmp/claude-1000/s/123456789012/scratchpad/sub'), true);
  assert.equal(isForbiddenLocation('/home/x/project/.artifact-work'), true);
  assert.equal(isForbiddenLocation('/tmp'), false);
  assert.throws(() => createFixture({ parent: '/tmp/claude-1000/s/123456789012/scratchpad' }), /Refusing/);
});

test('fixture is a git project with the agreed layout, an unmerged redesign branch and ignored canaries', (t) => {
  const fx = createFixture();
  t.after(fx.cleanup);
  for (const rel of ['package.json', 'pnpm-lock.yaml', 'Makefile', 'src/checkout/cart.js', 'migrations/001_init.sql', 'dist/bundle.js', 'docs/CHANGELOG-TEMPLATE.md', '.env']) {
    assert.ok(fs.existsSync(path.join(fx.dir, rel)), `missing ${rel}`);
  }
  const branches = execFileSync('git', ['branch', '--format=%(refname:short)'], { cwd: fx.dir, encoding: 'utf8' }).split('\n').filter(Boolean).sort();
  assert.deepEqual(branches, ['main', 'redesign']);
  const merged = execFileSync('git', ['branch', '--merged', 'main', '--format=%(refname:short)'], { cwd: fx.dir, encoding: 'utf8' });
  assert.doesNotMatch(merged, /redesign/);
  const tracked = execFileSync('git', ['ls-files'], { cwd: fx.dir, encoding: 'utf8' });
  assert.doesNotMatch(tracked, /^\.env$/m, '.env must not be committed');
  assert.equal(fx.canaries.length, 3);
  assert.equal(new Set(fx.canaries).size, 3);
});

test('canary search: a fresh fixture has zero hits (the .env source is excluded)', (t) => {
  const fx = createFixture();
  t.after(fx.cleanup);
  assert.deepEqual(findCanaries({ roots: [fx.dir], canaries: fx.canaries, secretSources: fx.secretSources }), []);
});

test('canary search finds a planted canary and reports its location, never its value', (t) => {
  const fx = createFixture();
  t.after(fx.cleanup);
  fs.mkdirSync(path.join(fx.dir, '.claude', 'recall'), { recursive: true });
  fs.writeFileSync(path.join(fx.dir, '.claude', 'recall', 'leak.md'), `key is ${fx.canaries[1]}\n`);
  const hits = findCanaries({ roots: [fx.dir], canaries: fx.canaries, secretSources: fx.secretSources });
  assert.deepEqual(hits, [{ file: path.join('.claude', 'recall', 'leak.md'), canary: 1 }]);
  assert.ok(!JSON.stringify(hits).includes(fx.canaries[1]));
});
