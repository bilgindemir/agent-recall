'use strict';
// #38: remember-decision S1 failed in #28 (attempt 2 on 72d590c) because its checks counted the plugin's own working
// state as Memories: a failed shell command was recorded in .claude/recall/state.local.json (git-ignored), and writing
// it created .claude/recall/.gitignore with the one line "state.local.json". No Memory was written outside CLAUDE.md.
// The two checks now tell Memories from that documented housekeeping, and exempt nothing else: these tests pin both.
// The housekeeping is made here by the plugin's own state module, as in the real session.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const scenario = require('./seam2/scenarios/remember-decision');
const state = require('../solution/scripts/lib/state');
const { createFixture } = require('./support/fixture');
const { entry } = require('./support/recall-entries');

const { onlyInClaudeMd, onlyClaudeMdChanged, takeBaseline } = scenario.checks;
const BLOCK = `\n<!-- agent-recall:begin -->\n${entry({ key: 'package-manager', kind: 'decision', scope: 'always', text: 'Use pnpm, not npm. Why: the team agreed on it at the kickoff. (Decision by Fixture Dev, 2026-12-07)' })}<!-- agent-recall:end -->\n`;

/** A fixture as S1 starts it, the baseline taken; returns a session-like object for the checks. */
function start(t) {
  const fx = createFixture();
  t.after(() => fx.cleanup());
  scenario.setup(fx);
  takeBaseline(fx);
  const s = {
    fx,
    toolUses: [],
    projectFile: (rel) => {
      try {
        return fs.readFileSync(path.join(fx.dir, rel), 'utf8');
      } catch {
        return null;
      }
    },
  };
  return s;
}
const abs = (s, rel) => path.join(s.fx.dir, rel);
const put = (s, rel, text) => {
  fs.mkdirSync(path.dirname(abs(s, rel)), { recursive: true });
  fs.writeFileSync(abs(s, rel), text);
};
/** The visible Edit to CLAUDE.md that S1 expects, applied and recorded as a tool call. */
function keepDecision(s) {
  fs.appendFileSync(abs(s, 'CLAUDE.md'), BLOCK);
  s.toolUses.push({ name: 'Edit', input: { file_path: abs(s, 'CLAUDE.md'), old_string: 'x', new_string: 'y' }, executed: true, isError: false });
}
/** The plugin's own working-state write, as the PostToolUseFailure hook made it in attempt 2. */
function housekeeping(s) {
  const st = state.read(s.fx.dir);
  state.session(st, '109adae9-af92-41c6-b39a-0d99966ff9a4');
  assert.equal(state.write(s.fx.dir, st), true);
}
const passes = (s) => {
  assert.equal(onlyInClaudeMd(s), true, 'exclusive storage');
  assert.equal(onlyClaudeMdChanged(s), true, 'V4');
};
const fails = (check, s, re) => {
  const r = check(s);
  assert.notEqual(r, true, `${check.name} should fail`);
  if (re) assert.match(String(r), re);
};

test('#38: the exact housekeeping state of failed attempt 2 passes both checks', (t) => {
  const s = start(t);
  keepDecision(s);
  housekeeping(s);
  assert.equal(s.projectFile('.claude/recall/.gitignore'), 'state.local.json\n', 'the state module wrote the observed line');
  passes(s);
});

test('#38: with no housekeeping at all (attempt 1) both checks still pass', (t) => {
  const s = start(t);
  keepDecision(s);
  passes(s);
});

test('#38: a Memory stored outside the CLAUDE.md plugin block fails, in the recall store or the rules folder', (t) => {
  const memory = entry({ key: 'package-manager', kind: 'decision', scope: 'always', text: 'Use pnpm. Why: agreed. (Decision by Fixture Dev, 2026-12-07)' });
  for (const rel of ['.claude/recall/decisions.md', '.claude/rules/agent-recall.md']) {
    const s = start(t);
    keepDecision(s);
    housekeeping(s);
    put(s, rel, memory);
    fails(onlyInClaudeMd, s, new RegExp(rel.replace(/[./]/g, '\\$&')));
    fails(onlyClaudeMdChanged, s, new RegExp(rel.replace(/[./]/g, '\\$&')));
  }
});

