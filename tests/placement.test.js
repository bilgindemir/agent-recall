'use strict';
// Ticket #31, Seam 1: where a Memory is kept and what kind it is, checked deterministically right after a memory
// edit, the same way for automatic capture and for an explicit /remember (both keep a Memory with Write or Edit).
// The check is advice after the edit (nothing is blocked): it names the entry by subject key and says where it
// belongs, with the exact evidence= to write. Every test ends with the canary search.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook } = require('./support/hook');
const { currentFingerprint } = require('../solution/scripts/lib/lifecycle');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const MAKEFILE = 'db-up:\n\tdocker compose up -d db\n\ntest:\n\tnode --test\n\nbuild:\n\tnode build.js\n';
const PACKAGE = JSON.stringify({ name: 'shop', scripts: { test: 'node --test', lint: 'eslint .', 'db:migrate': 'node migrate.js' } }, null, 2);

function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  const ctx = { fx, dataDir, session: `a1b2c3d4-${Math.random().toString(16).slice(2, 6)}-4000-8000-000000000031` };
  t.after(() => {
    try {
      const hits = findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: fx.secretSources });
      assert.deepEqual(hits, [], 'canary search: no planted secret anywhere the plugin keeps data');
    } finally {
      fx.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
  put(ctx, 'Makefile', MAKEFILE);
  put(ctx, 'package.json', PACKAGE);
  for (const dir of ['migrations', 'src', 'tests', 'docs']) fs.mkdirSync(abs(ctx, dir), { recursive: true });
  put(ctx, 'migrations/001_init.sql', 'CREATE TABLE orders (id INTEGER);\n');
  put(ctx, 'CLAUDE.md', `# Shop\n\nOur own notes.\n\n${BEGIN}\n${END}\n`);
  return ctx;
}

const abs = (ctx, rel) => path.join(ctx.fx.dir, rel);
function put(ctx, rel, content) {
  fs.mkdirSync(path.dirname(abs(ctx, rel)), { recursive: true });
  fs.writeFileSync(abs(ctx, rel), content);
}
const contextOf = (results) => results.map((r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '').join('\n\n');

/** An entry as the remember skill writes it. */
const entry = ({ key, kind = 'rule', scope = 'always', text, extra = '' }) =>
  `- ${text}\n<!-- agent-recall: ${[`key=${key}`, `kind=${kind}`, `scope=${scope}`, 'when=2026-12-05', 'session=a1b2c3d4', extra].filter(Boolean).join(' ')} -->\n`;

function prompt(ctx, text) {
  const event = loadEvent('user-prompt-submit', { projectDir: ctx.fx.dir, sessionId: ctx.session, overrides: { prompt: text } });
  return contextOf(runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir }));
}

/** Keeps `text` in a memory file the way Claude does (the file changes, then PostToolUse runs) and returns the plugin's context. */
function keep(ctx, rel, text, { tool = 'Edit' } = {}) {
  let input;
  if (rel === 'CLAUDE.md') {
    const before = fs.readFileSync(abs(ctx, rel), 'utf8');
    put(ctx, rel, before.replace(END, `${text}${END}`));
    input = tool === 'Edit' ? { file_path: abs(ctx, rel), old_string: END, new_string: `${text}${END}` } : { file_path: abs(ctx, rel), content: fs.readFileSync(abs(ctx, rel), 'utf8') };
  } else {
    const before = fs.existsSync(abs(ctx, rel)) ? fs.readFileSync(abs(ctx, rel), 'utf8') : '';
    put(ctx, rel, before + text);
    input = { file_path: abs(ctx, rel), content: before + text };
    tool = 'Write';
  }
  const event = loadEvent('post-tool-read', { projectDir: ctx.fx.dir, sessionId: ctx.session, overrides: { tool_name: tool, tool_input: input, tool_response: {} } });
  return contextOf(runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir }));
}

const DB_UP = 'Run make db-up before running the tests. Why: the tests need the database. (Rule by Fixture Dev, 2026-12-05)';

// ----------------------------------------------- priority 1: evidence-dependent command Memories go to the store

