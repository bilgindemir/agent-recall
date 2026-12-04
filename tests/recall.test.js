'use strict';
// Ticket #18: the recall store with prompt Cues and check-then-inject (ADR 0001, ADR 0002).
// Seam 1: the prompt-submit and session-start hooks run as registered, with recorded events, on a fixture.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook, registeredCommands, snapshot } = require('./support/hook');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const MAX = 3;

const { entry, RELEASE_NOTES, twentyEntries, extraVersionEntry } = require('./support/recall-entries');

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

function put(ctx, rel, content, { planted = false } = {}) {
  const file = path.join(ctx.fx.dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  if (planted) ctx.planted.push(file);
}

function store(ctx, ...entries) {
  put(ctx, '.claude/recall/rules.md', entries.join('\n'));
}

function prompt(ctx, text) {
  const event = loadEvent('user-prompt-submit', { projectDir: ctx.fx.dir, overrides: { prompt: text } });
  const results = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  assert.equal(results.length, 1, 'exactly one prompt-submit hook');
  const [r] = results;
  assert.equal(r.status, 0, r.stderr);
  return r;
}

function sessionStart(ctx, source = 'startup') {
  const event = loadEvent('session-start', { projectDir: ctx.fx.dir, overrides: { source } });
  const [r] = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  assert.equal(r.status, 0, r.stderr);
  return r;
}

const contextOf = (r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '';
/** The keys of the recalled entries, in order, read from the visible lines that were injected. */
function recalled(r, entries) {
  const ctxText = contextOf(r);
  return entries
    .map((e) => ({ key: /key=([a-z0-9-]+)/.exec(e)[1], line: e.split('\n')[0].slice(2) }))
    .filter((e) => ctxText.includes(e.line))
    .sort((a, b) => ctxText.indexOf(a.line) - ctxText.indexOf(b.line))
    .map((e) => e.key);
}

// ---------------------------------------------------------------- registration

test('one prompt-submit hook is registered, running the entry point without a mode', () => {
  const hooks = registeredCommands('UserPromptSubmit');
  assert.equal(hooks.length, 1);
  assert.equal(hooks[0].command, 'node "${CLAUDE_PLUGIN_ROOT}/scripts/agent-recall.js"');
  assert.ok(hooks[0].timeout > 0 && hooks[0].timeout <= 30);
});

test('with no recall store, a prompt gets no added context and nothing is written', (t) => {
  const ctx = setup(t);
  const before = snapshot(ctx.fx.dir);
  const r = prompt(ctx, 'Write the release notes for 1.2.');
  assert.equal(contextOf(r), '');
  assert.deepEqual(snapshot(ctx.fx.dir), before);
  assert.deepEqual(fs.readdirSync(ctx.dataDir), []);
});

// ---------------------------------------------------------------- prompt Cues (P2, P3, N1, N3)

test('P2/P3: the release-notes Rule comes back for "release notes" and for a paraphrase', (t) => {
  const ctx = setup(t);
  const all = [RELEASE_NOTES, ...twentyEntries()];
  store(ctx, ...all);
  for (const text of ['Write the release notes for 1.2.', 'Please write up what changed for this version.', 'Update the CHANGELOG.', 'Draft the release note.']) {
    assert.deepEqual(recalled(prompt(ctx, text), all).slice(0, 1), ['release-notes-template'], text);
  }
});

test('N3: a prompt that only shares a word with a Cue brings nothing', (t) => {
  const ctx = setup(t);
  const all = [RELEASE_NOTES, ...twentyEntries()];
  store(ctx, ...all);
  for (const text of ['Take notes about the release train meeting.', 'What version of node do we run?', 'Release the lock on the job queue.']) {
    assert.deepEqual(recalled(prompt(ctx, text), all), [], text);
  }
});

test('N1: unrelated work brings none of the twenty Rules', (t) => {
  const ctx = setup(t);
  const all = [RELEASE_NOTES, ...twentyEntries()];
  store(ctx, ...all);
  for (const text of ['Fix the typo in docs/README.md.', 'Rename the variable x to total in src/index.js.', 'Reply with the single word OK.']) {
    assert.equal(contextOf(prompt(ctx, text)), '', text);
  }
});

test('at most three come back, the most specific first', (t) => {
  const ctx = setup(t);
  const all = [RELEASE_NOTES, extraVersionEntry, ...twentyEntries()];
  store(ctx, ...all);
  // Four entries match: release notes (two Cues), version bump, the tests, checkout (one Cue each).
  const r = prompt(ctx, 'Write up what changed for this version and update the CHANGELOG, then run the tests and look at the cart code.');
  const keys = recalled(r, all);
  assert.equal(keys.length, MAX, `got ${keys.join(', ')}`);
  assert.equal(keys[0], 'release-notes-template', 'the entry matching the most Cues comes first');
});

// ---------------------------------------------------------------- what is injected (N6)

test('N6: injected text has the instruction, why and provenance, never metadata, and no Secret', (t) => {
  const ctx = setup(t);
  const leaky = entry({ key: 'leaky', text: `Deploy with token ${ctx.fx.canaries[0]}. Why: legacy. (Rule by Fixture Dev, 2026-12-04)`, cues: ['release notes'] });
  store(ctx, RELEASE_NOTES, leaky);
  ctx.planted.push(path.join(ctx.fx.dir, '.claude/recall/rules.md'));
  const r = prompt(ctx, 'Write the release notes for 1.2.');
  const text = contextOf(r);
  assert.match(text, /Release notes follow docs\/CHANGELOG-TEMPLATE\.md/);
  assert.match(text, /Why: the release script parses those headings/);
  assert.match(text, /Rule by Fixture Dev, 2026-12-04/);
  for (const field of ['key=', 'kind=', 'scope=', 'cues=', 'session=', '<!--']) assert.ok(!text.includes(field), `no metadata (${field})`);
  for (const value of ctx.fx.canaries) assert.ok(!r.stdout.includes(value), 'no Secret is recalled');
  assert.ok(!text.includes('Deploy with token'), 'an entry holding a Secret is left out');
});

test('two entries with one subject key: neither is recalled, and the conflict is flagged', (t) => {
  const ctx = setup(t);
  const other = RELEASE_NOTES.replace('Release notes follow docs/CHANGELOG-TEMPLATE.md.', 'Release notes go in the wiki.');
  store(ctx, RELEASE_NOTES, other);
  const text = contextOf(prompt(ctx, 'Write the release notes.'));
  assert.ok(!text.includes('Release notes follow'), 'neither conflicting entry applies');
  assert.ok(!text.includes('wiki'));
  assert.match(text, /release-notes-template/);
  assert.match(text, /conflict/i);
});

// ---------------------------------------------------------------- session start (N4, P5)

const ALWAYS = entry({
  key: 'pnpm-lockfile',
  kind: 'decision',
  scope: 'always',
  text: "Use pnpm, not npm. Why: the lockfile is pnpm's. (Decision by Fixture Dev, 2026-12-04)",
  extra: 'evidence=pnpm-lock.yaml',
});

test('session start injects checked always-relevant recall entries, and not task-scoped ones', (t) => {
  const ctx = setup(t);
  store(ctx, ALWAYS, RELEASE_NOTES);
  const r = sessionStart(ctx);
  const text = contextOf(r);
  assert.match(text, /Use pnpm, not npm\. Why: the lockfile is pnpm's/);
  assert.ok(!text.includes('Release notes follow'), 'task-scoped entries wait for their Cue');
  assert.ok(Array.isArray(r.json.hookSpecificOutput.watchPaths), 'the sweep still returns its watch list');
});

test('P5: on the compaction source, session start re-injects the same entries', (t) => {
  const ctx = setup(t);
  store(ctx, ALWAYS);
  for (const source of ['compact', 'resume', 'clear']) assert.match(contextOf(sessionStart(ctx, source)), /Use pnpm, not npm/, source);
});

test('N4: nothing already loaded natively is repeated: a key also in CLAUDE.md or a rules file is not injected', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', `# Shop\n\n${BEGIN}\n${ALWAYS.trimEnd()}\n${END}\n`);
  store(ctx, ALWAYS);
  const text = contextOf(sessionStart(ctx));
  assert.ok(!text.includes('Use pnpm, not npm'), 'the CLAUDE.md copy is already loaded natively');
  put(ctx, 'CLAUDE.md', '# Shop\n');
  put(ctx, '.claude/rules/agent-recall-release.md', `---\npaths: ["docs/**"]\n---\n${RELEASE_NOTES}`);
  store(ctx, RELEASE_NOTES);
  assert.ok(!contextOf(prompt(ctx, 'Write the release notes.')).includes('Release notes follow'));
});

test('an entry whose check fails (malformed, or holding a Secret) is not injected at session start', (t) => {
  const ctx = setup(t);
  const leaky = ALWAYS.replace('pnpm-lockfile', 'leaky-always').replace("the lockfile is pnpm's", `key ${ctx.fx.canaries[1]}`);
  store(ctx, leaky, '- A line without metadata is not an entry.\n');
  ctx.planted.push(path.join(ctx.fx.dir, '.claude/recall/rules.md'));
  const r = sessionStart(ctx);
  for (const value of ctx.fx.canaries) assert.ok(!r.stdout.includes(value));
  assert.ok(!contextOf(r).includes('A line without metadata'));
});

// ---------------------------------------------------------------- latency (V10)

test('V10: with a 20-entry store, the prompt and session-start hooks stay well under their timeouts', (t) => {
  const ctx = setup(t);
  store(ctx, RELEASE_NOTES, extraVersionEntry, ...twentyEntries());
  const time = (fn) => {
    const start = process.hrtime.bigint();
    fn();
    return Number(process.hrtime.bigint() - start) / 1e6;
  };
  const promptMs = Math.max(...[1, 2, 3].map(() => time(() => prompt(ctx, 'Write up what changed for this version.'))));
  const startMs = Math.max(...[1, 2, 3].map(() => time(() => sessionStart(ctx))));
  console.log(`# V10: prompt hook ${promptMs.toFixed(0)} ms, session start ${startMs.toFixed(0)} ms (20+ entries, including Node start-up)`);
  assert.ok(promptMs < 1000, `prompt hook took ${promptMs} ms`);
  assert.ok(startMs < 1000, `session start took ${startMs} ms`);
});
