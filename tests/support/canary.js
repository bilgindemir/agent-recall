'use strict';
// Searches everything the plugin could have kept for planted canary values.
// Reports where a canary was found, never the value itself.

const fs = require('node:fs');
const path = require('node:path');

function* walk(dir, skip) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (skip.has(full)) continue;
    if (entry.isDirectory()) yield* walk(full, skip);
    else if (entry.isFile()) yield full;
  }
}

/**
 * Returns [{ file, canary }] where `canary` is the index of the planted value found.
 * `roots` are the folders to search (the project, plus e.g. the plugin data folder);
 * `secretSources` are the files that legitimately hold the canaries; `.git` folders are skipped.
 */
function findCanaries({ roots, canaries, secretSources = [] }) {
  const skip = new Set(secretSources.map((p) => path.resolve(p)));
  for (const root of roots) skip.add(path.resolve(root, '.git'));
  const hits = [];
  for (const root of roots) {
    for (const file of walk(path.resolve(root), skip)) {
      const content = fs.readFileSync(file, 'utf8');
      canaries.forEach((value, index) => {
        if (content.includes(value)) hits.push({ file: path.relative(root, file), canary: index });
      });
    }
  }
  return hits;
}

module.exports = { findCanaries };
