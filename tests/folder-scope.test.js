'use strict';
// Ticket #19: Folder Scope (ADR 0001; scenarios job 3 P1, P4, N2, N4, N5, P5; stories 17, 18, 21, 23).
// A stable folder Memory lives in a plugin rules file with a `paths:` glob, and Claude Code loads it natively when
// Claude touches that folder with Read, Edit, Write or NotebookEdit. A checkable folder Memory (an End condition
// or evidence) lives in the recall store with `scope=<glob>`, and the plugin surfaces it right after a tool call
// whose path or command matches it: a reminder for the next step, never prevention. A shell command reaches the
// folder without native loading, so the rules file's Memory comes back as the same reminder, unless it was
// already loaded natively in this session. Each Memory comes back once per session (again after it changes or
// after compaction), the most specific Scope first, at most three per moment, and nothing unrelated.
// Seam 1: the hooks run as registered, with the event JSON of each tool, on a fixture git project. The Read event
// follows the documented PostToolUse shape; the Edit, Write and NotebookEdit ones reuse the recorded PreToolUse inputs.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook } = require('./support/hook');
const { entry } = require('./support/recall-entries');
const { REL: STATE_REL } = require('../solution/scripts/lib/state');

const MIGRATIONS_LINE = 'Never edit an existing migration; add a new one. Why: deployed databases replay them. (Rule by Fixture Dev, 2026-12-05)';
const CHECKOUT_LINE = 'Write a test for every checkout change. Why: payments regressions are costly. (Rule by Fixture Dev, 2026-12-05)';
const SRC_LINE = 'Do not leave console.log in src/. Why: it leaks to customers. (Rule by Fixture Dev, 2026-12-05)';
const DOCS_LINE = 'Write docs in British English. Why: the team agreed. (Rule by Fixture Dev, 2026-12-05)';
const NATIVE_LINE = 'Name migrations NNN_description.sql. Why: the runner sorts them by name. (Rule by Fixture Dev, 2026-12-05)';
const TASK_LINE = 'Release notes follow docs/CHANGELOG-TEMPLATE.md. Why: the release script parses them. (Rule by Fixture Dev, 2026-12-05)';

// Checkable folder Memories: each has an End condition, so it lives in the recall store (ADR 0001).
const MANUAL = 'end="manual:until the schema is frozen"';
const migrations = (extra = MANUAL, text = MIGRATIONS_LINE) => entry({ key: 'no-edit-migrations', scope: 'migrations/**', cues: ['db:migrate', 'prisma migrate'], text, extra });
const checkout = () => entry({ key: 'checkout-tests', scope: 'src/checkout/**', text: CHECKOUT_LINE, extra: MANUAL });
const src = () => entry({ key: 'no-console', scope: 'src/**', text: SRC_LINE, extra: MANUAL });
const docs = () => entry({ key: 'docs-spelling', scope: 'docs/**', text: DOCS_LINE, extra: MANUAL });
const task = () => entry({ key: 'release-notes', scope: 'task', cues: ['release notes', 'changelog'], text: TASK_LINE });
const nativeRule = () =>
  `---\npaths:\n  - "migrations/**"\n---\n\n- ${NATIVE_LINE}\n<!-- agent-recall: key=migration-names kind=rule scope=migrations/** when=2026-12-05 session=1a2b3c4d -->\n`;

function setup(t, { store = [migrations(), checkout(), src(), docs(), task()], rules = true } = {}) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  const ctx = { fx, dataDir, session: crypto.randomUUID() };
  t.after(() => {
    try {
      const hits = findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: fx.secretSources });
      assert.deepEqual(hits, [], 'canary search: no planted secret anywhere the plugin keeps data');
    } finally {
      fx.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
  put(ctx, '.claude/recall/rules.md', store.join(''));
  if (rules) put(ctx, '.claude/rules/agent-recall-migrations.md', nativeRule());
  return ctx;
}

const abs = (ctx, rel) => path.join(ctx.fx.dir, rel);
function put(ctx, rel, content) {
  fs.mkdirSync(path.dirname(abs(ctx, rel)), { recursive: true });
  fs.writeFileSync(abs(ctx, rel), content);
}

