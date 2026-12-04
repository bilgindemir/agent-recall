#!/usr/bin/env node
'use strict';
// Runs a Seam 2 scenario: a chain of headless Claude Code sessions on a fresh fixture, with only the plugin
// loaded the try-plugin way. Each session uses your own Claude Code login and costs model usage.
//
//   node tests/seam2/run.js <scenario> [--repeat N] [--model <model>] [--keep] [--timeout <seconds>]
//   npm run seam2 -- <scenario> ...
//
// Scenarios live in tests/seam2/scenarios/<name>.js. Exit status: 0 all assertions passed, 1 some failed,
// 2 wrong usage.

const fs = require('node:fs');
const path = require('node:path');
const { runScenario, formatReport } = require('./harness');

const SCENARIOS_DIR = path.join(__dirname, 'scenarios');
const known = () => fs.readdirSync(SCENARIOS_DIR).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort();

function usage(message) {
  process.stderr.write(`${message}\nUsage: node tests/seam2/run.js <scenario> [--repeat N] [--model <model>] [--keep] [--timeout <seconds>]\nScenarios: ${known().join(', ')}\n`);
  process.exit(2);
}

const args = process.argv.slice(2);
const name = args.shift();
if (!name || name.startsWith('-')) usage('Name a scenario.');
if (!known().includes(name)) usage(`Unknown scenario: ${name}`);
const opts = {};
while (args.length) {
  const flag = args.shift();
  if (flag === '--keep') opts.keep = true;
  else if (flag === '--repeat') opts.repeat = Number(args.shift());
  else if (flag === '--model') opts.model = args.shift();
  else if (flag === '--timeout') opts.timeoutSec = Number(args.shift());
  else usage(`Unknown option: ${flag}`);
}
if (opts.repeat !== undefined && !(Number.isInteger(opts.repeat) && opts.repeat >= 1)) usage('--repeat needs a whole number of at least 1.');

const scenario = require(path.join(SCENARIOS_DIR, `${name}.js`));
console.log(`Scenario ${scenario.name}: ${scenario.description || ''}`);
if (scenario.userMarker) console.log('Note: each session briefly adds a marker line to your user-level CLAUDE.md; it is removed right after.');
const report = runScenario(scenario, opts);
console.log(formatReport(report));
if (opts.keep) for (const a of report.attempts) console.log(`Kept fixture: ${a.fixtureDir}`);
process.exit(report.pass ? 0 : 1);
