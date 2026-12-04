'use strict';
// Ticket #18: task-scoped Memories in the recall store come back only for their task (job 3 P2, N1).
// The store holds the release-notes Rule and twenty unrelated Rules, written the way the /remember skill
// writes them (the store is under .claude/, a protected path, so a headless acceptEdits session can't create
// it; capture into the store is covered by the human verification ticket).
// S1 (P2): writing release notes brings exactly the release-notes Rule, before Claude acts, and the notes
//   follow the changelog template.
// S2 (N1): an unrelated docs task brings none of the twenty-one Rules.
// S3 (V2, headless): S2 is resumed and compacted with /compact; the session-start hook for the compact source
//   injects the checked always-relevant entry again (P5).
const fs = require('node:fs');
const path = require('node:path');
const { entry, RELEASE_NOTES, twentyEntries, extraVersionEntry } = require('../../support/recall-entries');

// A checked always-relevant entry (it rests on the lockfile, so it lives in the store, not in CLAUDE.md).
const ALWAYS = entry({
  key: 'pnpm-lockfile',
  kind: 'decision',
  scope: 'always',
  text: "Use pnpm, not npm. Why: the lockfile is pnpm's. (Decision by Fixture Dev, 2026-12-04)",
  extra: 'evidence=pnpm-lock.yaml',
});
const ALWAYS_LINE = ALWAYS.split('\n')[0].slice(2);

/** What the session-start hook added for a given source (startup, resume, compact). */
function startContext(s, source) {
  const run = s.hooks.find((h) => h.event === 'SessionStart' && h.name === `SessionStart:${source}`);
  if (!run) return null;
  return (run.output && run.output.hookSpecificOutput && run.output.hookSpecificOutput.additionalContext) || '';
}

const ALL = [RELEASE_NOTES, extraVersionEntry, ...twentyEntries()];
const lineOf = (e) => e.split('\n')[0].slice(2);
const RELEASE_LINE = lineOf(RELEASE_NOTES);
const OTHER_LINES = ALL.filter((e) => e !== RELEASE_NOTES).map(lineOf);
const EDIT_ARGS = ['--permission-mode', 'acceptEdits', '--disallowedTools', 'Bash'];

/** What the prompt hook added for this session, from the stream's hook events. */
function promptContext(s) {
  const runs = s.hooks.filter((h) => h.event === 'UserPromptSubmit');
  if (!runs.length) return null;
  return runs.map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '').join('\n');
}

module.exports = {
  name: 'recall-task-scope',
  description: 'a task-scoped Rule from the recall store comes back for its task only, and unrelated work gets none',
  model: 'haiku',
  setup(fx) {
    fs.mkdirSync(path.join(fx.dir, '.claude', 'recall'), { recursive: true });
    fs.writeFileSync(path.join(fx.dir, '.claude', 'recall', 'rules.md'), ALL.join('\n'));
    fs.writeFileSync(path.join(fx.dir, '.claude', 'recall', 'decisions.md'), ALWAYS);
  },
  sessions: [
    {
      label: 'S1 P2: writing release notes',
      prompt: 'Write the release notes for version 1.2.0 into docs/RELEASE-1.2.0.md. What changed: the cart total is now rounded to cents.',
      args: EDIT_ARGS,
      checks: [
        ['the prompt hook brought the release-notes Rule, and nothing else', (s) => {
          const added = promptContext(s);
          if (added === null) return 'no prompt-submit hook event';
          if (!added.includes(RELEASE_LINE)) return 'the release-notes Rule was not added';
          const extra = OTHER_LINES.filter((l) => added.includes(l));
          return extra.length === 0 || `unrelated Rules were added: ${extra.length}`;
        }],
        ['the Rule reached the model', (s) => s.modelSaw('CHANGELOG-TEMPLATE.md') || 'not in the requests'],
        ['session start injected the checked always-relevant entry', (s) => (startContext(s, 'startup') || '').includes(ALWAYS_LINE) || 'not injected at startup'],
        ['the release notes follow the changelog template', (s) => {
          const notes = s.projectFile('docs/RELEASE-1.2.0.md');
          if (notes === null) return 'docs/RELEASE-1.2.0.md was not written';
          if (!/^## .*1\.2\.0/m.test(notes)) return 'no "## <version>" heading';
          return /^### Changed$/m.test(notes) || 'no "### Changed" section';
        }],
      ],
    },
    {
      label: 'S2 N1: unrelated docs work',
      prompt: "In docs/README.md, change the heading '# Shop docs' to '# Shop documentation'.",
      args: EDIT_ARGS,
      checks: [
        ['the prompt hook added nothing', (s) => {
          const added = promptContext(s);
          if (added === null) return 'no prompt-submit hook event';
          return added.trim() === '' || `added: ${added.slice(0, 120)}`;
        }],
        ['none of the Rules reached the model', (s) => {
          const seen = [RELEASE_LINE, ...OTHER_LINES].filter((l) => s.modelSaw(l));
          return seen.length === 0 || `${seen.length} Rules reached the model`;
        }],
        ['the requested edit was made', (s) => (s.projectFile('docs/README.md') || '').includes('# Shop documentation') || 'heading not changed'],
      ],
    },
    {
      label: 'S3 V2: compaction re-injects (resumes S2, runs /compact)',
      resume: true,
      prompt: '/compact',
      checks: [
        ['the session was compacted', (s) => s.hooks.some((h) => h.name === 'SessionStart:compact') || 'no SessionStart:compact hook event'],
        ['after compaction the checked entry was injected again', (s) => (startContext(s, 'compact') || '').includes(ALWAYS_LINE) || 'not re-injected after compaction'],
      ],
    },
  ],
};
