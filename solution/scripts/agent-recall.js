#!/usr/bin/env node
'use strict';
// Agent Recall: the single hook entry point. Dispatches on the event's hook_event_name, or on a mode
// argument for hooks with their own registration (`guard`: the secret guard; `shell`: the best-effort
// shell check; ADR 0003; `enforce`: Blocks of checkable Rules, ADR 0004). No dependencies beyond Node itself, no model or network calls.

const fs = require('node:fs');

// Defence in depth (ADR 0003): a failed sweep must not break the session, and its notice must not carry
// an error message (which could name a path or hold text from a file).
function defenceInDepth(run) {
  return (event) => {
    try {
      return run(event, process.env);
    } catch {
      return { systemMessage: 'Agent Recall could not check its memory files for Secrets this time.' };
    }
  };
}

// Recall and other advisory parts fail open and silently: a failure adds nothing, and never breaks a prompt.
function quiet(run) {
  return (event) => {
    try {
      return run(event, process.env);
    } catch {
      return null;
    }
  };
}

/**
 * Runs several parts for one event and merges their answers into one hook output: the parts' additional
 * contexts are joined in list order, as are their messages for the person; other hookSpecificOutput fields
 * (such as watchPaths) are kept. A part returns a normal hook output, or { context, systemMessage }, or null.
 */
function composed(eventName, parts) {
  return (event) => {
    const contexts = [];
    const messages = [];
    let extras = {};
    for (const part of parts) {
      const out = part(event);
      if (!out) continue;
      const specific = out.hookSpecificOutput || {};
      const { additionalContext, hookEventName, ...rest } = specific;
      if (additionalContext) contexts.push(additionalContext);
      if (out.context) contexts.push(out.context);
      if (out.systemMessage) messages.push(out.systemMessage);
      extras = { ...extras, ...rest };
    }
    const specific = { ...extras, ...(contexts.length ? { additionalContext: contexts.join('\n\n') } : {}) };
    if (!messages.length && !Object.keys(specific).length) return null;
    return {
      ...(messages.length ? { systemMessage: messages.join(' ') } : {}),
      ...(Object.keys(specific).length ? { hookSpecificOutput: { hookEventName: eventName, ...specific } } : {}),
    };
  };
}

// The parts of each composed event, in order. Add a part here rather than a second hook registration.
const sessionStartParts = [
  defenceInDepth((event, env) => require('./lib/sweep').onSessionStart(event, env)), // the sweep first (#26)
  quiet((event, env) => require('./lib/recall').onSessionStart(event, env)), // checked recall entries (#18)
  quiet((event, env) => require('./lib/folder').onSessionStart(event, env)), // after compaction, folder Memories may come back (#19)
  quiet((event, env) => require('./lib/rules').onLapse(event, env)), // a Block whose Rule went Stale or Expired: told once (#25 review)
];
const promptParts = [
  quiet((event, env) => require('./lib/recall').onPrompt(event, env)), // prompt Cues (#18)
  quiet((event, env) => require('./lib/capture').onPrompt(event, env)), // capture nudge (#17)
  quiet((event, env) => require('./lib/hold').onPrompt(event, env)), // the person's explicit request lifts a hold (ADR 0005)
];

const postToolParts = [
  quiet((event, env) => require('./lib/recall').onPostTool(event, env)), // End conditions after a shell command (#20, P4)
  quiet((event, env) => require('./lib/folder').onPostTool(event, env)), // folder Memories for the path or command touched (#19)
  quiet((event, env) => require('./lib/lessons').onSuccess(event, env)), // a recovered failure: one Lesson nudge (#23)
  quiet((event, env) => require('./lib/rules').onBreak(event, env)), // a Break of a checkable Rule: a reminder, then a Block (#24)
  quiet((event, env) => require('./lib/rules').onLapse(event, env)), // a Block whose Rule went Stale or Expired: told once (#25 review)
  quiet((event, env) => require('./lib/placement').onPostTool(event, env)), // where a Memory just kept belongs, and its kind (#31)
];

const handlers = {
  SessionStart: composed('SessionStart', sessionStartParts),
  UserPromptSubmit: composed('UserPromptSubmit', promptParts),
  // The capture safety net (#17): fails open, so a crash can never keep a session from ending.
  Stop: quiet((event, env) => require('./lib/capture').onStop(event, env)),
  PostToolUse: composed('PostToolUse', postToolParts),
  // A failed shell command is remembered as hex ids for Lessons (#23). Says nothing, fails open, never blocks.
  PostToolUseFailure: quiet((event, env) => require('./lib/lessons').onFailure(event, env)),
  FileChanged: defenceInDepth((event, env) => require('./lib/sweep').onFileChanged(event, env)),
};

function readEvent() {
  let raw;
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch {
    return null;
  }
  try {
    const event = JSON.parse(raw);
    return event && typeof event === 'object' && !Array.isArray(event) ? event : null;
  } catch {
    return null;
  }
}

function main() {
  const mode = process.argv[2];
  const event = readEvent();
  let answer = null;
  if (mode === 'guard') {
    // Fail closed: the decision is the exit code. Any unexpected error becomes a deny; a crash,
    // a missing Node or a timeout becomes a block through the hook's onFailure "block".
    let verdict;
    try {
      verdict = require('./lib/guard').guard(event, process.env);
    } catch {
      verdict = { deny: 'Agent Recall secret guard: the edit could not be checked, so it was blocked. Retry the edit.' };
    }
    if (verdict && verdict.deny) {
      process.stderr.write(verdict.deny);
      process.exitCode = 2;
    }
    return;
  } else if (mode === 'shell') {
    // Best effort and fail open: an error here must never stop every shell command.
    let verdict = null;
    try {
      verdict = require('./lib/shell').checkShell(event, process.env);
    } catch {
      verdict = null;
    }
    // The Stale-command hold (ADR 0005): also best effort and fail open; never a Block.
    if (!(verdict && verdict.deny)) {
      try {
        verdict = require('./lib/hold').checkHold(event, process.env);
      } catch {
        verdict = null;
      }
    }
    if (verdict && verdict.deny) {
      process.stderr.write(verdict.deny);
      process.exitCode = 2;
    }
    return;
  } else if (mode === 'enforce') {
    // Enforcement of checkable Rules (#24, ADR 0004): its own registration, best effort and fail open, deny or nothing.
    let verdict = null;
    try {
      verdict = require('./lib/rules').checkEnforce(event, process.env);
    } catch {
      verdict = null;
    }
    if (verdict && verdict.deny) {
      process.stderr.write(verdict.deny);
      process.exitCode = 2;
    }
    return;
  } else if (event) {
    const handler = handlers[event.hook_event_name];
    if (handler) answer = handler(event);
  }
  if (answer) process.stdout.write(JSON.stringify(answer));
}

main();
