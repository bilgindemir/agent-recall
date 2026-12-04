'use strict';
// Recognises Secrets in text that the plugin would keep (ADR 0003). Any one layer is enough:
//   1. exact values from the project's .env files and secret-named environment variables
//      (read in memory only, never from outside the project, never logged or kept), and encoded copies;
//   2. known key formats, including private-key blocks;
//   3. assignments and prose that give a value to a secret word;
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
const ASSIGNMENT =
  /[A-Za-z0-9_.-]*(?:pass(?:word|wd|phrase)?|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|credential)[A-Za-z0-9_.-]*\s*(?:=|:|\bis\b|\bwas\b)\s*(['"`]?)([^\s'"`,;)]+)\1/gi;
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
  [KIND.urlCredential, /[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:[^/\s@]+@/i],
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
    if (assignedValueIsSecret(m[2])) addFinding(found, KIND.assignment);
  }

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

/** Whether a value given to a secret word (layer 3) is a real value rather than a placeholder. */
function assignedValueIsSecret(value) {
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
    if (!assignedValueIsSecret(value)) return m;
    const at = m.lastIndexOf(value);
    return m.slice(0, at) + MARKER + m.slice(at + value.length);
  });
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
