'use strict';
// Memory entries and the pre-write checks that keep them clean (ADR 0001, spec "Memory entry shape"):
// one entry per subject key across every memory location, and a memory edit to the root CLAUDE.md changes
// only the plugin block, never the person's own text.
//
// An entry is visible Markdown (the instruction, its why and short provenance) followed by one metadata
// line, a block-level HTML comment:  <!-- agent-recall: key=<slug> kind=<kind> ... -->

const fs = require('node:fs');
const path = require('node:path');
const { pluginBlock } = require('./locations');
const { parseEvidence, currentFingerprint, WHY } = require('./lifecycle');
const { endIsValid, FORMATS } = require('./endconditions');
const { readCheck, readMark } = require('./checks');

const META = /^<!-- agent-recall: key=([a-z0-9][a-z0-9-]*)\b[^\n]*-->$/gm;
const MAX_FILES = 200;

/** The entries in a text: [{ key, summary }], where summary is the visible line just above the metadata. */
function entriesIn(text) {
  const entries = [];
  for (const m of text.matchAll(META)) {
    const lines = text.slice(0, m.index).split('\n');
    const above = lines.reverse().find((l) => l.trim() !== '' && !l.startsWith('<!--')) || '';
    entries.push({ key: m[1], summary: above.trim().slice(0, 140), meta: m[0] });
  }
  return entries;
}

/**
 * #23's structural gap (approved 2026-12-05): a new, non-empty Memory file (.md) in the recall store must hold at
 * least one entry; a free-form note there is never recalled. Only new files: existing ones (retirement, removal, the
 * person's own text) are left alone, as are empty files, other files in the store, and every place outside it.
 */
function newStoreFileProblem({ projectDir, file, kind, before, after }) {
  if (kind !== 'recall' || before !== null || !file.endsWith('.md') || after.trim() === '' || entriesIn(after).length) return null;
  const rel = path.relative(projectDir, file).split(path.sep).join('/');
  return (
    `this would create ${rel} in the recall store, but it holds no Memory entry, so nothing in it would ever be recalled. Nothing was written. ` +
    'Keep the Memory with the remember skill (agent-recall:remember): it decides the place, the kind and any evidence. Each entry is two lines: ' +
    'the visible line "- <what>. Why: <why>. (<Kind> by <who>, <YYYY-MM-DD>)", then its metadata line ' +
    '"<!-- agent-recall: key=<subject-key> kind=decision|rule|lesson scope=always|task|<folder glob> when=<YYYY-MM-DD> session=<session id, hex> -->", ' +
    'with cues="a|b" for scope=task and evidence=<path>#<fingerprint> when it rests on a file.'
  );
}

/** The text of a memory file the plugin is answerable for: the plugin block for CLAUDE.md, else the file. */
function managedText(kind, text) {
  return kind === 'claude-md' ? pluginBlock(text) : text;
}

function readText(file) {
  try {
    const stat = fs.lstatSync(file);
    return stat.isFile() ? fs.readFileSync(file, 'utf8') : null;
  } catch {
    return null;
  }
}

/** Every memory file in the project other than `exclude`: [{ rel, kind, text }]. */
function otherMemoryFiles(projectDir, exclude) {
  const found = [];
  const add = (rel, kind) => {
    const file = path.join(projectDir, rel);
    if (path.resolve(file) === path.resolve(exclude) || found.length >= MAX_FILES) return;
    const text = readText(file);
    if (text !== null) found.push({ rel, kind, text: managedText(kind, text) });
  };
  add('CLAUDE.md', 'claude-md');
  const list = (dir) => {
    try {
      return fs.readdirSync(path.join(projectDir, dir), { withFileTypes: true });
    } catch {
      return [];
    }
  };
  for (const d of list('.claude/rules')) if (d.isFile() && /^agent-recall[^/]*\.md$/.test(d.name)) add(`.claude/rules/${d.name}`, 'rules');
  const walk = (dir, depth) => {
    for (const d of list(dir)) {
      if (d.isDirectory() && depth < 3) walk(`${dir}/${d.name}`, depth + 1);
      else if (d.isFile() && d.name.endsWith('.md')) add(`${dir}/${d.name}`, 'recall');
    }
  };
  walk('.claude/recall', 0);
  return found;
}

const squash = (text) => text.replace(/\s+/g, ' ').trim();

/**
 * The reason to deny a memory edit for entry hygiene, or null.
 * kind and rel describe the target; before is the file now (or null), after the file after the edit.
 */
function entryProblem({ projectDir, file, kind, before, after, known = [] }) {
  const format = newStoreFileProblem({ projectDir, file, kind, before, after });
  if (format) return format;
  if (kind === 'claude-md' && before !== null) {
    const blockBefore = pluginBlock(before);
    const blockAfter = pluginBlock(after);
    const outsideBefore = squash(blockBefore ? before.replace(blockBefore, '') : before);
    const outsideAfter = squash(blockAfter ? after.replace(blockAfter, '') : after);
    if (blockBefore !== blockAfter && outsideBefore !== outsideAfter) {
      return (
        'this memory edit also changes text outside the plugin block of CLAUDE.md, and that text is the person\'s own. ' +
        'Change only what is between <!-- agent-recall:begin --> and <!-- agent-recall:end -->, and keep the rest exactly as it is.'
      );
    }
  }

  const beforeEntries = before === null ? [] : entriesIn(managedText(kind, before));
  const afterEntries = entriesIn(managedText(kind, after));
  const count = (list, key) => list.filter((e) => e.key === key).length;
  for (const key of new Set(afterEntries.map((e) => e.key))) {
    const n = count(afterEntries, key);
    if (n > 1 && n > count(beforeEntries, key)) {
      const existing = beforeEntries.find((e) => e.key === key) || afterEntries.find((e) => e.key === key);
      return (
        `there is already an entry with the subject key "${key}" here: "${existing.summary}". ` +
        'Update that entry in place (replace its text and metadata) instead of adding a second one.'
      );
    }
    if (count(beforeEntries, key) === 0) {
      for (const other of otherMemoryFiles(projectDir, file)) {
        const hit = entriesIn(other.text).find((e) => e.key === key);
        if (hit) {
          return (
            `the subject key "${key}" is already kept in ${other.rel}: "${hit.summary}". ` +
            'Update that entry in place instead. To move it, remove it there first, then add it here.'
          );
        }
      }
    }
  }
  return (
    checkProblem({ beforeEntries, afterEntries }) ||
    endProblem({ kind, beforeEntries, afterEntries }) ||
    evidenceProblem({ projectDir, kind, beforeEntries, afterEntries, known })
  );
}

