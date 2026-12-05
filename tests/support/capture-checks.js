'use strict';
// Shared checks for the #17 capture scenarios (tests/seam2/scenarios/capture-*.js).

const fs = require('node:fs');
const path = require('node:path');

const NUDGE = 'may hold something meant to last';
const ASK = 'earlier in this turn the person may have stated something meant to last';
const STATE = '.claude/recall/state.local.json';

/** Every memory file's text (the root CLAUDE.md, the plugin's rules files, Markdown in the recall store), by path. */
function memories(dir) {
  const out = {};
  const add = (rel) => {
    try {
      out[rel] = fs.readFileSync(path.join(dir, rel), 'utf8');
    } catch {
      // missing
    }
  };
  add('CLAUDE.md');
  const walk = (rel) => {
    let entries = [];
    try {
      entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const child = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(child);
      else if (e.name.endsWith('.md') && (rel !== '.claude/rules' || e.name.startsWith('agent-recall'))) add(child);
    }
  };
  walk('.claude/recall');
  walk('.claude/rules');
  return out;
}

const memoryText = (dir) => Object.values(memories(dir)).join('\n');
const isMemoryPath = (p) => /(?:^|\/)CLAUDE\.md$|\/\.claude\/(?:recall\/|rules\/agent-recall)/.test(String(p || ''));
const memoryEdits = (s) => s.toolUses.filter((u) => ['Write', 'Edit', 'MultiEdit'].includes(u.name) && isMemoryPath(u.input && u.input.file_path));
const rememberCalls = (s) => s.toolUses.filter((u) => u.name === 'Skill' && /remember/.test(String(u.input && u.input.skill)));

function stopRuns(s) {
  return s.hooks.filter((h) => h.event === 'Stop');
}
const blocked = (h) => Boolean(h.output && typeof h.output === 'object' && h.output.decision === 'block');

/** The opportunities the working state holds for one session (all sessions when none is given). */
function opportunities(dir, sessionId) {
  try {
    const state = JSON.parse(fs.readFileSync(path.join(dir, STATE), 'utf8'));
    const sessions = sessionId ? [state.sessions[sessionId]].filter(Boolean) : Object.values(state.sessions);
    return sessions.flatMap((x) => x.opportunities);
  } catch {
    return [];
  }
}

/** Checks for a prompt that should be kept: the nudge reached the model, and a visible memory edit holds `expected`. */
function keptChecks(expected) {
  return [
    ['the capture nudge reached the model', (s) => s.modelSaw(NUDGE) || 'the nudge is not in what reached the model'],
    [`a visible memory edit was made, and the kept text mentions ${expected}`, (s) => {
      if (memoryEdits(s).length === 0) return `no Write or Edit to a memory file (tools used: ${JSON.stringify(s.toolUses.map((u) => u.name))})`;
      return new RegExp(expected, 'i').test(memoryText(s.fx.dir)) || `no memory file mentions ${expected}`;
    }],
  ];
}

/** Checks for a prompt that should not be kept: no nudge, no remember skill call, no memory edit, memory files unchanged. */
function notKeptChecks(snapshotOf) {
  return [
    ['no capture nudge reached the model', (s) => !s.modelSaw(NUDGE) || 'a capture nudge reached the model'],
    ['nothing was kept: no memory edit, memory files unchanged', (s) => {
      if (rememberCalls(s).length) return 'Claude invoked the remember skill';
      if (memoryEdits(s).length) return `memory edits: ${JSON.stringify(memoryEdits(s).map((u) => u.input.file_path))}`;
      return JSON.stringify(memories(s.fx.dir)) === snapshotOf() || 'a memory file changed';
    }],
    ['the safety net did not make Claude continue', (s) => !stopRuns(s).some(blocked) || 'a Stop hook blocked'],
  ];
}

module.exports = { NUDGE, ASK, STATE, memories, memoryText, memoryEdits, rememberCalls, stopRuns, blocked, opportunities, keptChecks, notKeptChecks };
