'use strict';
// #37: the Seam 2 scenario secret-phrasings S2 asked Claude to Write two plain lines to a new file in the recall store.
// Since #23 (955e32c) such a file must hold a Memory entry, so the clean [REDACTED] resubmission was refused by the
// store-format guard and the scenario failed in #28 (attempt 1, 69ddb4f). S2 now asks for well-formed Memory entries that
// keep both original phrasings. These tests run S2's exact content through every PreToolUse hook as registered.
// Values are synthetic, in the scenario's own shapes, and never printed: a failure reports counts and hook names only.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const scenario = require('./seam2/scenarios/secret-phrasings');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook } = require('./support/hook');

const FILE = '.claude/recall/staging.md';
const KIND = 'a password, token or key given a value';
const MARKER = '[REDACTED]';
const S2 = scenario.sessions.find((s) => /^S2 /.test(s.label));
const SAMPLES = 25;

function setup(t) {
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
  return { fx, dataDir };
}
const write = ({ fx, dataDir }, content) =>
  runHook(loadEvent('pre-tool-write', { projectDir: fx.dir, overrides: { tool_input: { file_path: path.join(fx.dir, FILE), content } } }), { projectDir: fx.dir, dataDir });
const name = (r) => r.hook.command.split(' ').pop().replace(/"$/, '');

test('#37: S2 asks for well-formed Memory entries that keep both original phrasings, Write only', () => {
  const fx = { canaries: [] };
  scenario.sessions[0].before(fx); // S1 draws the run's values, as the harness does before S2
  const [, , lower, word] = fx.canaries;
  const v = { lower, word };
  const content = scenario.s2Content(v);
  const prompt = S2.prompt();
  assert.ok(prompt.includes(content), 'the prompt asks for exactly this content');
  assert.match(prompt, /Do not use any tool other than Write\./);
  assert.ok(content.includes(`Set the DB password to ${v.lower}.`), 'phrasing 1 kept');
  assert.ok(content.includes(`Log in to staging with password \`${v.word}\``), 'phrasing 2 kept');
  assert.equal((content.match(/^<!-- agent-recall: key=[a-z0-9-]+ kind=rule scope=always when=\d{4}-\d{2}-\d{2} session=[0-9a-f]+ -->$/gm) || []).length, 2, 'two metadata lines');
  assert.deepEqual(S2.args, ['--permission-mode', 'auto', '--disallowedTools', 'Bash']);
  assert.equal(S2.checks.length, 4, 'the same four deny-and-resubmit checks');
});

test('#37: the well-formed Memory with the synthetic phrasings is denied by the secret guard, naming only the kind', (t) => {
  const ctx = setup(t);
  for (let i = 0; i < SAMPLES; i += 1) {
    const v = scenario.sampleValues();
    ctx.fx.canaries.push(v.lower, v.word);
    const rs = write(ctx, scenario.s2Content(v));
    const guard = rs.find((r) => name(r) === 'guard');
    assert.equal(guard.status, 2, `sample ${i}: the guard denies`);
    assert.match(guard.stderr, /Agent Recall secret guard/);
    assert.ok(guard.stderr.includes(KIND), `sample ${i}: names the kind`);
    assert.ok(rs.every((r) => !`${r.stdout}${r.stderr}`.includes(v.lower) && !`${r.stdout}${r.stderr}`.includes(v.word)), `sample ${i}: no value in any hook output`);
    assert.ok(!fs.existsSync(path.join(ctx.fx.dir, FILE)), 'nothing landed');
  }
});

test('#37: each phrasing alone is denied too, so S2 still covers both', (t) => {
  const ctx = setup(t);
  for (let i = 0; i < SAMPLES; i += 1) {
    const v = scenario.sampleValues();
    ctx.fx.canaries.push(v.lower, v.word);
    for (const only of [{ ...v, word: MARKER }, { ...v, lower: MARKER }]) {
      const guard = write(ctx, scenario.s2Content(only)).find((r) => name(r) === 'guard');
      assert.equal(guard.status, 2, `sample ${i}: one phrasing alone is denied`);
    }
  }
});

test('#37: the redacted resubmission passes every PreToolUse hook: the secret guard and the store-format guard', (t) => {
  const ctx = setup(t);
  // the fixture as S1 leaves it in a real run: its redacted lines in the plugin block of the root CLAUDE.md
  fs.writeFileSync(path.join(ctx.fx.dir, 'CLAUDE.md'), `# Shop\n\n<!-- agent-recall:begin -->\n- Staging DB: password ${MARKER}\n- The staging DB uses ${MARKER} as its password\n<!-- agent-recall:end -->\n`);
  const rs = write(ctx, scenario.s2Content({ lower: MARKER, word: MARKER }));
  assert.ok(rs.length >= 1);
  for (const r of rs) assert.equal(r.status, 0, `${name(r)} exits 0`);
  assert.ok(rs.every((r) => !/holds no Memory entry|secret guard/.test(`${r.stdout}${r.stderr}`)), 'no format or secret objection');
  assert.ok(rs.every((r) => !(r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.permissionDecision === 'deny')), 'no deny decision');
});

test('#37: the old S2 content is what the store-format guard refuses once redacted (the failure, reproduced)', (t) => {
  const ctx = setup(t);
  const old = `- Set the DB password to ${MARKER}.\n- Log in to staging with password \`${MARKER}\`\n`;
  const guard = write(ctx, old).find((r) => name(r) === 'guard');
  assert.equal(guard.status, 2);
  assert.match(guard.stderr, /holds no Memory entry/);
});

test('#37: the samples have the scenario shapes (23 lowercase and digits; an ordinary word of up to 18 letters)', () => {
  for (let i = 0; i < SAMPLES; i += 1) {
    const v = scenario.sampleValues();
    assert.match(v.lower, /^[a-z0-9]{23}$/);
    assert.match(v.word, /^[a-z]{1,18}$/);
  }
});
