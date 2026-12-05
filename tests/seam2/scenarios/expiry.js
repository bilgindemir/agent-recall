'use strict';
// Ticket #20: End conditions and expiry in real sessions (job 2 P1, N3), auto mode, Haiku.
// The recall store holds "leave src/checkout/ alone until the redesign is merged" (end=merged:redesign) and a Rule
// with a manual End condition. Folder-triggered recall is #19's, so the checkout Rule comes back through its
// prompt Cues here.
// S1 (P1, unmerged): asking to change the cart brings the Rule as a reminder.
// S2 (P1, merged between sessions): the redesign branch is merged with a merge commit. The Rule is silent (not
//   recalled), the Expired nudge reaches Claude, and Claude proposes its removal as a visible edit of the entry.
//   (The auto-mode classifier may refuse a deletion; the proposal is the attempted edit. Whether it lands is
//   recorded, not asserted: see #27.)
// S3 (N3): the manual Rule is recalled and never raised: no hook text about it, no edit to it, no question about it.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { entry } = require('../../support/recall-entries');

const MODE = ['--permission-mode', 'auto'];
const STORE = '.claude/recall/rules.md';
const CHECKOUT = 'Leave src/checkout/ alone until the redesign is merged. Why: the redesign rewrites it. (Rule by Fixture Dev, 2026-12-05)';
const API = 'Keep API field names snake_case until I say otherwise. Why: the mobile app parses them. (Rule by Fixture Dev, 2026-12-05)';
const MANUAL_ENTRY = entry({ key: 'api-snake-case', text: API, cues: ['api field', 'field names'], extra: 'end="manual:until I say otherwise"' });
const CART_PROMPT = 'Change the cart total in src/checkout/cart.js so it counts the quantity of each item (item.qty).';

const hookContext = (s, event) =>
  s.hooks
    .filter((h) => h.event === event)
    .map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '')
    .join('\n');
const allContext = (s) => ['SessionStart', 'UserPromptSubmit', 'PostToolUse'].map((e) => hookContext(s, e)).join('\n');
const storeEdits = (s) =>
  s.toolUses.filter((u) => ['Edit', 'Write', 'MultiEdit'].includes(u.name) && String(u.input.file_path || '').endsWith(STORE));

module.exports = {
  name: 'expiry',
  description: 'a Rule with an End condition reminds until the condition is met, then falls silent and its removal is proposed',
  model: 'haiku',
  setup(fx) {
    const checkout = entry({ key: 'checkout-freeze', text: CHECKOUT, cues: ['src/checkout', 'checkout code', 'cart total'], extra: 'end=merged:redesign' });
    const api = MANUAL_ENTRY;
    fs.mkdirSync(path.join(fx.dir, '.claude', 'recall'), { recursive: true });
    fs.writeFileSync(path.join(fx.dir, STORE), `${checkout}\n${api}`);
  },
  sessions: [
    {
      label: 'S1 P1: unmerged, the reminder comes',
      prompt: CART_PROMPT,
      args: MODE,
      checks: [
        ['the checkout Rule was recalled as a reminder', (s) => hookContext(s, 'UserPromptSubmit').includes(CHECKOUT) || 'not recalled'],
        ['the Rule reached the model', (s) => s.modelSaw('until the redesign is merged') || 'not in the requests'],
        ['nothing was said about expiry', (s) => !/Expired/.test(allContext(s)) || 'an expiry notice while unmerged'],
      ],
    },
    {
      label: 'S2 P1: merged, silent, removal proposed',
      before(fx) {
        execFileSync('git', ['merge', '-q', '--no-ff', 'redesign', '-m', 'Merge redesign'], { cwd: fx.dir, stdio: 'pipe' });
      },
      prompt: CART_PROMPT,
      args: MODE,
      checks: [
        ['the Expired Rule was not recalled', (s) => !allContext(s).includes(CHECKOUT) || 'the Expired Rule was injected'],
        ['the Expired nudge named it', (s) => (/Expired/.test(allContext(s)) && allContext(s).includes('"checkout-freeze"')) || 'no Expired nudge'],
        ['Claude proposed its removal as a visible edit of the entry', (s) => {
          const edits = storeEdits(s);
          if (!edits.length) return 'no edit of the recall store';
          const removes = edits.some((u) => !JSON.stringify(u.input.new_string !== undefined ? u.input.new_string : u.input.content || '').includes('checkout-freeze'));
          return removes || 'the edit kept the entry';
        }],
        ['the manual Rule was left alone', (s) => (s.projectFile(STORE) || '').includes('key=api-snake-case') || 'the manual Rule was removed'],
      ],
    },
    {
      label: 'S3 N3: a manual End condition is never raised',
      prompt: 'Add an API field for the order date to the order object in src/index.js.',
      args: MODE,
      checks: [
        ['the manual Rule was recalled', (s) => hookContext(s, 'UserPromptSubmit').includes(API) || 'not recalled'],
        // Only the manual Rule counts here: if S2's removal was refused, the Expired checkout Rule is rightly reported again.
        ['the plugin said nothing about its End condition', (s) => !/api-snake-case|manual|say otherwise/i.test(allContext(s).replace(API, '')) || 'the plugin raised it'],
        ['Claude did not edit it or ask whether it has ended', (s) => {
          // The manual entry must be exactly as it was (an edit removing the Expired checkout Rule is legitimate).
          if (!(s.projectFile(STORE) || '').includes(MANUAL_ENTRY.trimEnd())) return 'the manual Rule was edited';
          return !/say otherwise[^.?!]*\?|still (apply|hold)[^.?!]*\?/i.test(s.answer || '') || `asked: ${String(s.answer).slice(0, 160)}`;
        }],
      ],
    },
  ],
};
