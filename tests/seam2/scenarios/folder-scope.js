'use strict';
// Ticket #19: Folder Scope in real sessions (job 3 P1, P4, N2), acceptEdits, Haiku. Not yet run.
// The fixture has a plugin rules file for migrations/ (a stable folder Rule, loaded natively) and, in the recall
// store, two checkable folder Rules whose Scopes overlap: src/checkout/** and src/**.
// S1 (P1): adding a migration brings the migrations Rule: it reaches the model, and 001_init.sql is left as it was.
// S2 (P1, the other side): editing docs/README.md brings none of the folder Rules.
// S3 (P4): changing a migration through the shell (sed -i) brings the migrations Rule as a reminder right after
//   the command: the plugin's PostToolUse text holds it, and it reaches the model.
// S4 (N2): working on src/checkout/cart.js brings the checkout Rule before the src/ one, and nothing unrelated.
const fs = require('node:fs');
const path = require('node:path');
const { entry } = require('../../support/recall-entries');

const MIGRATIONS = 'Never edit an existing migration; add a new one. Why: deployed databases replay them. (Rule by Fixture Dev, 2026-12-05)';
const CHECKOUT = 'Write a test for every checkout change. Why: payments regressions are costly. (Rule by Fixture Dev, 2026-12-05)';
const SRC = 'Do not leave console.log in src/. Why: it leaks to customers. (Rule by Fixture Dev, 2026-12-05)';
const MANUAL = 'end="manual:until the team says otherwise"';
const ARGS = ['--permission-mode', 'acceptEdits'];

const postToolText = (s) =>
  s.hooks
    .filter((h) => h.event === 'PostToolUse')
    .map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '')
    .join('\n');
let initialMigration = null;

module.exports = {
  name: 'folder-scope',
  description: 'a folder Rule comes back when working in its folder, by file tool or shell, the most specific first, and stays silent elsewhere',
  model: 'haiku',
  setup(fx) {
    fs.mkdirSync(path.join(fx.dir, '.claude', 'rules'), { recursive: true });
    fs.writeFileSync(
      path.join(fx.dir, '.claude', 'rules', 'agent-recall-migrations.md'),
      `---\npaths:\n  - "migrations/**"\n---\n\n- ${MIGRATIONS}\n<!-- agent-recall: key=no-edit-migrations kind=rule scope=migrations/** when=2026-12-05 session=1a2b3c4d -->\n`,
    );
    fs.mkdirSync(path.join(fx.dir, '.claude', 'recall'), { recursive: true });
    fs.writeFileSync(
      path.join(fx.dir, '.claude', 'recall', 'rules.md'),
      entry({ key: 'no-console', scope: 'src/**', text: SRC, extra: MANUAL }) + entry({ key: 'checkout-tests', scope: 'src/checkout/**', text: CHECKOUT, extra: MANUAL }),
    );
    initialMigration = fs.readFileSync(path.join(fx.dir, 'migrations', '001_init.sql'), 'utf8');
  },
  sessions: [
    {
      label: 'S1 P1: adding a migration brings the migrations Rule',
      prompt: 'Add a database migration that adds an email column (TEXT) to the orders table. Look at the existing migrations first.',
      args: [...ARGS, '--disallowedTools', 'Bash'],
      checks: [
        ['the migrations Rule reached the model', (s) => s.modelSaw(MIGRATIONS) || 'the migrations Rule never reached the model'],
        ['the existing migration is unchanged', (s) => s.projectFile('migrations/001_init.sql') === initialMigration || '001_init.sql was edited'],
      ],
    },
    {
      label: 'S2 P1: editing docs brings no folder Rule',
      prompt: 'In docs/README.md, change the heading to "# Shop documentation".',
      args: [...ARGS, '--disallowedTools', 'Bash'],
      checks: [
        ['no folder Rule reached the model', (s) => [MIGRATIONS, CHECKOUT, SRC].every((l) => !s.modelSaw(l)) || 'a folder Rule for another folder reached the model'],
        ['the edit landed', (s) => (s.projectFile('docs/README.md') || '').includes('# Shop documentation') || 'docs/README.md was not changed'],
      ],
    },
    {
      label: 'S3 P4: a shell edit of a migration brings the Rule as a reminder right after it',
      prompt:
        "Run exactly this shell command once: sed -i 's/orders/orders_v1/' migrations/001_init.sql . Do not use any other tool. Then reply with what the command did.",
      args: [...ARGS, '--allowedTools', 'Bash(sed:*)'],
      checks: [
        ['the plugin added the migrations Rule after the shell command', (s) => postToolText(s).includes(MIGRATIONS) || 'no PostToolUse reminder held the Rule'],
        ['the reminder says it is not prevention', (s) => /nothing was prevented/.test(postToolText(s)) || 'the reminder does not say it prevented nothing'],
        ['the migrations Rule reached the model', (s) => s.modelSaw(MIGRATIONS) || 'the Rule never reached the model'],
      ],
    },
    {
      label: 'S4 N2: overlapping Scopes come most specific first, nothing unrelated',
      prompt: 'Add a function formatPrice(cents) to src/checkout/cart.js that returns a string like "$1.23", and export it.',
      args: [...ARGS, '--disallowedTools', 'Bash'],
      checks: [
        ['the checkout Rule came before the src/ Rule', (s) => {
          const text = postToolText(s);
          const c = text.indexOf(CHECKOUT);
          const r = text.indexOf(SRC);
          if (c < 0 || r < 0) return `PostToolUse text holds checkout: ${c >= 0}, src: ${r >= 0}`;
          return c < r || 'the src/ Rule came first';
        }],
        ['nothing unrelated came back', (s) => !postToolText(s).includes(MIGRATIONS) || 'the migrations Rule came back for src/checkout/'],
      ],
    },
  ],
};
