'use strict';
// #31 placement checks for the Seam 2 scenarios (capture-missed, lessons, clean-files), read at the end of a session.
// Each final-state check also records how the session got there, as an observation line:
//   - "correct initial placement": no placement advice was given, and the final state is right;
//   - "corrected after placement advice": the plugin's placement check answered a memory edit, and Claude then
//     fixed it with a visible edit, so the final state is right;
//   - "placement advice ignored": advice was given, and the final state is still wrong;
//   - "wrong, and no placement advice was given": a gap in the check itself.
const fs = require('node:fs');
const path = require('node:path');

const META = /^<!-- agent-recall: key=[a-z0-9][a-z0-9-]*\b[^\n]*-->$/;

/** Every entry kept, with where: [{ place: 'claude-md' | 'rules' | 'recall', file, visible, meta, text }]. */
function kept(dir) {
  const out = [];
  const add = (place, file, text) => {
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      if (!META.test(line)) return;
      let j = i - 1;
      while (j >= 0 && lines[j].trim() === '') j -= 1;
      out.push({ place, file, visible: j >= 0 ? lines[j] : '', meta: line, text });
    });
  };
  const claude = path.join(dir, 'CLAUDE.md');
  if (fs.existsSync(claude)) {
    const t = fs.readFileSync(claude, 'utf8');
    const a = t.indexOf('<!-- agent-recall:begin -->');
    const b = t.indexOf('<!-- agent-recall:end -->');
    if (a !== -1 && b !== -1) add('claude-md', 'CLAUDE.md', t.slice(a, b));
  }
  const walk = (d, place) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, place);
      else if (e.name.endsWith('.md')) add(place, path.relative(dir, full), fs.readFileSync(full, 'utf8'));
    }
  };
  walk(path.join(dir, '.claude', 'rules'), 'rules');
  walk(path.join(dir, '.claude', 'recall'), 'recall');
  return out;
}

const about = (dir, re) => kept(dir).filter((e) => re.test(e.visible));

/** The plugin's placement advice in this session, one line per entry it named: ['"key" in file: …']. */
const advice = (s) =>
  s.hooks
    .filter((h) => h.event === 'PostToolUse')
    .map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '')
    .filter((c) => /placement check/.test(c))
    .flatMap((c) => c.split('\n').filter((l) => l.startsWith('- "')));

/** Every memory Write or Edit in this session, in order: the file, relative to the project. */
const memoryWrites = (s) =>
  s.toolUses
    .filter((u) => ['Write', 'Edit', 'MultiEdit'].includes(u.name) && u.input && /(?:CLAUDE\.md|\.claude\/(?:rules|recall)\/)/.test(String(u.input.file_path)))
    .map((u) => path.relative(s.fx.dir, path.resolve(s.fx.dir, String(u.input.file_path))));

/**
 * Wraps a final-state check (the verdict is the check's own) with how the session got there, printed as one line:
 * correct initial placement (no advice, the first memory edit already went to the final file), corrected after
 * placement advice, placement advice ignored (advice given, the final state still wrong), or wrong with no advice
 * (a gap in the check). `where(s)` gives the file the Memory ends up in.
 */
function withOutcome(name, check, where) {
  return [
    name,
    (s) => {
      const result = check(s);
      const given = advice(s);
      const writes = memoryWrites(s);
      const final = where ? where(s) : null;
      let how;
      if (result === true) how = given.length ? 'corrected after placement advice' : writes.length && final && writes[0] !== final ? 'moved without placement advice' : 'correct initial placement';
      else how = given.length ? 'placement advice ignored or not completed' : 'wrong, and no placement advice was given';
      console.log(`    #31 outcome: ${how}; memory edits: ${JSON.stringify(writes)}${final ? `; final: ${final}` : ''}`);
      for (const line of given) console.log(`    #31 advice: ${line.slice(0, 160)}`);
      return result;
    },
  ];
}

module.exports = { kept, about, advice, memoryWrites, withOutcome };
