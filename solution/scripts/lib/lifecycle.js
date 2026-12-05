'use strict';
// The lifecycle of a Memory at check time (ADR 0001 amended): Active, Stale or Expired.
// - Stale (#21): the Memory rests on evidence, recorded as `evidence=<path>#<fingerprint>[,<path>#<fingerprint>]`.
//   The fingerprint is the first 16 hex characters of the sha256 of the file's content. Evidence that changed,
//   is missing, isn't a regular file inside the project, has no valid fingerprint, or can't be checked makes the
//   Memory Stale ("evidence that can't be checked counts as Stale").
// - Expired (#20): the Rule's End condition (`end=<type>:<value>`, lib/endconditions.js) is met. An End condition
//   that can't be evaluated counts as not met. Expired comes first: a Rule that has ended needs no Revalidation.
// A secret-bearing file is never fingerprinted: as evidence it counts as uncheckable.
// Everything works from the project files alone: no working state is read.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { findSecrets } = require('./secrets');
const { endMet } = require('./endconditions');

const MAX_EVIDENCE_BYTES = 2 * 1024 * 1024;
const FINGERPRINT = /^[0-9a-f]{16}$/;
const SECRET_NAME =
  /(^|\/)\.env(\..*)?$|\.(pem|key|p12|pfx|jks|keystore|asc|gpg|kdbx)$|(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$|(^|\/)(\.npmrc|\.netrc|\.pgpass|\.git-credentials|credentials(\.[a-z]+)?|secrets?(\.[a-z]+)?)$/i;

/** Parses an evidence field into [{ path, fingerprint }]; fingerprint is null when absent. */
function parseEvidence(field) {
  if (!field) return [];
  return String(field)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((item) => {
      const hash = item.lastIndexOf('#');
      return hash === -1 ? { path: item, fingerprint: null } : { path: item.slice(0, hash), fingerprint: item.slice(hash + 1) };
    });
}

function realOrNull(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

/**
 * The current fingerprint of an evidence path: { ok: true, fingerprint } or { ok: false, why }.
 * why: 'outside' | 'missing' | 'not-a-file' | 'too-large' | 'unreadable' | 'secret-bearing'.
 * A secret-bearing file is never read for hashing past the point of recognising it, and never fingerprinted.
 */
function currentFingerprint(projectDir, rel, known) {
  if (!rel || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) return { ok: false, why: 'outside' };
  if (SECRET_NAME.test(rel)) return { ok: false, why: 'secret-bearing' };
  const projectReal = realOrNull(projectDir);
  const real = realOrNull(path.join(projectDir, rel));
  if (!projectReal) return { ok: false, why: 'unreadable' };
  if (!real) return { ok: false, why: 'missing' };
  const inside = path.relative(projectReal, real);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) return { ok: false, why: 'outside' };
  if (SECRET_NAME.test(inside.split(path.sep).join('/'))) return { ok: false, why: 'secret-bearing' };
  let stat;
  try {
    stat = fs.statSync(real);
  } catch {
    return { ok: false, why: 'unreadable' };
  }
  if (!stat.isFile()) return { ok: false, why: 'not-a-file' };
  if (stat.size > MAX_EVIDENCE_BYTES) return { ok: false, why: 'too-large' };
  let content;
  try {
    content = fs.readFileSync(real);
  } catch {
    return { ok: false, why: 'unreadable' };
  }
  if (findSecrets(content.toString('utf8'), known).length) return { ok: false, why: 'secret-bearing' };
  return { ok: true, fingerprint: crypto.createHash('sha256').update(content).digest('hex').slice(0, 16) };
}

const WHY = {
  changed: 'changed since the Memory was kept',
  missing: 'is missing',
  outside: 'is outside the project',
  'not-a-file': 'is not a file',
  'too-large': 'is too large to check',
  unreadable: "can't be read",
  'secret-bearing': 'is a secret-bearing file, which is never fingerprinted',
  'no-fingerprint': 'has no valid fingerprint',
};

/** The evidence check: null when the evidence holds (or there is none), else { status: 'stale', evidence, why }. */
function evidenceCheck(entry, { projectDir, known }) {
  for (const item of parseEvidence(entry.evidence)) {
    if (!item.fingerprint || !FINGERPRINT.test(item.fingerprint)) return { status: 'stale', evidence: item.path, why: WHY['no-fingerprint'] };
    const now = currentFingerprint(projectDir, item.path, known);
    if (!now.ok) return { status: 'stale', evidence: item.path, why: WHY[now.why] };
    if (now.fingerprint !== item.fingerprint) return { status: 'stale', evidence: item.path, why: WHY.changed };
  }
  return null;
}

/** The End-condition check: null while the Rule applies, else { status: 'expired', end }. */
function endCheck(entry, { projectDir }) {
  return entry.end && endMet(entry.end, projectDir) ? { status: 'expired', end: entry.end } : null;
}

// The checks, in order; the first one that objects decides.
const CHECKS = [endCheck, evidenceCheck];

/** { status: 'active' } or the first objection: { status: 'stale' | 'expired', ... }. */
function lifecycleStatus(entry, ctx) {
  for (const check of CHECKS) {
    const objection = check(entry, ctx);
    if (objection) return objection;
  }
  return { status: 'active' };
}

module.exports = { lifecycleStatus, parseEvidence, currentFingerprint, WHY, CHECKS };
