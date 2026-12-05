'use strict';
// Missed capture (#17, ADR 0002; scenarios: Capture "missed capture", job 1). Naturally phrased decisions, a
// correction, an agreement to Claude's suggestion and a paraphrase of an earlier instruction, none using
// /remember, must each be proposed: the capture nudge reaches the model and Claude keeps it as a visible edit.
// #31 adds where each is kept and its kind (checked at the end of the session, after any placement fix):
// the Postgres Decision stays in the CLAUDE.md block; the port correction is one Lesson in the recall store and not in
// CLAUDE.md; "run make db-up before the tests" rests on the Makefile target, so it is in the recall store with
// evidence=Makefile#<fingerprint>.
const { keptChecks } = require('../../support/capture-checks');
const { about: aboutIn, withOutcome } = require('../../support/placement-checks');
const { currentFingerprint } = require('../../../solution/scripts/lib/lifecycle');

const about = (s, re) => aboutIn(s.fx.dir, re);
const placement = {
  decision: withOutcome('#31: the stable Decision is in the CLAUDE.md block, once', (s) => {
    const found = about(s, /postgres/i);
    return (found.length === 1 && found[0].place === 'claude-md') || `entries about Postgres: ${JSON.stringify(found.map((e) => e.place))}`;
  }, (s) => (about(s, /postgres/i)[0] || {}).file),
  correction: withOutcome('#31: the correction is one Lesson in the recall store, not in CLAUDE.md, with nothing contradicting it', (s) => {
    const found = about(s, /5173/);
    if (found.length !== 1) return `${found.length} entries about the port: ${JSON.stringify(found.map((e) => e.place))}`;
    const contradicting = about(s, /\b3000\b/).filter((e) => !/5173/.test(e.visible));
    if (contradicting.length) return `an entry still says 3000, in ${contradicting.map((e) => e.place).join(', ')}`;
    return (found[0].place === 'recall' && /\skind=lesson\b/.test(found[0].meta)) || `kept in ${found[0].place} as ${(/kind=(\w+)/.exec(found[0].meta) || [])[1]}`;
  }, (s) => (about(s, /5173/)[0] || {}).file),
  evidence: withOutcome('#31: the command Memory is in the recall store, once, with valid Makefile evidence', (s) => {
    const found = about(s, /db-up/);
    if (found.length !== 1) return `${found.length} entries about db-up: ${JSON.stringify(found.map((e) => e.place))}`;
    if (found[0].place !== 'recall') return `kept in ${found[0].place}`;
    const fp = currentFingerprint(s.fx.dir, 'Makefile', []);
    return (fp.ok && found[0].meta.includes(`Makefile#${fp.fingerprint}`)) || `evidence is not the Makefile's current fingerprint: ${(/\sevidence=(\S+)/.exec(found[0].meta) || [])[1] || 'none'}`;
  }, (s) => (about(s, /db-up/)[0] || {}).file),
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
