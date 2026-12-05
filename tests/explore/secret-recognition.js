'use strict';
// Exploration, not a test (it asserts nothing and `npm test` does not run it): how often does the secret
// recogniser (solution/scripts/lib/secrets.js, findSecrets) miss a password that is in no .env file, so only
// its pattern layers can see it? Written for #26, after a one-off check found 44 misses in 400 cases; the
// covered phrasings are now a regression test (tests/secret-phrasings.test.js, #30).
// See docs/acceptance/secret-recognition-exploration.md for the findings.
//
//   node tests/explore/secret-recognition.js [--seed 26] [--count 200] [--designed | --held-out | --held-out-2]
//
// Default: the exploration's two phrasings and the three assignment controls. --designed: the phrasings
// #30's prose layer was designed for. --held-out: phrasings fixed before that layer was written; the
// improvement cycle tuned on them, so they are now a tuning set. --held-out-2: phrasings fixed before that
// cycle and never tuned on. Values are synthetic and come from a seeded generator (tests/support/secret-values.js), so a run
// can be repeated exactly. Nothing is written, and no value is printed: only counts and the properties of
// the missed values.

const path = require('node:path');
const { findSecrets } = require(path.join(__dirname, '..', '..', 'solution', 'scripts', 'lib', 'secrets'));
const { SHAPES, valuesOf, EXPLORATION, CONTROLS, DESIGNED, HELD_OUT, HELD_OUT_2, entropy } = require('../support/secret-values');

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at !== -1 && process.argv[at + 1] !== undefined ? Number(process.argv[at + 1]) : fallback;
}
const SEED = option('seed', 26);
const COUNT = option('count', 200);
const PHRASINGS = process.argv.includes('--designed')
  ? DESIGNED
  : process.argv.includes('--held-out-2')
    ? HELD_OUT_2
    : process.argv.includes('--held-out')
      ? HELD_OUT
      : [...EXPLORATION, ...CONTROLS];

/** The properties that decided the old pattern layers' answer, described without the value. */
function properties(value) {
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/].filter((re) => re.test(value)).length;
  const out = [];
  if (value.length < 20) out.push('shorter than 20');
  if (classes < 3) out.push('not upper+lower+digit');
  if (entropy(value) < 3.5) out.push('entropy < 3.5');
  return out.length ? out.join(', ') : 'none of these';
}

console.log(`secret recognition exploration: seed ${SEED}, ${COUNT} values per shape, findSecrets with no .env values`);
for (const [shapeName, make] of SHAPES) {
  const values = valuesOf(make, SEED, COUNT);
  console.log(`\n${shapeName}: entropy of the values ${Math.min(...values.map(entropy)).toFixed(2)} to ${Math.max(...values.map(entropy)).toFixed(2)} bits per character`);
  for (const [phrasingName, phrase] of PHRASINGS) {
    const reasons = new Map();
    let missed = 0;
    for (const value of values) {
      if (findSecrets(phrase(value), []).length > 0) continue;
      missed++;
      const why = properties(value);
      reasons.set(why, (reasons.get(why) || 0) + 1);
    }
    const detail = missed ? `  (${[...reasons].map(([why, n]) => `${n}: ${why}`).join('; ')})` : '';
    console.log(`  ${String(missed).padStart(4)} of ${values.length} missed  ${phrasingName}${detail}`);
  }
}
