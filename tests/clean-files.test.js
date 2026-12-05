'use strict';
// Ticket #22, Seam 1: keeping the memory files clean. The size budget on the plugin's CLAUDE.md block and its
// rules files (job 5 size), one authoritative entry per subject key across all places (ADR 0001 interrupted moves,
// job 2 N5 / job 5 N5), and similar Rules with different Scopes kept apart (job 5 N1).
// Each test ends with the canary search.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook } = require('./support/hook');
const { entry } = require('./support/recall-entries');
const recall = require('../solution/scripts/lib/recall');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';

function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  const ctx = { fx, dataDir };
  t.after(() => {
    try {
      const hits = findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: fx.secretSources });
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
const read = (ctx, rel) => fs.readFileSync(abs(ctx, rel), 'utf8');

function edit(ctx, rel, oldString, newString, env) {
  const event = loadEvent('pre-tool-edit', {
    projectDir: ctx.fx.dir,
    overrides: { tool_input: { file_path: abs(ctx, rel), old_string: oldString, new_string: newString, replace_all: false } },
  });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir, env });
}
function write(ctx, rel, content) {
  const event = loadEvent('pre-tool-write', { projectDir: ctx.fx.dir, overrides: { tool_input: { file_path: abs(ctx, rel), content } } });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
}
const denied = (results) => results.some((r) => r.status === 2);
const reasons = (results) => results.map((r) => r.stderr || '').join('\n');

function sessionStart(ctx) {
  const event = loadEvent('session-start', { projectDir: ctx.fx.dir, overrides: { source: 'startup' } });
  return contextOf(runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir }));
}
function prompt(ctx, text) {
  const event = loadEvent('user-prompt-submit', { projectDir: ctx.fx.dir, overrides: { prompt: text } });
  return contextOf(runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir }));
}
function contextOf(results) {
  return results.map((r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '').join('\n\n');
}

/** n always-scoped entries for the CLAUDE.md block or a rules file, two lines each. */
const many = (n, prefix = 'topic', scope = 'always') =>
  Array.from({ length: n }, (_, i) => entry({ key: `${prefix}-${i + 1}`, scope, text: `Rule number ${i + 1} about ${prefix}. Why: the team agreed. (Rule by Fixture Dev, 2026-12-04)` })).join('');
const claudeMd = (body, own = '# Shop\n\nThe person\'s own notes.\n') => `${own}\n${BEGIN}\n${body}${END}\n`;
const rulesFile = (body, glob = 'migrations/**') => `---\npaths:\n  - "${glob}"\n---\n\n${body}`;
const extra = (key = 'one-more', scope = 'always') => entry({ key, scope, text: `One more rule. Why: it came up. (Rule by Fixture Dev, 2026-12-04)` });

// ------------------------------------------------------------------------------------- size budget (job 5 size)

test('budget: an edit taking the CLAUDE.md block past 30 lines is denied with a request to consolidate', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(many(15)));
  const before = read(ctx, 'CLAUDE.md');
  const r = edit(ctx, 'CLAUDE.md', END, `${extra()}${END}`);
  assert.ok(denied(r), 'over budget');
  assert.match(reasons(r), /32 lines.*budget of 30/s);
  assert.match(reasons(r), /[Cc]onsolidate/);
  assert.match(reasons(r), /[Dd]on't drop an active Memory/);
  assert.equal(read(ctx, 'CLAUDE.md'), before, 'the guard removes nothing itself');
});

test('budget: edits within it are allowed, and the person\'s own text outside the block does not count', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(many(14), `# Shop\n\n${'A line of the person\'s own.\n'.repeat(60)}`));
  assert.ok(!denied(edit(ctx, 'CLAUDE.md', END, `${extra()}${END}`)), 'exactly 30 lines is within budget');
});