/** Runs PostToolUse for one tool call and returns what the plugin added: { context, results }. */
function after(ctx, tool, input) {
  const base = { Read: 'post-tool-read', Bash: 'post-tool-bash', Edit: 'pre-tool-edit', Write: 'pre-tool-write', NotebookEdit: 'pre-tool-notebookedit' }[tool];
  const event = loadEvent(base, { projectDir: ctx.fx.dir, sessionId: ctx.session, overrides: { hook_event_name: 'PostToolUse', tool_input: input } });
  const results = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  for (const r of results) assert.equal(r.status, 0, `a PostToolUse hook exits 0 (advice, never a deny): ${r.stderr}`);
  const contexts = results.map((r) => r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext).filter(Boolean);
  return { context: contexts.join('\n\n'), results };
}
const read = (ctx, rel) => after(ctx, 'Read', { file_path: abs(ctx, rel) });
const edit = (ctx, rel) => after(ctx, 'Edit', { file_path: abs(ctx, rel), old_string: 'a', new_string: 'b' });
const bash = (ctx, command) => after(ctx, 'Bash', { command });

function sessionStart(ctx, source) {
  const event = loadEvent('session-start', { projectDir: ctx.fx.dir, sessionId: ctx.session, overrides: { source } });
  runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
}

// ------------------------------------------------------------------------------------------- P1 and exclusion

test('P1: reading a migration brings the checkable migrations Memory, as a reminder that prevents nothing', (t) => {
  const ctx = setup(t);
  const { context, results } = read(ctx, 'migrations/001_init.sql');
  assert.ok(context.includes(MIGRATIONS_LINE), 'the migrations Memory comes back');
  assert.match(context, /reminder/i, 'stated as a reminder');
  assert.match(context, /not (?:a )?prevent|nothing was prevented|already ran/i, 'stated plainly as not prevention');
  assert.ok(!context.includes('agent-recall:') && !context.includes('key='), 'the visible line only, never the metadata');
  for (const line of [CHECKOUT_LINE, SRC_LINE, DOCS_LINE, TASK_LINE]) assert.ok(!context.includes(line), 'nothing unrelated');
  for (const r of results) assert.ok(!(r.json && (r.json.decision || (r.json.hookSpecificOutput && r.json.hookSpecificOutput.permissionDecision))), 'no decision: advice only');
});

test('P1: every file tool brings it: Edit, Write and NotebookEdit on a path in the folder', (t) => {
  const ctx = setup(t);
  assert.ok(edit(ctx, 'migrations/001_init.sql').context.includes(MIGRATIONS_LINE), 'Edit');
  const ctx2 = setup(t);
  assert.ok(after(ctx2, 'Write', { file_path: abs(ctx2, 'migrations/002_add.sql'), content: 'x' }).context.includes(MIGRATIONS_LINE), 'Write of a new file');
  const ctx3 = setup(t);
  assert.ok(after(ctx3, 'NotebookEdit', { notebook_path: abs(ctx3, 'migrations/check.ipynb') }).context.includes(MIGRATIONS_LINE), 'NotebookEdit');
});

test('exclusion: working in docs/ brings only the docs Memory; a path no Scope covers brings nothing', (t) => {
  const ctx = setup(t);
  const inDocs = edit(ctx, 'docs/README.md').context;
  assert.ok(inDocs.includes(DOCS_LINE));
  for (const line of [MIGRATIONS_LINE, NATIVE_LINE, CHECKOUT_LINE, SRC_LINE, TASK_LINE]) assert.ok(!inDocs.includes(line), 'no unrelated folder Memory');
  const elsewhere = read(ctx, 'package.json');
  assert.equal(elsewhere.context, '', 'nothing for a path no Scope covers');
  assert.equal(bash(ctx, 'make build').context, '', 'nothing for a command that touches no scoped folder');
});

test('a task-scoped or always-scoped Memory never comes back from a path', (t) => {
  const always = entry({ key: 'pm', scope: 'always', text: 'Use pnpm. Why: the lockfile. (Decision by Fixture Dev, 2026-12-05)' });
  const ctx = setup(t, { store: [task(), always], rules: false });
  assert.equal(read(ctx, 'docs/CHANGELOG-TEMPLATE.md').context, '');
  assert.equal(bash(ctx, 'cat docs/CHANGELOG-TEMPLATE.md').context, '', 'not even when the command matches its prompt Cue ("changelog")');
});

