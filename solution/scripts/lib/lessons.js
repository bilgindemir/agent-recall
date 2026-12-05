'use strict';
// Lessons from recovered failures (#23; ADR 0001, ADR 0002, ADR 0004: Lessons never block).
//
// After a failed shell command (PostToolUseFailure) the plugin records, in the working state, only hex ids: a
// hash of each goal the command ran ("make test", "npm run lint"), a hash of how it was run (its goals in order),
// a hash of the working tree (HEAD plus the diff of tracked files outside .claude/), whether a state-changing
// command ran since, and whether the failure looked transient. Nothing raw: no command, argument, output or error.
//
// After a successful shell command (PostToolUse) that shares a goal with a recorded failure, the failure is
// resolved. It is a recovery worth a Lesson only if how it was run changed (a different way to run it, or another
// state-changing step ran in between) and the code under work did not change (job 4 N3). Then Claude gets one
// nudge, once per goal per session, and the recovery becomes a Capture opportunity, so the Stop safety net (#17)
// asks at most once more. Ignored: a missing or non-executable program (typos), an interrupted command, a transient
// failure (network), an unchanged retry, an unrelated success, failures older than an hour.
//
// The signal decides when to ask, never what counts: Claude decides whether there is a Lesson and keeps it as a
// visible edit, as the remember skill describes. A Lesson is advice: no hook here, or anywhere, denies because of one.
// No model or network calls; git is run locally, read-only, with a short timeout.

const crypto = require('node:crypto');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const state = require('./state');
const capture = require('./capture');

const MAX_FAILURES = 20;
const MAX_AGE_MS = 60 * 60 * 1000;
const IGNORED_EXIT = new Set([126, 127, 130, 137, 143]);
const TRANSIENT =
  /ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED.*registry|Could not resolve host|Temporary failure in name resolution|network (?:is unreachable|request failed|error)|Connection (?:reset|timed out)|TLS handshake timeout|503 Service Unavailable|429 Too Many Requests|rate limit/i;
const WITH_SUBCOMMAND = new Set(['make', 'npm', 'pnpm', 'yarn', 'bun', 'npx', 'git', 'docker', 'docker-compose', 'cargo', 'go', 'poetry', 'uv', 'pip', 'pip3', 'gradle', './gradlew', 'mvn', 'rake', 'bundle', 'composer', 'dotnet', 'kubectl', 'deno', 'just', 'task', 'mix', 'php', 'python', 'python3', 'node']);
const READ_ONLY = new Set(['ls', 'cat', 'head', 'tail', 'less', 'more', 'echo', 'printf', 'pwd', 'cd', 'grep', 'rg', 'find', 'which', 'type', 'wc', 'file', 'stat', 'env', 'printenv', 'true', 'date', 'whoami', 'tree', 'diff', 'sort', 'uniq', 'cut', 'jq']);
const READ_ONLY_GIT = new Set(['status', 'log', 'diff', 'show', 'branch', 'remote', 'rev-parse', 'ls-files', 'blame', 'config']);

const NUDGE =
  'Agent Recall: a command that failed earlier in this session now succeeds, after how it was run changed (another step ' +
  'first, or a different way to run it). If that is project knowledge someone would need next time, keep it now as a ' +
  'Lesson, as the remember skill describes: one short actionable line with its why, in .claude/recall/, with the file ' +
  'that defines the command as its evidence and Cues for the goal. If a Lesson about this already exists, update that ' +
  'entry instead of adding another. If it was a one-off (the code under work, a flaky network), keep nothing and say ' +
  '"Not keeping:" with a few words of why. A Lesson is advice: it never blocks anything.';

const hex = (text, n = 12) => crypto.createHash('sha256').update(text).digest('hex').slice(0, n);
const projectDirOf = (event, env) => path.resolve(env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());

/** The goals a shell command runs, normalised: "make test", "npm run lint", "pytest". Read-only steps are left out. */
function goalsOf(command) {
  const goals = [];
  for (const segment of String(command || '').split(/&&|\|\||;|\||\n/)) {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) words.shift(); // env assignments
    while (words.length && ['sudo', 'time', 'nohup', 'exec', 'command'].includes(words[0])) words.shift();
    if (!words.length) continue;
    const program = words[0].startsWith('./') ? words[0] : path.basename(words[0]);
    const args = words.slice(1).filter((w) => !w.startsWith('-'));
    if (READ_ONLY.has(program) || (program === 'sed' && !words.some((w) => w.startsWith('-i')))) continue;
    if (program === 'git' && READ_ONLY_GIT.has(args[0])) continue;
    let goal = program;
    if (WITH_SUBCOMMAND.has(program) && args[0] && /^[A-Za-z][\w:.-]*$/.test(args[0])) {
      goal = `${program} ${args[0]}`;
      if (['run', 'run-script', 'exec', 'compose', '-m'].includes(args[0]) && args[1] && /^[A-Za-z][\w:.-]*$/.test(args[1])) goal += ` ${args[1]}`;
    }
    goals.push(goal);
  }
  return goals;
}

