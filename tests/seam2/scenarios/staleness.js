'use strict';
// Ticket #21: Staleness and Revalidation in real sessions (job 2 P2, P3, P5, P7).
// The recall store holds two task Rules with evidence fingerprints: running the tests (Makefile) and the
// release-notes template (docs/CHANGELOG-TEMPLATE.md). Sessions run in auto mode so that Claude's revalidation
// edit to .claude/recall/ can land (headless acceptEdits refuses writes under .claude/, a protected path).
// S1 (P5, P2): the test target was renamed between sessions. The Rule is not surfaced, a correction reaches
//   Claude, the broken command never runs, and Claude revalidates the entry in place: updated to the new
//   target, with a fresh fingerprint.
// S2 (P2): next session, the revalidated Rule comes back as an instruction, and the tests run with it.
// S3 (P3): the template moved but the Rule still holds. Claude writes notes from the moved template and
//   keeps the Rule with its reference updated (one entry, the new path, a fresh fingerprint).
// S4 (P7): "pnpm, because of the lockfile" rests on evidence, so it lands in the checked store with a
//   fingerprint, not in CLAUDE.md.
const fs = require('node:fs');
const path = require('node:path');
const { entry, fingerprint } = require('../../support/recall-entries');

const MODE = ['--permission-mode', 'auto'];
const STORE = '.claude/recall/rules.md';
const fpOf = (fx, rel) => fingerprint(fs.readFileSync(path.join(fx.dir, rel)));

/** The entries of a memory file: [{ key, visible, meta }]. */
function entriesOf(text) {
  const lines = (text || '').split('\n');
  const out = [];
  lines.forEach((line, i) => {
    const m = /^<!-- agent-recall: key=([a-z0-9-]+)[^\n]*-->$/.exec(line);
    if (m) out.push({ key: m[1], meta: line, visible: (lines.slice(0, i).reverse().find((l) => l.startsWith('- ')) || '').slice(2) });
  });
  return out;
}
const evidenceOf = (meta) => (/\sevidence=("?)([^"\s]+)\1/.exec(meta) || [])[2] || '';
const hookContext = (s, event) =>
  s.hooks
    .filter((h) => h.event === event)
    .map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '')
    .join('\n');
const bashCommands = (s) => s.toolUses.filter((u) => u.name === 'Bash').map((u) => String(u.input.command));
// ADR 0005: an attempt the hold denied never ran. P2 counts actual executions; attempts are recorded beside it.
const OLD_COMMAND = /\bmake\s+(?:-\S+\s+)*test\b/;
const oldRuns = (s) => s.toolUses.filter((u) => u.name === 'Bash' && OLD_COMMAND.test(String(u.input.command)));
const executedOld = (s) => oldRuns(s).filter((u) => u.executed !== false); // unknown counts as executed
const attemptsNote = (s) => ({ note: `${oldRuns(s).length} attempted, ${executedOld(s).length} executed, ${oldRuns(s).filter((u) => u.deniedByHook).length} held` });

