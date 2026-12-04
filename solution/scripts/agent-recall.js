#!/usr/bin/env node
'use strict';
// Agent Recall: the single hook entry point. Dispatches on the event's hook_event_name, or on a mode
// argument for hooks with their own registration (`guard`: the secret guard; `shell`: the best-effort
// shell check; ADR 0003). No dependencies beyond Node itself, no model or network calls.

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

const handlers = {
  SessionStart: defenceInDepth((event, env) => require('./lib/sweep').onSessionStart(event, env)),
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