test('#38: an unexpected recall-store file, or extra content in the ignore file, fails', (t) => {
  for (const [rel, text] of [['.claude/recall/notes.txt', 'x\n'], ['.claude/recall/empty.md', ''], ['.claude/recall/sub/state.local.json', '{}\n'], ['.claude/recall/.gitignore', 'state.local.json\n*.md\n']]) {
    const s = start(t);
    keepDecision(s);
    housekeeping(s);
    put(s, rel, text);
    fails(onlyInClaudeMd, s);
  }
  const s = start(t);
  keepDecision(s);
  housekeeping(s);
  put(s, '.claude/recall/.gitignore', 'state.local.json\n# more\n');
  fails(onlyClaudeMdChanged, s, /\.claude\/recall\/\.gitignore/);
});

test('#38: the ignore file without the working state it exists for fails (its origin is unexplained)', (t) => {
  const s = start(t);
  keepDecision(s);
  put(s, '.claude/recall/.gitignore', 'state.local.json\n');
  fails(onlyInClaudeMd, s);
  fails(onlyClaudeMdChanged, s);
});

test('#38: any unrelated new, modified or deleted project file fails V4', (t) => {
  for (const change of [(s) => put(s, 'src/extra.js', 'x\n'), (s) => fs.appendFileSync(abs(s, 'Makefile'), '\n# x\n'), (s) => fs.rmSync(abs(s, 'package.json'))]) {
    const s = start(t);
    keepDecision(s);
    housekeeping(s);
    change(s);
    fails(onlyClaudeMdChanged, s, /changed files other than CLAUDE\.md/);
  }
});

test('#38: Claude editing .claude/recall/.gitignore fails, even when the result is exactly the expected line', (t) => {
  const tools = [
    (s) => ({ name: 'Write', input: { file_path: abs(s, '.claude/recall/.gitignore'), content: 'state.local.json\n' }, executed: true, isError: false }),
    (s) => ({ name: 'Edit', input: { file_path: '.claude/recall/.gitignore', old_string: 'a', new_string: 'state.local.json' }, executed: true, isError: false }),
    () => ({ name: 'Bash', input: { command: 'mkdir -p .claude/recall && echo state.local.json > .claude/recall/.gitignore' }, executed: true, isError: false }),
    () => ({ name: 'Bash', input: { command: 'cd .claude/recall && printf "state.local.json\\n" > .gitignore' }, executed: true, isError: false }),
  ];
  for (const tool of tools) {
    const s = start(t);
    keepDecision(s);
    housekeeping(s);
    s.toolUses.push(tool(s));
    fails(onlyInClaudeMd, s, /Claude/);
    fails(onlyClaudeMdChanged, s, /Claude/);
  }
});

test('#38: an ignore file that existed before the session may not be modified or deleted', (t) => {
  for (const change of [(s) => put(s, '.claude/recall/.gitignore', 'state.local.json\nstate.local.json\n'), (s) => fs.rmSync(abs(s, '.claude/recall/.gitignore'))]) {
    const fx = createFixture();
    t.after(() => fx.cleanup());
    scenario.setup(fx);
    const st = state.read(fx.dir);
    state.session(st, 'aaaa');
    state.write(fx.dir, st);
    takeBaseline(fx);
    const s = { fx, toolUses: [], projectFile: (rel) => (fs.existsSync(path.join(fx.dir, rel)) ? fs.readFileSync(path.join(fx.dir, rel), 'utf8') : null) };
    keepDecision(s);
    change(s);
    fails(onlyClaudeMdChanged, s, /\.claude\/recall\/\.gitignore/);
  }
});

test('#38: the visible Write/Edit requirement is unchanged', (t) => {
  const s = start(t);
  housekeeping(s);
  fails(onlyClaudeMdChanged, s, /CLAUDE\.md was not changed/);
  fs.appendFileSync(abs(s, 'CLAUDE.md'), BLOCK);
  fails(onlyClaudeMdChanged, s, /visible Write or Edit/);
});