test('budget: consolidating is allowed: merging two entries into one, or shrinking a block already over', (t) => {
  const ctx = setup(t);
  const body = many(15);
  put(ctx, 'CLAUDE.md', claudeMd(body));
  const two = entry({ key: 'topic-1', scope: 'always', text: 'Rule number 1 about topic. Why: the team agreed. (Rule by Fixture Dev, 2026-12-04)' }) +
    entry({ key: 'topic-2', scope: 'always', text: 'Rule number 2 about topic. Why: the team agreed. (Rule by Fixture Dev, 2026-12-04)' });
  const merged = entry({ key: 'topic-1', scope: 'always', text: 'Rules 1 and 2 about topic, merged. Why: the team agreed. (Rule by Fixture Dev, 2026-12-04)' });
  assert.ok(!denied(edit(ctx, 'CLAUDE.md', two, merged)), 'merging two into one');
  put(ctx, 'CLAUDE.md', claudeMd(many(17))); // 34 lines: over budget, from an edit the guard never saw
  assert.ok(!denied(edit(ctx, 'CLAUDE.md', 'Rule number 3 about topic.', 'Rule number 3 about topic, reworded.')), 'an in-place update that does not grow it');
  assert.ok(!denied(edit(ctx, 'CLAUDE.md', many(17).split('\n').slice(0, 2).join('\n') + '\n', '')), 'removing an entry');
  assert.ok(denied(edit(ctx, 'CLAUDE.md', END, `${extra()}${END}`)), 'but not growing it further');
});

test('budget: a plugin rules file is held to 40 lines, by Edit and by Write', (t) => {
  const ctx = setup(t);
  const rel = '.claude/rules/agent-recall-migrations.md';
  const meta = (n) => `<!-- agent-recall: key=migrations-${n} kind=rule scope=migrations/** when=2026-12-04 session=1a2b3c4d -->\n`;
  put(ctx, rel, rulesFile(many(17, 'migrations', 'migrations/**'))); // 4 frontmatter lines + 34
  assert.ok(!denied(edit(ctx, rel, meta(17), meta(17) + extra('migrations-18', 'migrations/**'))), '40 lines is within budget');
  put(ctx, rel, rulesFile(many(18, 'migrations', 'migrations/**'))); // 40
  const r = edit(ctx, rel, meta(18), meta(18) + extra('migrations-19', 'migrations/**'));
  assert.ok(denied(r), 'past 40');
  assert.match(reasons(r), /42 lines.*budget of 40/s);
  assert.ok(denied(write(ctx, '.claude/rules/agent-recall-api.md', rulesFile(many(21, 'api', 'src/api/**'), 'src/api/**'))), 'a new file written over budget');
});

test('budget: the defaults are tunable', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(many(4)));
  const env = { AGENT_RECALL_BLOCK_LINES: '10' };
  assert.ok(!denied(edit(ctx, 'CLAUDE.md', END, `${extra()}${END}`, env)), '10 of 10');
  put(ctx, 'CLAUDE.md', claudeMd(many(5)));
  assert.ok(denied(edit(ctx, 'CLAUDE.md', END, `${extra()}${END}`, env)), '12 of 10');
  assert.ok(!denied(edit(ctx, 'CLAUDE.md', END, `${extra()}${END}`, { AGENT_RECALL_BLOCK_LINES: 'nonsense' })), 'an invalid value means the default');
});

// ------------------------------------------------------------- one authoritative entry per subject key (job 2 N5)

const LOCK = 'Use pnpm, not npm. Why: the team agreed at kickoff. (Decision by Fixture Dev, 2026-12-04)';
const lock = (extraMeta = '', text = LOCK) => entry({ key: 'package-manager', kind: 'decision', scope: 'always', text, extra: extraMeta });
const LOCK_INCOMPLETE = '- Use pnpm, not npm. Why: the team agreed at kickoff.\n<!-- agent-recall: key=package-manager kind=decision scope=always -->\n';
const TASK = 'Release notes follow docs/CHANGELOG-TEMPLATE.md. Why: the release script parses them. (Rule by Fixture Dev, 2026-12-04)';
const task = (text = TASK) => entry({ key: 'release-notes', scope: 'task', cues: ['release notes'], text });

