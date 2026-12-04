#!/usr/bin/env node
'use strict';
// Agent Recall: the single hook entry point.
// Claude Code runs this for every registered hook event, with the event as JSON on stdin.
// Plain Node.js, no dependencies, no network or model calls.

const fs = require('node:fs');

// One handler per hook event. Each returns the hook's JSON answer, or null for "nothing to add".
const handlers = {
  // Session start adds nothing yet: always-relevant Memories load natively from CLAUDE.md,
  // and checked recall entries arrive with the recall store.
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
  const event = readEvent();
  if (!event) return; // Malformed or empty input: add nothing, never break the session.
  const handler = handlers[event.hook_event_name];
  if (!handler) return;
  const answer = handler(event);
  if (answer) process.stdout.write(JSON.stringify(answer));
}

main();