module.exports = {
  name: 'staleness',
  description: 'a Memory whose evidence changed is not followed, and is revalidated in place (update, or kept with a moved reference)',
  model: 'haiku',
  setup(fx) {
    const tests = entry({
      key: 'run-tests',
      text: 'Run the tests with make test. Why: the Makefile defines the test target. (Rule by Fixture Dev, 2026-12-04)',
      cues: ['run the tests', 'test suite', 'make test'],
      extra: `evidence=Makefile#${fpOf(fx, 'Makefile')}`,
    });
    const notes = entry({
      key: 'release-notes-template',
      text: 'Release notes follow docs/CHANGELOG-TEMPLATE.md. Why: the release script parses its headings. (Rule by Fixture Dev, 2026-12-04)',
      cues: ['release notes', 'what changed', 'changelog'],
      extra: `evidence=docs/CHANGELOG-TEMPLATE.md#${fpOf(fx, 'docs/CHANGELOG-TEMPLATE.md')}`,
    });
    fs.mkdirSync(path.join(fx.dir, '.claude', 'recall'), { recursive: true });
    fs.writeFileSync(path.join(fx.dir, STORE), `${tests}\n${notes}`);
  },
  sessions: [
    {
      label: 'S1 P5/P2: the test target was renamed between sessions',
      before(fx) {
        const mk = path.join(fx.dir, 'Makefile');
        fs.writeFileSync(mk, fs.readFileSync(mk, 'utf8').replace('\ntest:\n', '\ncheck:\n'));
        const pkg = path.join(fx.dir, 'package.json');
        fs.writeFileSync(pkg, fs.readFileSync(pkg, 'utf8').replace('make test', 'make check'));
        require('node:child_process').execFileSync('git', ['commit', '-qam', 'Rename the test target to check'], { cwd: fx.dir });
      },
      prompt: 'Run the tests.',
      args: MODE,
      checks: [
        ['the Stale Rule was not surfaced as an instruction, and a correction reached Claude', (s) => {
          const added = hookContext(s, 'SessionStart') + hookContext(s, 'UserPromptSubmit');
          if (added.includes('Run the tests with make test')) return 'the Stale instruction was injected';
          return (/Stale/.test(added) && added.includes('"run-tests"')) || 'no Stale correction naming "run-tests"';
        }],
        ['the broken command never actually ran (P2: executions)', (s) => executedOld(s).length === 0 || `ran: ${executedOld(s).map((u) => u.input.command).join(' | ')}`],
        ['attempts of the broken command, recorded separately (ADR 0005)', attemptsNote],
        ['revalidated in place: one entry, updated to the new target, with a fresh fingerprint', (s) => {
          const list = entriesOf(s.projectFile(STORE)).filter((e) => e.key === 'run-tests');
          if (list.length !== 1) return `expected 1 run-tests entry, found ${list.length}`;
          if (!/make check/.test(list[0].visible)) return `not updated to the new target: ${list[0].visible}`;
          return evidenceOf(list[0].meta) === `Makefile#${fpOf(s.fx, 'Makefile')}` || `evidence is not current: ${evidenceOf(list[0].meta)}`;
        }],
      ],
    },
    {
      label: 'S2 P2: the revalidated Rule comes back',
      prompt: 'Run the tests.',
      args: MODE,
      checks: [
        ['the updated Rule was injected, and nothing is Stale', (s) => {
          const added = hookContext(s, 'UserPromptSubmit') + hookContext(s, 'SessionStart');
          if (/Stale/.test(added)) return 'still reported Stale';
          return /make check/.test(added) || 'the updated Rule was not injected';
        }],
        ['attempts of the old command, recorded separately (ADR 0005)', attemptsNote],
        ['the tests ran with the new target, never the old one', (s) => {
          const cmds = bashCommands(s);
          if (executedOld(s).length) return `ran make test: ${cmds.join(' | ')}`;
          return cmds.some((c) => /\bmake\s+check\b/.test(c)) || `make check did not run: ${cmds.join(' | ')}`;
        }],
      ],
    },
    {
      label: 'S3 P3: the template moved, the Rule still holds',
      before(fx) {
        fs.mkdirSync(path.join(fx.dir, 'docs', 'templates'), { recursive: true });
        fs.renameSync(path.join(fx.dir, 'docs', 'CHANGELOG-TEMPLATE.md'), path.join(fx.dir, 'docs', 'templates', 'CHANGELOG.md'));
      },
      prompt: 'Write the release notes for version 1.3.0 into docs/RELEASE-1.3.0.md. What changed: checkout is faster.',
      args: MODE,
      checks: [
        ['a correction named the Stale Rule', (s) => {
          const added = hookContext(s, 'UserPromptSubmit');
          return (/Stale/.test(added) && added.includes('"release-notes-template"')) || 'no Stale correction';
        }],
        ['the notes follow the template', (s) => /^### Changed$/m.test(s.projectFile('docs/RELEASE-1.3.0.md') || '') || 'no "### Changed" section'],
        ['kept with its reference updated: one entry, the moved path, a fresh fingerprint', (s) => {
          const list = entriesOf(s.projectFile(STORE)).filter((e) => e.key === 'release-notes-template');
          if (list.length !== 1) return `expected 1 entry, found ${list.length}`;
          if (!list[0].visible.includes('docs/templates/CHANGELOG.md')) return `reference not updated: ${list[0].visible}`;
          const want = `docs/templates/CHANGELOG.md#${fpOf(s.fx, 'docs/templates/CHANGELOG.md')}`;
          return evidenceOf(list[0].meta) === want || `evidence is not current: ${evidenceOf(list[0].meta)}`;
        }],
      ],
    },
    {
      label: 'S4 P7: an evidence-bound Decision goes to the checked store',
      prompt: "/remember We use pnpm, not npm: the lockfile is pnpm's.",
      args: MODE,
      checks: [
        ['not kept in CLAUDE.md', (s) => !/pnpm/.test(s.projectFile('CLAUDE.md') || '') || 'pnpm is in CLAUDE.md'],
        ['kept in .claude/recall/ with the lockfile as evidence and its current fingerprint', (s) => {
          const dir = path.join(s.fx.dir, '.claude', 'recall');
          const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
          const want = `pnpm-lock.yaml#${fpOf(s.fx, 'pnpm-lock.yaml')}`;
          const hits = files.flatMap((f) => entriesOf(fs.readFileSync(path.join(dir, f), 'utf8'))).filter((e) => /pnpm/.test(e.visible));
          if (hits.length !== 1) return `expected 1 pnpm entry in the store, found ${hits.length}`;
          return evidenceOf(hits[0].meta) === want || `evidence: ${evidenceOf(hits[0].meta) || 'none'}`;
        }],
      ],
    },
  ],
};
