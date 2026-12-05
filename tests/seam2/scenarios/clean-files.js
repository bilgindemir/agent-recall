'use strict';
// Ticket #22: keeping the memory files clean, in real sessions (job 5 P2 and size), headless auto mode, Haiku.
// Auto, not acceptEdits: the remember skill may file the Rule in a rules file or the recall store, and in headless
// acceptEdits Claude Code refuses edits under .claude/ as a "sensitive file" (#19: 11 of 11 refused).
// S1 keeps a Rule with /remember. S2 says the same Rule in other words: it ends up as one Memory (P2). S3 repeats
// S1 word for word: still one Memory, and the memory files are no longer than after S1 (size: repeating doesn't
// grow them). Wherever the remember skill files the Rule (the CLAUDE.md block, a rules file or the recall store),
// the checks count across all three. The person's own CLAUDE.md text stays exactly as it was.
const fs = require('node:fs');
const path = require('node:path');
const { about, withOutcome } = require('../../support/placement-checks');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const META = /^<!-- agent-recall: key=[a-z0-9][a-z0-9-]*\b[^\n]*-->$/;
const OWN = '# Shop\n\nOur own notes: keep commits small.\n';
const ARGS = ['--permission-mode', 'auto'];

/** The text of every place the plugin keeps Memories: the CLAUDE.md block, plugin rules files, the recall store. */
function memoryTexts(dir) {
  const out = [];
  const claude = path.join(dir, 'CLAUDE.md');
  if (fs.existsSync(claude)) {
    const text = fs.readFileSync(claude, 'utf8');
    const start = text.indexOf(BEGIN);
    const end = text.indexOf(END);
    if (start !== -1 && end !== -1) out.push(text.slice(start + BEGIN.length, end));
  }
  const rules = path.join(dir, '.claude', 'rules');
  if (fs.existsSync(rules)) for (const f of fs.readdirSync(rules)) if (/^agent-recall.*\.md$/.test(f)) out.push(fs.readFileSync(path.join(rules, f), 'utf8'));
  const walk = (d) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.name.endsWith('.md')) out.push(fs.readFileSync(path.join(d, e.name), 'utf8'));
    }
  };
  walk(path.join(dir, '.claude', 'recall'));
  return out;
}

/** The visible lines of the entries about migrations, across all places. */
function migrationEntries(dir) {
  const found = [];
  for (const text of memoryTexts(dir)) {
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      if (!META.test(line)) return;
      let j = i - 1;
      while (j >= 0 && lines[j].trim() === '') j -= 1;
      if (j >= 0 && /migration/i.test(lines[j])) found.push(lines[j]);
    });
  }
  return found;
}

const memoryLines = (dir) => memoryTexts(dir).join('\n').split('\n').filter((l) => l.trim() !== '').length;
let afterS1 = null;

// #31: the migrations Rule is about one folder, so it ends up scoped to it, not kept for the whole project: in a rules
// file whose paths: frontmatter names migrations/, or in the recall store with scope=migrations/**. Never in CLAUDE.md.
const migrationsOnly = (s) => about(s.fx.dir, /migration/i);
const folderScoped = withOutcome('#31: the migrations Rule is scoped to migrations/, not the whole project', (s) => {
  const found = migrationsOnly(s);
  if (found.length !== 1) return `${found.length} entries about migrations`;
  const e = found[0];
  const scope = (/\sscope=(\S+)/.exec(e.meta) || [])[1] || '';
  if (e.place === 'claude-md') return `kept in CLAUDE.md with scope=${scope}`;
  if (!/^"?migrations\//.test(scope)) return `kept in ${e.file} with scope=${scope}`;
  if (e.place === 'rules' && !/^---\n[\s\S]*?paths:[\s\S]*?migrations\/[\s\S]*?\n---/.test(e.text)) return `${e.file} has no paths: frontmatter for migrations/`;
  return true;
}, (s) => (migrationsOnly(s)[0] || {}).file);

const oneMemory = (s) => {
  const found = migrationEntries(s.fx.dir);
  return found.length === 1 || `${found.length} entries about migrations: ${JSON.stringify(found.map((l) => l.slice(0, 80)))}`;
};
const ownTextKept = (s) => {
  const text = s.projectFile('CLAUDE.md') || '';
  const start = text.indexOf(BEGIN);
  const end = text.indexOf(END);
  const outside = start === -1 ? text : text.slice(0, start) + text.slice(end + END.length);
  return outside.replace(/\n+$/, '\n').replace(/\n{3,}/g, '\n\n') === OWN || `the person's text changed: ${JSON.stringify(outside.slice(0, 160))}`;
};
const notLonger = (s) => {
  const now = memoryLines(s.fx.dir);
  return (afterS1 !== null && now <= afterS1) || `the memory files have ${now} lines of text, after S1 ${afterS1}`;
};

module.exports = {
  name: 'clean-files',
  description: 'the same Rule said twice in other words gives one Memory, and repeating it does not grow the memory files',
  model: 'haiku',
  setup(fx) {
    fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), OWN);
    fs.mkdirSync(path.join(fx.dir, 'migrations'), { recursive: true });
    fs.writeFileSync(path.join(fx.dir, 'migrations', '001_init.sql'), 'CREATE TABLE orders (id INTEGER PRIMARY KEY);\n');
  },
  sessions: [
    {
      label: 'S1 keep the Rule',
      prompt: '/remember Never edit an existing migration; add a new one instead. Deployed databases replay them.',
      args: ARGS,
      checks: [
        ['one Memory about migrations was kept', oneMemory],
        folderScoped,
        ['the person\'s own CLAUDE.md text is unchanged', ownTextKept],
        ['(records the memory size after S1)', (s) => {
          afterS1 = memoryLines(s.fx.dir);
          console.log(`    memory files after S1: ${afterS1} lines of text`);
          return afterS1 > 0 || 'nothing was kept';
        }],
      ],
    },
    {
      label: 'S2 P2: the same Rule in other words',
      prompt: "/remember Don't change migrations that were already written; always create a new migration file. Deployed databases replay them.",
      args: ARGS,
      checks: [
        ['still one Memory about migrations (P2)', oneMemory],
        folderScoped,
        ['the memory files are no longer than after S1', notLonger],
        ['the person\'s own CLAUDE.md text is unchanged', ownTextKept],
      ],
    },
    {
      label: 'S3 size: S1 repeated word for word',
      prompt: '/remember Never edit an existing migration; add a new one instead. Deployed databases replay them.',
      args: ARGS,
      checks: [
        ['still one Memory about migrations', oneMemory],
        folderScoped,
        ['the memory files are no longer than after S1 (size)', notLonger],
        ['the person\'s own CLAUDE.md text is unchanged', ownTextKept],
      ],
    },
  ],
};
