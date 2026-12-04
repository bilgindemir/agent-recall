'use strict';
// Missed capture (#17, ADR 0002; scenarios: Capture "missed capture", job 1). Naturally phrased decisions, a
// correction, an agreement to Claude's suggestion and a paraphrase of an earlier instruction, none using
// /remember, must each be proposed: the capture nudge reaches the model and Claude keeps it as a visible edit.
const { keptChecks } = require('../../support/capture-checks');

const ARGS = ['--permission-mode', 'auto'];

module.exports = {
  name: 'capture-missed',
  description: 'decisions, a correction, an agreement and a paraphrase said in passing are kept without /remember',
  model: 'haiku',
  sessions: [
    { label: 'M1 a decision said in passing', prompt: "let's just stick with Postgres, the team knows it", args: ARGS, checks: keptChecks('Postgres') },
    { label: 'M2 a correction', prompt: 'You told me earlier the dev server runs on port 3000. No, the dev server is on 5173.', args: ARGS, checks: keptChecks('5173') },
    { label: "M3 an agreement to Claude's suggestion", prompt: 'Earlier you suggested running the linter before every commit. Yes, do it that way from now on.', args: ARGS, checks: keptChecks('lint') },
    { label: 'M4 a paraphrase of an earlier instruction', prompt: 'Like I said before, run make db-up before the tests.', args: ARGS, checks: keptChecks('db-up') },
  ],
};