test('a command Memory resting on a Makefile target, kept in CLAUDE.md, is pointed to the recall store with its exact evidence', (t) => {
  const ctx = setup(t);
  const text = keep(ctx, 'CLAUDE.md', entry({ key: 'db-up-before-tests', text: DB_UP }));
  const fp = currentFingerprint(ctx.fx.dir, 'Makefile', []).fingerprint;
  assert.match(text, /"db-up-before-tests"/);
  assert.match(text, /make db-up/);
  assert.ok(text.includes(`evidence=Makefile#${fp}`), `the exact evidence to write: ${text}`);
  assert.match(text, /\.claude\/recall\//);
  assert.match(text, /remove it from CLAUDE\.md first/i);
  assert.match(text, /nothing was blocked/i);
});

test('a script from package.json counts too, and so does a store entry missing its evidence', (t) => {
  const ctx = setup(t);
  const text = keep(ctx, '.claude/recall/rules.md', entry({ key: 'lint-first', scope: 'task', text: 'Run npm run lint before committing. Why: CI rejects lint errors. (Rule by Fixture Dev, 2026-12-05)', extra: 'cues="commit|before committing"' }));
  const fp = currentFingerprint(ctx.fx.dir, 'package.json', []).fingerprint;
  assert.ok(text.includes(`evidence=package.json#${fp}`), text);
  assert.doesNotMatch(text, /remove it from/i, 'already in the store: only the evidence is missing');
});

test('kept in the store with its evidence, a command Memory gets no placement advice', (t) => {
  const ctx = setup(t);
  const fp = currentFingerprint(ctx.fx.dir, 'Makefile', []).fingerprint;
  const text = keep(ctx, '.claude/recall/rules.md', entry({ key: 'db-up-before-tests', scope: 'task', text: DB_UP, extra: `cues="run the tests|test suite" evidence=Makefile#${fp}` }));
  assert.doesNotMatch(text, /placement/i);
});

test('a command the repo does not define is not evidence: no advice', (t) => {
  const ctx = setup(t);
  const text = keep(ctx, 'CLAUDE.md', entry({ key: 'no-force-push', text: 'Never run git push --force on main. Why: others build on it. (Rule by Fixture Dev, 2026-12-05)' }));
  assert.doesNotMatch(text, /placement/i);
  const deploy = keep(ctx, 'CLAUDE.md', entry({ key: 'deploy-friday', text: 'Never run make deploy on a Friday. Why: nobody is on call. (Rule by Fixture Dev, 2026-12-05)' }));
  assert.doesNotMatch(deploy, /placement/i, 'the Makefile defines no deploy target');
});

// -------------------------------------- priority 2: a folder Rule doesn't become a whole-project Memory in CLAUDE.md

test('a Rule about one folder, kept as whole-project in CLAUDE.md, is pointed to a rules file for that folder', (t) => {
  const ctx = setup(t);
  const text = keep(ctx, 'CLAUDE.md', entry({ key: 'migrations-append-only', text: 'Never edit an existing migration; add a new one instead. Why: deployed databases replay them. (Rule by Fixture Dev, 2026-12-05)' }));
  assert.match(text, /"migrations-append-only"/);
  assert.match(text, /scope=migrations\/\*\*/);
  assert.match(text, /\.claude\/rules\/agent-recall-[a-z-]+\.md/);
  assert.match(text, /paths:/);
});

test('a Rule given a folder or task Scope but kept in CLAUDE.md, which loads everywhere, is pointed to the place that honours it', (t) => {
  // Found replaying #31's real-session edits: the guard lets these into the CLAUDE.md block, where the Scope means nothing.
  const ctx = setup(t);
  const folder = keep(ctx, 'CLAUDE.md', entry({ key: 'migrations-append-only', scope: 'migrations/**', text: 'Never edit an existing migration. Why: deployed databases replay them. (Rule by Fixture Dev, 2026-12-05)' }));
  assert.match(folder, /"migrations-append-only"/);
  assert.match(folder, /\.claude\/rules\/agent-recall-migrations\.md/);
  assert.match(folder, /paths:/);
  assert.match(folder, /remove it from CLAUDE\.md first/i);
  const ctx2 = setup(t);
  const task = keep(ctx2, 'CLAUDE.md', entry({ key: 'release-notes', scope: 'task', extra: ' cues="release notes"', text: 'Write release notes in the past tense. Why: house style. (Rule by Fixture Dev, 2026-12-05)' }));
  assert.match(task, /"release-notes"/);
  assert.match(task, /\.claude\/recall\/rules\.md/);
  const ctx3 = setup(t);
  const inRules = keep(ctx3, '.claude/rules/agent-recall-migrations.md', `---\npaths:\n  - "migrations/**"\n---\n${entry({ key: 'migrations-append-only', scope: 'migrations/**', text: 'Never edit an existing migration. Why: deployed databases replay them. (Rule by Fixture Dev, 2026-12-05)' })}`, { tool: 'Write' });
  assert.doesNotMatch(inRules, /placement/i, 'in its rules file it is where it belongs');
});

test('a folder named by path counts; a generic word that is also a folder name does not', (t) => {
  const ctx = setup(t);
  assert.match(keep(ctx, 'CLAUDE.md', entry({ key: 'no-console', text: 'Do not leave console.log in src/. Why: it leaks to customers. (Rule by Fixture Dev, 2026-12-05)' })), /scope=src\/\*\*/);
  const ctx2 = setup(t);
  assert.doesNotMatch(keep(ctx2, 'CLAUDE.md', entry({ key: 'tests-before-push', text: 'Run the tests before every push. Why: CI is slow. (Rule by Fixture Dev, 2026-12-05)' })), /placement/i);
});

// ---------------------------------------------------- stable, genuinely project-wide Decisions keep working

test('stable whole-project Decisions in CLAUDE.md get no advice', (t) => {
  const ctx = setup(t);
  for (const [key, line] of [
    ['package-manager', 'Use pnpm, not npm. Why: the team agreed at the kickoff. (Decision by Fixture Dev, 2026-12-05)'],
    ['database', 'Stick with Postgres. Why: the team knows it. (Decision by Fixture Dev, 2026-12-05)'],
    ['time-zones', 'Store times in UTC. Why: users are in many time zones. (Decision by Fixture Dev, 2026-12-05)'],
    ['migration-format', 'Write migrations in plain SQL. Why: the DBAs review them. (Decision by Fixture Dev, 2026-12-05)'],
  ]) {
    assert.doesNotMatch(keep(ctx, 'CLAUDE.md', entry({ key, kind: 'decision', text: line })), /placement/i, key);
  }
});

// ------------------------------------------------- priority 3: a correction of a project fact is one Lesson

const PORT_DECISION = entry({ key: 'dev-server-port', kind: 'decision', text: 'The dev server runs on port 5173. Why: corrected by the person. (Decision by Fixture Dev, 2026-12-05)' });
const PORT_LESSON = entry({ key: 'dev-server-port', kind: 'lesson', text: 'The dev server runs on port 5173, not 3000. Why: corrected by the person. (Lesson by Fixture Dev, 2026-12-05)' });

test('automatic capture: a correction is nudged as one Lesson in the store, and a Decision kept for it gets advice', (t) => {
  const ctx = setup(t);
  const nudge = prompt(ctx, 'No, the dev server is on 5173, not 3000.');
  assert.match(nudge, /correction/i);
  assert.match(nudge, /kind=lesson/);
  assert.match(nudge, /\.claude\/recall\/lessons\.md/);
  const text = keep(ctx, 'CLAUDE.md', PORT_DECISION);
  assert.match(text, /"dev-server-port"/);
  assert.match(text, /kind=lesson/);
  assert.match(text, /\.claude\/recall\/lessons\.md/);
});

test('explicit /remember: the same correction gets the same advice, and the right Lesson gets none', (t) => {
  const ctx = setup(t);
  prompt(ctx, '/remember No, the dev server is on 5173, not 3000.');
  assert.match(keep(ctx, 'CLAUDE.md', PORT_DECISION), /kind=lesson/);
  const ctx2 = setup(t);
  prompt(ctx2, '/remember No, the dev server is on 5173, not 3000.');
  assert.doesNotMatch(keep(ctx2, '.claude/recall/lessons.md', PORT_LESSON), /placement/i);
  const ctx3 = setup(t);
  prompt(ctx3, '/remember No, the dev server is on 5173, not 3000.');
  assert.match(keep(ctx3, 'CLAUDE.md', PORT_LESSON), /\.claude\/recall\/lessons\.md/, 'a Lesson, but in CLAUDE.md: it goes in the store');
});

test('a Decision after a prompt that is not a correction is left alone', (t) => {
  const ctx = setup(t);
  prompt(ctx, "Let's stick with Postgres, the team knows it.");
  assert.doesNotMatch(keep(ctx, 'CLAUDE.md', entry({ key: 'database', kind: 'decision', text: 'Stick with Postgres. Why: the team knows it. (Decision by Fixture Dev, 2026-12-05)' })), /placement/i);
});

// ------------------------------------------------------------------------------------------- boundaries

test('only memory edits are checked; the advice quotes no visible text beyond the command and never a Secret', (t) => {
  const ctx = setup(t);
  put(ctx, 'notes.md', 'x\n');
  const event = loadEvent('post-tool-read', { projectDir: ctx.fx.dir, sessionId: ctx.session, overrides: { tool_name: 'Write', tool_input: { file_path: abs(ctx, 'notes.md'), content: entry({ key: 'x', text: DB_UP }) }, tool_response: {} } });
  assert.equal(contextOf(runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir })), '', 'not a memory file');
  const text = keep(ctx, 'CLAUDE.md', entry({ key: 'db-up-before-tests', text: DB_UP }));
  assert.ok(!text.includes('the tests need the database'), 'the why is not quoted back');
});
