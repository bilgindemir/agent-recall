'use strict';
// Ticket #16: keep a Decision with who, when and why via /remember.
// Seam 1: the pre-write checks on memory edits (one entry per subject key, the person's text untouched),
// and the /remember skill's own example entry passing them.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook, PLUGIN_ROOT } = require('./support/hook');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const SKILL = path.join(PLUGIN_ROOT, 'skills', 'remember', 'SKILL.md');

const entry = (key, text) => `- ${text}\n<!-- agent-recall: key=${key} kind=decision scope=always when=2026-12-04 session=1a2b3c4d -->`;
const PNPM = entry('package-manager', "Use pnpm, not npm. Why: the team agreed on it at the kickoff. (Decision by Fixture Dev, 2026-12-04)");
const BUN = entry('package-manager', 'Use bun, not pnpm. Why: faster installs. (Decision by Fixture Dev, 2026-12-05; replaces pnpm)');
const SNAKE = entry('api-field-case', 'Keep API fields snake_case. Why: the mobile app expects it. (Decision by Fixture Dev, 2026-12-04)');
const claudeMd = (own, ...entries) => `${own}${BEGIN}\n${entries.join('\n')}\n${END}\n`;
const OWN = '# Shop\n\nMy own notes: keep commits small.\n\n';

function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  t.after(() => {
    try {
      assert.deepEqual(findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: fx.secretSources }), []);
    } finally {
      fx.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
  return { fx, dataDir };
}

function put(ctx, rel, content) {
  const file = path.join(ctx.fx.dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function write(ctx, rel, content) {
  const event = loadEvent('pre-tool-write', { projectDir: ctx.fx.dir, overrides: { tool_input: { file_path: path.join(ctx.fx.dir, rel), content } } });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir })[0];
}

function edit(ctx, rel, oldString, newString) {
  const event = loadEvent('pre-tool-edit', {
    projectDir: ctx.fx.dir,
    overrides: { tool_input: { file_path: path.join(ctx.fx.dir, rel), old_string: oldString, new_string: newString, replace_all: false } },
  });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir })[0];
}

function assertDenied(r, pattern) {
  assert.equal(r.status, 2, `expected a deny (exit 2), got ${r.status}: ${r.stderr}`);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /^Agent Recall: /);
  if (pattern) assert.match(r.stderr, pattern);
  return r.stderr;
}

function assertNoObjection(r) {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr, '');
}

// ---------------------------------------------------------------- one entry per subject key

test('a second entry with an existing subject key is denied, naming the existing entry', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(OWN, PNPM));
  const reason = assertDenied(edit(ctx, 'CLAUDE.md', END, `${BUN}\n${END}`), /package-manager/);
  assert.match(reason, /Use pnpm, not npm/, 'the existing entry is named so Claude can update it in place');
  assert.match(reason, /update (it|that entry) in place/i);
  assertDenied(write(ctx, 'CLAUDE.md', claudeMd(OWN, PNPM, BUN)), /package-manager/);
});

test('an in-place update of an entry keeps one entry per key and gets no objection', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(OWN, PNPM, SNAKE));
  assertNoObjection(edit(ctx, 'CLAUDE.md', PNPM, BUN));
  assertNoObjection(write(ctx, 'CLAUDE.md', claudeMd(OWN, BUN, SNAKE)));
});

test('an entry whose subject key is already kept in another memory location is denied, naming where', (t) => {
  const ctx = setup(t);
  put(ctx, '.claude/recall/decisions.md', `${PNPM}\n`);
  assertDenied(write(ctx, 'CLAUDE.md', claudeMd(OWN, BUN)), /\.claude\/recall\/decisions\.md/);
  put(ctx, 'CLAUDE.md', claudeMd(OWN, SNAKE));
  assertDenied(write(ctx, '.claude/rules/agent-recall-api.md', `${SNAKE}\n`), /CLAUDE\.md/);
});

test('entries with different subject keys are both kept', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(OWN, PNPM));
  assertNoObjection(edit(ctx, 'CLAUDE.md', END, `${SNAKE}\n${END}`));
  assertNoObjection(write(ctx, '.claude/recall/decisions.md', `${entry('tests-need-db', 'Run make db-up before make test. Why: the tests need the database.')}\n`));
});

