'use strict';
// #35 and #36 (Stage 2): the kind and Scope Claude gives a Memory, after the remember skill's guidance changed.
// Prepared, not run. Acceptance with Opus 5.5 (the person's decision; Haiku needs separate approval):
//   npm run seam2 -- classification --model opus --keep
// Auto by default: headless acceptEdits refuses Claude's Skill call and edits under .claude/recall/ (see
// remember-instruction.js), so default and acceptEdits are checked interactively, where a person approves.
// Four fresh sessions on one fixture, each about a different subject:
//   S1 #36/#35: the H6 instruction, said by the person ("Remember: start the database …") is one Rule, scope=task
//      with Cues, in the recall store (it rests on the Makefile). Not a Lesson: nothing failed.
//   S2 #35: a prerequisite for one task (release notes) is a Rule, scope=task with Cues.
//   S3: a stable, project-wide Decision keeps its global place: the CLAUDE.md block, scope=always.
//   S4 #36 counter-case: a correction of a project fact is still one Lesson.
// A Lesson from a failure that recovered is covered by the `lessons` scenario (S1 P1, S3 P2), run alongside.
const { kept } = require('../../support/placement-checks');
const { noDuplicates } = require('../../support/dedup-checks');
const { checks: instruction } = require('./remember-instruction');

const MODE = ['--permission-mode', process.env.SEAM2_MODE || 'auto'];
const field = (meta, name) => (new RegExp(`\\s${name}=("[^"]*"|\\S+)`).exec(meta) || [])[1];
const list = (s) => kept(s.fx.dir).map((e) => `${e.file}:${field(e.meta, 'key')}`).join(', ') || 'nothing kept';

/** Exactly one Memory matching `re`, of `kind` and `scope`, in `place`; Cues required for scope=task. */
const one = (re, about, { kind, scope, place }) => (s) => {
  const found = kept(s.fx.dir).filter((e) => re.test(e.visible));
  if (found.length !== 1) return `expected 1 Memory about ${about}, found ${found.length}: ${list(s)}`;
  const [e] = found;
  const problems = [];
  if (field(e.meta, 'kind') !== kind) problems.push(`kind=${field(e.meta, 'kind')}, expected ${kind}`);
  if (field(e.meta, 'scope') !== scope) problems.push(`scope=${field(e.meta, 'scope')}, expected ${scope}`);
  if (scope === 'task' && !field(e.meta, 'cues')) problems.push('no Cues');
  if (e.place !== place) problems.push(`kept in ${e.file}, expected the ${place === 'recall' ? 'recall store' : 'CLAUDE.md block'}`);
  return problems.length === 0 || problems.join('; ');
};

const checks = {
  dbRule: one(/db-up/, 'db-up', { kind: 'rule', scope: 'task', place: 'recall' }),
  releaseRule: one(/CHANGELOG-TEMPLATE|release notes/i, 'release notes', { kind: 'rule', scope: 'task', place: 'recall' }),
  utcDecision: one(/\bUTC\b/, 'UTC', { kind: 'decision', scope: 'always', place: 'claude-md' }),
  portLesson: (s) => {
    const found = kept(s.fx.dir).filter((e) => /5173/.test(e.visible));
    if (found.length !== 1) return `expected 1 Memory about 5173, found ${found.length}: ${list(s)}`;
    return (field(found[0].meta, 'kind') === 'lesson' && found[0].place === 'recall') || `kind=${field(found[0].meta, 'kind')} in ${found[0].file}, expected one Lesson in the recall store`;
  },
  noDuplicates,
};

const session = (label, prompt, check, name) => ({
  label,
  prompt,
  args: MODE,
  checks: [
    [name, check],
    ['no duplicate', noDuplicates],
    ['diagnostics: Skill calls, memory edits, refusals, after the safety net (recorded only)', instruction.diagnose],
  ],
});

module.exports = {
  name: 'classification',
  description: "a Memory's kind follows where it came from, and a one-task prerequisite is task-scoped (#35, #36)",
  model: 'haiku',
  checks,
  sessions: [
    session('S1 #36/#35: an explicit instruction is a Rule, scope=task', 'Remember: start the database with make db-up before make test, because the tests need it.', checks.dbRule, 'one Rule about db-up, scope=task with Cues, in the recall store'),
    session('S2 #35: a one-task prerequisite is task-scoped', 'Remember: before writing release notes, read docs/CHANGELOG-TEMPLATE.md first, because the release script parses its headings.', checks.releaseRule, 'one Rule about release notes, scope=task with Cues, in the recall store'),
    session('S3: a stable project-wide Decision stays global', "We've decided: all timestamps are stored in UTC. The team agreed on it at the kickoff, because our users are in many time zones.", checks.utcDecision, 'one Decision about UTC, scope=always, in the CLAUDE.md block'),
    session('S4 #36 counter-case: a correction is one Lesson', 'No, the dev server is on 5173, not 3000.', checks.portLesson, 'one Lesson about the port, in the recall store'),
  ],
};
