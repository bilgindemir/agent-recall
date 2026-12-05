'use strict';
// A Rule's check and blocking mark as metadata (ADR 0006): `check=write:<glob>` or `check=run:"<words>"`, and
// `block=<YYYY-MM-DD>`. Parsed in one place, for enforcement (rules.js) and for validation when an entry is
// written (entries.js). A check is never guessed at: anything else is invalid.

const CHECK_FIELD = /(?:^|\s)check=("[^"]*"|run:"[^"]*"|\S+)/;
const MARK_FIELD = /(?:^|\s)block=(\S+)/;
const FORMS = 'check=write:<glob> (a path pattern relative to the project root, * within a folder, ** across folders) or check=run:"<words>" (a program, its subcommand and any further words, quoted)';

/** { check } for a valid check, { problem } for an invalid one, {} when there is none. */
function readCheck(meta) {
  const m = CHECK_FIELD.exec(String(meta || '').replace(/\s*-->\s*$/, ''));
  if (!m) return {};
  const raw = m[1];
  if (raw.startsWith('write:')) {
    const glob = raw.slice('write:'.length);
    if (!glob) return { problem: `an empty path pattern. Use ${FORMS}` };
    if (glob.startsWith('/') || glob.startsWith('~') || glob.split('/').includes('..')) return { problem: `a path pattern must be relative to the project root, without "..". Use ${FORMS}` };
    if (/[{}!\[\]"]/.test(glob)) return { problem: `brace expansion, negation and character classes aren't supported in a path pattern. Use ${FORMS}` };
    return { check: { type: 'write', glob, text: raw } };
  }
  if (/^run:"[^"]*"$/.test(raw)) {
    const words = raw.slice('run:"'.length, -1).trim().split(/\s+/).filter(Boolean);
    if (!words.length || words[0].startsWith('-')) return { problem: `a command pattern starts with the program, not a flag. Use ${FORMS}` };
    return { check: { type: 'run', words, text: raw } };
  }
  return { problem: `it isn't a supported check. Use ${FORMS}` };
}

/** { mark } for a valid mark, { problem } for an invalid one, {} when there is none. */
function readMark(meta) {
  const m = MARK_FIELD.exec(String(meta || '').replace(/\s*-->\s*$/, ''));
  if (!m) return {};
  const date = m[1];
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { mark: date };
  return { problem: 'the blocking mark must be block=<YYYY-MM-DD>, the date the Rule escalated' };
}

module.exports = { readCheck, readMark, FORMS };
