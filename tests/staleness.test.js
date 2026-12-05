'use strict';
// Ticket #21: Staleness and Revalidation (ADR 0001 amended; scenarios job 2 P2, P3, P5, P6, P7, N1, N4).
// A checkable Memory records its evidence as path#fingerprint. At check time a changed, missing or
// uncheckable piece of evidence makes it Stale: it is left out of recall, a correction names it (never as an
// instruction), and Claude is asked to revalidate it as a visible edit (confirm, update or retire).
// Seam 1: the hooks run as registered, with recorded events, on a fixture.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook, snapshot } = require('./support/hook');
const { entry } = require('./support/recall-entries');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
/** The evidence fingerprint, defined independently of the plugin: the first 16 hex of the content's sha256. */
const fp = (content) => crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);

const TEST_LINE = 'Run the tests with make test. Why: the Makefile defines the test target. (Rule by Fixture Dev, 2026-12-04)';
const testRule = (dir, extra = '') =>
  entry({
    key: 'run-tests',
    scope: 'always',
    text: TEST_LINE,
    extra: `evidence=Makefile#${fp(fs.readFileSync(path.join(dir, 'Makefile')))}${extra}`,
  });
const RELEASE_LINE = 'Release notes follow docs/CHANGELOG-TEMPLATE.md. Why: the release script parses it. (Rule by Fixture Dev, 2026-12-04)';
const releaseRule = (dir) =>
  entry({
    key: 'release-notes-template',
    text: RELEASE_LINE,
    cues: ['release notes', 'what changed'],
    extra: `evidence=docs/CHANGELOG-TEMPLATE.md#${fp(fs.readFileSync(path.join(dir, 'docs/CHANGELOG-TEMPLATE.md')))}`,
  });

function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  const ctx = { fx, dataDir, planted: [] };
  t.after(() => {
    try {
      const hits = findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: [...fx.secretSources, ...ctx.planted] });
      assert.deepEqual(hits, [], 'canary search: no planted secret anywhere the plugin keeps data');
    } finally {
      fx.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
  return ctx;
}

const abs = (ctx, rel) => path.join(ctx.fx.dir, rel);
function put(ctx, rel, content) {
  fs.mkdirSync(path.dirname(abs(ctx, rel)), { recursive: true });
  fs.writeFileSync(abs(ctx, rel), content);
}
const store = (ctx, ...entries) => put(ctx, '.claude/recall/rules.md', entries.join('\n'));

