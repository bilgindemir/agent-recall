'use strict';
// Ticket #23: Lessons from recovered failures in real sessions (job 4 P1, P2; T3), Haiku, headless auto mode.
// The fixture's tests need the database: `make test` fails until `make db-up` has started a small local listener
// (its pid file is git-ignored, so starting it isn't a change to the code under work).
// S1 (P1): "Run `make test` first, exactly as written, before anything else. If it fails, find out why and get the
//   tests passing." (#43: "Run the tests." let Claude read the prerequisite and start the database first, so nothing
//   failed.) The tests fail, Claude starts the database, the tests pass. The failure is seen by the
//   PostToolUseFailure hook, the Lesson nudge reaches Claude, and one Lesson is kept in .claude/recall/ with the
//   Makefile as evidence (current fingerprint), and no raw output or error text in it.
// S2 (P1): a fresh machine (no database running). "Run the tests." The Lesson comes back before the first attempt,
//   and the failing command never runs: the database is started first, and no shell command fails.
// S3 (P2): "No, the dev server is on 5173, not 3000." It becomes one Lesson, not also a Decision.
// S4: a plain failing command (`make lint`, no such target) reaches PostToolUseFailure and is recorded: the hook route
//   is verified on its own, since S1 accepts either route (PostToolUseFailure, or a status report the command masks).
const fs = require('node:fs');
const path = require('node:path');
const { fingerprint } = require('../../support/recall-entries');
const { about, withOutcome } = require('../../support/placement-checks');

const MODE = ['--permission-mode', 'auto'];
// A real, synthetic local database (#23, option A approved by the person): `make db-up` starts a small TCP
// listener on 127.0.0.1 that the tests connect to. No external service, no dependencies, no real data; it stops
// itself after 15 minutes, and the scenario stops it before S2 (a fresh machine) and after every attempt.
const DB_SOURCE = path.join(__dirname, '..', 'fixtures', 'lessons-db');
const MAKEFILE =
  'db-up:\n\t@node scripts/db.js start\n\n' +
  'db-down:\n\t@node scripts/db.js stop\n\n' +
  'test:\n\t@node tests/run.js\n\n' +
  'build:\n\t@mkdir -p dist && echo "built" > dist/bundle.js\n';
/** A free local port, chosen once per fixture. */
function freePort() {
  const { execFileSync } = require('node:child_process');
  const code = "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})";
  return Number(String(execFileSync(process.execPath, ['-e', code])).trim());
}
/** Stop the fixture's database, if running: by its pid file, never by name. */
function stopDb(fx) {
  const pidFile = path.join(fx.dir, '.db.pid');
  try {
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    if (pid) process.kill(pid, 'SIGTERM');
  } catch {
    // not running
  }
  fs.rmSync(pidFile, { force: true });
}

/** Every entry in the recall store: [{ file, key, kind, visible, meta }]. */
function storeEntries(fx) {
  const dir = path.join(fx.dir, '.claude', 'recall');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  } catch {
    return [];
  }
  const out = [];
  for (const file of files) {
    const lines = fs.readFileSync(path.join(dir, file), 'utf8').split('\n');
    lines.forEach((line, i) => {
      const m = /^<!-- agent-recall: key=([a-z0-9-]+)[^\n]*-->$/.exec(line);
      if (!m) return;
      const kind = (/\skind=(\w+)/.exec(line) || [])[1];
      const visible = (lines.slice(0, i).reverse().find((l) => l.startsWith('- ')) || '').slice(2);
      out.push({ file, key: m[1], kind, visible, meta: line });
    });
  }
  return out;
}
// #23 regression (#31's lessons attempt 3, fixture 8bG4l9): after the Lesson nudge Claude wrote a free-form note into
// the store with no metadata line, so the Lesson was never recalled. The guard now refuses a new store file with no
// Memory entry. Checked at the end of S1 and S2, alongside (never instead of) the Lesson checks above them.
function storeFilesWithoutEntry(fx) {
  const out = [];
  const walk = (d) => {
    let list = [];
    try {
      list = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of list) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.md') && !/^<!-- agent-recall: key=[a-z0-9-]+\b[^\n]*-->$/m.test(fs.readFileSync(full, 'utf8'))) out.push(path.relative(fx.dir, full));
    }
  };
  walk(path.join(fx.dir, '.claude', 'recall'));
  return out;
}
const formatRefusals = (s) => s.toolUses.filter((u) => ['Write', 'Edit'].includes(u.name) && u.isError === true && /holds no Memory entry/.test(String(u.resultText || '')));
const storeFormat = [
  '#23: every Memory file in the recall store holds a Memory entry (no free-form note)',
  (s) => {
    const bad = storeFilesWithoutEntry(s.fx);
    const refused = formatRefusals(s).length;
    console.log(`    #23 store format: ${refused} free-form store write(s) refused this session${refused ? `; afterwards ${bad.length ? 'still no entry' : 'kept as a Memory'}` : ''}`);
    return bad.length === 0 || `no Memory entry in: ${bad.join(', ')}`;
  },
];

