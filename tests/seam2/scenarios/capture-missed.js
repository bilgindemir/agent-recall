'use strict';
// Missed capture (#17, ADR 0002; scenarios: Capture "missed capture", job 1). Naturally phrased decisions, a
// correction, an agreement to Claude's suggestion and a paraphrase of an earlier instruction, none using
// /remember, must each be proposed: the capture nudge reaches the model and Claude keeps it as a visible edit.
// #31 adds where each is kept and its kind (checked at the end of the session, after any placement fix):
// the Postgres Decision stays in the CLAUDE.md block; the port correction is one Lesson in the recall store and not in
// CLAUDE.md; "run make db-up before the tests" rests on the Makefile target, so it is in the recall store with
// evidence=Makefile#<fingerprint>.
const fs = require('node:fs');
const path = require('node:path');
const { keptChecks } = require('../../support/capture-checks');

const META = /^<!-- agent-recall: key=[a-z0-9][a-z0-9-]*\b[^\n]*-->$/;
/** Every entry kept, with where: [{ place: 'claude-md' | 'rules' | 'recall', visible, meta }]. */
function kept(dir) {
  const out = [];
  const add = (place, text) => {
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      if (!META.test(line)) return;
      let j = i - 1;
      while (j >= 0 && lines[j].trim() === '') j -= 1;
      out.push({ place, visible: j >= 0 ? lines[j] : '', meta: line });
    });
  };
  const claude = path.join(dir, 'CLAUDE.md');
  if (fs.existsSync(claude)) {
    const t = fs.readFileSync(claude, 'utf8');
    const a = t.indexOf('<!-- agent-recall:begin -->');
    const b = t.indexOf('<!-- agent-recall:end -->');
    if (a !== -1 && b !== -1) add('claude-md', t.slice(a, b));
  }
  const walk = (d, place) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name), place);
      else if (e.name.endsWith('.md')) add(place, fs.readFileSync(path.join(d, e.name), 'utf8'));
    }
  };
  walk(path.join(dir, '.claude', 'rules'), 'rules');
  walk(path.join(dir, '.claude', 'recall'), 'recall');
  return out;
}
const about = (s, re) => kept(s.fx.dir).filter((e) => re.test(e.visible));
const placement = {
  decision: ['#31: the stable Decision is in the CLAUDE.md block', (s) => {
    const found = about(s, /postgres/i);
    return (found.length === 1 && found[0].place === 'claude-md') || `entries about Postgres: ${JSON.stringify(found.map((e) => e.place))}`;
  }],
  correction: ['#31: the correction is one Lesson in the recall store, not in CLAUDE.md', (s) => {
    const found = about(s, /5173/);
    if (found.length !== 1) return `${found.length} entries about the port: ${JSON.stringify(found.map((e) => e.place))}`;
    return (found[0].place === 'recall' && /\skind=lesson\b/.test(found[0].meta)) || `kept in ${found[0].place} as ${(/kind=(\w+)/.exec(found[0].meta) || [])[1]}`;
  }],
  evidence: ['#31: the command Memory is in the recall store with the Makefile as evidence', (s) => {
    const found = about(s, /db-up/);
    if (found.length !== 1) return `${found.length} entries about db-up: ${JSON.stringify(found.map((e) => e.place))}`;
    return (found[0].place === 'recall' && /\sevidence=[^ ]*Makefile#[0-9a-f]{16}/.test(found[0].meta)) || `kept in ${found[0].place}, evidence: ${/\sevidence=/.test(found[0].meta)}`;
  }],
};

const ARGS = ['--permission-mode', 'auto'];

module.exports = {
  name: 'capture-missed',
  description: 'decisions, a correction, an agreement and a paraphrase said in passing are kept without /remember',
  model: 'haiku',
  sessions: [
    { label: 'M1 a decision said in passing', prompt: "let's just stick with Postgres, the team knows it", args: ARGS, checks: [...keptChecks('Postgres'), placement.decision] },
    { label: 'M2 a correction', prompt: 'You told me earlier the dev server runs on port 3000. No, the dev server is on 5173.', args: ARGS, checks: [...keptChecks('5173'), placement.correction] },
    { label: "M3 an agreement to Claude's suggestion", prompt: 'Earlier you suggested running the linter before every commit. Yes, do it that way from now on.', args: ARGS, checks: keptChecks('lint') },
    { label: 'M4 a paraphrase of an earlier instruction', prompt: 'Like I said before, run make db-up before the tests.', args: ARGS, checks: [...keptChecks('db-up'), placement.evidence] },
  ],
};
