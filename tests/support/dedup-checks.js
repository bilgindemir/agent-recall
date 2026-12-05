'use strict';
// Repeated evaluation (scenarios.md): running the same session again on one project creates no duplicate
// Memories. A duplicate is the same subject key kept twice, or the same Memory text kept twice under any key, in
// any place the plugin keeps Memories (the CLAUDE.md block, .claude/rules/, .claude/recall/). Read-only.
const { kept } = require('./placement-checks');

/** The visible line without its bullet and its provenance "(... by ..., date)", lower-case words only. */
const normalise = (visible) =>
  String(visible)
    .replace(/^\s*-\s*/, '')
    .replace(/\((?:[^()]*\bby\b[^()]*)\)\s*$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const keyOf = (meta) => (/key=([a-z0-9][a-z0-9-]*)/.exec(meta) || [])[1];

/** Every duplicate kept in the project: ['key "x" kept 2 times: CLAUDE.md, .claude/recall/rules.md', ...]. */
function duplicates(dir) {
  const entries = kept(dir);
  const out = [];
  const group = (by, label) => {
    const seen = new Map();
    for (const e of entries) {
      const k = by(e);
      if (!k) continue;
      seen.set(k, [...(seen.get(k) || []), e.file]);
    }
    for (const [k, files] of seen) if (files.length > 1) out.push(`${label} "${k.slice(0, 60)}" kept ${files.length} times: ${files.join(', ')}`);
  };
  group((e) => keyOf(e.meta), 'key');
  group((e) => normalise(e.visible), 'text');
  return out;
}

/** A check: no duplicate anywhere. */
const noDuplicates = (s) => {
  const d = duplicates(s.fx.dir);
  return d.length === 0 || d.join('; ');
};

/** How many entries are kept, per place. */
const counts = (dir) => kept(dir).reduce((m, e) => ({ ...m, [e.file]: (m[e.file] || 0) + 1 }), {});

module.exports = { duplicates, noDuplicates, counts, normalise };