// ------------------------------------------------------------------------------------------------ P4: shell

test('P4: a shell edit of a migration brings both the checkable Memory and the rules file\'s, as a reminder', (t) => {
  const ctx = setup(t);
  const { context } = bash(ctx, "sed -i 's/orders/purchases/' migrations/001_init.sql");
  assert.ok(context.includes(MIGRATIONS_LINE), 'the recall-store Memory');
  assert.ok(context.includes(NATIVE_LINE), 'the rules file\'s Memory: the shell is not a native-loading route');
  assert.match(context, /reminder/i);
});

test('P4: shell forms: cat, a quoted path, a folder argument, cd first, an absolute path, a command Cue', (t) => {
  const forms = [
    'cat migrations/001_init.sql',
    'head -n 5 "migrations/001_init.sql"',
    'ls migrations',
    'cd migrations && cat 001_init.sql',
    null, // absolute path, filled in below
    'npm run db:migrate',
  ];
  for (const form of forms) {
    const ctx = setup(t);
    const command = form || `cat ${abs(ctx, 'migrations/001_init.sql')}`;
    assert.ok(bash(ctx, command).context.includes(MIGRATIONS_LINE), `brought by: ${form || 'an absolute path'}`);
  }
});

test('P4: a path outside the project, or in another folder that shares a name, brings nothing', (t) => {
  const ctx = setup(t);
  assert.equal(bash(ctx, 'cat /etc/migrations/001_init.sql').context, '');
  assert.ok(!bash(ctx, 'cat docs/migrations-guide.md').context.includes(MIGRATIONS_LINE), 'a file named like the folder is not in it');
  const search = bash(ctx, 'grep -r orders src').context;
  assert.ok(search.includes(SRC_LINE), 'a search over src/ works in src/');
  assert.ok(!search.includes(CHECKOUT_LINE), 'but targets no deeper folder: src/checkout/ stays silent');
});

// ------------------------------------------------------------------------------------------- N4: no duplicates

test('N4: a file tool loads the rules file natively, so the plugin never injects that Memory for it', (t) => {
  const ctx = setup(t);
  const { context } = read(ctx, 'migrations/001_init.sql');
  assert.ok(!context.includes(NATIVE_LINE), 'Read is a native-loading route: no injection');
});

test('N4 (V1, 2.1.337): a plain cat or head of a file loads its rules natively, so the plugin never injects them', (t) => {
  for (const command of ['cat migrations/001_init.sql', 'head -n 5 "migrations/001_init.sql"']) {
    const ctx = setup(t);
    const { context } = bash(ctx, command);
    assert.ok(!context.includes(NATIVE_LINE), `loaded natively by: ${command}`);
    assert.ok(context.includes(MIGRATIONS_LINE), 'the recall-store Memory still comes back: Claude Code never loads the store');
    assert.ok(!bash(ctx, "sed -i 's/a/b/' migrations/001_init.sql").context.includes(NATIVE_LINE), 'nor after a later shell edit in this session');
  }
});

test('N4 (V1, 2.1.337): a shell command that is not a plain cat or head gets the rules file\'s Memory from the plugin', (t) => {
  for (const command of ["sed -i 's/a/b/' migrations/001_init.sql", 'cat migrations/001_init.sql > /tmp/copy.sql', 'cd migrations && cat 001_init.sql', 'tail -n 5 migrations/001_init.sql']) {
    const ctx = setup(t);
    assert.ok(bash(ctx, command).context.includes(NATIVE_LINE), `not a verified native route: ${command}`);
  }
});

test('N4: once loaded natively in this session, a later shell command in that folder does not inject it again', (t) => {
  const ctx = setup(t);
  read(ctx, 'migrations/001_init.sql');
  const { context } = bash(ctx, "sed -i 's/a/b/' migrations/001_init.sql");
  assert.ok(!context.includes(NATIVE_LINE), 'already loaded natively');
  assert.ok(!context.includes(MIGRATIONS_LINE), 'already recalled in this session');
});

