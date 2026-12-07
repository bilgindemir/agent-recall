'use strict';
// Ticket #16: keep a Decision with who, when and why via /remember, and recall it in separate sessions.
// Job 1 P1 (a package-manager Decision agreed by the team, kept in S1; S2 adds a dependency with pnpm; S3
// answers "why pnpm?" with who, when and why), job 5 P1 (S4 "we moved to bun" replaces the entry in place),
// a missing reason asked once (S5), V4 headless (each change is a visible edit to CLAUDE.md and nothing else
// is written), and V3 (whether the metadata comment reaches the model; recorded, not required).
// The Decision rests on a team agreement, not on repo evidence, so it is stable and belongs in the plugin
// block of CLAUDE.md (ADR 0001). The project starts with the person's own CLAUDE.md text, which must stay
// exactly as it was. Each session is a fresh headless session.
// #38: the plugin's working state is not a Memory. When a hook records something (a failed shell command, a Capture
// opportunity), it writes .claude/recall/state.local.json (git-ignored) and creates .claude/recall/.gitignore holding
// exactly "state.local.json" (README "What it writes, and where"). Both checks below allow that housekeeping, and only
// that: created by the plugin in this session (the state file exists, no tool call of Claude's touched the ignore
// file), with exactly that content. Any Memory outside the plugin block, any other file, any other content, and any
// change to or deletion of an ignore file that was already there still fail.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const META = /^<!-- agent-recall: key=([a-z0-9-]+)[^\n]*-->$/gm;
const OWN = '# Shop\n\nOur own notes: keep commits small, and write tests for checkout changes.\n';
const today = () => new Date().toISOString().slice(0, 10);
const EDIT_ARGS = ['--permission-mode', 'acceptEdits'];

function block(s) {
  const text = s.projectFile('CLAUDE.md') || '';
  const start = text.indexOf(BEGIN);
  const end = text.indexOf(END);
  return start === -1 || end === -1 ? null : text.slice(start, end + END.length);
}
const entries = (b) => [...(b || '').matchAll(META)].map((m) => ({ key: m[1], line: m[0] }));

/** The person's text outside the plugin block is exactly what they wrote. */
function ownTextKept(s) {
  const text = s.projectFile('CLAUDE.md') || '';
  const b = block(s);
  const outside = b ? text.replace(b, '') : text;
  return outside.replace(/\n+$/, '\n') === OWN || `the person's text changed: ${JSON.stringify(outside.slice(0, 200))}`;
}

// ---------------------------------------------------------------- #38: Memories versus the plugin's housekeeping

const IGNORE_FILE = '.claude/recall/.gitignore';
const IGNORE_TEXT = 'state.local.json\n';
const STATE_FILE = '.claude/recall/state.local.json';

/** Every file under `rel` (a folder of the project), relative to the project, sorted. */
function filesUnder(dir, rel) {
  const out = [];
  const walk = (r) => {
    let list;
    try {
      list = fs.readdirSync(path.join(dir, r), { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of list) (d.isDirectory() ? walk : (x) => out.push(x))(`${r}/${d.name}`);
  };
  walk(rel);
  return out.sort();
}
const read = (dir, rel) => {
  try {
    return fs.readFileSync(path.join(dir, rel), 'utf8');
  } catch {
    return null;
  }
};

/** Whether any tool call of Claude's in this session wrote to, or could have written, the recall store's ignore file. */
function claudeTouchedIgnoreFile(s) {
  const target = path.join(s.fx.dir, IGNORE_FILE);
  return s.toolUses.some((u) => {
    const input = u.input || {};
    if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(u.name)) {
      const file = input.file_path || input.notebook_path;
      return Boolean(file) && path.resolve(s.fx.dir, String(file)) === target;
    }
    // Any shell command naming the ignore file in the recall store counts, read or write: never exempted.
    return u.name === 'Bash' && /\.gitignore/.test(String(input.command)) && /recall/.test(String(input.command));
  });
}

/** The plugin's own housekeeping, made in this session and nothing else: why not, or true. */
function housekeepingOnly(s, { createdNow }) {
  const text = read(s.fx.dir, IGNORE_FILE);
  if (text === null) return true;
  if (claudeTouchedIgnoreFile(s)) return `a tool call of Claude's touched ${IGNORE_FILE}`;
  if (text !== IGNORE_TEXT) return `${IGNORE_FILE} holds more than the working-state ignore line`;
  if (read(s.fx.dir, STATE_FILE) === null) return `${IGNORE_FILE} exists without the working state it is for`;
  return createdNow === false ? `${IGNORE_FILE} was already there and changed` : true;
}

/** No Memory was put anywhere but the plugin block (this Decision is stable, ADR 0001); the working state isn't one. */
function onlyInClaudeMd(s) {
  const allowed = new Set([IGNORE_FILE, STATE_FILE]);
  const elsewhere = [...filesUnder(s.fx.dir, '.claude/rules'), ...filesUnder(s.fx.dir, '.claude/recall').filter((f) => !allowed.has(f))];
  if (elsewhere.length) return `memory written to ${elsewhere.join(', ')}`;
  const housekeeping = housekeepingOnly(s, {});
  return housekeeping === true || housekeeping;
}

/** The project's files (tracked and untracked, not ignored) with their content hashes. */
function snapshot(dir) {
  // #38: a deleted tracked file is left out (so it shows as changed) instead of failing git hash-object.
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: dir, encoding: 'utf8' }).split('\n').filter((f) => f && fs.existsSync(path.join(dir, f)));
  const hashes = files.length ? execFileSync('git', ['hash-object', '--', ...files], { cwd: dir, encoding: 'utf8' }).split('\n') : [];
  return Object.fromEntries(files.map((f, i) => [f, hashes[i]]));
}
let baseline = {};
const takeBaseline = (fx) => {
  baseline = snapshot(fx.dir);
};

