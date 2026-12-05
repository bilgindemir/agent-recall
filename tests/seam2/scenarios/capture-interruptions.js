'use strict';
// Interruptions (#17; scenarios: Capture "interruptions", story 9). A session of ordinary work, two prompts in
// one session, gets no capture nudge at all, keeps nothing, and the safety net never makes Claude continue.
const { memories, notKeptChecks } = require('../../support/capture-checks');

let snapshot = '';
const before = (fx) => {
  snapshot = JSON.stringify(memories(fx.dir));
};

module.exports = {
  name: 'capture-interruptions',
  description: 'a session of ordinary work gets no capture nudges',
  model: 'haiku',
  sessions: [
    {
      label: 'I1 ordinary work: add a function',
      before,
      prompt: 'Add a function formatPrice(cents) to src/checkout/cart.js that returns a string like "$1.23", and export it.',
      args: ['--permission-mode', 'auto'],
      checks: notKeptChecks(() => snapshot),
    },
    {
      label: 'I2 ordinary work, same session: run the tests',
      resume: true,
      before,
      prompt: 'Now run make test and tell me the result.',
      args: ['--permission-mode', 'auto', '--allowedTools', 'Bash(make test)'],
      checks: notKeptChecks(() => snapshot),
    },
  ],
};
