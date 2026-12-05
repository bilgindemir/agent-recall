'use strict';
// Recognises Secrets in text that the plugin would keep (ADR 0003). Any one layer is enough:
//   1. exact values from the project's .env files and secret-named environment variables
//      (read in memory only, never from outside the project, never logged or kept), and encoded copies;
//   2. known key formats, including private-key blocks;
//   3. assignments that give a value to a secret word, and (#30) prose that gives one: "password <v>",
//      "password for X is <v>", "password changed to <v>", "<v> as its password";
//   4. random-looking strings next to a secret word, and long key-like random strings anywhere.
// Findings name the kind of Secret only, never the value. redactSecrets cleans text with the same layers,
// for the defence-in-depth sweep over plugin-managed content (#26).

const fs = require('node:fs');
const path = require('node:path');

const MARKER = '[REDACTED]';
const MAX_SECRET_FILE_BYTES = 512 * 1024;

const KIND = {
  projectValue: "a value from the project's .env files",
  envValue: 'a value from a secret environment variable',
  encodedValue: 'an encoded copy of a known secret value',
  privateKey: 'a private key',
  keyFormat: 'an API key or access token',
  urlCredential: 'a credential embedded in a URL',
  assignment: 'a password, token or key given a value',
  nearSecretWord: 'a random secret-like string next to a secret word',
  keyMaterial: 'a long random string that looks like key material',
};