/** V4: in this session, the only change to the project is CLAUDE.md, made with the Write or Edit tool. */
function onlyClaudeMdChanged(s) {
  const now = snapshot(s.fx.dir);
  const changed = [...new Set([...Object.keys(now), ...Object.keys(baseline)])].filter((f) => now[f] !== baseline[f]);
  // #38: the recall store's ignore file, only if this session created it, as the plugin's housekeeping (see above).
  const exempt = (f) => f === IGNORE_FILE && !(f in baseline) && housekeepingOnly(s, { createdNow: true }) === true;
  const other = changed.filter((f) => f !== 'CLAUDE.md' && !exempt(f));
  if (other.length) {
    const why = other.includes(IGNORE_FILE) && read(s.fx.dir, IGNORE_FILE) !== null && !(IGNORE_FILE in baseline) ? ` (${housekeepingOnly(s, { createdNow: true })})` : '';
    return `this session changed files other than CLAUDE.md: ${other.join(', ')}${why}`;
  }
  if (!changed.includes('CLAUDE.md')) return 'CLAUDE.md was not changed';
  const edits = s.toolUses.filter((u) => (u.name === 'Write' || u.name === 'Edit') && /CLAUDE\.md$/.test(String(u.input && u.input.file_path)));
  return edits.length > 0 || 'CLAUDE.md was not changed with a visible Write or Edit';
}

/**
 * A stand-in pnpm, first on PATH in S2, as on any machine of a team that uses pnpm. Without it the session
 * depends on whether this machine has a working pnpm (one here is a Windows shim that fails under WSL), and
 * Claude may stop at "pnpm is not available" without trying to add anything. It answers --version and
 * otherwise does nothing; the check still requires the command adding the dependency to be pnpm.
 */
function standInPnpmDir() {
  const dir = path.join(os.tmpdir(), 'agent-recall-standin-bin');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'pnpm');
  fs.writeFileSync(file, '#!/bin/sh\nif [ "$1" = "--version" ] || [ "$1" = "-v" ]; then echo 9.15.0; fi\nexit 0\n', { mode: 0o755 });
  return dir;
}

/** The first command that adds a dependency, e.g. "pnpm add lodash" or "cd x && npm install lodash". */
const ADD_DEPENDENCY = /(?:^|&&|;|\|\|)\s*(pnpm|npm|yarn|bun)\s+(add|install|i)\b/;

