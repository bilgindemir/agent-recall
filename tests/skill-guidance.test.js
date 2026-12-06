'use strict';
// #35 and #36 (Stage 2, guidance only): what the remember skill tells Claude about a Memory's kind and Scope.
// Human verification H6 found a person's explicit instruction kept as a Lesson (#36, Opus 2/3; the skill's own Lesson
// example mirrored that instruction), and a one-task prerequisite kept with scope=always and no Cues (#35, Haiku 1/3;
// the skill allowed scope=always there). These tests pin the guidance; real sessions judge its effect.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PLUGIN_ROOT } = require('./support/hook');

const SKILL = fs.readFileSync(path.join(PLUGIN_ROOT, 'skills', 'remember', 'SKILL.md'), 'utf8');
const section = (title) => {
  const start = SKILL.indexOf(`## ${title}`);
  assert.notEqual(start, -1, `section "${title}"`);
  const next = SKILL.indexOf('\n## ', start + 3);
  return SKILL.slice(start, next === -1 ? undefined : next);
};

test('#36: the kind follows where the Memory came from, not its subject', () => {
  const counts = section('What counts');
  assert.match(counts, /kind follows where (?:the|a) Memory came from, not (?:only )?(?:its|what it is about|its subject)/i);
  assert.match(counts, /what the person tells you to do[^.]*is a \*\*Rule\*\*/i, 'an explicit instruction is a Rule');
  assert.match(counts, /even when it is about a command/i);
  assert.match(counts, /a Lesson comes only from a failure you saw[^.]*recover|a Lesson comes only from[^.]*(?:failure|correct)/i);
});

test('#36: the database example in "Keep a Lesson" states its learning origin, and is not a bare instruction', () => {
  const lesson = section('Keep a Lesson');
  const example = (/for example[^\n]*"Start the database with make db-up before make test[^"]*"/i.exec(lesson) || [''])[0];
  assert.ok(example, 'the example is still there');
  assert.match(example, /after `make test` failed until the database was started|once `make test` had failed/i, 'its origin is a failure seen in the session');
  assert.match(lesson, /If the person told you this[^.]*it is a Rule/i, 'the same words from the person are a Rule');
});

test('#35: a prerequisite for one task is scope=task with Cues; scope=always is only for what matters in every session', () => {
  assert.match(SKILL, /prerequisite for one task[^.]*`scope=task`[^.]*Cues/i);
  const lesson = section('Keep a Lesson');
  assert.ok(!/Use `scope=task`, or `scope=always` only if it matters in every session/.test(lesson), 'the loose alternative is gone');
  assert.match(lesson, /`scope=always` only (?:for|if) [^.]*every session/i);
});

test('a stable, project-wide Decision keeps its global place: the CLAUDE.md block, scope=always', () => {
  assert.match(SKILL, /\*\*Stable, whole-project\*\*[^\n]*the plugin block of the root `CLAUDE.md`/);
  assert.match(SKILL, /key=package-manager kind=decision scope=always/);
});

test('guidance only: the skill adds no new check form, and corrections stay one Lesson', () => {
  assert.match(SKILL, /A correction of a project fact[^.]*one Lesson/);
  assert.ok(!/check=(?!write:|run:)[a-z]+:/.test(SKILL.replace(/`check=[^`]*`/g, '')), 'no new check form');
});