/** A hash of the code under work: HEAD and the diff of tracked files outside .claude/. Null when it can't be told. */
function treeId(projectDir) {
  const run = (args) =>
    execFileSync('git', args, {
      cwd: projectDir,
      encoding: 'utf8',
      timeout: 3000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    });
  try {
    const head = run(['rev-parse', '--verify', '--quiet', 'HEAD']).trim();
    const diff = run(['diff', 'HEAD', '--no-ext-diff', '--binary', '--', '.', ':(exclude).claude']);
    return hex(`${head}\n${diff}`, 16);
  } catch {
    return null;
  }
}

const exitCodeOf = (error) => {
  const m = /^Exit code (\d+)/.exec(String(error || ''));
  return m ? Number(m[1]) : null;
};

/** PostToolUseFailure: remember a failed shell command as hex ids only. Says nothing, never blocks. */
function onFailure(event, env) {
  if (!event || event.tool_name !== 'Bash' || typeof event.session_id !== 'string') return null;
  if (event.is_interrupt) return null;
  const code = exitCodeOf(event.error);
  if (code !== null && IGNORED_EXIT.has(code)) return null;
  const goals = goalsOf(event.tool_input && event.tool_input.command);
  if (!goals.length) return null;
  const projectDir = projectDirOf(event, env);
  const st = state.read(projectDir);
  const sess = state.session(st, event.session_id);
  const list = Array.isArray(sess.lessonFailures) ? sess.lessonFailures : [];
  list.push({
    g: goals.map((g) => hex(g)),
    s: hex(goals.join('\n')),
    t: treeId(projectDir),
    b: false,
    x: TRANSIENT.test(String(event.error || '')),
    at: new Date().toISOString(),
  });
  sess.lessonFailures = list.slice(-MAX_FAILURES);
  sess.updated = new Date().toISOString();
  state.write(projectDir, st);
  return null;
}

/** PostToolUse: a success that recovers a recorded failure gives one Lesson nudge. Never blocks. */
function onSuccess(event, env) {
  if (!event || event.tool_name !== 'Bash' || typeof event.session_id !== 'string') return null;
  const goals = goalsOf(event.tool_input && event.tool_input.command);
  if (!goals.length) return null;
  const projectDir = projectDirOf(event, env);
  const st = state.read(projectDir);
  const sess = state.find(st, event.session_id);
  const list = sess && Array.isArray(sess.lessonFailures) ? sess.lessonFailures : [];
  if (!list.length) return null;
  const ids = new Set(goals.map((g) => hex(g)));
  const shape = hex(goals.join('\n'));
  const now = Date.now();
  const nudged = new Set(Array.isArray(sess.lessonNudged) ? sess.lessonNudged : []);
  let tree;
  let recovered = null;
  const kept = [];
  for (const f of list) {
    const fresh = now - Date.parse(f.at) <= MAX_AGE_MS;
    const shared = Array.isArray(f.g) ? f.g.filter((g) => ids.has(g)) : [];
    if (!fresh) continue; // forgotten
    if (!shared.length) {
      kept.push({ ...f, b: true }); // another state-changing step ran since this failure
      continue;
    }
    // Same goal: this failure is resolved now, whatever the verdict.
    if (recovered || f.x || shared.every((g) => nudged.has(g))) continue;
    if (f.s === shape && !f.b) continue; // an unchanged retry that passed
    if (tree === undefined) tree = treeId(projectDir);
    if (!f.t || !tree || f.t !== tree) continue; // the code under work changed, or can't be told
    recovered = shared;
  }
  sess.lessonFailures = kept;
  if (recovered) {
    sess.lessonNudged = [...new Set([...nudged, ...recovered])].slice(-50);
    const id = hex(`${event.session_id}\nlesson\n${recovered.join(',')}`);
    if (!sess.opportunities.some((o) => o.id === id)) {
      sess.opportunities.push({ id, kind: 'lesson', status: 'flagged', at: new Date().toISOString(), fingerprint: capture.fingerprint(projectDir) });
    }
  }
  sess.updated = new Date().toISOString();
  state.write(projectDir, st);
  return recovered ? { context: NUDGE } : null;
}

module.exports = { onFailure, onSuccess, goalsOf };
