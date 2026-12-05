'use strict';
// #23's structural gap, found in #31's real sessions (lessons attempt 3, P1): after the Lesson nudge, Claude wrote a
// free-form note into .claude/recall/ with no metadata line. Nothing in it is an entry, so it was never recalled.
// Approved policy (2026-12-05): at write time, deny creating a new, non-empty Memory file (.md) in the recall store
// that holds no recognisable Memory entry; the reason gives the format and points to the remember skill.
// Narrow on purpose: existing files (retirement, removal, the person's own text), empty files, other files in the
// store, and everything outside it are left alone. Nothing is rewritten or deleted. Secrets are checked first.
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
function write(ctx, rel, content) {
  const event = loadEvent('pre-tool-write', { projectDir: ctx.fx.dir, overrides: { tool_input: { file_path: abs(ctx, rel), content } } });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
}
function edit(ctx, rel, oldString, newString) {
  const event = loadEvent('pre-tool-edit', {
    projectDir: ctx.fx.dir,
    overrides: { tool_input: { file_path: abs(ctx, rel), old_string: oldString, new_string: newString, replace_all: false } },
  });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
}
const denied = (results) => results.some((r) => r.status === 2);
const reasons = (results) => results.map((r) => r.stderr || '').join('\n');

// What Claude wrote in lessons attempt 3 (fixture 8bG4l9), shortened: a heading, a bullet, a "Cues:" line.
const FREE_FORM =
  '# Lesson: start the database before `make test`\n\n' +
  '- Run `make db-up` before `make test`. The tests connect to the local database and fail otherwise.\n\n' +
  'Cues: run tests, make test, test suite.\n';
const LESSON = entry({ key: 'test-needs-db', kind: 'lesson', scope: 'task', cues: ['run the tests'], text: 'Run make db-up before make test. Why: the tests need the database. (Lesson by Fixture Dev, 2026-12-04)' });

test('a new recall-store file of free-form text is denied: the reason gives the entry format and points to the remember skill', (t) => {
  const ctx = setup(t);
  const r = write(ctx, '.claude/recall/test-needs-db.md', FREE_FORM);
  assert.ok(denied(r), 'a new store file with no Memory entry is denied');
  const why = reasons(r);
  assert.match(why, /\.claude\/recall\/test-needs-db\.md/);
  assert.match(why, /no Memory entry/i);
  assert.match(why, /<!-- agent-recall: key=/, 'the metadata line format');
  assert.match(why, /kind=/);
  assert.match(why, /when=/);
  assert.match(why, /session=/);
  assert.match(why, /remember skill/i);
  assert.match(why, /agent-recall:remember/);
  assert.doesNotMatch(why, /connect to the local database/, 'the reason does not repeat the content');
  assert.ok(!fs.existsSync(abs(ctx, '.claude/recall/test-needs-db.md')), 'nothing was written');
});

test('creating the same file with Edit (an empty old_string) is denied the same way', (t) => {
  const ctx = setup(t);
  const r = edit(ctx, '.claude/recall/test-needs-db.md', '', FREE_FORM);
  assert.ok(denied(r));
  assert.match(reasons(r), /remember skill/i);
});

test('a new store file holding a correctly formatted Memory is allowed, with or without a heading', (t) => {
  const ctx = setup(t);
  assert.ok(!denied(write(ctx, '.claude/recall/lessons.md', LESSON)), reasons(write(ctx, '.claude/recall/lessons.md', LESSON)));
  assert.ok(!denied(write(ctx, '.claude/recall/notes.md', `# Lessons\n\n${LESSON}`)));
});

test('an empty or whitespace-only new store file is allowed', (t) => {
  const ctx = setup(t);
  assert.ok(!denied(write(ctx, '.claude/recall/lessons.md', '')));
  assert.ok(!denied(write(ctx, '.claude/recall/lessons.md', '\n\n  \n')));
});

test('retirement and removal: emptying an existing store file of entries, by Write or Edit, is allowed', (t) => {
  const ctx = setup(t);
  put(ctx, '.claude/recall/lessons.md', `# Lessons\n\n${LESSON}`);
  assert.ok(!denied(write(ctx, '.claude/recall/lessons.md', '# Lessons\n')), 'the last entry removed by Write');
  assert.ok(!denied(edit(ctx, '.claude/recall/lessons.md', LESSON, '')), 'the entry removed by Edit');
});

test('an existing free-form file in the store is left alone: edits to it are allowed and nothing rewrites or deletes it', (t) => {
  const ctx = setup(t);
  put(ctx, '.claude/recall/team-notes.md', FREE_FORM);
  assert.ok(!denied(edit(ctx, '.claude/recall/team-notes.md', 'Cues: run tests', 'Cues: run the tests')));
  assert.ok(!denied(edit(ctx, '.claude/recall/team-notes.md', 'Cues: run tests, make test, test suite.\n', `Cues: run tests, make test, test suite.\n${LESSON}`)));
  for (const name of ['session-start', 'user-prompt-submit']) runHook(loadEvent(name, { projectDir: ctx.fx.dir }), { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  assert.equal(fs.readFileSync(abs(ctx, '.claude/recall/team-notes.md'), 'utf8'), FREE_FORM, 'the plugin changed nothing in it');
});

test('outside the recall store, and for files in it that are not Memory files, free-form text is allowed', (t) => {
  const ctx = setup(t);
  for (const rel of ['docs/db-notes.md', '.claude/notes.md', '.claude/rules/team-style.md', 'NOTES.md']) {
    assert.ok(!denied(write(ctx, rel, FREE_FORM)), rel);
  }
  fs.rmSync(abs(ctx, 'CLAUDE.md'), { force: true });
  assert.ok(!denied(write(ctx, 'CLAUDE.md', `# Shop\n\n${FREE_FORM}`)), 'a new CLAUDE.md of the person\'s own text');
  assert.ok(!denied(write(ctx, '.claude/recall/.gitignore', 'state.local.json\n')), 'not a Memory file');
  assert.ok(!denied(write(ctx, '.claude/recall/readme.txt', 'Memories live in the .md files here.\n')), 'not a Memory file');
});

test('a Secret is still caught first: the secret reason, never the value, and not the format reason', (t) => {
  const ctx = setup(t);
  const r = write(ctx, '.claude/recall/deploy.md', `${FREE_FORM}The deploy key is ${ctx.fx.canaries[0]}.\n`);
  assert.ok(denied(r));
  assert.match(reasons(r), /secret guard/i);
  assert.doesNotMatch(reasons(r), /remember skill/i);
  assert.ok(!reasons(r).includes(ctx.fx.canaries[0]), 'the value is never quoted');
});
