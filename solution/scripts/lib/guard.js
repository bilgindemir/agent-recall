'use strict';
// The secret guard (ADR 0003): one PreToolUse handler for Write, Edit, MultiEdit and NotebookEdit.
// It rebuilds the memory file as it would be after the edit, and denies the edit if a Secret is in it.
// It writes, logs and caches nothing. Anything it cannot validate is denied (fail closed); the hook's
// onFailure "block" covers the cases where it cannot answer at all (no Node, crash, timeout).
// It answers only by exit code: 0 with no output is no objection, 2 with a reason on stderr is a deny.

const fs = require('node:fs');
const path = require('node:path');
const { memoryLocation, pluginBlock } = require('./locations');
const { MARKER, loadKnownValues, findSecrets } = require('./secrets');
const { entryProblem } = require('./entries');

const PLACE = {
  'claude-md': "the plugin's block in CLAUDE.md",
  rules: "the plugin's rules file",
  recall: "the plugin's recall store",
};

// Size budgets (#22, job 5 size): lines of text (blank lines not counted) in the plugin's CLAUDE.md block and in each
// plugin rules file. Tunable through the environment; an invalid value means the default.
const BUDGET = { 'claude-md': ['AGENT_RECALL_BLOCK_LINES', 30], rules: ['AGENT_RECALL_RULES_LINES', 40] };

function budgetOf(kind, env) {
  const [name, fallback] = BUDGET[kind];
  const value = Number(env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/** The lines of text the budget counts: inside the plugin block for CLAUDE.md (markers excluded), else the file. */
function budgetLines(kind, text) {
  if (text === null) return 0;
  const counted = kind === 'claude-md' ? pluginBlock(text).split('\n').slice(1, -1) : text.split('\n');
  return counted.filter((l) => l.trim() !== '').length;
}

/**
 * A deny when an edit takes a budgeted file past its budget and grows it. An edit that keeps or shrinks a file
 * already over (consolidating, or one the guard never saw) is allowed. The guard never removes anything itself.
 */
function budgetProblem(kind, before, after, env, place) {
  if (!BUDGET[kind]) return null;
  const budget = budgetOf(kind, env);
  const now = budgetLines(kind, after);
  if (now <= budget || now <= budgetLines(kind, before)) return null;
  return (
    `this edit would make ${place} ${now} lines, over its budget of ${budget}. Consolidate first: update an existing ` +
    'entry in place instead of adding one, merge Memories on the same subject into one entry (keep each one\'s why and ' +
    'provenance), or move a Memory that applies only to some folders or tasks to a rules file or the recall store ' +
    "(remove it there first, then add it here). Don't drop an active Memory to make room. If nothing can be merged, " +
    'tell the person the file is full and ask what to retire.'
  );
}

/** A deny: the entry point exits 2 with this reason on stderr, so the exit code alone carries it. */
function deny(reason, who = 'Agent Recall secret guard') {
  return { deny: `${who}: ${reason}` };
}

function denySecret(place, kinds) {
  return deny(
    `this edit to ${place} was not made. The content contains ${kinds.join('; ')}. ` +
      `Memories must never hold a Secret. Write ${MARKER} in place of each value and resubmit the edit. ` +
      `If the value matters, say where the value lives instead (for example "kept in .env as DEPLOY_KEY"). ` +
      'Tell the person a Secret was left out, naming its kind, never the value.',
  );
}

function readCurrent(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** The file text after the edit, or null when the input can't be validated. */
function resultingText(toolName, input, file) {
  if (toolName === 'Write') return typeof input.content === 'string' ? input.content : null;
  if (toolName === 'Edit') {
    if (typeof input.old_string !== 'string' || typeof input.new_string !== 'string') return null;
    const current = readCurrent(file);
    if (current === null || input.old_string === '' || !current.includes(input.old_string)) {
      // The tool itself would refuse or create the file; the new text alone is what could land.
      return input.new_string;
    }
    return input.replace_all
      ? current.split(input.old_string).join(input.new_string)
      : current.replace(input.old_string, () => input.new_string);
  }
  return null;
}

/**
 * The text the plugin is answerable for. In the root CLAUDE.md that is its own block, plus any line
 * outside it that this edit adds; the person's existing text is reported elsewhere, never blocked here (T14).
 */
function textToCheck(kind, before, after) {
  if (kind !== 'claude-md' || before === null) return after;
  const existing = new Set(before.split(/\r?\n/));
  const block = pluginBlock(after);
  const outside = after.replace(block, '');
  const added = outside.split(/\r?\n/).filter((line) => !existing.has(line));
  return [block, ...added].join('\n');
}

function guard(event, env) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    return deny('the hook input could not be read, so the edit was blocked. Retry the edit.');
  }
  const input = event.tool_input;
  const toolName = event.tool_name;
  if (!input || typeof input !== 'object' || typeof toolName !== 'string') {
    return deny('the tool input could not be read, so the edit was blocked. Retry the edit.');
  }
  const target = toolName === 'NotebookEdit' ? input.notebook_path : input.file_path;
  if (typeof target !== 'string' || target === '') {
    return deny('the edit has no file path the guard can check, so it was blocked.');
  }
  const projectDir = env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
  const file = path.resolve(event.cwd || projectDir, target);
  const location = memoryLocation(projectDir, file);
  if (!location) return null;

  const place = PLACE[location.kind];
  if (toolName === 'NotebookEdit') {
    return deny(`${place} is not a notebook. Use the Write or Edit tool for Memories.`);
  }
  if (toolName === 'MultiEdit') {
    return deny(`${place} takes one change at a time. Use the Write or Edit tool for Memories.`);
  }
  const after = resultingText(toolName, input, file);
  if (after === null) return deny(`the edit to ${place} could not be validated, so it was blocked. Retry the edit.`);
  const before = readCurrent(file);

  const known = loadKnownValues(projectDir, env);
  const kinds = findSecrets(`${location.rel}\n${textToCheck(location.kind, before, after)}`, known);
  if (kinds.length) return denySecret(place, kinds);

  // Entry hygiene: one entry per subject key, and the person's text outside the plugin block untouched.
  const problem =
    entryProblem({ projectDir, file, kind: location.kind, before, after, known }) || budgetProblem(location.kind, before, after, env, place);
  return problem ? deny(problem, 'Agent Recall') : null;
}

module.exports = { guard };
