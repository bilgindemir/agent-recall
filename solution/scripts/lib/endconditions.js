'use strict';
// End conditions (#20, ADR 0001 amended): `end=<type>:<value>` in a recall entry's metadata.
//   merged:<branch>  the branch is merged into the default branch (from the local git repository)
//   exists:<path>    the path exists in the project
//   gone:<path>      the path no longer exists in the project
//   date:YYYY-MM-DD  that day has come (the machine's local date)
//   manual:<words>   only the person can say; the plugin never evaluates or raises it
// Evaluated from the repository alone, at check time. Anything that can't be evaluated (no git, a missing or
// badly named branch, an ambiguous default branch, a branch with no commits of its own, a path outside the
// project, a date that isn't one, an unsupported type) counts as NOT met: missing evidence is not proof (job 2 N2).
// Git is run locally only, read-only, with a short timeout. No network.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const TYPES = ['merged', 'exists', 'gone', 'date', 'manual'];
const FORMATS = 'merged:<branch>, exists:<path>, gone:<path> (a path inside the project), date:<YYYY-MM-DD>, or manual:<the person\'s words>';
const BRANCH = /^(?!-)(?!.*\.\.)(?!.*\/\/)(?!.*\/$)(?!.*\.lock$)[A-Za-z0-9._/-]{1,200}$/;
const MAX_FIRST_PARENT = 50000;

/** { type, value } of an End condition, or null when it has no known type. */
function parseEnd(text) {
  const s = String(text || '');
  const colon = s.indexOf(':');
  if (colon === -1) return null;
  const type = s.slice(0, colon);
  return TYPES.includes(type) ? { type, value: s.slice(colon + 1) } : null;
}

function relPathOk(value) {
  return Boolean(value) && !path.isAbsolute(value) && !value.split(/[\\/]/).includes('..');
}

function dateOk(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** Whether an End condition is written in a form the plugin can check (manual counts: it is kept as words). */
function endIsValid(text) {
  const end = parseEnd(text);
  if (!end) return false;
  if (end.type === 'merged') return BRANCH.test(end.value);
  if (end.type === 'exists' || end.type === 'gone') return relPathOk(end.value);
  if (end.type === 'date') return dateOk(end.value);
  return end.value.trim() !== ''; // manual
}

function gitOut(projectDir, args) {
  try {
    return execFileSync('git', args, {
      cwd: projectDir,
      encoding: 'utf8',
      timeout: 3000,
      maxBuffer: 8 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    }).trim();
  } catch {
    return null;
  }
}

const commitOf = (projectDir, ref) => gitOut(projectDir, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);

/** The default branch: origin's HEAD if known, else exactly one of main and master; null when ambiguous. */
function defaultBranch(projectDir) {
  const remote = gitOut(projectDir, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']);
  if (remote && remote.startsWith('refs/remotes/origin/')) {
    const name = remote.slice('refs/remotes/origin/'.length);
    if (commitOf(projectDir, `refs/heads/${name}`)) return name;
  }
  const local = ['main', 'master'].filter((b) => commitOf(projectDir, `refs/heads/${b}`));
  return local.length === 1 ? local[0] : null;
}

/** Whether the branch is merged into the default branch. Anything unclear is "not merged". */
function branchMerged(projectDir, branch) {
  if (!BRANCH.test(branch)) return false;
  if (gitOut(projectDir, ['rev-parse', '--is-inside-work-tree']) !== 'true') return false;
  const main = defaultBranch(projectDir);
  if (!main || main === branch) return false;
  const mainTip = commitOf(projectDir, `refs/heads/${main}`);
  const ref = commitOf(projectDir, `refs/heads/${branch}`) ? `refs/heads/${branch}` : `refs/remotes/origin/${branch}`;
  const tip = commitOf(projectDir, ref);
  if (!tip || !mainTip) return false;
  if (gitOut(projectDir, ['merge-base', '--is-ancestor', tip, mainTip]) === null) return false;
  // Contained in the default branch. It was merged if it came in through a merge commit (its tip is not on the
  // default branch's own first-parent line), or if it moved after it was created (a fast-forward merge of a
  // branch with commits of its own). A branch that never got a commit of its own is not "merged".
  const firstParent = gitOut(projectDir, ['rev-list', '--first-parent', `--max-count=${MAX_FIRST_PARENT}`, mainTip]);
  if (firstParent === null) return false;
  if (!firstParent.split('\n').includes(tip)) return true;
  const reflog = gitOut(projectDir, ['reflog', 'show', '--format=%H', ref, '--']);
  return Boolean(reflog) && reflog.split('\n').filter(Boolean).length > 1;
}

function pathExists(projectDir, rel) {
  try {
    fs.lstatSync(path.join(projectDir, rel));
    return true;
  } catch (err) {
    return err && err.code === 'ENOENT' ? false : null;
  }
}

function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** true only when the End condition is met; false when it isn't, can't be evaluated, or is manual. */
function endMet(text, projectDir) {
  if (!endIsValid(text)) return false;
  const { type, value } = parseEnd(text);
  if (type === 'merged') return branchMerged(projectDir, value);
  if (type === 'exists') return pathExists(projectDir, value) === true;
  if (type === 'gone') return pathExists(projectDir, value) === false;
  if (type === 'date') return localToday() >= value;
  return false; // manual
}

module.exports = { endMet, endIsValid, parseEnd, FORMATS };
