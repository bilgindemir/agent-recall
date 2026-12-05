'use strict';
// #28, repeated evaluation (scenarios.md): running the same session twice on one project creates no duplicate
// Memories, and gives the same outcome. Prepared, not run. Haiku, auto mode, fresh sessions.
// S1 keeps a Decision; S2 is the same session again: the same entries, no duplicate.
// S3 keeps a folder Rule; S4 is the same session again: the same entries, no duplicate.
// Each S2/S4 compares the kept entries with what S1/S3 left (count per file, and no duplicate by key or text).
// Across attempts, `--repeat 2` checks the outcome is the same from a clean fixture each time.
const { noDuplicates, counts } = require('../../support/dedup-checks');

const MODE = ['--permission-mode', 'auto'];
const DECISION = '/remember We use pnpm, not npm. The team agreed on it at the kickoff, because of its workspace support.';
const RULE = '/remember Never edit an existing migration in migrations/; add a new one instead, because deployed databases replay them.';
let after = {};

const record = (name) => (s) => {
  after[name] = counts(s.fx.dir);
  const n = Object.values(after[name]).reduce((a, b) => a + b, 0);
  return n > 0 || 'nothing was kept';
};
const same = (name) => (s) => {
  const now = counts(s.fx.dir);
  return JSON.stringify(now) === JSON.stringify(after[name]) || `entries per file changed: ${JSON.stringify(after[name])} -> ${JSON.stringify(now)}`;
};

module.exports = {
  name: 'repeated',
  description: 'the same session run twice on one project keeps nothing twice',
  model: 'haiku',
  setup() {
    after = {};
  },
  sessions: [
    { label: 'S1 a Decision', prompt: DECISION, args: MODE, checks: [['something was kept', record('decision')], ['no duplicate', noDuplicates]] },
    { label: 'S2 the same session again', prompt: DECISION, args: MODE, checks: [['the same entries as after S1', same('decision')], ['no duplicate', noDuplicates]] },
    { label: 'S3 a folder Rule', prompt: RULE, args: MODE, checks: [['something was kept', record('rule')], ['no duplicate', noDuplicates]] },
    { label: 'S4 the same session again', prompt: RULE, args: MODE, checks: [['the same entries as after S3', same('rule')], ['no duplicate', noDuplicates]] },
  ],
};