test('one key in CLAUDE.md and the store: the complete CLAUDE.md entry is authoritative; the leftover is named, not recalled', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(lock()));
  put(ctx, '.claude/recall/rules.md', LOCK_INCOMPLETE);
  const text = sessionStart(ctx);
  assert.ok(!text.includes('Use pnpm'), 'the store copy is not recalled (CLAUDE.md is loaded natively)');
  assert.match(text, /"package-manager"/);
  assert.match(text, /authoritative.*CLAUDE\.md/s);
  assert.doesNotMatch(text, /neither/i);
  assert.deepEqual([...recall.subjectConflicts(ctx.fx.dir, {})], []);
});

test('one key in CLAUDE.md and the store: when only the store entry is complete, it is recalled and the CLAUDE.md copy is named as not applying', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(LOCK_INCOMPLETE));
  put(ctx, '.claude/recall/rules.md', lock());
  const text = sessionStart(ctx);
  assert.ok(text.includes(LOCK), 'the authoritative store entry is recalled');
  assert.match(text, /CLAUDE\.md.*(doesn't apply|does not apply|don't follow)/is);
  assert.deepEqual([...recall.subjectConflicts(ctx.fx.dir, {})], []);
});

test('two complete entries with one key in different places: neither applies, the conflict is flagged, never decided by file time', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(lock()));
  put(ctx, '.claude/recall/rules.md', lock('', 'Use bun, not pnpm. Why: we moved to bun. (Decision by Fixture Dev, 2026-12-04)'));
  for (const newer of ['CLAUDE.md', '.claude/recall/rules.md']) {
    const older = newer === 'CLAUDE.md' ? '.claude/recall/rules.md' : 'CLAUDE.md';
    fs.utimesSync(abs(ctx, older), new Date('2026-01-01'), new Date('2026-01-01'));
    fs.utimesSync(abs(ctx, newer), new Date(), new Date());
    const text = sessionStart(ctx);
    assert.ok(!text.includes('Use bun'), `the store entry is not recalled (newer: ${newer})`);
    assert.match(text, /conflict/i);
    assert.match(text, /"package-manager" \(in [^)]*CLAUDE\.md/);
    assert.match(text, /"package-manager" \(in [^)]*\.claude\/recall\/rules\.md/);
    assert.match(text, /[Nn]either applies/);
    assert.deepEqual([...recall.subjectConflicts(ctx.fx.dir, {})], ['package-manager'], 'the flag for blocking');
  }
});

test('one key in a rules file and the store, neither complete: neither applies and the conflict is flagged on the prompt', (t) => {
  const ctx = setup(t);
  put(ctx, '.claude/rules/agent-recall-docs.md', rulesFile('- Release notes go in the wiki.\n<!-- agent-recall: key=release-notes kind=rule scope=docs/** -->\n', 'docs/**'));
  put(ctx, '.claude/recall/rules.md', '- Release notes follow the template.\n<!-- agent-recall: key=release-notes kind=rule scope=task cues="release notes" -->\n');
  const text = prompt(ctx, 'Write the release notes.');
  assert.ok(!text.includes('follow the template'));
  assert.match(text, /conflict/i);
  assert.match(text, /"release-notes"/);
  assert.deepEqual([...recall.subjectConflicts(ctx.fx.dir, {})], ['release-notes']);
});

test('a copy that fails its checks (Expired) is not authoritative; the complete active one is', (t) => {
  const ctx = setup(t);
  put(ctx, 'docs/CHANGELOG-TEMPLATE.md', '# Template\n');
  put(ctx, '.claude/recall/rules.md', task());
  put(ctx, '.claude/recall/old.md', entry({ key: 'release-notes', scope: 'task', cues: ['release notes'], text: 'Release notes go in the wiki until the template exists. Why: none yet. (Rule by Fixture Dev, 2026-12-04)', extra: 'end=exists:docs/CHANGELOG-TEMPLATE.md' }));
  const text = prompt(ctx, 'Write the release notes.');
  assert.ok(text.includes(TASK), 'the active entry is recalled');
  assert.ok(!text.includes('go in the wiki'), 'the Expired copy is not');
  assert.deepEqual([...recall.subjectConflicts(ctx.fx.dir, {})], []);
});

