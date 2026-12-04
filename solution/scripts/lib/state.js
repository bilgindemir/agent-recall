'use strict';
// The plugin's working state (ADR 0001, ADR 0002, #17): one git-ignored file in the project,
// .claude/recall/state.local.json. It holds only ids, statuses, times and fingerprints, never Memory content
// or conversation text, so nothing in it can be a Secret. Every check works without it: a missing, unreadable
// or broken file (the #26 sweep may even have cleaned it) is treated as empty and replaced on the next write.
// Writes are atomic (a temporary file in the same folder, then a rename) and stay inside the project.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const REL = '.claude/recall/state.local.json';
const IGNORE_LINE = 'state.local.json';
const VERSION = 1;
const MAX_SESSIONS = 20;

const empty = () => ({ version: VERSION, sessions: {} });

function stateFile(projectDir) {
  return path.join(path.resolve(projectDir), ...REL.split('/'));
}

/** The session id as a safe key: Claude Code's ids are UUIDs; anything else is reduced to a short hash. */
function sessionKey(sessionId) {
  const id = typeof sessionId === 'string' ? sessionId : '';
  return /^[A-Za-z0-9-]{1,64}$/.test(id) ? id : `h${crypto.createHash('sha256').update(id).digest('hex').slice(0, 16)}`;
}

function valid(state) {
  if (!state || typeof state !== 'object' || state.version !== VERSION) return false;
  if (!state.sessions || typeof state.sessions !== 'object' || Array.isArray(state.sessions)) return false;
  return Object.values(state.sessions).every((s) => s && typeof s === 'object' && Array.isArray(s.opportunities));
}

/** A directory inside the project that is not a link, so a write can never land elsewhere. */
function safeDir(projectDir, dir) {
  const root = fs.realpathSync(path.resolve(projectDir));
  const real = fs.realpathSync(dir);
  const rel = path.relative(root, real);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel) && !fs.lstatSync(dir).isSymbolicLink();
}

function read(projectDir) {
  try {
    const file = stateFile(projectDir);
    if (fs.lstatSync(file).isSymbolicLink()) return empty();
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    return valid(state) ? state : empty();
  } catch {
    return empty();
  }
}

/** Makes sure git ignores the state file: creates .claude/recall/.gitignore, or adds the one line to it. */
function ensureIgnored(dir) {
  const file = path.join(dir, '.gitignore');
  let text = '';
  try {
    if (fs.lstatSync(file).isSymbolicLink()) return;
    text = fs.readFileSync(file, 'utf8');
  } catch {
    text = '';
  }
  if (text.split(/\r?\n/).some((line) => line.trim() === IGNORE_LINE || line.trim() === `/${IGNORE_LINE}`)) return;
  fs.writeFileSync(file, `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${IGNORE_LINE}\n`);
}

/** Writes the state atomically. Returns false, writing nothing, when it can't be written safely. */
function write(projectDir, state) {
  const file = stateFile(projectDir);
  const dir = path.dirname(file);
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (!safeDir(projectDir, dir)) return false;
    try {
      if (fs.lstatSync(file).isSymbolicLink()) return false;
    } catch {
      // not there yet
    }
    ensureIgnored(dir);
    const keys = Object.keys(state.sessions).sort((a, b) => String(state.sessions[b].updated).localeCompare(String(state.sessions[a].updated)));
    for (const key of keys.slice(MAX_SESSIONS)) delete state.sessions[key];
    const tmp = path.join(dir, `.state-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`);
    try {
      fs.writeFileSync(tmp, `${JSON.stringify(state, null, 1)}\n`, { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch (err) {
      fs.rmSync(tmp, { force: true });
      throw err;
    }
    return true;
  } catch {
    return false;
  }
}

/** The state of one session, or null when there is none. */
function find(state, sessionId) {
  return state.sessions[sessionKey(sessionId)] || null;
}

/** The state of one session, created if needed. */
function session(state, sessionId) {
  const key = sessionKey(sessionId);
  if (!state.sessions[key]) state.sessions[key] = { updated: new Date().toISOString(), opportunities: [] };
  return state.sessions[key];
}

module.exports = { REL, read, write, find, session };