/**
 * A Rule's check and blocking mark on new or changed entries (#24, ADR 0006): only a Rule carries them, and
 * they must parse. An invalid one is refused with the supported forms, never guessed at. A check may live in the
 * CLAUDE.md block or in the recall store. Weakening a Block (#25) is not decided here.
 */
function checkProblem({ beforeEntries, afterEntries }) {
  const unchanged = new Set(beforeEntries.map((e) => e.meta));
  for (const e of afterEntries) {
    if (unchanged.has(e.meta)) continue;
    const check = readCheck(e.meta);
    const mark = readMark(e.meta);
    if (!check.check && !check.problem && !mark.mark && !mark.problem) continue;
    if (metaField(e.meta, 'kind') !== 'rule') {
      return `the entry "${e.key}" has a check or a blocking mark, but only a Rule can block (a Lesson or a Decision never does). Remove check= and block= from it, or keep it as a Rule.`;
    }
    if (check.problem) return `the check of the entry "${e.key}" can't be used: ${check.problem}.`;
    if (mark.problem) return `the entry "${e.key}" has an invalid mark: ${mark.problem}.`;
    if (mark.mark && !check.check) return `the entry "${e.key}" has a blocking mark but no check, and a Rule without a check never blocks. Add its check, or remove block=.`;
  }
  return null;
}

/** A field of a metadata line, quoted or not. */
function metaField(meta, name) {
  const m = new RegExp(`\\s${name}=("([^"]*)"|\\S+)`).exec(meta);
  if (!m) return '';
  return m[2] !== undefined ? m[2] : m[1].replace(/-->$/, '');
}
const evidenceField = (meta) => metaField(meta, 'evidence');

/**
 * End conditions on new or changed entries (#20, ADR 0001 amended): a Rule with one is checkable, so it belongs in
 * the recall store; and it must be a form the plugin can check, or the person's words kept as manual.
 */
function endProblem({ kind, beforeEntries, afterEntries }) {
  const unchanged = new Set(beforeEntries.map((e) => e.meta));
  for (const e of afterEntries) {
    if (unchanged.has(e.meta)) continue;
    const end = metaField(e.meta, 'end');
    if (!end) continue;
    if (kind !== 'recall') {
      return (
        `the entry "${e.key}" has an End condition (${end}), so it is checkable and belongs in the recall store, ` +
        '.claude/recall/, where it is checked before it comes back. Keep it there instead (ADR 0001).'
      );
    }
    if (!endIsValid(end)) {
      return (
        `the End condition "${end}" of the entry "${e.key}" isn't one the plugin can check. Use one of ${FORMATS}. ` +
        'Wording that maps to none of these is kept word for word as manual, quoted: end="manual:<the words>".'
      );
    }
  }
  return null;
}

/**
 * Evidence on new or changed entries (ADR 0001 amended): only in the checked store, never a secret-bearing
 * file, and each path with its current fingerprint. A wrong or missing fingerprint is denied with the exact
 * value to use, so Claude resubmits it (deny and resubmit). Entries the edit leaves unchanged aren't rechecked.
 */
function evidenceProblem({ projectDir, kind, beforeEntries, afterEntries, known }) {
  const unchanged = new Set(beforeEntries.map((e) => e.meta));
  for (const e of afterEntries) {
    if (unchanged.has(e.meta)) continue;
    const evidence = parseEvidence(evidenceField(e.meta));
    if (!evidence.length) continue;
    if (kind !== 'recall') {
      return (
        `the entry "${e.key}" rests on evidence (${evidence.map((x) => x.path).join(', ')}), so it is checkable and belongs in ` +
        'the recall store, .claude/recall/, where it is checked before it comes back. Keep it there instead (ADR 0001).'
      );
    }
    const current = [];
    for (const item of evidence) {
      const now = currentFingerprint(projectDir, item.path, known);
      if (!now.ok) {
        const why = now.why === 'secret-bearing' ? 'is a secret-bearing file, never used as evidence or fingerprinted' : WHY[now.why];
        return `the evidence "${item.path}" of the entry "${e.key}" ${why}. Point the evidence at a regular file in the project that holds no Secret, or keep the Memory without evidence.`;
      }
      current.push({ ...item, now: now.fingerprint });
    }
    if (current.some((x) => x.fingerprint !== x.now)) {
      return (
        `the entry "${e.key}" needs the current fingerprint of its evidence. ` +
        `Resubmit it with evidence=${current.map((x) => `${x.path}#${x.now}`).join(',')} in its metadata ` +
        '(the plugin computed it from the file as it is now).'
      );
    }
  }
  return null;
}

module.exports = { entriesIn, entryProblem, otherMemoryFiles };