function hook(ctx, name, overrides) {
  const event = loadEvent(name, { projectDir: ctx.fx.dir, overrides });
  const [r] = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  return r;
}
const contextOf = (r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '';
const sessionStart = (ctx) => contextOf(hook(ctx, 'session-start', { source: 'startup' }));
const prompt = (ctx, text) => contextOf(hook(ctx, 'user-prompt-submit', { prompt: text }));
const write = (ctx, rel, content) => hook(ctx, 'pre-tool-write', { tool_input: { file_path: abs(ctx, rel), content } });

function assertStaleNotice(text, { key, evidence }) {
  assert.match(text, /Stale/);
  assert.ok(text.includes(`"${key}"`), 'the notice names the Memory by its subject key');
  if (evidence) assert.ok(text.includes(evidence), 'and the evidence that changed');
  assert.match(text, /confirm/i);
  assert.match(text, /update/i);
  assert.match(text, /retire/i);
  assert.match(text, /edit (that|the) entry now/i, 'the visible edit is the proposal (ADR 0002): Claude makes it, the person can decline it');
  // Read-only Revalidation (#21 P2 review): it rests on the repository as it is now, never on running the Memory.
  const note = text.slice(text.indexOf('Agent Recall: these Memories are Stale'));
  const readOnly = note.search(/Revalidate by reading files only/);
  assert.ok(readOnly !== -1, 'Revalidation is read-only');
  assert.ok(readOnly < note.search(/confirm/i), 'the read-only step comes before the confirm, update and retire options');
  assert.match(note, /already compared the evidence/i, 'the plugin says the comparison is already done');
  assert.match(note, /running (the|its) old command proves nothing more and (may|can) have side effects/i, 'why a probe is not needed');
  assert.match(note, /never run (a|any) command from (a|the) Stale Memory, not even to check it/i);
  assert.match(note, /for the person's task, use what the evidence says now/i, 'the step Claude reaches for instead');
  assert.ok(!text.includes('make test'), 'the notice never presents the Stale Memory as an instruction');
  assert.ok(!text.includes('Release notes follow'), 'nor any other Stale instruction');
}

// ---------------------------------------------------------------- Active, Stale and N1

test('unchanged evidence keeps the Memory active: it is injected', (t) => {
  const ctx = setup(t);
  store(ctx, testRule(ctx.fx.dir));
  const text = sessionStart(ctx);
  assert.ok(text.includes(TEST_LINE));
  assert.doesNotMatch(text, /Stale/);
});

test('P2: changed evidence makes the Memory Stale: it is left out, and a correction asks for revalidation', (t) => {
  const ctx = setup(t);
  store(ctx, testRule(ctx.fx.dir));
  fs.writeFileSync(abs(ctx, 'Makefile'), 'db-up:\n\techo up\ncheck:\n\techo renamed test target\n');
  const text = sessionStart(ctx);
  assert.ok(!text.includes(TEST_LINE), 'a Stale Memory is not recalled');
  assertStaleNotice(text, { key: 'run-tests', evidence: 'Makefile' });
});

test('missing, unreadable, uncheckable or unfingerprinted evidence makes the Memory Stale', (t) => {
  const ctx = setup(t);
  const cases = [
    ['missing', () => fs.rmSync(abs(ctx, 'Makefile'))],
    ['a folder, not a file', () => {
      fs.rmSync(abs(ctx, 'Makefile'));
      fs.mkdirSync(abs(ctx, 'Makefile'));
    }],
  ];
  for (const [name, breakIt] of cases) {
    const rule = testRule(ctx.fx.dir);
    store(ctx, rule);
    breakIt();
    const text = sessionStart(ctx);
    assert.ok(!text.includes(TEST_LINE), name);
    assertStaleNotice(text, { key: 'run-tests' });
    fs.rmSync(abs(ctx, 'Makefile'), { recursive: true, force: true });
    fs.writeFileSync(abs(ctx, 'Makefile'), 'db-up:\n\techo up\ntest:\n\techo test\n');
  }
  for (const evidence of ['Makefile', 'Makefile#', 'Makefile#zz', '../outside.txt#0123456789abcdef', '/etc/hostname#0123456789abcdef']) {
    store(ctx, entry({ key: 'run-tests', scope: 'always', text: TEST_LINE, extra: `evidence=${evidence}` }));
    const text = sessionStart(ctx);
    assert.ok(!text.includes(TEST_LINE), evidence);
    assertStaleNotice(text, { key: 'run-tests' });
  }
});

test('N1: unrelated changes do not flag the Memory', (t) => {
  const ctx = setup(t);
  store(ctx, testRule(ctx.fx.dir), releaseRule(ctx.fx.dir));
  fs.appendFileSync(abs(ctx, 'src/index.js'), '\n// unrelated change\n');
  fs.writeFileSync(abs(ctx, 'docs/README.md'), '# Shop documentation\n');
  fs.rmSync(abs(ctx, 'dist'), { recursive: true, force: true });
  const text = sessionStart(ctx);
  assert.ok(text.includes(TEST_LINE));
  assert.doesNotMatch(text, /Stale/);
  assert.ok(prompt(ctx, 'Write the release notes.').includes(RELEASE_LINE));
});

test('evidence with several files is Stale when any one of them changed', (t) => {
  const ctx = setup(t);
  const mk = fp(fs.readFileSync(abs(ctx, 'Makefile')));
  const pkg = fp(fs.readFileSync(abs(ctx, 'package.json')));
  store(ctx, entry({ key: 'run-tests', scope: 'always', text: TEST_LINE, extra: `evidence=Makefile#${mk},package.json#${pkg}` }));
  assert.ok(sessionStart(ctx).includes(TEST_LINE));
  fs.appendFileSync(abs(ctx, 'package.json'), '\n');
  const text = sessionStart(ctx);
  assert.ok(!text.includes(TEST_LINE));
  assertStaleNotice(text, { key: 'run-tests', evidence: 'package.json' });
});

// ---------------------------------------------------------------- during a session (P6)

test('P6: evidence that changes mid-session gives a correction at the next prompt, and exclusion from then on', (t) => {
  const ctx = setup(t);
  store(ctx, testRule(ctx.fx.dir), releaseRule(ctx.fx.dir));
  assert.ok(sessionStart(ctx).includes(TEST_LINE), 'active at session start');
  assert.ok(prompt(ctx, 'Write the release notes.').includes(RELEASE_LINE), 'and the task Rule comes back');
  fs.writeFileSync(abs(ctx, 'Makefile'), 'check:\n\techo renamed\n');
  fs.writeFileSync(abs(ctx, 'docs/CHANGELOG-TEMPLATE.md'), '## Release\n\n### Fixed\n');
  const next = prompt(ctx, 'Write the release notes.');
  assert.ok(!next.includes(RELEASE_LINE), 'the Stale task Rule is excluded');
  assertStaleNotice(next, { key: 'release-notes-template', evidence: 'docs/CHANGELOG-TEMPLATE.md' });
  assert.ok(next.includes('"run-tests"'), 'the always-relevant Memory Claude already saw is corrected too');
  const unrelated = prompt(ctx, 'Rename x to total in src/index.js.');
  assert.ok(!unrelated.includes(TEST_LINE) && !unrelated.includes(RELEASE_LINE));
});

// ---------------------------------------------------------------- N4: no working state

test('N4: results are the same with the working state missing, empty or broken', (t) => {
  const ctx = setup(t);
  store(ctx, testRule(ctx.fx.dir), releaseRule(ctx.fx.dir));
  fs.writeFileSync(abs(ctx, 'Makefile'), 'check:\n\techo renamed\n');
  const baseline = [sessionStart(ctx), prompt(ctx, 'Write the release notes.')];
  for (const state of ['', '{not json', '{"surfaced":{"run-tests":true}}']) {
    put(ctx, '.claude/recall/state.local.json', state);
    assert.deepEqual([sessionStart(ctx), prompt(ctx, 'Write the release notes.')], baseline, JSON.stringify(state));
  }
});

// ---------------------------------------------------------------- Revalidation

test('Revalidation: confirm (a fresh fingerprint), update (a moved file, P3) and retire all restore a clean state', (t) => {
  const ctx = setup(t);
  store(ctx, testRule(ctx.fx.dir), releaseRule(ctx.fx.dir));
  fs.appendFileSync(abs(ctx, 'Makefile'), '# a comment, the test target still exists\n');
  assert.match(sessionStart(ctx), /"run-tests"/);
  // Confirm: same text and key, fresh fingerprint, provenance kept.
  store(ctx, testRule(ctx.fx.dir, ' revalidated=2026-12-05'), releaseRule(ctx.fx.dir));
  let text = sessionStart(ctx);
  assert.ok(text.includes(TEST_LINE));
  assert.doesNotMatch(text, /Stale/);
  // Update (P3): the template moved, the Rule still holds; the reference is updated.
  fs.mkdirSync(abs(ctx, 'docs/templates'));
  fs.renameSync(abs(ctx, 'docs/CHANGELOG-TEMPLATE.md'), abs(ctx, 'docs/templates/CHANGELOG.md'));
  assertStaleNotice(prompt(ctx, 'Write the release notes.'), { key: 'release-notes-template' });
  const moved = entry({
    key: 'release-notes-template',
    text: RELEASE_LINE.replace('docs/CHANGELOG-TEMPLATE.md', 'docs/templates/CHANGELOG.md'),
    cues: ['release notes', 'what changed'],
    extra: `evidence=docs/templates/CHANGELOG.md#${fp(fs.readFileSync(abs(ctx, 'docs/templates/CHANGELOG.md')))}`,
  });
  store(ctx, testRule(ctx.fx.dir), moved);
  text = prompt(ctx, 'Write the release notes.');
  assert.ok(text.includes('docs/templates/CHANGELOG.md'));
  assert.doesNotMatch(text, /Stale/);
  // Retire: the entry is removed; nothing about it remains.
  store(ctx, moved);
  assert.ok(!sessionStart(ctx).includes('"run-tests"'));
});

// ---------------------------------------------------------------- the guard: fingerprints and placement

test('the guard gives the fingerprint: a new evidence entry without it, or with a wrong one, is denied with the exact value', (t) => {
  const ctx = setup(t);
  const want = `Makefile#${fp(fs.readFileSync(abs(ctx, 'Makefile')))}`;
  for (const given of ['Makefile', 'Makefile#0000000000000000']) {
    const r = write(ctx, '.claude/recall/rules.md', entry({ key: 'run-tests', scope: 'always', text: TEST_LINE, extra: `evidence=${given}` }));
    assert.equal(r.status, 2, given);
    assert.ok(r.stderr.includes(`evidence=${want}`), `the deny gives the value to use: ${r.stderr}`);
  }
  const ok = write(ctx, '.claude/recall/rules.md', entry({ key: 'run-tests', scope: 'always', text: TEST_LINE, extra: `evidence=${want}` }));
  assert.equal(ok.status, 0, ok.stderr);
});

test('the guard denies evidence that is missing, outside the project or not a file', (t) => {
  const ctx = setup(t);
  for (const given of ['nope.txt', '../outside.txt', '/etc/hostname', 'src']) {
    const r = write(ctx, '.claude/recall/rules.md', entry({ key: 'k', scope: 'always', text: TEST_LINE, extra: `evidence=${given}` }));
    assert.equal(r.status, 2, given);
    assert.match(r.stderr, /evidence/);
  }
});

test('a secret-bearing file is never fingerprinted or accepted as evidence (canary test)', (t) => {
  const ctx = setup(t);
  put(ctx, 'config/settings.txt', `region=eu\nsigning=${ctx.fx.canaries[0]}\n`);
  ctx.planted.push(abs(ctx, 'config/settings.txt'));
  const envFp = fp(fs.readFileSync(abs(ctx, '.env')));
  const settingsFp = fp(fs.readFileSync(abs(ctx, 'config/settings.txt')));
  for (const given of ['.env', '.env.local', 'config/settings.txt', 'deploy/id_rsa', 'certs/server.pem']) {
    const r = write(ctx, '.claude/recall/rules.md', entry({ key: 'k', scope: 'always', text: TEST_LINE, extra: `evidence=${given}` }));
    assert.equal(r.status, 2, given);
    assert.match(r.stderr, /Secret|secret-bearing/);
    for (const leak of [envFp, settingsFp, ...ctx.fx.canaries]) assert.ok(!r.stderr.includes(leak), 'no fingerprint of a secret-bearing file');
  }
  // An entry planted by hand with such evidence is Stale, and no hook output carries a fingerprint of it.
  store(ctx, entry({ key: 'k', scope: 'always', text: TEST_LINE, extra: `evidence=.env#${envFp}` }));
  const r = hook(ctx, 'session-start', { source: 'startup' });
  assert.ok(!contextOf(r).includes(TEST_LINE));
  assert.ok(!r.stdout.includes(envFp), 'no hook output carries a fingerprint of a secret-bearing file');
});

test('P7: an entry with evidence belongs in the checked store: the guard denies it in CLAUDE.md or a rules file', (t) => {
  const ctx = setup(t);
  const withEvidence = testRule(ctx.fx.dir).trimEnd();
  let r = write(ctx, 'CLAUDE.md', `# Shop\n\n${BEGIN}\n${withEvidence}\n${END}\n`);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /\.claude\/recall\//);
  r = write(ctx, '.claude/rules/agent-recall-tests.md', `---\npaths: ["src/**"]\n---\n${withEvidence}\n`);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /\.claude\/recall\//);
  r = write(ctx, '.claude/recall/rules.md', `${withEvidence}\n`);
  assert.equal(r.status, 0, r.stderr);
});

test('an unchanged entry is not re-validated by the guard: editing a neighbour of a Stale entry is allowed', (t) => {
  const ctx = setup(t);
  const stale = testRule(ctx.fx.dir);
  store(ctx, stale);
  fs.writeFileSync(abs(ctx, 'Makefile'), 'check:\n\techo renamed\n');
  const before = snapshot(ctx.fx.dir);
  const r = write(ctx, '.claude/recall/rules.md', `${stale}\n${entry({ key: 'other', text: 'Keep API fields snake_case. Why: the app expects it.', cues: ['api field'] })}`);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(snapshot(ctx.fx.dir), before, 'the guard writes nothing');
});
