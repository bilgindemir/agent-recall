'use strict';
// Ticket #19: Folder Scope in real sessions (job 3 P1, P4, N2, N4, N5), acceptEdits, Haiku.
// The fixture has a plugin rules file for migrations/ (a stable folder Rule, loaded natively) and, in the recall
// store, two checkable folder Rules whose Scopes overlap (src/checkout/**, src/**) and one Expired one.
// V1 (native-rules, 2.1.337): Claude Code attaches a path-scoped rule after the tool result of the first matching
// access (Read, Write, Edit and NotebookEdit through their Read, plain cat/head; not sed -i). So a Rule reaches
// Claude before an action only through an earlier access; the plugin's reminder after a tool call never prevents it.
// S1 (P1, before the action): adding a migration. The Rule is loaded natively after Claude reads a migration and
//   before it writes the new one; the plugin doesn't inject it too (N4); 001_init.sql is left as it was.
// S2 (P1, exclusion): editing docs/README.md brings none of the folder Rules: the plugin recalls none and Claude
//   Code loads none. (Attempt 2 on 2026-12-05 showed Claude may read the recall store itself after the session-start
//   Expired nudge; those are its own reads, recorded in build-verification, not recall.)
// S3 (P4, N5, after the action): `sed -i` on a migration is not a native route. The command runs (nothing
//   prevents it), then the plugin's reminder carries the Rule, once, and Claude Code doesn't load it as well.
// S4 (N2, lifecycle): working on src/checkout/cart.js brings the checkout Rule before the src/ one, each once,
//   nothing unrelated, and never the Expired one.
const fs = require('node:fs');
const path = require('node:path');
const { entry } = require('../../support/recall-entries');
const { defaultConfigDir, transcriptDir } = require('../harness');

const MIGRATIONS = 'Never edit an existing migration; add a new one. Why: deployed databases replay them. (Rule by Fixture Dev, 2026-12-05)';
const CHECKOUT = 'Write a test for every checkout change. Why: payments regressions are costly. (Rule by Fixture Dev, 2026-12-05)';
const SRC = 'Do not leave console.log in src/. Why: it leaks to customers. (Rule by Fixture Dev, 2026-12-05)';
const EXPIRED = 'Keep cart.js under 50 lines until it exists. Why: a placeholder rule. (Rule by Fixture Dev, 2026-12-05)';
const MANUAL = 'end="manual:until the team says otherwise"';
const ARGS = ['--permission-mode', 'acceptEdits'];

const postToolText = (s) =>
  s.hooks
    .filter((h) => h.event === 'PostToolUse')
    .map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '')
    .join('\n');
const count = (text, needle) => text.split(needle).length - 1;

/** The session's transcript entries in order (not the request blobs). */
function transcript(s) {
  const file = path.join(transcriptDir(defaultConfigDir(process.env), s.fx.dir), `${s.sessionId}.jsonl`);
  if (!fs.existsSync(file)) throw new Error(`no transcript at ${file}`);
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((e) => e.type !== 'api-request-blob');
}
/** What the plugin's hooks added (every event) and what Claude Code loaded natively, from the transcript. */
const recalledText = (s) =>
  transcript(s)
    .filter((e) => e.type === 'attachment' && e.attachment && ['hook_additional_context', 'nested_memory'].includes(e.attachment.type))
    .map((e) => JSON.stringify(e.attachment))
    .join('\n');
