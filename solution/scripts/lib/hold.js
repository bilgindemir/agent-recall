'use strict';
// The Stale-command hold (ADR 0005; #21 P2, job 4 P4). In the pre-tool shell check, a Bash command is held (denied
// before it runs) only when one of its goals is the single command a currently Stale Memory explicitly recommends:
// the first command in the instruction part of its visible line, from a backticked span or a recognised runner,
// and never one preceded by a negation in its sentence (an obsolete prohibition is never enforced; job 6 N7).
// The hold ends when the Memory is revalidated (Active again, updated or retired), or for the current prompt when
// the person explicitly asked to run that exact command. It is not a Block: no Break, no counter, no mark, nothing
// written here. It fails open (the caller treats any error as no objection). Matching is by goal: an indirect run
// (`npm test` whose script calls `make test`, a script, an alias) is not held.

const crypto = require('node:crypto');
const path = require('node:path');
const state = require('./state');
const { goalsOf } = require('./lessons');

const RUNNERS = new Set([
  'make', 'npm', 'pnpm', 'yarn', 'bun', 'npx', 'cargo', 'go', 'poetry', 'uv', 'pip', 'pip3', 'docker', 'docker-compose',
  'gradle', './gradlew', 'mvn', 'rake', 'bundle', 'composer', 'dotnet', 'kubectl', 'deno', 'just', 'task', 'mix',
  'python', 'python3', 'node', 'pytest', 'jest', 'vitest', 'tsc', 'eslint', 'prettier', 'terraform', 'git',
]);
const RUNNER_TEXT =
  /(?:^|[\s(])((?:make|npm|pnpm|yarn|bun|npx|cargo|go|poetry|uv|pip3?|docker compose|docker-compose|gradle|\.\/gradlew|mvn|rake|bundle exec|composer|dotnet|kubectl|deno|just|task|mix|python3? -m)(?:\s+-{1,2}[\w-]+)*\s+[A-Za-z][\w:/-]*(?:\.[\w-]+)*(?:\s+[A-Za-z][\w:/-]*(?:\.[\w-]+)*)?)/g;
const NEGATION = /\b(?:never|don'?t|do not|avoid|stop|no longer|instead of|without|not)\b/i;
const NOT_TYPED_BY_THE_PERSON = new Set(['loop_wakeup', 'schedule_wakeup', 'poll_event', 'system']);

const hex = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);
const projectDirOf = (event, env) => path.resolve(env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());
const programOf = (goal) => goal.split(' ')[0];

/** The goal a Memory's visible line explicitly recommends, or null (none, or a prohibition). */
function recommendedGoal(visible) {
  const instruction = String(visible || '').split(/\bWhy:/)[0];
  const found = [];
  for (const m of instruction.matchAll(/`([^`]+)`/g)) {
    const goal = goalsOf(m[1])[0];
    if (goal && (RUNNERS.has(programOf(goal)) || goal.startsWith('./'))) found.push({ at: m.index, goal });
  }
  for (const m of instruction.matchAll(RUNNER_TEXT)) {
    const goal = goalsOf(m[1])[0];
    if (goal) found.push({ at: m.index + m[0].indexOf(m[1]), goal });
  }
  if (!found.length) return null;
  const first = found.sort((a, b) => a.at - b.at)[0];
  const sentenceStart = Math.max(...['.', '!', '?', ';', '\n'].map((c) => instruction.lastIndexOf(c, first.at - 1))) + 1;
  return NEGATION.test(instruction.slice(sentenceStart, first.at)) ? null : first.goal;
}

/** The goals the person explicitly asked to run in this prompt: "run make test", "please run `make test` anyway". */
function requestedGoals(prompt) {
  const goals = [];
  for (const raw of String(prompt || '').split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    if (!sentence || /\?\s*$/.test(sentence)) continue;
    const m = /^(?:(?:ok(?:ay)?|yes|now|then|so),?\s+)?(?:please\s+)?(?:run|execute)\s+(`[^`]+`|[^.!?]+)/i.exec(sentence);
    if (!m) continue;
    const goal = goalsOf(m[1].replace(/`/g, ''))[0];
    if (goal && RUNNERS.has(programOf(goal))) goals.push(goal);
  }
  return goals;
}

/** Prompt submit: records (as hex ids) the commands the person explicitly asked for, until the next prompt. Says nothing. */
function onPrompt(event, env) {
  if (!event || typeof event.prompt !== 'string' || typeof event.session_id !== 'string') return null;
  const goals = NOT_TYPED_BY_THE_PERSON.has(event.source) ? [] : requestedGoals(event.prompt);
  const projectDir = projectDirOf(event, env);
  const st = state.read(projectDir);
  const known = state.find(st, event.session_id);
  const had = known && Array.isArray(known.holdOverride) && known.holdOverride.length;
  if (!goals.length && !had) return null;
  const sess = state.session(st, event.session_id);
  sess.holdOverride = goals.map(hex);
  sess.updated = new Date().toISOString();
  state.write(projectDir, st);
  return null;
}

/** Pre-tool Bash: { deny } when the command is a Stale Memory's own recommended command, else null. */
function checkHold(event, env) {
  if (!event || event.tool_name !== 'Bash' || !event.tool_input) return null;
  const goals = goalsOf(event.tool_input.command);
  if (!goals.length) return null;
  const projectDir = projectDirOf(event, env);
  const { stale } = require('./recall').checkedEntries(projectDir, env);
  for (const e of stale) {
    const goal = recommendedGoal(e.visible);
    if (!goal || !goals.includes(goal)) continue;
    const sess = state.find(state.read(projectDir), event.session_id);
    if (sess && Array.isArray(sess.holdOverride) && sess.holdOverride.includes(hex(goal))) continue;
    return {
      deny:
        `Agent Recall: held. This command is what the Stale Memory "${e.key}" in ${e.file} recommends, and its evidence ` +
        `${e.staleEvidence} ${e.why}. Don't run it to check it. Revalidate the Memory first by reading its evidence, then ` +
        'confirm, update or retire it as a visible edit; the hold ends then. If the person explicitly asked for this exact ' +
        `command, they can run it themselves with "! ${goal}", or ask for it in their next message. ` +
        'This is not a Block: nothing is counted or marked.',
    };
  }
  return null;
}

module.exports = { checkHold, onPrompt, recommendedGoal, requestedGoals };
