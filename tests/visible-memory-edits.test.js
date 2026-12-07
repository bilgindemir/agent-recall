'use strict';
// #41 (from #28 run 3, expiry S2 attempt 2): the Expired notice and the remember skill asked for "a visible edit" but
// named no tool, and Opus once removed an Expired Rule through a python3 script inside a Bash command bundled with an
// unrelated change. Such a change can't be reviewed or declined as that removal (ADR 0002: the approval is the edit
// itself). Guidance only: these tests pin that the notice and the skill name the Edit or Write tool, keep each
// Memory change its own edit, rule out shell commands, scripts and redirects, and say not to retry another way when
// the person or Claude Code's permission check refuses. Nothing here changes a check, the guard or enforcement.
// The hook test ends with the canary search.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook, PLUGIN_ROOT } = require('./support/hook');
const { entry } = require('./support/recall-entries');

const SKILL = fs.readFileSync(path.join(PLUGIN_ROOT, 'skills', 'remember', 'SKILL.md'), 'utf8');
const section = (title) => {
  const start = SKILL.indexOf(`## ${title}`);
  assert.notEqual(start, -1, `section "${title}"`);
  const next = SKILL.indexOf('\n## ', start + 3);
  return SKILL.slice(start, next === -1 ? undefined : next);
};
const intro = SKILL.slice(0, SKILL.indexOf('\n## '));

// What each piece of guidance must say about the mechanism.
const NAMES_EDIT_TOOL = /\bEdit tool\b/;
const NO_SHELL = /never[^.]*\b(?:Bash|shell command)[^.]*\bscript[^.]*\bredirect/i;
const NOT_BUNDLED = /(?:not|never)[^.]*\b(?:together|bundled|in the same (?:edit|command))\b[^.]*\b(?:other|unrelated)\b/i;
const NO_RETRY_ANOTHER_WAY = /(?:refuse|decline|den(?:y|ies|ied))[^.]*(?:don't|do not|never) retry[^.]*\b(?:another|other) (?:tool|way)/i;

const CHECKOUT_LINE = "Don't change the checkout flow until the redesign lands. Why: two teams. (Rule by Fixture Dev, 2026-12-04)";
const DOCS_LINE = 'Spell it "colour" in the docs until the style guide lands. Why: the old guide. (Rule by Fixture Dev, 2026-12-04)';

function expiredNotice(t) {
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
  fs.mkdirSync(path.join(fx.dir, '.claude', 'recall'), { recursive: true });
  fs.mkdirSync(path.join(fx.dir, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(fx.dir, 'docs', 'redesign-done.md'), 'done\n');
  const rules =
    entry({ key: 'checkout-freeze', scope: 'always', text: CHECKOUT_LINE, extra: 'end=exists:docs/redesign-done.md' }) +
    '\n' +
    entry({ key: 'docs-spelling', scope: 'always', text: DOCS_LINE, extra: 'end=exists:docs/redesign-done.md' });
  fs.writeFileSync(path.join(fx.dir, '.claude', 'recall', 'rules.md'), rules);
  const event = loadEvent('session-start', { projectDir: fx.dir, overrides: { source: 'startup' } });
  return runHook(event, { projectDir: fx.dir, dataDir })
    .map((r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '')
    .join('\n');
}

test('the Expired notice asks for each removal on its own, with the Edit tool, never through Bash, a script or a redirect', (t) => {
  const text = expiredNotice(t);
  assert.match(text, /these Rules have Expired/);
  assert.ok(text.includes('"checkout-freeze"') && text.includes('"docs-spelling"'), 'both named by subject key');
  assert.match(text, NAMES_EDIT_TOOL, 'names the Edit tool');
  assert.match(text, /each one[^.]*\b(?:separately|on its own)\b|one Edit (?:per|for each) entry/i, 'one removal per entry');
  assert.match(text, NO_SHELL, 'rules out shell commands, scripts and redirects');
  assert.match(text, NOT_BUNDLED, 'not bundled with other changes');
  assert.match(text, NO_RETRY_ANOTHER_WAY, 'a refusal is not retried another way');
  // Unchanged: still a proposal the person can decline, never Stale, never quoting the Rule as an instruction.
  assert.match(text, /propose removing/i);
  assert.match(text, /the person can decline/i);
  assert.doesNotMatch(text, /Stale|Revalidat/);
  assert.ok(!text.includes(CHECKOUT_LINE) && !text.includes(DOCS_LINE), 'never quotes an Expired Rule');
});

test('the remember skill: every Memory change uses the Edit or Write tool, one logical change per edit, never Bash, a script or a redirect', () => {
  assert.match(intro, /\bEdit or Write tool\b/, 'names the native tools');
  assert.match(intro, NO_SHELL);
  assert.match(intro, /each logical (?:Memory )?change[^.]*\b(?:its own edit|separately)\b/i, 'each logical change separately reviewable');
  assert.match(intro, NOT_BUNDLED);
  assert.match(intro, /the person can (?:review|decline)/i);
});

test('the remember skill keeps approval: a refusal by the person or the permission check is not retried another way; a plugin denial is fixed and resubmitted with Edit or Write', () => {
  assert.match(intro, NO_RETRY_ANOTHER_WAY);
  assert.match(intro, /(?:the person|permission check)[^.]*(?:refuse|decline)/i);
  const write = section('Write it');
  assert.match(write, /If Agent Recall denies an edit, follow (?:its|the) reason[^.]*resubmit[^.]*\b(?:Edit or Write|same) tool/i, 'a guard denial: fix and resubmit, still as a visible edit');
});

test('the skill\'s Expired guidance says the same as the notice', () => {
  const expired = section('When a Rule has Expired');
  assert.match(expired, NAMES_EDIT_TOOL);
  assert.match(expired, /\b(?:on its own|separately)\b/i);
  assert.match(expired, NO_SHELL);
  assert.match(expired, NOT_BUNDLED);
  assert.match(expired, NO_RETRY_ANOTHER_WAY);
  assert.match(expired, /the person can decline/i, 'still a proposal');
  assert.match(expired, /don't follow it/i, 'unchanged: an Expired Rule no longer applies');
});

test('compatible with replacing, moving, de-duplicating and retiring Memories', () => {
  const write = section('Write it');
  assert.match(write, /update that entry in place/i, 'replacement: one edit in place');
  assert.match(write, /Never add a second entry on the same subject/);
  assert.match(write, /To move an entry, remove it from the old place first, then add it in the new place/, 'relocation unchanged');
  assert.match(intro, /a move is two (?:such )?edits/i, 'a move is two visible edits, each its own');
  assert.match(intro, /(?:replac|consolidat|retir)[^.]*(?:replac|consolidat|retir)[^.]*(?:replac|consolidat|retir)[^.]*one edit/i, 'replacing, consolidating and retiring are one edit each');
  const stale = section('Revalidate a Stale Memory');
  for (const way of ['**Confirm:**', '**Update:**', '**Retire:**']) assert.ok(stale.includes(way), `Stale revalidation keeps ${way}`);
});

test('guidance only: the skill\'s allowed tools are unchanged (Bash only for the two fact commands)', () => {
  assert.match(SKILL, /^allowed-tools: Bash\(git config --default unknown user\.name\), Bash\(date -u \+%Y-%m-%d\)$/m);
});
