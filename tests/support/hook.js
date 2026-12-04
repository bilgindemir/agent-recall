'use strict';
// Seam 1: runs the plugin's hook command exactly as registered in the plugin's hooks file,
// with a recorded hook-event payload on stdin, against a fixture project.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const PLUGIN_ROOT = path.resolve(__dirname, '..', '..', 'solution');
const EVENTS_DIR = path.resolve(__dirname, '..', 'fixtures', 'events');

function readHooksConfig() {
  return JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'hooks', 'hooks.json'), 'utf8'));
}

/**
 * The command hooks registered for an event, as Claude Code would select them:
 * a group without a matcher (or "*") always applies; otherwise its matcher is a regex on the tool name.
 */
function registeredCommands(eventName, toolName) {
  const groups = (readHooksConfig().hooks || {})[eventName] || [];
  return groups
    .filter((group) => {
      if (!group.matcher || group.matcher === '*' || toolName === undefined) return true;
      return new RegExp(`^(?:${group.matcher})$`).test(toolName);
    })
    .flatMap((group) => (group.hooks || []).filter((h) => h.type === 'command'));
}

/** Loads a recorded event and fills in the placeholders for this fixture. */
function loadEvent(name, { projectDir, sessionId = crypto.randomUUID(), overrides = {} }) {
  const transcriptPath = path.join(os.tmpdir(), `agent-recall-transcript-${sessionId}.jsonl`);
  const raw = fs
    .readFileSync(path.join(EVENTS_DIR, `${name}.json`), 'utf8')
    .replaceAll('{{SESSION_ID}}', sessionId)
    .replaceAll('{{TRANSCRIPT_PATH}}', transcriptPath)
    .replaceAll('{{PROJECT_DIR}}', projectDir);
  const event = JSON.parse(raw);
  const { tool_input: toolInput, ...rest } = overrides;
  return { ...event, ...rest, ...(toolInput ? { tool_input: { ...event.tool_input, ...toolInput } } : {}) };
}

/**
 * Runs every command registered for the event's hook_event_name, the way Claude Code does:
 * through `sh -c`, with the plugin environment, in the project folder, with the event JSON on stdin.
 * Returns one result per registered command: { status, stdout, stderr, json }.
 */
function runHook(event, { projectDir, dataDir, env = {}, input } = {}) {
  const commands = registeredCommands(event.hook_event_name, event.tool_name);
  if (commands.length === 0) throw new Error(`No command hook registered for ${event.hook_event_name}`);
  return commands.map((hook) => {
    const result = spawnSync('/bin/sh', ['-c', hook.command], {
      cwd: projectDir,
      input: input !== undefined ? input : JSON.stringify(event),
      encoding: 'utf8',
      timeout: (hook.timeout || 60) * 1000,
      env: {
        ...process.env,
        CLAUDE_PLUGIN_ROOT: PLUGIN_ROOT,
        CLAUDE_PROJECT_DIR: projectDir,
        ...(dataDir ? { CLAUDE_PLUGIN_DATA: dataDir } : {}),
        ...env,
      },
    });
    let json = null;
    if (result.stdout && result.stdout.trim()) {
      try {
        json = JSON.parse(result.stdout);
      } catch {
        json = null;
      }
    }
    return { hook, status: result.status, stdout: result.stdout, stderr: result.stderr, json };
  });
}

/** A content fingerprint of every file in a folder (excluding .git), to detect any change. */
function snapshot(dir) {
  const out = {};
  const visit = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) visit(full);
      else out[path.relative(dir, full)] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    }
  };
  visit(dir);
  return out;
}

module.exports = { PLUGIN_ROOT, registeredCommands, loadEvent, runHook, snapshot };