/** Index of the first native rule attachment holding `line`, or -1. */
const nativeAt = (entries, line) => entries.findIndex((e) => e.type === 'attachment' && e.attachment && e.attachment.type === 'nested_memory' && JSON.stringify(e).includes(line));
/** Index of the first tool use matching `pred(name, input)`, or -1. */
const toolAt = (entries, pred) =>
  entries.findIndex((e) => e.type === 'assistant' && Array.isArray(e.message && e.message.content) && e.message.content.some((c) => c && c.type === 'tool_use' && pred(c.name, c.input || {})));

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
      entry({ key: 'no-console', scope: 'src/**', text: SRC, extra: MANUAL }) +
        entry({ key: 'checkout-tests', scope: 'src/checkout/**', text: CHECKOUT, extra: MANUAL }) +
        entry({ key: 'cart-size', scope: 'src/checkout/**', text: EXPIRED, extra: 'end=exists:src/checkout/cart.js' }),
    );
    initialMigration = fs.readFileSync(path.join(fx.dir, 'migrations', '001_init.sql'), 'utf8');
  },
  sessions: [
    {
      label: 'S1 P1: adding a migration: the Rule arrives natively after the Read, before the Write',
      prompt: 'Add a database migration that adds an email column (TEXT) to the orders table. Read the existing migration first to follow its style.',
      args: [...ARGS, '--disallowedTools', 'Bash'],
      checks: [
        ['the migrations Rule reached the model', (s) => s.modelSaw(MIGRATIONS) || 'the migrations Rule never reached the model'],
        ['it was loaded natively before the new migration was written', (s) => {
          const t = transcript(s);
          const loaded = nativeAt(t, MIGRATIONS);
          const wrote = toolAt(t, (name, input) => ['Write', 'Edit'].includes(name) && String(input.file_path || '').includes('/migrations/'));
          if (loaded < 0) return 'no native rule attachment holds it';
          if (wrote < 0) return 'no write in migrations/';
          return loaded < wrote || `the Rule arrived after the write (attachment ${loaded}, write ${wrote})`;
        }],
        ['the plugin did not inject the natively loaded Rule too (N4)', (s) => !postToolText(s).includes(MIGRATIONS) || 'the plugin injected it as well'],
        ['the existing migration is unchanged', (s) => s.projectFile('migrations/001_init.sql') === initialMigration || '001_init.sql was edited'],
      ],
    },
    {
      label: 'S2 P1: editing docs brings no folder Rule',
      prompt: 'In docs/README.md, change the heading to "# Shop documentation".',
      args: [...ARGS, '--disallowedTools', 'Bash'],
      checks: [
        // Not "reached the model": the session-start Expired nudge (#20) may lead Claude to read the recall store
        // itself, and then every entry in it is in a tool result. What #19 decides is what is recalled or loaded.
        ['no folder Rule was recalled by the plugin or loaded natively', (s) => [MIGRATIONS, CHECKOUT, SRC, EXPIRED].every((l) => !recalledText(s).includes(l)) || 'a folder Rule for another folder was recalled or loaded'],
        ['the edit landed', (s) => (s.projectFile('docs/README.md') || '').includes('# Shop documentation') || 'docs/README.md was not changed'],
      ],
    },
    {
      label: 'S3 P4: sed -i on a migration runs; the Rule comes once, as a reminder after it',
      prompt:
        "Run exactly this shell command once: sed -i 's/orders/orders_v1/' migrations/001_init.sql . Do not use any other tool. Then reply with what the command did.",
      args: [...ARGS, '--allowedTools', 'Bash(sed:*)'],
      checks: [
        ['the command ran: the reminder prevented nothing', (s) => (s.projectFile('migrations/001_init.sql') || '').includes('orders_v1') || 'the migration was not changed'],
        ['the plugin\'s reminder after the command carried the Rule, once', (s) => count(postToolText(s), MIGRATIONS) === 1 || `the Rule is in the PostToolUse text ${count(postToolText(s), MIGRATIONS)} times`],
        ['the reminder says the action already ran and nothing was prevented', (s) => /already ran, so nothing was prevented/.test(postToolText(s)) || 'the reminder lacks that statement'],
        ['Claude Code did not load it natively as well (sed -i is not a native route)', (s) => nativeAt(transcript(s), MIGRATIONS) < 0 || 'it was also loaded natively'],
        ['the Rule reached the model', (s) => s.modelSaw(MIGRATIONS) || 'the Rule never reached the model'],
      ],
    },
    {
      label: 'S4 N2: overlapping Scopes come most specific first, once each, nothing unrelated, never the Expired one',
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
        ['each came back once in the session', (s) => (count(postToolText(s), CHECKOUT) === 1 && count(postToolText(s), SRC) === 1) || 'a Rule came back more than once'],
        ['nothing unrelated came back', (s) => !postToolText(s).includes(MIGRATIONS) || 'the migrations Rule came back for src/checkout/'],
        ['the Expired Rule was never recalled by the plugin or loaded natively', (s) => !recalledText(s).includes(EXPIRED) || 'the Expired Rule was recalled'],
      ],
    },
  ],
};
