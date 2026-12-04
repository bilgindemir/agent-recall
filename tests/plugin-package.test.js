'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PLUGIN_ROOT, registeredCommands } = require('./support/hook');

const REPO_ROOT = path.resolve(PLUGIN_ROOT, '..');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

test('marketplace entry and plugin manifest name the same plugin, and the owner is not the placeholder', () => {
  const manifest = readJson(path.join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json'));
  const marketplace = readJson(path.join(REPO_ROOT, '.claude-plugin', 'marketplace.json'));
  const entry = marketplace.plugins.find((p) => p.source === './solution');
  assert.ok(entry, 'marketplace must list the plugin in ./solution');
  assert.equal(entry.name, manifest.name);
  assert.notEqual(marketplace.owner.name, 'Your name');
  assert.ok(marketplace.owner.name.trim().length > 0);
});

test('session start is registered as a node command on the plugin entry point', () => {
  const commands = registeredCommands('SessionStart');
  assert.equal(commands.length, 1);
  assert.match(commands[0].command, /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/agent-recall\.js"$/);
  assert.ok(fs.existsSync(path.join(PLUGIN_ROOT, 'scripts', 'agent-recall.js')));
});

test('the plugin has no npm dependencies', () => {
  assert.ok(!fs.existsSync(path.join(PLUGIN_ROOT, 'node_modules')));
  const pkg = path.join(PLUGIN_ROOT, 'package.json');
  if (fs.existsSync(pkg)) {
    const json = readJson(pkg);
    assert.deepEqual(Object.keys(json.dependencies || {}), []);
  }
  const source = fs.readFileSync(path.join(PLUGIN_ROOT, 'scripts', 'agent-recall.js'), 'utf8');
  for (const [, mod] of source.matchAll(/require\(['"]([^'"]+)['"]\)/g)) {
    assert.ok(mod.startsWith('node:') || mod.startsWith('.'), `unexpected dependency: ${mod}`);
  }
});
