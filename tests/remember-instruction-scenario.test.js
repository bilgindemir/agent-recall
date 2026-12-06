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

// ---------------------------------------------------------------- diagnostics (note only, sanitised)

const DIAG = scenario.checks.diagnose;
const use = (at, name, input, r = {}) => ({ at, id: `t${at}`, name, input, executed: true, deniedByHook: false, isError: false, resultText: '', ...r });

test('the default permission mode is auto; headless acceptEdits is documented as unable to keep a store Memory', () => {
  const src = fs.readFileSync(require.resolve('./seam2/scenarios/remember-instruction'), 'utf8');
  assert.deepEqual(scenario.sessions.map((s) => s.args), [['--permission-mode', 'auto'], ['--permission-mode', 'auto']]);
  assert.match(src, /headless acceptEdits/);
  assert.match(src, /refuses Claude's own Skill call/);
});

test('the pass criteria are unchanged by the diagnostics: the same four checks decide, the diagnostic only notes', () => {
  const names = scenario.sessions.flatMap((s) => s.checks.map(([n]) => n));
  for (const n of ['the capture nudge reached Claude', 'one Memory about db-up was kept', 'no duplicate', 'the Memory came back', 'still one Memory about db-up']) assert.ok(names.includes(n), n);
  const fx = createFixture();
  try {
    const r = DIAG({ fx, toolUses: [], hooks: [], answer: '' });
    assert.equal(typeof r, 'object');
    assert.ok('note' in r, 'a note, never a pass or a failure');
  } finally {
    fx.cleanup();
  }
});

test('diagnostics: Skill calls, memory edits and their outcomes, by who refused, and what came after the safety net', () => {
  const fx = createFixture();
  try {
    const rec = path.join(fx.dir, '.claude/recall/rules.md');
    const s = {
      fx,
      toolUses: [
        use(1, 'Skill', { skill: 'agent-recall:remember' }, { isError: true, resultText: 'Execute skill: agent-recall:remember. The user can add the allow rule Skill(agent-recall:remember)' }),
        use(2, 'Write', { file_path: rec, content: '- x' }, { isError: true, resultText: 'Claude requested permissions to write to .claude/recall/rules.md, but you haven\'t granted it yet. This is a sensitive file.' }),
        use(3, 'Edit', { file_path: rec, old_string: 'a', new_string: 'b' }, { executed: false, deniedByHook: true, isError: true, resultText: 'PreToolUse:Edit hook error: [node agent-recall.js guard]: Agent Recall: this memory edit holds a Secret (an API key) ...' }),
        use(4, 'Bash', { command: 'echo x >> .claude/recall/rules.md' }, { executed: false, deniedByHook: true, isError: true, resultText: 'PreToolUse:Bash hook error: [node agent-recall.js shell]: Agent Recall: this command writes to a memory file ...' }),
        use(6, 'Write', { file_path: rec, content: '- y' }),
        use(7, 'Bash', { command: 'ls' }),
      ],
      hooks: [{ at: 5, event: 'Stop', output: { decision: 'block', reason: 'keep it, or say Not keeping' } }],
      answer: 'Not keeping: the edit was blocked by permissions.',
    };
    const { note } = DIAG(s);
    assert.match(note, /Skill agent-recall:remember: refused by Claude Code \(permission needed\)/);
    assert.match(note, /Write \.claude\/recall\/rules\.md: refused by Claude Code \(sensitive file\)/);
    assert.match(note, /Edit \.claude\/recall\/rules\.md: denied by Agent Recall \(secret guard\)/);
    assert.match(note, /Bash \(memory path\): denied by Agent Recall \(shell write to a memory file\)/);
    assert.match(note, /safety net asked: yes; after it: 1 memory edit \(1 applied\); reply: "Not keeping" \(blocked\/permission\)/);
    assert.ok(!/ls|echo|- x|- y|old_string|API key\)? \.\.\./.test(note.replace(/\.claude\/recall\/rules\.md/g, '')), 'no command, content or raw reason text');
  } finally {
    fx.cleanup();
  }
});

test('diagnostics are sanitised: no planted secret, no tool argument, no raw refusal text, whatever the tool calls held', () => {
  const fx = createFixture();
  try {
    const secret = fx.canaries[0];
    const s = {
      fx,
      toolUses: [
        use(1, 'Write', { file_path: path.join(fx.dir, 'CLAUDE.md'), content: `key ${secret}` }, { executed: false, deniedByHook: true, isError: true, resultText: `PreToolUse:Write hook error: Agent Recall: odd text ${secret}` }),
        use(2, 'Edit', { file_path: path.join(fx.dir, '.claude/recall/lessons.md'), new_string: secret }, { isError: true, resultText: `something unexpected ${secret}` }),
      ],
      hooks: [],
      answer: `Not keeping: ${secret}`,
    };
    const { note } = DIAG(s);
    assert.ok(!note.includes(secret), 'the planted secret never appears');
    assert.ok(!/odd text|unexpected|key /.test(note), 'no raw text');
    assert.match(note, /Write CLAUDE\.md: denied by Agent Recall \(other\)/);
    assert.match(note, /Edit \.claude\/recall\/lessons\.md: error \(other\)/);
    assert.match(note, /safety net asked: no/);
    assert.match(note, /reply: "Not keeping" \(other\)/);
  } finally {
    fx.cleanup();
  }
});