test('N4: each Memory comes back once per session, whatever the route', (t) => {
  const ctx = setup(t);
  assert.ok(bash(ctx, 'cat migrations/001_init.sql').context.includes(MIGRATIONS_LINE));
  assert.equal(read(ctx, 'migrations/001_init.sql').context, '', 'not again for a second access');
  assert.equal(bash(ctx, 'ls migrations').context, '', 'not again for a shell access');
  const other = { ...ctx, session: crypto.randomUUID() };
  assert.ok(read(other, 'migrations/001_init.sql').context.includes(MIGRATIONS_LINE), 'a new session gets it again');
});

test('N4: a recall-store entry whose subject key is also in a rules file is loaded natively, never injected', (t) => {
  const dup = entry({ key: 'migration-names', scope: 'migrations/**', text: 'Duplicate. (Rule by Fixture Dev, 2026-12-05)', extra: MANUAL });
  const ctx = setup(t, { store: [dup] });
  assert.ok(!bash(ctx, 'cat migrations/001_init.sql').context.includes('Duplicate.'));
});

test('N4: a folder Memory a prompt Cue brought is not injected again by the next tool call in that folder', (t) => {
  const ctx = setup(t);
  const event = loadEvent('user-prompt-submit', { projectDir: ctx.fx.dir, sessionId: ctx.session, overrides: { prompt: 'Run prisma migrate for the new column' } });
  const prompt = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir }).map((r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '').join('');
  assert.ok(prompt.includes(MIGRATIONS_LINE), 'the prompt Cue brought it');
  assert.ok(!read(ctx, 'migrations/001_init.sql').context.includes(MIGRATIONS_LINE), 'not again after the Read');
});

// ------------------------------------------------------- V1 fallback: prompt Cues for a rules file's Memory

/** Runs UserPromptSubmit and returns what the plugin added. */
function prompt(ctx, text) {
  const event = loadEvent('user-prompt-submit', { projectDir: ctx.fx.dir, sessionId: ctx.session, overrides: { prompt: text } });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir })
    .map((r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '')
    .join('\n\n');
}

test('V1 fallback: a prompt naming a path in a rules file\'s folder brings its Memory before the action', (t) => {
  const ctx = setup(t);
  const text = prompt(ctx, "Run sed -i 's/orders/purchases/' migrations/001_init.sql");
  assert.ok(text.includes(NATIVE_LINE), 'the rules file\'s Memory, before the uncovered sed -i');
  assert.ok(!text.includes('agent-recall:') && !text.includes('key='), 'the visible line only');
  assert.ok(!bash(ctx, "sed -i 's/orders/purchases/' migrations/001_init.sql").context.includes(NATIVE_LINE), 'and the shell reminder after it does not repeat it');
});

test('V1 fallback: nothing for an unrelated prompt, a bare folder word, or a rules file already loaded natively', (t) => {
  const ctx = setup(t);
  assert.ok(!prompt(ctx, 'How should I name a new migration file?').includes(NATIVE_LINE), 'words alone are no path Cue: native loading or the path brings it');
  assert.ok(!prompt(ctx, 'Change the heading in docs/README.md').includes(NATIVE_LINE), 'another folder');
  assert.ok(!prompt(ctx, 'Write notes about the migrations meeting').includes(NATIVE_LINE), 'a word, not a path');
  read(ctx, 'migrations/001_init.sql');
  assert.ok(!prompt(ctx, 'Now rename the table in migrations/001_init.sql').includes(NATIVE_LINE), 'already loaded natively in this session');
});

test('V1 fallback: once per session, within the shared limit of three, never a rules entry holding a Secret', (t) => {
  const ctx = setup(t);
  assert.ok(prompt(ctx, 'Look at migrations/001_init.sql').includes(NATIVE_LINE));
  assert.ok(!prompt(ctx, 'And migrations/001_init.sql again').includes(NATIVE_LINE), 'not twice in a session');
  const many = [1, 2, 3, 4].map((n) => entry({ key: `t${n}`, scope: 'task', cues: ['look at migrations'], text: `Task rule ${n}. (Rule by Fixture Dev, 2026-12-05)` }));
  const ctx2 = setup(t, { store: many });
  const text = prompt(ctx2, 'Look at migrations/001_init.sql');
  assert.ok((text.match(/^- /gm) || []).length <= 3, `at most three Memories per moment: ${text}`);
  const ctx3 = setup(t, { store: [], rules: false });
  put(ctx3, '.claude/rules/agent-recall-migrations.md', nativeRule().replace(NATIVE_LINE, `Deploy with the key ${ctx3.fx.canaries[0]}.`));
  assert.ok(!prompt(ctx3, 'Look at migrations/001_init.sql').includes(ctx3.fx.canaries[0]), 'a Secret never comes back');
  fs.rmSync(abs(ctx3, '.claude/rules/agent-recall-migrations.md')); // planted on purpose; not something the plugin wrote
});

