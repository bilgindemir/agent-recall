'use strict';
// Lessons from recovered failures (#23; ADR 0001, ADR 0002, ADR 0004: Lessons never block).
//
// After a failed shell command (PostToolUseFailure) the plugin records, in the working state, only hex ids: a
// hash of each goal the command ran ("make test", "npm run lint"), a hash of how it was run (its goals in order),
// a hash of the working tree (HEAD plus the diff of tracked files outside .claude/), whether a state-changing
// command ran since, and whether the failure looked transient. Nothing raw: no command, argument, output or error.
//
// A command that exits 0 but reports an earlier failure itself (`make test; echo "exit=$?"`, seen in real sessions) is
// read from its own status report only (maskedStatus); ordinary output is never evidence, and anything unclear counts
// as neither failure nor success.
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

/**
 * A failure the shell command masked by reporting it itself: `make test; echo "exit=$?"`, `make test || echo
 * "failed with $?"`. The command exits 0, so Claude Code reports a success; the only reliable evidence is the
 * command's own status report. Returns { failed, unclear }: goals with a reported non-zero status, and goals whose
 * status can't be told (the report line is missing or repeated, the report holds another variable, or more than
 * one goal ran before it). Words like "error" or "failed" in the output are never evidence. Nothing is kept.
 */
function maskedStatus(command, stdout) {
  const failed = [];
  const unclear = [];
  const parts = String(command || '').split(/(\|\||&&|;|\n|\|)/);
  const reports = [];
  let list = []; // the goals of the list since the last ; or newline
  let previous = []; // the list before it: what `cmd; echo $?` reports on
  let onlyAnd = true; // the list's goals are joined by && only: a reported 0 means every one succeeded
  let previousOnlyAnd = true;
  let joiner = null;
  for (const part of parts) {
    if (['||', '&&', ';', '\n', '|'].includes(part)) {
      joiner = part;
      if (part === ';' || part === '\n') {
        previous = list;
        previousOnlyAnd = onlyAnd;
        list = [];
        onlyAnd = true;
      } else if (part !== '&&' && list.length) onlyAnd = false;
      continue;
    }
    const seg = part.trim();
    if (!seg) continue;
    const echo = /^echo\s+(?:-[neE]+\s+)?(.*)$/.exec(seg);
    if (echo && echo[1].includes('$?')) {
      const usePrevious = !(joiner === '||' || joiner === '&&') && !list.length;
      const reported = usePrevious ? previous : list;
      reports.push({ template: echo[1], goals: reported.slice(), onlyAnd: usePrevious ? previousOnlyAnd : onlyAnd && joiner !== '||' });
      list = [];
      previous = [];
      onlyAnd = true;
      continue;
    }
    list.push(...goalsOf(seg));
  }
  const lines = String(stdout || '').split(/\r?\n/);
  const byTemplate = new Map();
  for (const r of reports) byTemplate.set(r.template, (byTemplate.get(r.template) || 0) + 1);
  const seen = new Map();
  for (const r of reports) {
    const text = r.template.replace(/["']/g, '');
    const k = seen.get(r.template) || 0;
    seen.set(r.template, k + 1);
    if (!r.goals.length) continue;
    const parts2 = text.split('$?');
    if (parts2.length !== 2 || /\$/.test(parts2.join(''))) {
      unclear.push(...r.goals);
      continue;
    }
    const esc = (s) => s.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`^\\s*${esc(parts2[0])}\\s*(\\d+)\\s*${esc(parts2[1])}\\s*$`);
    const hits = lines.map((l) => re.exec(l)).filter(Boolean);
    if (hits.length !== byTemplate.get(r.template)) {
      unclear.push(...r.goals);
      continue;
    }
    const code = Number(hits[k][1]);
    if (code === 0 && (r.goals.length === 1 || r.onlyAnd)) continue; // every goal succeeded
    if (code !== 0 && r.goals.length === 1) failed.push({ goal: r.goals[0], code });
    else unclear.push(...r.goals); // which one failed (or whether all ran) can't be told
  }
  return { failed, unclear };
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

/** A failure record: hex ids and flags only. */
function failureRecord(projectDir, goals, errorText) {
  return {
    g: goals.map((g) => hex(g)),
    s: hex(goals.join('\n')),
    t: treeId(projectDir),
    b: false,
    x: TRANSIENT.test(String(errorText || '')),
    at: new Date().toISOString(),
  };
}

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
  list.push(failureRecord(projectDir, goals, event.error));
  sess.lessonFailures = list.slice(-MAX_FAILURES);
  sess.updated = new Date().toISOString();
  state.write(projectDir, st);
  return null;
}

/** PostToolUse: a success that recovers a recorded failure gives one Lesson nudge. Never blocks. */
function onSuccess(event, env) {
  if (!event || event.tool_name !== 'Bash' || typeof event.session_id !== 'string') return null;
  const command = event.tool_input && event.tool_input.command;
  const response = event.tool_response || {};
  const { failed, unclear } = maskedStatus(command, response.stdout);
  const notSucceeded = new Set([...failed.map((f) => f.goal), ...unclear]);
  // Only goals that really succeeded count as a success; a masked failure is recorded like any other failure.
  const goals = goalsOf(command).filter((g) => !notSucceeded.has(g));
  const newFailures = failed.filter((f) => !IGNORED_EXIT.has(f.code)).map((f) => f.goal);
  if (!goals.length && !newFailures.length) return null;
  const projectDir = projectDirOf(event, env);
  const st = state.read(projectDir);
  let sess = state.find(st, event.session_id);
  if (newFailures.length && !sess) sess = state.session(st, event.session_id);
  const list = sess && Array.isArray(sess.lessonFailures) ? sess.lessonFailures : [];
  const output = `${response.stdout || ''}\n${response.stderr || ''}`;
  const recordNew = () => newFailures.map((g) => failureRecord(projectDir, [g], output));
  if (!list.length || !goals.length) {
    if (!newFailures.length) return null;
    sess.lessonFailures = [...list, ...recordNew()].slice(-MAX_FAILURES);
    sess.updated = new Date().toISOString();
    state.write(projectDir, st);
    return null;
  }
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
  sess.lessonFailures = [...kept, ...recordNew()].slice(-MAX_FAILURES);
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

module.exports = { onFailure, onSuccess, goalsOf, maskedStatus };