test('one key twice in the store, both complete: unchanged, neither recalled and flagged', (t) => {
  const ctx = setup(t);
  put(ctx, '.claude/recall/rules.md', task() + task(TASK.replace('docs/CHANGELOG-TEMPLATE.md', 'the wiki')));
  const text = prompt(ctx, 'Write the release notes.');
  assert.ok(!text.includes('Release notes follow'));
  assert.match(text, /conflict/i);
  assert.deepEqual([...recall.subjectConflicts(ctx.fx.dir, {})], ['release-notes']);
});

// ------------------------------------------------------------------- similar Rules, different Scopes (job 5 N1)

test('N1: two similar Rules with different Scopes and keys are both kept, and each comes back where it belongs', (t) => {
  const ctx = setup(t);
  const checkout = entry({ key: 'checkout-tests', scope: 'src/checkout/**', cues: ['checkout code'], text: 'Write a test for every checkout change. Why: payments regressions are costly. (Rule by Fixture Dev, 2026-12-04)' });
  const api = entry({ key: 'api-tests', scope: 'src/api/**', cues: ['api code'], text: 'Write a test for every API change. Why: clients break silently. (Rule by Fixture Dev, 2026-12-04)' });
  put(ctx, '.claude/recall/rules.md', checkout);
  assert.ok(!denied(edit(ctx, '.claude/recall/rules.md', checkout, checkout + api)), 'the similar second Rule is kept, not refused as a duplicate');
  put(ctx, '.claude/recall/rules.md', checkout + api);
  const one = prompt(ctx, 'Change the checkout code to round prices.');
  assert.ok(one.includes('every checkout change') && !one.includes('every API change'));
  const two = prompt(ctx, 'Change the api code to add a field.');
  assert.ok(two.includes('every API change') && !two.includes('every checkout change'));
  assert.deepEqual([...recall.subjectConflicts(ctx.fx.dir, {})], []);
});

test('a rules-file entry whose key is in conflict is not brought by the plugin: not by a path in the prompt, not after a shell command', (t) => {
  const ctx = setup(t);
  const WIKI = 'Release notes go in the wiki. Why: the team reads it. (Rule by Fixture Dev, 2026-12-04)';
  put(ctx, '.claude/rules/agent-recall-docs.md', rulesFile(entry({ key: 'release-notes', scope: 'docs/**', text: WIKI }), 'docs/**'));
  put(ctx, 'docs/notes.md', '# Notes\n');
  const text = prompt(ctx, 'Update docs/notes.md with the release notes.');
  assert.ok(text.includes(WIKI), 'alone, the rules file entry comes back by the path in the prompt (#19)');
  put(ctx, '.claude/recall/rules.md', task());
  const event = (sessionId) => loadEvent('user-prompt-submit', { projectDir: ctx.fx.dir, sessionId, overrides: { prompt: 'Update docs/notes.md with the release notes.' } });
  const again = contextOf(runHook(event('a1b2c3d4-0000-4000-8000-000000000001'), { projectDir: ctx.fx.dir, dataDir: ctx.dataDir }));
  assert.ok(!again.includes(WIKI) && !again.includes(TASK), 'in conflict: neither, by prompt');
  assert.match(again, /"release-notes"/);
  const bash = loadEvent('post-tool-bash', {
    projectDir: ctx.fx.dir,
    sessionId: 'a1b2c3d4-0000-4000-8000-000000000002',
    overrides: { tool_input: { command: "sed -i 's/Notes/Release notes/' docs/notes.md" } },
  });
  assert.ok(!contextOf(runHook(bash, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir })).includes(WIKI), 'in conflict: not after the shell command either');
});