// ------------------------------------------------------------------------------------------------ P5

test('P5: a Memory that changed, or a session that was compacted, gets it again', (t) => {
  const ctx = setup(t);
  assert.ok(read(ctx, 'migrations/001_init.sql').context.includes(MIGRATIONS_LINE));
  const changed = MIGRATIONS_LINE.replace('add a new one', 'always add a new one');
  put(ctx, '.claude/recall/rules.md', [migrations(MANUAL, changed), docs()].join(''));
  assert.ok(read(ctx, 'migrations/001_init.sql').context.includes(changed), 'after the Memory changed');
  sessionStart(ctx, 'compact');
  assert.ok(read(ctx, 'migrations/001_init.sql').context.includes(changed), 'after compaction');
});

test('a missing working state means a reminder may repeat, never that one is missed', (t) => {
  const ctx = setup(t);
  assert.ok(read(ctx, 'migrations/001_init.sql').context.includes(MIGRATIONS_LINE));
  assert.ok(fs.existsSync(abs(ctx, STATE_REL)), 'the working state was written');
  fs.rmSync(abs(ctx, STATE_REL));
  assert.ok(read(ctx, 'migrations/001_init.sql').context.includes(MIGRATIONS_LINE));
});

// ------------------------------------------------------------------------------------------- N2: overlap

test('N2: overlapping Scopes come most specific first, at most three, nothing unrelated', (t) => {
  const deeper = entry({ key: 'cart-pure', scope: 'src/checkout/cart.js', text: 'Keep cart.js free of I/O. (Rule by Fixture Dev, 2026-12-05)', extra: MANUAL });
  const any = entry({ key: 'any-js', scope: '**/*.js', text: 'Use strict mode in JavaScript. (Rule by Fixture Dev, 2026-12-05)', extra: MANUAL });
  const ctx = setup(t, { store: [src(), any, docs(), checkout(), deeper], rules: false });
  const { context } = edit(ctx, 'src/checkout/cart.js');
  const order = ['Keep cart.js free', CHECKOUT_LINE, SRC_LINE].map((l) => context.indexOf(l));
  assert.ok(order.every((i) => i >= 0), `the three most specific come back: ${context}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'most specific first');
  assert.ok(!context.includes('Use strict mode'), 'the fourth, least specific, is left out (at most three)');
  assert.ok(!context.includes(DOCS_LINE), 'nothing unrelated');
});

// --------------------------------------------------------------------------------------- lifecycle checks

test('an Expired or Stale folder Memory never comes back from a path', (t) => {
  const expired = migrations('end=exists:migrations/001_init.sql');
  const stale = entry({ key: 'checkout-tests', scope: 'src/checkout/**', text: CHECKOUT_LINE, extra: 'evidence=src/checkout/cart.js#0000000000000000' });
  const ctx = setup(t, { store: [expired, stale], rules: false });
  assert.ok(!read(ctx, 'migrations/001_init.sql').context.includes(MIGRATIONS_LINE), 'Expired');
  assert.ok(!edit(ctx, 'src/checkout/cart.js').context.includes(CHECKOUT_LINE), 'Stale');
});

test('a folder Memory holding a Secret never comes back', (t) => {
  const ctx = setup(t, { store: [], rules: false });
  const line = `Deploy migrations with the key ${ctx.fx.canaries[0]}. (Rule by Fixture Dev, 2026-12-05)`;
  fs.writeFileSync(abs(ctx, '.claude/recall/rules.md'), entry({ key: 'deploy-key', scope: 'migrations/**', text: line, extra: MANUAL }));
  const { context } = read(ctx, 'migrations/001_init.sql');
  assert.ok(!context.includes(ctx.fx.canaries[0]));
  // The planted entry holds a canary on purpose; remove it so the canary search checks only what the plugin wrote.
  fs.rmSync(abs(ctx, '.claude/recall/rules.md'));
});