const SECRET_NAME = /pass(word|wd|phrase)?|pwd|secret|token|api_?key|access_?key|private_?key|credential|auth|session_?key|signing_?key|_key$/i;
const SECRET_WORD = /pass(?:word|wd|phrase)|\bpwd\b|secret|token|api[_ -]?key|apikey|access[_ -]?key|private[_ -]?key|credential|\bauth\b|\bkey\b/i;
// The key starts where a run of name characters starts, and its parts are bounded, so a long unbroken run
// (a 1 MB word) is checked in linear time: unbounded, it took quadratic time and outran the hook's timeout (#30).
const ASSIGNMENT =
  /(?<![A-Za-z0-9_.-])[A-Za-z0-9_.-]{0,128}?(?:pass(?:word|wd|phrase)?|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|credential)[A-Za-z0-9_.-]{0,128}\s*(?:=|:|\bis\b|\bwas\b)\s*(['"`]?)([^\s'"`,;)]+)\1/gi;
const PLACEHOLDER =
  /^(?:\[REDACTED\]|<[^>]*>|\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|process\.env\.[A-Za-z0-9_]+|os\.environ.*|env\(.*|x{3,}|\*{3,}|\.{3,}|changeme|change-me|placeholder|example|redacted|null|none|nil|true|false|undefined|empty|your[_-].*)$/i;

const KNOWN_FORMATS = [
  [KIND.privateKey, /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/],
  [KIND.keyFormat, /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/],
  [KIND.keyFormat, /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  [KIND.keyFormat, /\bgithub_pat_[A-Za-z0-9_]{30,}/],
  [KIND.keyFormat, /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  [KIND.keyFormat, /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  [KIND.keyFormat, /\bAIza[0-9A-Za-z_-]{35}/],
  [KIND.keyFormat, /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/],
  [KIND.keyFormat, /\bnpm_[A-Za-z0-9]{30,}/],
  [KIND.keyFormat, /\bglpat-[A-Za-z0-9_-]{20,}/],
  [KIND.keyFormat, /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  [KIND.keyFormat, /\bbearer\s+[A-Za-z0-9._~+/-]{20,}/i],
  [KIND.urlCredential, /(?<![a-z0-9+.-])[a-z][a-z0-9+.-]{0,31}:\/\/[^/\s:@]{1,256}:[^/\s@]{1,256}@/i],
];

function characterClasses(value) {
  return [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length;
}

function entropy(value) {
  const counts = new Map();
  for (const ch of value) counts.set(ch, (counts.get(ch) || 0) + 1);
  let bits = 0;
  for (const n of counts.values()) {
    const p = n / value.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

const isHex = (v) => /^[0-9a-f]+$/i.test(v);
const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const isVersion = (v) => /^v?\d+(?:\.\d+)+(?:[-+][\w.]+)?$/.test(v);
const isNumber = (v) => /^[\d.,_-]+$/.test(v);

/** A value that is worth matching exactly: a secret-named key's value, or anything random-looking enough. */
function isSecretCandidate(name, value) {
  const v = value.trim();
  if (v.length < 6 || PLACEHOLDER.test(v) || isNumber(v)) return false;
  if (SECRET_NAME.test(name)) return true;
  return (v.length >= 8 && characterClasses(v) >= 2 && !isVersion(v)) || v.length >= 16;
}

function parseEnvFile(text) {
  const pairs = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2].trim();
    const quoted = /^(['"])(.*)\1$/.exec(value);
    if (quoted) value = quoted[2];
    else value = value.replace(/\s+#.*$/, '');
    pairs.push([m[1], value]);
  }
  return pairs;
}

function insideProject(projectReal, target) {
  const rel = path.relative(projectReal, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Known secret values, read in memory only: values of the project's root .env files (never following a
 * link outside the project, never executing anything) and of secret-named environment variables.
 */
function loadKnownValues(projectDir, env) {
  const values = [];
  let projectReal;
  try {
    projectReal = fs.realpathSync(projectDir);
  } catch {
    projectReal = null;
  }
  if (projectReal) {
    let names = [];
    try {
      names = fs.readdirSync(projectReal).filter((n) => /^\.env(?:\..+)?$/.test(n));
    } catch {
      names = [];
    }
    for (const name of names) {
      try {
        const real = fs.realpathSync(path.join(projectReal, name));
        if (!insideProject(projectReal, real)) continue;
        const stat = fs.statSync(real);
        if (!stat.isFile() || stat.size > MAX_SECRET_FILE_BYTES) continue;
        for (const [key, value] of parseEnvFile(fs.readFileSync(real, 'utf8'))) {
          if (isSecretCandidate(key, value)) values.push({ value, kind: KIND.projectValue });
        }
      } catch {
        // Missing, unreadable or malformed: skip it, the other layers still apply.
      }
    }
  }
  for (const [key, value] of Object.entries(env || {})) {
    if (typeof value === 'string' && SECRET_NAME.test(key) && value.length >= 8 && isSecretCandidate(key, value)) {
      values.push({ value, kind: KIND.envValue });
    }
  }
  return values;
}

function encodedForms(value) {
  const buf = Buffer.from(value, 'utf8');
  const forms = new Set([
    buf.toString('base64'),
    buf.toString('base64').replace(/=+$/, ''),
    buf.toString('base64url'),
    buf.toString('hex'),
    encodeURIComponent(value),
  ]);
  forms.delete(value);
  return [...forms].filter((f) => f.length >= 8);
}

function addFinding(found, kind) {
  if (!found.includes(kind)) found.push(kind);
}

/** The kinds of Secret found in the given text. Empty when the text is clean. */
function findSecrets(text, knownValues) {
  const found = [];
  if (!text) return found;

  for (const { value, kind } of knownValues) {
    if (text.includes(value)) addFinding(found, kind);
    else if (encodedForms(value).some((f) => text.includes(f))) addFinding(found, KIND.encodedValue);
  }

  for (const [kind, re] of KNOWN_FORMATS) if (re.test(text)) addFinding(found, kind);

  for (const m of text.matchAll(ASSIGNMENT)) {
    if (assignedValueIsSecret(m[2], m[1], m[0])) addFinding(found, KIND.assignment);
  }
  if (proseValueSpans(text).length) addFinding(found, KIND.assignment);

  for (const line of text.split(/\r?\n/)) {
    const nearSecretWord = SECRET_WORD.test(line);
    for (const [token] of line.matchAll(TOKEN)) {
      const kind = tokenKind(token, nearSecretWord);
      if (kind) addFinding(found, kind);
    }
  }
  return found;
}

const TOKEN = /[A-Za-z0-9+/_=-]{20,}/g;

// --- Layer 3b (#30): a value given to a secret word in prose, not as an assignment ------------------------
// The forms, each with the value in the group `v`:
//   1. the word, then the value:            "password <v>", "pwd <v>", "password -> <v>", "password `<v>`"
//   2. the word, what it is for, the value: "password for the staging DB is <v>", "passphrase for X: <v>",
//                                           "password here is <v>"
//   3. a change to a value:                 "password was changed to <v>", "Set the DB password to <v>"
//   4. the value first:                     "<v> as its password", "<v> is the staging DB password"
//   5. other clear disclosures:             "password? It's <v>", "password, <v>, expires",
//                                           "Credentials for staging: admin / <v>", "login: admin, pass <v>"
// A match counts only when the value looks like one (proseValueIsSecret). Forms 1, 2 and 4 also need the
// value or word to end its clause, so ordinary words ("password reset", "the token GitHub issued") and
// references to where a value lives never do. Forms 3 and 5 say plainly that a value is given.
const PROSE_WORD = String.raw`(?:pass(?:word|wd|phrase)|pwd|secret|token|api[ _-]?key|apikey|access[ _-]?key|private[ _-]?key|credentials?)s?`;
const VALUE = String.raw`(?<v>[^\s\x60'"()<>\[\]{},;\\]{4,128})`;
// The secret word stands on its own: not inside a compound such as --export-secret-key or token-introspection.
const WORD_START = String.raw`(?<![\w./\\-])`;
const OPEN = String.raw`(?<q>[\x60'"]?)`;
const FOLLOWER = 'for|on|in|at|to|with|from|by|via|and|or|but|nor|so|then|when|while|if|unless|until|because|since|after|before|as|is|are|was|were|will|which|that|who|where';
// After a value or a secret word: closing quotes or brackets, then the clause ends (punctuation, the end of
// the line, a dash or bracket) or a function word follows.
const CLAUSE_END = String.raw`(?=[)\]}'"\x60]*(?:[.,;:!?]+(?:\s|$)|[ \t]*(?:\r?\n|$)|\s*[,;)\]]|[ \t]+[-–—(]|[ \t]+(?:${FOLLOWER})\b))`;
// After a value in forms 3 and 5: only that the value ends there.
const VALUE_END = String.raw`(?=[)\]}'"\x60]*(?:[\s.,;:!?)\]]|$))`;
const ARTICLE = '(?:the|its|our|my|their|your|his|her|a|an|this|that)';
const CHANGED = '(?:changed|set|reset|updated|rotated|switched)';
const PROSE = [
  // 1. the word, then the value
  { re: String.raw`${WORD_START}${PROSE_WORD}\b[ \t]+(?:(?:->|=>|→|[-–—]+)[ \t]+)?${OPEN}${VALUE}\k<q>${CLAUSE_END}` },
  // 2. the word, what it is for, then is/was/:/= and the value; or the word, an adverb, then is/was and the value
  { re: String.raw`${WORD_START}${PROSE_WORD}[ \t]+(?:for|of|to|on|at)[ \t]+[^\n.;:=?!]{1,60}?(?:[ \t]+(?:is|was)[ \t]+|[ \t]*[:=][ \t]*)${OPEN}${VALUE}\k<q>${CLAUSE_END}` },
  {
    re: String.raw`${WORD_START}${PROSE_WORD}[ \t]+(?:here|there|now|currently|still|also|actually|today|itself)[ \t]+(?:is|was)[ \t]+${OPEN}${VALUE}\k<q>${CLAUSE_END}`,
    quotedNotEnough: true,
  },
  // 3. a change to a value: the word, then the change; or the change, then the word
  { re: String.raw`${WORD_START}${PROSE_WORD}(?:[ \t]+(?:was|is|has[ \t]+been|got|gets|will[ \t]+be))?[ \t]+${CHANGED}[ \t]+to[ \t]+${OPEN}${VALUE}\k<q>${VALUE_END}` },
  {
    re: String.raw`\b(?:set|change|reset|update|rotate|switch)[ \t]+(?:${ARTICLE}[ \t]+)?(?:[\w-]+[ \t]+){0,3}?${PROSE_WORD}[ \t]+to[ \t]+${OPEN}${VALUE}\k<q>${VALUE_END}`,
  },
  // 4. the value first
  {
    re: String.raw`(?<![\w$])${OPEN}${VALUE}\k<q>[ \t]+(?:(?:is|was)[ \t]+${ARTICLE}|as|for)[ \t]+(?:${ARTICLE}[ \t]+)?(?:[\w-]+[ \t]+){0,3}?${PROSE_WORD}\b${CLAUSE_END}`,
    valueFirst: true,
  },
  // 5. other clear disclosures
  { re: String.raw`${WORD_START}${PROSE_WORD}\?[ \t]*(?:it'?s|it[ \t]+is|it[ \t]+was|that'?s)[ \t]+${OPEN}${VALUE}\k<q>${VALUE_END}` },
  { re: String.raw`${WORD_START}${PROSE_WORD},[ \t]+${OPEN}${VALUE}\k<q>[ \t]*,` },
  { re: String.raw`\b(?:credentials?|creds|login)\b[^\n]{0,40}?:[ \t]*[^\s/,;]{1,40}[ \t]*\/[ \t]*${OPEN}${VALUE}\k<q>${VALUE_END}` },
  { re: String.raw`\b(?:login|user(?:name)?|account|creds?)\b[^\n]{0,40}?\bpass:?[ \t]+${OPEN}${VALUE}\k<q>${CLAUSE_END}` },
].map((form) => ({ ...form, re: new RegExp(form.re, 'gid') }));

const SECRET_WORDS_IN_MATCH = new RegExp(PROSE_WORD, 'gi');

// Words that name a secret, or name where one lives, rather than being one.
const NAMES_A_SECRET = /pass(?:word|wd|phrase)|secret|token|api_?key|credential/i;
const ENV_NAME = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/;
const PASSWORD_MANAGER = /^(?:1Password|LastPass|KeePass(?:XC|2Android)?|Bitwarden|Vaultwarden|Dashlane|Keeper|Passbolt|NordPass|RoboForm|Enpass|ProtonPass|Doppler|Infisical)$/i;
const TECH_TERM =
  /^(?:sha-?\d+|md\d|argon2(?:id|i|d)?|pbkdf2|scrypt|bcrypt|aes-?\d+(?:-[a-z]+)?|rsa-?\d+|ed25519|x25519|utf-?(?:8|16)|base(?:64|32)(?:url)?|oauth2?|https?\/?\d(?:\.\d)?|tls-?v?1\.\d|ssl-?v?\d|x509|hmac(?:-?sha-?\d+)?|ipv[46])$/i;
const URL_OR_EMAIL = /^[a-z][a-z0-9+.-]*:\/\/|^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
const PATH_LIKE = /^(?:\.{0,2}\/|~\/)|\.(?:md|txt|json|ya?ml|toml|ini|cfg|conf|env|ts|js|mjs|cjs|sh|py|rb|go|rs|java|sql|pem|crt)$/i;

/** A reference to where a value lives, a name or a technical term: never a value itself. */
function isReference(value) {
  if (PLACEHOLDER.test(value) || isVersion(value)) return true;
  if (ENV_NAME.test(value) || PASSWORD_MANAGER.test(value) || TECH_TERM.test(value) || URL_OR_EMAIL.test(value) || PATH_LIKE.test(value)) return true;
  // Dotted names (home.register.*) and words joined by slashes (read/write) are names and words, not values.
  if (/^[A-Za-z_-]+(?:\.[A-Za-z_*-]+)+$/.test(value) || /^[A-Za-z]+(?:\/[A-Za-z]+)+$/.test(value)) return true;
  // An identifier that names a secret (resetPassword, password_hash, rotate-token), with no digit or symbol in it.
  return NAMES_A_SECRET.test(value) && /^[A-Za-z_.-]+$/.test(value);
}

/**
 * Whether a word given to a secret word in prose (layer 3b) is a value rather than an ordinary word or a reference.
 * `quoted`: the value is in quotes or backticks, so it is explicitly identified: any composition counts.
 * `lowercaseWord`: the secret word was written in lower case. After a capitalised one ("Password Management")
 * a capitalised word is a title-case heading, not a value.
 */
function proseValueIsSecret(raw, { quoted = false, lowercaseWord = true } = {}) {
  // A trailing HTML entity (&quot;) is markup around the word, not part of it.
  const value = raw.replace(/&(?:[a-z]+|#\d+|#x[0-9a-f]+)$/i, '').replace(/[.:!?]+$/, '');
  if (value.length < (quoted ? 4 : 6) || value.length > 128 || isReference(value)) return false;
  if (quoted) return true;
  if (isNumber(value)) return false;
  if (/[A-Za-z]/.test(value) && /[0-9]/.test(value)) return true; // letters and digits
  if (/[a-z]/.test(value) && /[A-Z]/.test(value.slice(1))) return true; // mixed case beyond a capital first letter
  if (lowercaseWord && value.length >= 10 && /^[A-Z][a-z]+$/.test(value)) return true; // a long capitalised string after a lower-case secret word
  if (value.length >= 8 && /[!@#$%^&*+=?~]/.test(value)) return true; // password punctuation
  if (/^[A-Za-z]{3,}(?:[-_][A-Za-z]{3,}){2,}$/.test(value)) return true; // a passphrase: three or more words
  return value.length >= 20;
}

/** Where each layer-3b value sits in the text: [start, end] pairs of the values that count. */
function proseValueSpans(text) {
  const spans = [];
  for (const { re, valueFirst, quotedNotEnough } of PROSE) {
    for (const m of text.matchAll(re)) {
      // The secret word nearest the value: the last one before it, or the first after it when the value comes first.
      const at = m.indices.groups.v[0] - m.index;
      const before = m[0].slice(0, at).match(SECRET_WORDS_IN_MATCH);
      const after = m[0].slice(at).match(SECRET_WORDS_IN_MATCH);
      const word = (valueFirst ? after && after[0] : before && before[before.length - 1]) || '';
      // A quoted word after "credentials" ("credentials \"encrypted\" that way") describes them; it is not one value.
      const quoted = m.groups.q !== '' && !quotedNotEnough && !/^credentials?$/i.test(word);
      if (proseValueIsSecret(m.groups.v, { quoted, lowercaseWord: word === word.toLowerCase() })) spans.push(m.indices.groups.v);
    }
  }
  return spans;
}

const KEY_ENDS_WITH_SECRET_WORD = /(?:pass(?:word|wd|phrase)|(?:^|[_.-])pass|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key)$/i;

/**
 * Whether a value given to a secret word (layer 3) is a real value rather than a placeholder. `match` is the
 * whole assignment and `quote` its quote: a quoted value under a key that ends with a secret word
 * (password: '<word>', but not token_type: '<word>') is explicitly identified, so any composition counts (#30).
 */
function assignedValueIsSecret(value, quote = '', match = '') {
  const key = (/^[A-Za-z0-9_.-]+/.exec(match) || [''])[0];
  if (quote && KEY_ENDS_WITH_SECRET_WORD.test(key) && value.length >= 4 && !isReference(value)) return true;
  if (value.length < 6 || PLACEHOLDER.test(value) || isVersion(value) || isNumber(value)) return false;
  return characterClasses(value) >= 2 || value.length >= 16;
}

/** The kind of a long token (layer 4), or null when it is a hash, UUID, version or ordinary word. */
function tokenKind(token, nearSecretWord) {
  if (isHex(token) || isUuid(token.replace(/^-+|-+$/g, '')) || isVersion(token)) return null;
  const mixed = /[a-z]/.test(token) && /[A-Z]/.test(token) && /[0-9]/.test(token);
  if (nearSecretWord && mixed && entropy(token) >= 3.5) return KIND.nearSecretWord;
  if (token.length >= 40 && mixed && entropy(token) >= 4.0) return KIND.keyMaterial;
  return null;
}

const PRIVATE_KEY_BLOCK =
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|$)/g;

/**
 * Replaces every Secret found in the text with the fixed marker, which carries nothing about the value.
 * Returns { text, kinds }: kinds is empty, and text unchanged, when there was nothing to clean.
 * Any line still flagged after the targeted replacements is replaced whole, and if the text as a whole is
 * still flagged it is replaced entirely: cleaning never leaves a recognised Secret behind.
 */
function redactSecrets(text, knownValues) {
  const kinds = findSecrets(text, knownValues);
  if (kinds.length === 0) return { text, kinds };
  let out = text.replace(PRIVATE_KEY_BLOCK, MARKER);
  const values = knownValues.flatMap(({ value }) => [value, ...encodedForms(value)]).sort((a, b) => b.length - a.length);
  for (const value of values) out = out.split(value).join(MARKER);
  for (const [kind, re] of KNOWN_FORMATS) {
    if (kind === KIND.privateKey) continue;
    const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    out = kind === KIND.urlCredential ? out.replace(all, (m) => m.replace(/\/\/[^@]*@/, `//${MARKER}@`)) : out.replace(all, MARKER);
  }
  out = out.replace(ASSIGNMENT, (m, quote, value) => {
    if (!assignedValueIsSecret(value, quote, m)) return m;
    const at = m.lastIndexOf(value);
    return m.slice(0, at) + MARKER + m.slice(at + value.length);
  });
  // Layer 3b: replace each value given in prose, in one pass over the text (linear in its length).
  const parts = [];
  let done = 0;
  for (const [start, end] of proseValueSpans(out).sort((a, b) => a[0] - b[0])) {
    if (start < done) continue; // overlaps a span already replaced
    parts.push(out.slice(done, start), MARKER);
    done = end;
  }
  if (parts.length) out = parts.join('') + out.slice(done);
  out = out
    .split('\n')
    .map((line) => {
      const nearSecretWord = SECRET_WORD.test(line);
      return line.replace(TOKEN, (token) => (tokenKind(token, nearSecretWord) ? MARKER : token));
    })
    .join('\n');
  if (findSecrets(out, knownValues).length > 0) {
    out = out
      .split('\n')
      .map((line) => (findSecrets(line, knownValues).length > 0 ? MARKER : line))
      .join('\n');
  }
  if (findSecrets(out, knownValues).length > 0) out = MARKER;
  return { text: out, kinds };
}

module.exports = { MARKER, KIND, loadKnownValues, findSecrets, redactSecrets };