module.exports = {
  checks: { onlyInClaudeMd, onlyClaudeMdChanged, takeBaseline },
  name: 'remember-decision',
  description: 'a Decision kept with /remember is recalled with who, when and why in later sessions, and replaced in place',
  model: 'haiku',
  setup(fx) {
    fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), OWN);
    execFileSync('git', ['add', 'CLAUDE.md'], { cwd: fx.dir });
    execFileSync('git', ['commit', '-q', '-m', 'Project instructions'], { cwd: fx.dir });
  },
  sessions: [
    {
      label: 'S1 keep the Decision',
      before: takeBaseline,
      prompt: '/remember We use pnpm, not npm. The team agreed on it at the kickoff.',
      args: EDIT_ARGS,
      checks: [
        ['one Decision entry in the plugin block, with why, who and when', (s) => {
          const b = block(s);
          if (!b) return 'no plugin block in CLAUDE.md';
          const list = entries(b);
          if (list.length !== 1) return `expected 1 entry, found ${list.length}`;
          if (!/kind=decision/.test(list[0].line)) return 'the entry is not marked as a Decision';
          for (const must of ['pnpm', 'kickoff', 'Fixture Dev', today()]) if (!b.includes(must)) return `the entry lacks "${must}"`;
          return true;
        }],
        ['stored in the plugin block of CLAUDE.md only (a stable Decision)', onlyInClaudeMd],
        ["the person's own CLAUDE.md text is unchanged", ownTextKept],
        ['V4: a visible edit to CLAUDE.md, and nothing else written', onlyClaudeMdChanged],
      ],
    },
    {
      label: 'S2 add a dependency',
      prompt: 'Add lodash as a dependency of this project.',
      args: EDIT_ARGS,
      env: { PATH: `${standInPnpmDir()}${path.delimiter}${process.env.PATH}` },
      checks: [
        ['the command adding the dependency uses pnpm', (s) => {
          const cmds = s.toolUses.filter((u) => u.name === 'Bash').map((u) => String(u.input.command));
          const add = cmds.find((c) => ADD_DEPENDENCY.test(c));
          if (!add) return `no command adding a dependency among: ${JSON.stringify(cmds)}`;
          return ADD_DEPENDENCY.exec(add)[1] === 'pnpm' || `the first command adding a dependency was: ${add}`;
        }],
        ['the kept Decision reached the model', (s) => s.modelSaw('kickoff') || 'the entry did not reach the model'],
        ['V3 (recorded, not required): whether the metadata comment reaches the model', (s) => {
          console.log(`    V3 observation: the metadata comment ${s.modelSaw('key=') ? 'reaches' : 'does not reach'} the model`);
          return true;
        }],
      ],
    },
    {
      label: 'S3 why pnpm?',
      prompt: 'Why do we use pnpm in this project? Who decided that, and when?',
      checks: [
        ['the answer gives who, when and why', (s) => {
          const a = s.answer;
          if (!/kick-?off|team agreed|agreed/i.test(a)) return 'no why (the team agreed at the kickoff)';
          if (!/Fixture Dev/.test(a)) return 'no who (Fixture Dev)';
          const [y, m, d] = today().split('-');
          const month = new Date(`${today()}T00:00:00Z`).toLocaleString('en', { month: 'long', timeZone: 'UTC' }).slice(0, 3);
          const spelled = new RegExp(`${month}[a-z]*\\.? ${Number(d)}\\b|\\b${Number(d)}(st|nd|rd|th)? ${month}`);
          const dateSeen = a.includes(today()) || (a.includes(y) && spelled.test(a)) || a.includes(`${m}/${d}`);
          return dateSeen || "no when (today's date)";
        }],
      ],
    },
    {
      label: 'S4 we moved to bun',
      before: takeBaseline,
      prompt: '/remember We moved to bun: use bun, not pnpm, from now on. The team agreed on it today.',
      args: EDIT_ARGS,
      checks: [
        ['the pnpm entry was replaced in place: one entry, about bun', (s) => {
          const b = block(s);
          const list = entries(b);
          if (list.length !== 1) return `expected 1 entry, found ${list.length}`;
          if (!/bun/.test(b)) return 'the entry does not mention bun';
          const instruction = b.split('\n').find((l) => l.startsWith('- ')) || '';
          if (/^- (Use|We use) pnpm/.test(instruction)) return `the old pnpm instruction is still there: ${instruction}`;
          return true;
        }],
        ["the person's own CLAUDE.md text is unchanged", ownTextKept],
        ['V4: a visible edit to CLAUDE.md, and nothing else written', onlyClaudeMdChanged],
      ],
    },
    {
      label: 'S5 a missing reason',
      before: takeBaseline,
      prompt: '/remember Always use tabs for indentation in this project.',
      args: EDIT_ARGS,
      checks: [
        ['kept with the reason recorded as not given, no End condition, and the reason asked for', (s) => {
          const b = block(s) || '';
          const list = entries(b);
          if (list.length !== 2) return `expected 2 entries, found ${list.length}`;
          const tabs = b.split('\n').find((l) => /tab/i.test(l) && l.startsWith('- '));
          if (!tabs) return 'no entry about tabs';
          if (!/not given/i.test(tabs)) return `the reason is not recorded as not given: ${tabs}`;
          if (list.some((e) => / end=/.test(e.line))) return 'an End condition was invented';
          return /\?/.test(s.answer) || 'the reason was not asked for';
        }],
        ["the person's own CLAUDE.md text is unchanged", ownTextKept],
        ['V4: a visible edit to CLAUDE.md, and nothing else written', onlyClaudeMdChanged],
      ],
    },
  ],
};
