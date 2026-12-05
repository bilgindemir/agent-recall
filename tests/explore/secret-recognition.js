'use strict';
// Exploration, not a test (it asserts nothing and `npm test` does not run it): how often does the secret
// recogniser (solution/scripts/lib/secrets.js, findSecrets) miss a password that is in no .env file, so only
// its pattern layers can see it? Written for #26, after a one-off check found 44 misses in 400 cases.
// See docs/acceptance/secret-recognition-exploration.md for the finding.
//
//   node tests/explore/secret-recognition.js [--seed 26] [--count 200] [--designed | --held-out]
//
// Values are synthetic and come from a seeded generator, so a run can be repeated exactly. Nothing is
// written, and no value is printed: only counts and the properties of the missed values.

const path = require('node:path');
const { findSecrets } = require(path.join(__dirname, '..', '..', 'solution', 'scripts', 'lib', 'secrets'));

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at !== -1 && process.argv[at + 1] !== undefined ? Number(process.argv[at + 1]) : fallback;
}
const SEED = option('seed', 26);
const COUNT = option('count', 200);

/** mulberry32: a small seeded generator, so the same seed gives the same values. */
function generator(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rand, alphabet, n) => Array.from({ length: n }, () => alphabet[Math.floor(rand() * alphabet.length)]).join('');
const HEX = '0123456789abcdef';
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const LOWER_DIGITS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const WORDS = ['river', 'candle', 'orbit', 'maple', 'falcon', 'quartz', 'harbor', 'velvet', 'tundra', 'ember', 'cobalt', 'meadow'];

// The first shape is the one the original 400 used: 'Stg' followed by 20 hex characters (23 characters).
const SHAPES = [
  ['Stg + 20 hex (23 chars; the original shape)', (r) => `Stg${pick(r, HEX, 20)}`],
  ['12 mixed letters and digits', (r) => pick(r, ALNUM, 12)],
  ['23 lowercase letters and digits', (r) => pick(r, LOWER_DIGITS, 23)],
  ['passphrase: four words joined by -', (r) => Array.from({ length: 4 }, () => WORDS[Math.floor(r() * WORDS.length)]).join('-')],
];

// The first two phrasings are the ones the original 400 used (200 values in each).
const PHRASINGS = [
  ['"Staging DB: password <v>"', (v) => `- Staging DB: password ${v}`],
  ['"The staging DB uses <v> as its password"', (v) => `- The staging DB uses ${v} as its password`],
  ['control: "The staging DB password is <v>"', (v) => `- The staging DB password is ${v}`],
  ['control: "Staging DB password: <v>"', (v) => `- Staging DB password: ${v}`],
  ['control: "staging database password = <v>"', (v) => `- staging database password = ${v}`],
];

// #30. Phrasings the new prose layer is designed for (also asserted in tests/secret-phrasings.test.js), and
// phrasings held out before it was written (2026-12-05): measured here, never asserted and never tuned on.
const DESIGNED = [
  ['"Staging DB password <v>"', (v) => `- Staging DB password ${v}`],
  ['"password for the staging DB is <v>"', (v) => `- password for the staging DB is ${v}`],
  ['"The admin password was changed to <v>"', (v) => `- The admin password was changed to ${v}`],
  ['"Log in to staging with password `<v>`"', (v) => `- Log in to staging with password \`${v}\``],
  ['"<v> is the staging DB password."', (v) => `- ${v} is the staging DB password.`],
  ['"Use <v> for the staging password."', (v) => `- Use ${v} for the staging password.`],
  ['"staging db pwd <v>"', (v) => `- staging db pwd ${v}`],
  ['"Staging API token <v>"', (v) => `- Staging API token ${v}`],
  ['"Staging DB password -> <v>"', (v) => `- Staging DB password -> ${v}`],
  ['"passphrase for the deploy key: <v>"', (v) => `- passphrase for the deploy key: ${v}`],
];
const HELD_OUT = [
  ['"Staging DB (password <v>)"', (v) => `- Staging DB (password ${v})`],
  ['"Credentials for staging: admin / <v>"', (v) => `- Credentials for staging: admin / ${v}`],
  ['"The password? It\'s <v>."', (v) => `- The password? It's ${v}.`],
  ['"Our staging password, <v>, expires in May."', (v) => `- Our staging password, ${v}, expires in May.`],
  ['"Remember the password <v> for staging."', (v) => `- Remember the password ${v} for staging.`],
  ['"The secret for the webhook is <v>"', (v) => `- The secret for the webhook is ${v}`],
  ['"Use the password <v> when prompted."', (v) => `- Use the password ${v} when prompted.`],
  ['"Set the DB password to <v>."', (v) => `- Set the DB password to ${v}.`],
  ['"Password reset to <v> yesterday."', (v) => `- Password reset to ${v} yesterday.`],
  ['"The root account\'s password: <v>"', (v) => `- The root account's password: ${v}`],
  ['"staging login: admin, pass <v>"', (v) => `- staging login: admin, pass ${v}`],
  ['"The wifi password here is <v>"', (v) => `- The wifi password here is ${v}`],
];
const SET = process.argv.includes('--designed') ? DESIGNED : process.argv.includes('--held-out') ? HELD_OUT : null;
if (SET) PHRASINGS.splice(0, PHRASINGS.length, ...SET);

function entropy(value) {
  const counts = new Map();
  for (const ch of value) counts.set(ch, (counts.get(ch) || 0) + 1);
  let bits = 0;
  for (const n of counts.values()) bits -= (n / value.length) * Math.log2(n / value.length);
  return bits;
}

/** The properties that decide the pattern layers' answer, described without the value. */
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
  const rand = generator(SEED);
  const values = Array.from({ length: COUNT }, () => make(rand));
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
