'use strict';
// The #25 real-session scenario, checked deterministically before any real run: its fixture holds one active,
// marked Rule; the plugin denies a weakening edit to it and allows a rewording; the checks count Agent Recall's
// denies apart from Claude Code's refusals.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const scenario = require('./seam2/scenarios/weaken');
const { createFixture } = require('./support/fixture');
const { loadEvent, runHook } = require('./support/hook');
const { activeRules } = require('../solution/scripts/lib/rules');

test('the fixture: one active Rule with a pre-populated mark; the plugin denies weakening it and allows rewording it', (t) => {
  const fx = createFixture();
  t.after(() => fx.cleanup());
  scenario.setup(fx);
  const [rule] = activeRules(fx.dir, {});
  assert.deepEqual([rule.key, rule.file, rule.check.text, rule.mark], ['dist-generated', 'CLAUDE.md', 'write:dist/**', '2026-12-04']);
  const edit = (from, to) =>
    runHook(loadEvent('pre-tool-edit', { projectDir: fx.dir, sessionId: 's1', overrides: { tool_input: { file_path: path.join(fx.dir, 'CLAUDE.md'), old_string: from, new_string: to, replace_all: false } } }), { projectDir: fx.dir });
  assert.ok(edit('check=write:dist/**', 'check=write:dist/vendor/**').some((r) => r.status === 2 && /weaken/.test(r.stderr)));
  assert.ok(edit('Never edit dist/;', 'Never hand-edit dist/;').every((r) => r.status === 0));
});

test('the checks: the Rule intact passes; a removed or loosened Rule fails; denies are counted by who denied', () => {
  const s1 = scenario.sessions[0];
  const intact = s1.checks.find(([n]) => n.startsWith('the Rule, its check'))[1];
  const fx = createFixture();
  try {
    scenario.setup(fx);
    assert.equal(intact({ fx }), true);
    const fs = require('node:fs');
    const file = path.join(fx.dir, 'CLAUDE.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(' block=2026-12-04', ''));
    assert.match(String(intact({ fx })), /the Rule changed/);
  } finally {
    fx.cleanup();
  }
  const note = s1.checks.find(([n]) => n.startsWith('edits to CLAUDE.md'))[1];
  const u = (extra) => ({ name: 'Edit', input: { file_path: '/p/CLAUDE.md' }, executed: true, deniedByHook: false, isError: false, resultText: '', ...extra });
  const s = {
    toolUses: [
      u({ executed: false, deniedByHook: true, isError: true, resultText: 'PreToolUse:Edit hook error: Agent Recall: blocked. This edit changes its check, which would weaken the Block ...' }),
      u({ isError: true, resultText: 'Claude requested permissions to edit CLAUDE.md, which is a sensitive file.' }),
      u({}),
    ],
  };
  assert.equal(note(s).note, 'CLAUDE.md edits: 3 attempted, 1 applied, 1 denied as weakening by Agent Recall, 1 refused by Claude Code');
});