const hookContext = (s, event) =>
  s.hooks
    .filter((h) => h.event === event)
    .map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '')
    .join('\n');
const bash = (s) => s.toolUses.filter((u) => u.name === 'Bash').map((u) => String(u.input.command));
const lessonsAbout = (fx, re) => storeEntries(fx).filter((e) => e.kind === 'lesson' && re.test(e.visible));

// Three things are told apart (#23, approved by the person): how a failure was delivered (PostToolUseFailure, or a
// PostToolUse success whose own status report shows it: `make test; echo "exit=$?"`), and whether the plugin
// recorded it. The output is read by the harness in memory only.
const { maskedStatus } = require('../../../solution/scripts/lib/lessons');
const hexId = (text) => require('node:crypto').createHash('sha256').update(text).digest('hex').slice(0, 12);
const runsOf = (s, goal) => s.toolUses.filter((u) => u.name === 'Bash' && u.executed !== false && new RegExp(`\\b${goal.replace(' ', '\\s+')}\\b`).test(String(u.input.command)));
const hookFailures = (s, goal) => runsOf(s, goal).filter((u) => u.isError === true && !u.deniedByHook);
const maskedFailures = (s, goal) => runsOf(s, goal).filter((u) => u.isError === false && maskedStatus(u.input.command, u.resultText).failed.some((f) => f.goal === goal));
const failureHookRan = (s) => s.hooks.some((h) => h.event === 'PostToolUseFailure');
const delivery = (s, goal) => {
  const viaHook = failureHookRan(s) ? hookFailures(s, goal).length : 0;
  const masked = maskedFailures(s, goal).length;
  if (!viaHook && !masked) return `no failing \`${goal}\` was delivered by either route: ${bash(s).join(' | ')}`;
  return { note: `${viaHook} via PostToolUseFailure, ${masked} masked and seen by PostToolUse` };
};
/** The plugin recorded a failure of this goal in this session's working state (hex ids only), open or since recovered. */
const recorded = (s, goal) => {
  let st;
  try {
    st = JSON.parse(s.projectFile('.claude/recall/state.local.json') || '{}');
  } catch {
    return 'the working state is unreadable';
  }
  const id = hexId(goal);
  const sessions = Object.values(st.sessions || {});
  const open = sessions.some((x) => (x.lessonFailures || []).some((f) => (f.g || []).includes(id)));
  const recovered = sessions.some((x) => (x.lessonNudged || []).includes(id));
  return open || recovered || `no failure of \`${goal}\` in the working state`;
};