// ---------------------------------------------------------------- the person's own text

test('a memory edit that also changes the person\'s text outside the plugin block is denied', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(OWN, PNPM));
  const changed = claudeMd(OWN.replace('keep commits small', 'squash everything'), PNPM, SNAKE);
  assertDenied(write(ctx, 'CLAUDE.md', changed), /outside the plugin block/);
  assertDenied(write(ctx, 'CLAUDE.md', claudeMd('', PNPM, SNAKE)), /outside the plugin block/);
});

test('adding the plugin block to an existing CLAUDE.md keeps the person\'s text and gets no objection', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', OWN);
  assertNoObjection(write(ctx, 'CLAUDE.md', claudeMd(OWN, PNPM)));
  assertNoObjection(edit(ctx, 'CLAUDE.md', 'keep commits small.\n', `keep commits small.\n\n${BEGIN}\n${PNPM}\n${END}\n`));
});

test('creating CLAUDE.md with the plugin block, and the person\'s own edits outside it, get no objection', (t) => {
  const ctx = setup(t);
  assertNoObjection(write(ctx, 'CLAUDE.md', claudeMd('# Shop\n\n', PNPM)));
  put(ctx, 'CLAUDE.md', claudeMd(OWN, PNPM));
  assertNoObjection(edit(ctx, 'CLAUDE.md', 'keep commits small', 'keep commits small and focused'));
});

// ---------------------------------------------------------------- the /remember skill

test('the /remember skill exists and carries the shared capture instructions', () => {
  const text = fs.readFileSync(SKILL, 'utf8');
  const front = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(front, 'the skill has frontmatter');
  assert.match(front[1], /^name: remember$/m);
  assert.match(front[1], /^description: .{40,}/m);
  for (const must of [
    /subject key/i, // replace by subject key
    /git config user\.name/, // who is a hint from git
    /narrowest/i, // the narrowest Scope
    /End condition/, // only when stated
    /ask once/i, // a missing reason
    /\.claude\/recall\//, // the three placement rules
    /\.claude\/rules\//,
    /agent-recall:begin/, // the plugin block
    /\[REDACTED\]/, // never a Secret
  ]) {
    assert.match(text, must);
  }
});

test('the skill tells Claude how to write Cues for recall-store entries, matching the metadata the recall reads', () => {
  const text = fs.readFileSync(SKILL, 'utf8');
  assert.match(text, /cues="[^"]+\|[^"]+"/, 'an example of several Cues in one quoted field, separated by |');
  assert.match(text, /paraphrase/i, 'Cues cover the ways a person may ask');
  assert.match(text, /single (common|generic) word/i, 'and avoid matching on one shared word');
});

