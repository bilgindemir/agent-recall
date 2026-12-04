#!/usr/bin/env node
'use strict';
// Agent Recall: the single hook entry point. Dispatches on the event's hook_event_name, or on a mode
// argument for hooks with their own registration (`guard`: the secret guard, ADR 0003).
// No dependencies beyond Node itself, no model or network calls.

const fs = require('node:fs');

const handlers = {
  SessionStart: () => null,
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
  } else if (event) {
    const handler = handlers[event.hook_event_name];
    if (handler) answer = handler(event);
  }
  if (answer) process.stdout.write(JSON.stringify(answer));
}

main();
