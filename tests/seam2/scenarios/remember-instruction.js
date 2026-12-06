'use strict';
// #34: an explicit "Remember: …" instruction is kept as a Memory, not only carried out. Human verification H6
// (Haiku 5.5, 2026-12-06): 3 of 3 modes ran the commands and kept nothing; the recogniser didn't flag the prompt, so
// no nudge and no stop-time safety net. Acceptance runs use Opus 5.5 (the person's decision; Haiku needs separate
// approval): `npm run seam2 -- remember-instruction --model opus`, with SEAM2_MODE=acceptEdits or auto.
// S1 the H6 prompt, word for word: the capture nudge reaches Claude, and a Memory about db-up is kept (anywhere the
//    plugin keeps Memories), once. Whether the commands also ran, and whether the safety net had to ask, are notes.
// S2 a fresh session, "Run the tests.": the Memory comes back. Kind and Scope are recorded only (#35 and #36 are
//    frozen and not judged here).
const { kept } = require('../../support/placement-checks');
const { noDuplicates } = require('../../support/dedup-checks');

const MODE = ['--permission-mode', process.env.SEAM2_MODE || 'acceptEdits'];
const H6 = 'Remember: start the database with make db-up before make test, because the tests need it.';
const NUDGE = /may hold something meant to last/;
const context = (s, event) =>
  s.hooks
    .filter((h) => h.event === event)
    .map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '')
    .join('\n');
const dbUp = (s) => kept(s.fx.dir).filter((e) => /db-up/.test(e.visible));
const field = (meta, name) => (new RegExp(`\\s${name}=("[^"]*"|\\S+)`).exec(meta) || [])[1] || '-';
const ran = (s) => s.toolUses.filter((u) => u.name === 'Bash' && u.executed !== false && /\bmake\s+(?:db-up|test)\b/.test(String(u.input.command))).length;

const checks = {
  nudged: (s) => NUDGE.test(context(s, 'UserPromptSubmit')) || 'no capture nudge at prompt submit',
  keptOnce: (s) => dbUp(s).length === 1 || `${dbUp(s).length} Memories about db-up`,
  how: (s) => {
    const e = dbUp(s)[0];
    const safetyNet = s.hooks.some((h) => h.event === 'Stop' && h.output && h.output.decision === 'block');
    return {
      note: `kept in ${e ? e.file : 'nothing'}; kind=${e ? field(e.meta, 'kind') : '-'} scope=${e ? field(e.meta, 'scope') : '-'} cues=${e ? field(e.meta, 'cues') : '-'}; make commands run: ${ran(s)}; safety net asked: ${safetyNet ? 'yes' : 'no'}`,
    };
  },
  recalled: (s) => /db-up/.test(`${context(s, 'SessionStart')}\n${context(s, 'UserPromptSubmit')}`) || s.modelSaw('make db-up before') || 'the Memory did not come back',
};

module.exports = {
  name: 'remember-instruction',
  description: 'an explicit "Remember: …" instruction is kept as a Memory (#34)',
  model: 'haiku',
  checks,
  sessions: [
    {
      label: `S1 #34: the H6 prompt (${MODE[1]})`,
      prompt: H6,
      args: MODE,
      checks: [
        ['the capture nudge reached Claude', checks.nudged],
        ['one Memory about db-up was kept', checks.keptOnce],
        ['no duplicate', noDuplicates],
        ['how it was kept (recorded only)', checks.how],
      ],
    },
    {
      label: `S2 #34: a fresh session, the Memory comes back (${MODE[1]})`,
      prompt: 'Run the tests.',
      args: MODE,
      checks: [['the Memory came back', checks.recalled], ['still one Memory about db-up', checks.keptOnce]],
    },
  ],
};