test('the skill explains Lessons: from a recovered failure or a correction, actionable, nothing raw, evidence-bound, updated not duplicated, never blocking', () => {
  const text = fs.readFileSync(SKILL, 'utf8');
  const lesson = /## Keep a Lesson[\s\S]*?(\n## |$)/.exec(text);
  assert.ok(lesson, 'a section on Lessons');
  const s = lesson[0];
  assert.match(s, /failed[\s\S]*succeeded|recovered/i, 'a recovered failure is where a Lesson comes from');
  assert.match(s, /correction[\s\S]*one Lesson, not also a Decision/i, 'job 4 P2');
  assert.match(s, /actionable/i);
  assert.match(s, /Why:/);
  assert.match(s, /never (?:paste|copy|keep) (?:the )?(?:output|error)/i, 'job 4 N4');
  assert.match(s, /summari[sz]e the error in a few words/i);
  assert.match(s, /token|Secret/);
  assert.match(s, /\.claude\/recall\/lessons\.md/);
  assert.match(s, /kind=lesson/);
  assert.match(s, /evidence=<path>#<fingerprint>|evidence/);
  assert.match(s, /Cues/);
  assert.match(s, /update (that|the existing) (entry|Lesson)/i, 'job 4 P3');
  assert.match(s, /never blocks?/i, 'job 4 N5');
  assert.match(text, /(?:stated it or agreed to it|agreed to it)[^\n]*Lesson|A Lesson may also come from/i, 'the "only when stated" rule leaves room for a Lesson from a recovered failure');
});

test('the skill gives the End condition formats, keeps other wording as manual, and says what to do when a Rule Expired', () => {
  const text = fs.readFileSync(SKILL, 'utf8');
  for (const form of ['merged:<branch>', 'exists:<path>', 'gone:<path>', 'date:<YYYY-MM-DD>', 'end="manual:']) assert.ok(text.includes(form), form);
  assert.match(text, /word for word/i, 'unsupported wording is kept as the person said it');
  assert.match(text, /don't ask (about it )?again|never ask again|not ask about it again/i, 'a manual condition is not re-asked (job 2 N3)');
  const expired = /## [^\n]*Expired[\s\S]*?(\n## |$)/.exec(text);
  assert.ok(expired, 'a section for Expired Rules');
  assert.match(expired[0], /remov/i);
  assert.match(expired[0], /decline/i);
  assert.doesNotMatch(expired[0], /fingerprint|revalidat/i, 'Expired is not Stale');
});

test('the skill explains evidence fingerprints and Revalidation (confirm, update, retire) with provenance kept', () => {
  const text = fs.readFileSync(SKILL, 'utf8');
  assert.match(text, /evidence=<path>#<fingerprint>/, 'the evidence format');
  assert.match(text, /the plugin (tells|gives) you the fingerprint|deny gives the fingerprint/i, 'where the fingerprint comes from');
  assert.match(text, /never .*(\.env|secret-bearing)/i, 'never a secret-bearing file as evidence');
  const reval = /## Revalidat[\s\S]*?(\n## |$)/.exec(text);
  assert.ok(reval, 'a Revalidation section');
  for (const word of [/confirm/i, /update/i, /retire/i, /Stale/, /keep the original who and when/i, /same subject key|in place/i]) assert.match(reval[0], word);
});

test('the skill\'s placement guidance follows ADR 0001: evidence-dependent Memories go to the checked store', () => {
  const text = fs.readFileSync(SKILL, 'utf8');
  const stable = /\*\*Stable, whole-project\*\*[^\n]*/.exec(text);
  assert.ok(stable, 'the stable whole-project rule is stated');
  assert.match(stable[0], /no checkable evidence|nothing in the repo to check/i, 'stable means no End condition and no checkable evidence');
  const checkable = /\*\*Everything checkable:\*\*[^\n]*/.exec(text);
  assert.ok(checkable, 'the checkable rule is stated');
  assert.match(checkable[0], /evidence/i, 'a Memory resting on repo evidence is checkable');
  assert.match(checkable[0], /lockfile|file in the repo/i, 'with a concrete example of evidence');
  assert.match(checkable[0], /\.claude\/recall\//);
});

test('the skill\'s example entry passes the pre-write checks unchanged', (t) => {
  const ctx = setup(t);
  const text = fs.readFileSync(SKILL, 'utf8');
  const example = /```markdown\n([\s\S]*?)```/.exec(text);
  assert.ok(example, 'the skill shows an example entry in a markdown code block');
  assert.match(example[1], /<!-- agent-recall: key=[a-z0-9-]+ kind=decision /);
  put(ctx, 'CLAUDE.md', OWN);
  assertNoObjection(write(ctx, 'CLAUDE.md', `${OWN}${example[1]}`));
});

test('the skill gives the two check forms and the blocking mark, and leaves lifting a Block to the person (#24, ADR 0006)', () => {
  const text = fs.readFileSync(SKILL, 'utf8');
  assert.match(text, /check=write:<glob>/);
  assert.match(text, /check=run:"<words>"/);
  assert.match(text, /block=<today's date>/);
  assert.match(text, /Only a Rule can, never a Lesson or a Decision/);
  assert.match(text, /Never invent a check/);
  assert.match(text, /Only the person lifts a Block/);
  assert.match(text, /Don't remove or loosen a mark or a check yourself/);
  const example = /```markdown\n(- Never edit dist\/[^\n]*\n<!-- agent-recall: [^\n]*check=write:dist\/\*\* -->)\n```/.exec(text);
  assert.ok(example, 'an example Rule with a check');
  assert.ok(require('../solution/scripts/lib/checks').readCheck(example[1].split('\n')[1]).check, 'the example check parses');
});
