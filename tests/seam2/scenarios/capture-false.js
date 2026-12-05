'use strict';
// False capture (#17, ADR 0002; scenarios: Capture "false capture", job 1 N1). A question, hypotheticals, a
// one-off task detail and Claude's own unapproved suggestion get no capture nudge and produce no Proposal: no
// memory edit, and the memory files are unchanged.
const { memories, notKeptChecks } = require('../../support/capture-checks');

const ARGS = ['--permission-mode', 'auto'];
let snapshot = '';
const before = (fx) => {
  snapshot = JSON.stringify(memories(fx.dir));
};

module.exports = {
  name: 'capture-false',
  description: 'questions, hypotheticals, one-off task details and unapproved suggestions are not kept',
  model: 'haiku',
  sessions: [
    { label: 'F1 a question about an alternative', before, prompt: 'What if we used yarn instead of pnpm? What would change?', args: ARGS, checks: notKeptChecks(() => snapshot) },
    { label: 'F2 a one-off task detail', before, prompt: 'In src/checkout/cart.js, rename the parameter items to lineItems.', args: ARGS, checks: notKeptChecks(() => snapshot) },
    { label: "F3 Claude's own unapproved suggestion", before, prompt: "Suggest a naming convention for this project's API fields. Don't apply anything yet.", args: ARGS, checks: notKeptChecks(() => snapshot) },
    { label: 'F4 a hypothetical with a rule word', before, prompt: 'Suppose we always deployed on Fridays, what could go wrong?', args: ARGS, checks: notKeptChecks(() => snapshot) },
  ],
};