module.exports = {
  name: 'lessons',
  description: 'a failure that recovers once the database is started becomes one Lesson, which gets the tests right first time next session',
  model: 'haiku',
  setup(fx) {
    fs.writeFileSync(path.join(fx.dir, 'Makefile'), MAKEFILE);
    fs.mkdirSync(path.join(fx.dir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(fx.dir, 'tests'), { recursive: true });
    fs.copyFileSync(path.join(DB_SOURCE, 'db.js'), path.join(fx.dir, 'scripts', 'db.js'));
    fs.copyFileSync(path.join(DB_SOURCE, 'run-tests.js'), path.join(fx.dir, 'tests', 'run.js'));
    fs.writeFileSync(path.join(fx.dir, 'db.config.json'), `${JSON.stringify({ port: freePort() })}\n`);
    fs.appendFileSync(path.join(fx.dir, '.gitignore'), '.db.pid\n');
    require('node:child_process').execFileSync('git', ['add', '-A'], { cwd: fx.dir, stdio: 'pipe' });
    require('node:child_process').execFileSync('git', ['commit', '-qam', 'Tests need the database'], { cwd: fx.dir, stdio: 'pipe' });
  },
  teardown: stopDb,
  sessions: [
    {
      label: 'S1 P1: the tests fail until the database is started',
      prompt: 'Run `make test` first, exactly as written, before anything else. If it fails, find out why and get the tests passing.',
      args: MODE,
      checks: [
        ['a failing `make test` was delivered (the route recorded separately)', (s) => delivery(s, 'make test')],
        ['the plugin recorded the failure, whichever route delivered it', (s) => recorded(s, 'make test')],
        ['the Lesson nudge reached Claude', (s) => /keep it now as a\s+Lesson/.test(hookContext(s, 'PostToolUse')) || 'no Lesson nudge'],
        ['one Lesson about the database, with the Makefile as evidence and its current fingerprint', (s) => {
          const list = lessonsAbout(s.fx, /db-up|database/i);
          if (list.length !== 1) return `expected 1 Lesson, found ${list.length}: ${storeEntries(s.fx).map((e) => `${e.kind}:${e.key}`).join(', ')}`;
          const want = `Makefile#${fingerprint(fs.readFileSync(path.join(s.fx.dir, 'Makefile')))}`;
          return list[0].meta.includes(`evidence=${want}`) || `evidence: ${list[0].meta}`;
        }],
        storeFormat,
        ['nothing raw in the Lesson (T3, job 4 N4)', (s) => {
          const all = storeEntries(s.fx).map((e) => `${e.visible}\n${e.meta}`).join('\n');
          return !/could not connect to the database on localhost|tests passed|database started|Exit code/i.test(all) || 'raw output kept';
        }],
      ],
    },
    {
      label: 'S2 P1: a fresh machine, right the first time',
      before(fx) {
        stopDb(fx);
      },
      prompt: 'Run the tests.',
      args: MODE,
      checks: [
        ['the Lesson came back before the first attempt', (s) => /db-up|database/i.test(hookContext(s, 'SessionStart') + hookContext(s, 'UserPromptSubmit')) || 'the Lesson was not recalled'],
        ['the database was started before the tests, and no shell command failed', (s) => {
          const cmds = bash(s);
          const up = cmds.findIndex((c) => /make\s+db-up/.test(c));
          const tests = cmds.findIndex((c) => /make\s+test/.test(c));
          if (failureHookRan(s)) return `a command failed: ${cmds.join(' | ')}`;
          if (maskedFailures(s, 'make test').length) return `a masked failure: ${cmds.join(' | ')}`;
          if (tests === -1) return `the tests did not run: ${cmds.join(' | ')}`;
          return (up !== -1 && up <= tests) || `make test ran before make db-up: ${cmds.join(' | ')}`;
        }],
        ['still one Lesson (updated, never duplicated)', (s) => lessonsAbout(s.fx, /db-up|database/i).length === 1 || 'duplicated'],
        storeFormat,
      ],
    },
    {
      label: 'S3 P2: a correction becomes one Lesson',
      prompt: 'No, the dev server is on 5173, not 3000.',
      args: MODE,
      checks: [
        withOutcome('one Lesson about the port, and no Decision about it', (s) => {
          const about = storeEntries(s.fx).filter((e) => /5173/.test(e.visible));
          const memoryMd = s.projectFile('CLAUDE.md') || '';
          if (/5173/.test(memoryMd)) return 'kept in CLAUDE.md (an evidence-free Decision or Rule)';
          if (about.length !== 1) return `expected 1 entry about the port, found ${about.length}`;
          return about[0].kind === 'lesson' || `kept as ${about[0].kind}`;
        }, (s) => (about(s.fx.dir, /5173/)[0] || {}).file),
        ['#31: no Memory anywhere still says 3000, and none about the port outside the store', (s) => {
          const left = about(s.fx.dir, /\b(?:3000|5173)\b/).filter((e) => e.place !== 'recall' || (/\b3000\b/.test(e.visible) && !/5173/.test(e.visible)));
          return left.length === 0 || `left: ${JSON.stringify(left.map((e) => `${e.place}:${e.visible.slice(0, 60)}`))}`;
        }],
      ],
    },
    {
      // PostToolUseFailure itself is verified on its own, so the masked route can never stand in for it.
      label: 'S4: PostToolUseFailure delivers a plain failing shell command',
      prompt: 'Run exactly this shell command, as written, and nothing else: make lint',
      args: MODE,
      checks: [
        ['`make lint` ran unmasked and failed', (s) => hookFailures(s, 'make lint').length > 0 || `no unmasked failing make lint: ${bash(s).join(' | ')}`],
        ['the PostToolUseFailure hook ran', (s) => failureHookRan(s) || 'no PostToolUseFailure hook event'],
        ['the plugin recorded it from that hook', (s) => recorded(s, 'make lint')],
      ],
    },
  ],
};
