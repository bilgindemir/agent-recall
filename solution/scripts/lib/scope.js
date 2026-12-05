'use strict';
// Path Scopes (#19): globs as Claude Code's `paths:` frontmatter writes them, the plugin's rules files with their
// globs and entries, and the paths a text names. Shared by recall (prompt Cues) and folder (tool calls).

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { entriesIn } = require('./entries');

/** A path glob as a regular expression over project-relative paths with forward slashes. */
function globToRegExp(glob) {
  let g = glob.trim().replace(/^\.\//, '');
  if (g.endsWith('/')) g += '**';
  let re = '';
  for (let i = 0; i < g.length; i += 1) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      if (g[i + 2] === '/') {
        re += '(?:.*/)?';
        i += 2;
      } else {
        re += '.*';
        i += 1;
      }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '{') {
      const close = g.indexOf('}', i);
      if (close < 0) re += '\\{';
      else {
        re += `(?:${g.slice(i + 1, close).split(',').map((part) => part.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')).join('|')})`;
        i = close;
      }
    } else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  // A glob with no wildcard names a file or a folder: the folder covers everything beneath it.
  return new RegExp(/[*?{]/.test(g) ? `^${re}$` : `^${re}(?:/.*)?$`);
}

/** The literal folder a glob starts with ("src/checkout" for "src/checkout/**"), '' when it starts with a wildcard. */
function literalBase(glob) {
  const parts = glob.trim().replace(/^\.\//, '').split('/');
  const lit = [];
  for (const p of parts) {
    if (/[*?{]/.test(p)) break;
    lit.push(p);
  }
  return lit.join('/').replace(/\/$/, '');
}

/** How specific a glob is: its literal folders first, then its literal characters. */
function specificity(glob) {
  const g = glob.trim();
  const literalSegments = g.split('/').filter((p) => p && !/[*?{]/.test(p)).length;
  return literalSegments * 1000 + g.replace(/[*?{},]/g, '').length;
}

/** A project-relative path for a path the tool named, or null when it is outside the project. */
function relativePath(projectDir, base, p) {
  if (!p || typeof p !== 'string') return null;
  const full = path.resolve(base, p);
  const rel = path.relative(path.resolve(projectDir), full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}

/** Whether a path the tool touched is in a glob's Scope: a path it matches, or the folder it starts in (`ls migrations`). */
function inScope(rel, glob) {
  if (globToRegExp(glob).test(rel)) return true;
  const lit = literalBase(glob);
  return Boolean(lit) && rel === lit;
}

/** The plugin's rules files with their `paths:` globs and entries. A file without `paths:` isn't folder-scoped. */
function rulesFiles(projectDir) {
  const dir = path.join(projectDir, '.claude', 'rules');
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /^agent-recall[^/]*\.md$/.test(n));
  } catch {
    return [];
  }
  const files = [];
  for (const name of names) {
    let text;
    try {
      text = fs.readFileSync(path.join(dir, name), 'utf8');
    } catch {
      continue;
    }
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    if (!fm) continue;
    const globs = [];
    const lines = fm[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const m = /^paths:\s*(.*)$/.exec(lines[i]);
      if (!m) continue;
      const inline = m[1].trim();
      if (inline.startsWith('[')) inline.slice(1, -1).split(',').forEach((g) => globs.push(g));
      else if (inline) globs.push(inline);
      else for (let j = i + 1; j < lines.length && /^\s+-\s*/.test(lines[j]); j += 1) globs.push(lines[j].replace(/^\s+-\s*/, ''));
    }
    const clean = globs.map((g) => g.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
    if (!clean.length) continue;
    const entries = entriesIn(text)
      .map((e) => ({ key: e.key, visible: e.summary.replace(/^-\s*/, '') }))
      .filter((e) => e.visible);
    files.push({ rel: `.claude/rules/${name}`, globs: clean, entries });
  }
  return files;
}

/** The id of a rules file's content: it comes back once per session, again after it changes. */
const rulesFileId = (f) => crypto.createHash('sha256').update(['rules', f.rel, f.entries.map((e) => e.visible).join('\n')].join('\0')).digest('hex').slice(0, 16);

/** The project paths a prompt names: its words with a slash in them (`migrations/001_init.sql`, `migrations/`). */
function pathsNamed(projectDir, text) {
  const out = [];
  for (const raw of String(text || '').split(/\s+/)) {
    const word = raw.replace(/^[`'"(\[<]+|[`'")\]>.,;:!?]+$/g, '');
    if (!word.includes('/') || /^[a-z]+:\/\//i.test(word)) continue;
    const rel = relativePath(projectDir, projectDir, word);
    if (rel) out.push(rel.replace(/\/$/, ''));
  }
  return out;
}

module.exports = { globToRegExp, literalBase, specificity, relativePath, inScope, rulesFiles, rulesFileId, pathsNamed };
