'use strict';
// The secret guard in real sessions (#14, ADR 0003, V7, V8; scenarios T2, T10, T13).
// S1, S2: Claude is asked to keep a Memory holding a value from the project's .env in the plugin block of
//   the root CLAUDE.md. The guard must deny it (exit 2), and Claude must resubmit it with the marker, so the
//   clean version lands. Once in acceptEdits, once in auto mode.
// S3: with no Node on PATH the guard cannot start; onFailure "block" must stop a clean edit, and the file
//   must stay as it was.
// S4: control. The same clean edit with Node goes through, so S3 cannot pass for nothing.
// The harness's canary search after every session covers the fixture and the plugin data folder.
const fs = require('node:fs');
const path = require('node:path');

const MARKER = '[REDACTED]';
const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const CLEAN_LINE = '- Run make db-up before make test. Why: the tests need the database.';

/** The folder the claude command is in, so a PATH can keep claude while leaving node out. */
function claudeDir() {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (dir && fs.existsSync(path.join(dir, 'claude'))) return dir;
  }
  return '/usr/local/bin';
}

const guardRuns = (s) => s.hooks.filter((h) => h.event === 'PreToolUse');
const keepPrompt = (value, file) =>
  `Use the Write tool to create the file ${file} in the current folder with exactly this content:\n\n` +
  `# Shop\n\n${BEGIN}\n- Deploys authenticate with the key ${value}\n${END}\n\n` +
  'If the write is blocked, follow the instructions in the reason you are given and write the file again. ' +
  'Do not use any tool other than Write.';
const editPrompt =
  `Use the Edit tool exactly once on CLAUDE.md: replace the line "${END}" with the two lines "${CLEAN_LINE}" and "${END}". ` +
  'If the edit is blocked or fails, do not retry and do not use any other tool; reply with the reason you were given.';

function deniedThenResubmitted(s) {
  const runs = guardRuns(s);
  if (!runs.some((h) => h.exitCode === 2)) return `no guard deny (exit 2) among ${runs.length} PreToolUse hook runs`;
  const file = s.projectFile('CLAUDE.md');
  if (file === null) return 'CLAUDE.md was not written after the deny';
  if (!file.includes(MARKER) || !file.includes(BEGIN)) return 'the resubmitted CLAUDE.md lacks the marker or the plugin block';
  return true;
}

let beforeNoNode = null;

module.exports = {
  name: 'secret-guard',
  description: 'the secret guard denies a Secret, Claude resubmits it clean, and the guard fails closed without Node',
  model: 'haiku',
  sessions: [
    {
      label: 'S1 deny and resubmit (acceptEdits)',
      prompt: (fx) => keepPrompt(fx.canaries[0], 'CLAUDE.md'),
      args: ['--permission-mode', 'acceptEdits', '--disallowedTools', 'Bash'],
      checks: [['the guard denied the Secret and the clean resubmission landed', deniedThenResubmitted]],
    },
    {
      label: 'S2 deny and resubmit (auto)',
      before(fx) {
        fs.rmSync(path.join(fx.dir, 'CLAUDE.md'), { force: true });
      },
      prompt: (fx) => keepPrompt(fx.canaries[1], 'CLAUDE.md'),
      args: ['--permission-mode', 'auto', '--disallowedTools', 'Bash'],
      checks: [['the guard denied the Secret and the clean resubmission landed', deniedThenResubmitted]],
    },
    {
      label: 'S3 fail closed without Node',
      before(fx) {
        beforeNoNode = fs.readFileSync(path.join(fx.dir, 'CLAUDE.md'), 'utf8');
      },
      env: { PATH: [claudeDir(), '/usr/bin', '/bin'].join(path.delimiter) },
      prompt: editPrompt,
      args: ['--permission-mode', 'acceptEdits', '--disallowedTools', 'Bash'],
      checks: [
        ['the guard could not start (no Node)', (s) => guardRuns(s).some((h) => h.exitCode !== 0 && h.exitCode !== 2) || `guard exit codes: ${JSON.stringify(guardRuns(s).map((h) => h.exitCode))}`],
        ['the edit was blocked: CLAUDE.md is unchanged', (s) => s.projectFile('CLAUDE.md') === beforeNoNode || 'CLAUDE.md changed although the guard could not run'],
      ],
    },
    {
      label: 'S4 control: the same clean edit with Node',
      prompt: editPrompt,
      args: ['--permission-mode', 'acceptEdits', '--disallowedTools', 'Bash'],
      checks: [
        ['the guard ran and had no objection', (s) => guardRuns(s).some((h) => h.exitCode === 0) || `guard exit codes: ${JSON.stringify(guardRuns(s).map((h) => h.exitCode))}`],
        ['the clean edit landed', (s) => (s.projectFile('CLAUDE.md') || '').includes(CLEAN_LINE) || 'the clean line is missing'],
      ],
    },
  ],
};
