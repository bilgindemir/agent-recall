'use strict';
// Where the plugin keeps Memories (ADR 0001), and the markers of its block in the root CLAUDE.md.

const fs = require('node:fs');
const path = require('node:path');

const BLOCK_BEGIN = '<!-- agent-recall:begin -->';
const BLOCK_END = '<!-- agent-recall:end -->';

function realOrResolved(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

function relativeInside(base, target) {
  const rel = path.relative(base, target);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}

/**
 * The kind of memory location an absolute path is, or null if the plugin doesn't keep anything there:
 * 'claude-md' (the root CLAUDE.md, whose plugin block we manage), 'rules' (the plugin's own
 * path-scoped rules files), or 'recall' (the recall store and the working state under .claude/recall/).
 */
function memoryLocation(projectDir, absolutePath) {
  const target = path.resolve(absolutePath);
  const bases = [...new Set([path.resolve(projectDir), realOrResolved(projectDir)])];
  for (const base of bases) {
    const rel = relativeInside(base, target);
    if (rel === null) continue;
    if (rel === 'CLAUDE.md') return { kind: 'claude-md', rel };
    if (/^\.claude\/rules\/agent-recall[^/]*\.md$/.test(rel)) return { kind: 'rules', rel };
    if (rel.startsWith('.claude/recall/')) return { kind: 'recall', rel };
  }
  return null;
}

/** The plugin-managed block of a CLAUDE.md text (from the begin marker to the end marker), or ''. */
function pluginBlock(text) {
  const start = text.indexOf(BLOCK_BEGIN);
  if (start === -1) return '';
  const end = text.indexOf(BLOCK_END, start);
  return end === -1 ? text.slice(start) : text.slice(start, end + BLOCK_END.length);
}

module.exports = { BLOCK_BEGIN, BLOCK_END, memoryLocation, pluginBlock };
