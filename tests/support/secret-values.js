'use strict';
// Seeded synthetic secret values and the phrasings they are put in, shared by the exploration
// (tests/explore/secret-recognition.js) and the #30 regression test (tests/secret-phrasings.test.js).
// The same seed always gives the same values. Nothing here is a real secret.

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

// The first shape is the one the original 400 used (#26): 'Stg' followed by 20 hex characters (23 characters).
const SHAPES = [
  ['Stg + 20 hex (23 chars; the original shape)', (r) => `Stg${pick(r, HEX, 20)}`],
  ['12 mixed letters and digits', (r) => pick(r, ALNUM, 12)],
  ['23 lowercase letters and digits', (r) => pick(r, LOWER_DIGITS, 23)],
  ['passphrase: four words joined by -', (r) => Array.from({ length: 4 }, () => WORDS[Math.floor(r() * WORDS.length)]).join('-')],
];

/** `count` values of one shape from a seed: the same seed always gives the same values. */
function valuesOf(make, seed, count) {
  const rand = generator(seed);
  return Array.from({ length: count }, () => make(rand));
}

// The exploration's phrasings (#26): the first two are the ones the original 400 used.
const EXPLORATION = [
  ['"Staging DB: password <v>"', (v) => `- Staging DB: password ${v}`],
  ['"The staging DB uses <v> as its password"', (v) => `- The staging DB uses ${v} as its password`],
];
const CONTROLS = [
  ['control: "The staging DB password is <v>"', (v) => `- The staging DB password is ${v}`],
  ['control: "Staging DB password: <v>"', (v) => `- Staging DB password: ${v}`],
  ['control: "staging database password = <v>"', (v) => `- staging database password = ${v}`],
];

// #30. Phrasings the prose layer is designed for, asserted in tests/secret-phrasings.test.js.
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

// #30. Held out before the prose layer was written (2026-12-05, commit 66b7903) and measured untuned at the
// interim checkpoint (b19c1d3): 5 of 12 caught. The approved improvement cycle then tuned on this set, so from
// then on it is a tuning set, not a held-out one.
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

// #30. A fresh held-out set, fixed before the improvement cycle (2026-12-05, after b19c1d3): measured by the
// exploration only (--held-out-2), never asserted and never tuned on.
const HELD_OUT_2 = [
  ['"DB creds: user admin, password <v>"', (v) => `- DB creds: user admin, password ${v}`],
  ['"If prompted for a password, enter <v>."', (v) => `- If prompted for a password, enter ${v}.`],
  ['"password (staging): <v>"', (v) => `- password (staging): ${v}`],
  ['"Type <v> when it asks for the password."', (v) => `- Type ${v} when it asks for the password.`],
  ['"For staging, the password would be <v>."', (v) => `- For staging, the password would be ${v}.`],
  ['"the new password <v> works now"', (v) => `- the new password ${v} works now`],
  ['"Admin pw: <v>"', (v) => `- Admin pw: ${v}`],
  ['"The password I set is <v>."', (v) => `- The password I set is ${v}.`],
  ['"Its password changed from the old one to <v>."', (v) => `- Its password changed from the old one to ${v}.`],
  ['"Password hint: none; actual password <v>"', (v) => `- Password hint: none; actual password ${v}`],
  ['"The staging password used to be <v>, now rotated."', (v) => `- The staging password used to be ${v}, now rotated.`],
  ['"Sign in with admin and <v> as the password."', (v) => `- Sign in with admin and ${v} as the password.`],
];

function entropy(value) {
  const counts = new Map();
  for (const ch of value) counts.set(ch, (counts.get(ch) || 0) + 1);
  let bits = 0;
  for (const n of counts.values()) bits -= (n / value.length) * Math.log2(n / value.length);
  return bits;
}

module.exports = { generator, SHAPES, valuesOf, EXPLORATION, CONTROLS, DESIGNED, HELD_OUT, HELD_OUT_2, entropy };
