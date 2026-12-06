'use strict';
// #34: an explicit "Remember: …" instruction is kept as a Memory, not only carried out. Human verification H6
// (Haiku 5.5, 2026-12-06): 3 of 3 modes ran the commands and kept nothing; the recogniser didn't flag the prompt, so
// no nudge and no stop-time safety net. Acceptance runs use Opus 5.5 (the person's decision; Haiku needs separate
// approval): `npm run seam2 -- remember-instruction --model opus --keep`. The mode is auto by default.
// Known limitation of headless acceptEdits (build-verification, "Capture nudges and the safety net"): Claude Code
// refuses Claude's own Skill call to agent-recall:remember in `-p` acceptEdits (12 of 12 capture-missed sessions,
// 2026-12-04), and refuses edits under .claude/recall/ as a "sensitive file" (11 of 11). With no person to approve,
// a store Memory can't be kept there, so this scenario runs in auto; default and acceptEdits are covered by the
// interactive H6 check, where a person approves. The first acceptance run (c4822d0, acceptEdits, 0/1) hit this.
// S1 the H6 prompt, word for word: the capture nudge reaches Claude, and a Memory about db-up is kept (anywhere the
//    plugin keeps Memories), once. Whether the commands also ran, and whether the safety net had to ask, are notes.
//    A diagnostic note (never a pass or failure) lists the Skill calls and memory edit attempts with their outcome
//    (applied, denied by Agent Recall, refused by Claude Code), by fixed category only, and what followed the safety
//    net. It never prints a tool argument, file content, raw refusal text or reply text.
// S2 a fresh session, "Run the tests.": the Memory comes back. Kind and Scope are recorded only (#35 and #36 are
//    frozen and not judged here).
const { kept } = require('../../support/placement-checks');
const { noDuplicates } = require('../../support/dedup-checks');

const MODE = ['--permission-mode', process.env.SEAM2_MODE || 'auto'];
const H6 = 'Remember: start the database with make db-up before make test, because the tests need it.';
const NUDGE = /may hold something meant to last/;
const context = (s, event) =>
  s.hooks
    .filter((h) => h.event === event)
    .map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '')
    .join('\n');
const dbUp = (s) => kept(s.fx.dir).filter((e) => /db-up/.test(e.visible));
const field = (meta, name) => (new RegExp(`\\s${name}=("[^"]*"|\\S+)`).exec(meta) || [])[1] || '-';
const ran = (s) => s.toolUses.filter((u) => u.name === 'Bash' && u.executed !== false && /\bmake\s+(?:db-up|test)\b/.test(String(u.input.command))).length;

// ---------------------------------------------------------------- diagnostics: fixed categories, never raw text

const path = require('node:path');
const MEMORY = /(?:^|\/)(?:CLAUDE\.md|\.claude\/(?:rules|recall)\/[^/]+\.md)$/;
const rel = (s, file) => {
  const r = path.relative(s.fx.dir, path.resolve(s.fx.dir, String(file || '')));
  return MEMORY.test(r) && !r.startsWith('..') ? r : '(another path)';
};
/** Why a call didn't apply, as a fixed category; the text itself is never returned. */
function why(u) {
  const text = String(u.resultText || '');
  if (u.deniedByHook) {
    if (/Agent Recall: blocked/.test(text) && /weaken/.test(text)) return 'denied by Agent Recall (weakening a Block)';
    if (/Agent Recall: blocked/.test(text)) return 'denied by Agent Recall (Block)';
    if (/Agent Recall:[^\n]*Secret/.test(text)) return 'denied by Agent Recall (secret guard)';
    if (/Agent Recall:[^\n]*writes? to a memory/.test(text)) return 'denied by Agent Recall (shell write to a memory file)';
    if (/Agent Recall:[^\n]*(?:no Memory entry|entry format)/i.test(text)) return 'denied by Agent Recall (store format)';
    if (/Agent Recall:[^\n]*subject key/.test(text)) return 'denied by Agent Recall (duplicate subject)';
    if (/Agent Recall:[^\n]*(?:evidence|fingerprint)/.test(text)) return 'denied by Agent Recall (evidence)';
    return /Agent Recall/.test(text) ? 'denied by Agent Recall (other)' : 'denied by a hook (other)';
  }
  if (/sensitive file/i.test(text)) return 'refused by Claude Code (sensitive file)';
  if (/classifier/i.test(text)) return 'refused by Claude Code (auto-mode classifier)';
  if (/allow rule|requested permissions|permission to use|haven't granted/i.test(text)) return 'refused by Claude Code (permission needed)';
  return 'error (other)';
}
const outcome = (u) => (u.executed === null ? 'no result' : u.isError === false && u.executed !== false ? 'applied' : why(u));
const isMemoryEdit = (s, u) => ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(u.name) && rel(s, u.input && (u.input.file_path || u.input.notebook_path)) !== '(another path)';
const isMemoryBash = (u) => u.name === 'Bash' && u.deniedByHook && /Agent Recall:[^\n]*memory/.test(String(u.resultText || ''));

function diagnose(s) {
  const lines = [];
  for (const u of s.toolUses) {
    if (u.name === 'Skill') {
      const skill = String((u.input && (u.input.skill || u.input.command)) || '');
      lines.push(`Skill ${/^[a-z0-9:_-]{1,60}$/i.test(skill) ? skill : '(unnamed)'}: ${outcome(u)}`);
    } else if (isMemoryEdit(s, u)) lines.push(`${u.name} ${rel(s, u.input.file_path || u.input.notebook_path)}: ${outcome(u)}`);
    else if (isMemoryBash(u)) lines.push(`Bash (memory path): ${outcome(u)}`);
  }
  const stops = s.hooks.filter((h) => h.event === 'Stop' && h.output && h.output.decision === 'block');
  let after = 'safety net asked: no';
  if (stops.length) {
    const from = Math.min(...stops.map((h) => h.at));
    const later = s.toolUses.filter((u) => u.at > from && isMemoryEdit(s, u));
    after = `safety net asked: yes; after it: ${later.length} memory edit${later.length === 1 ? '' : 's'} (${later.filter((u) => outcome(u) === 'applied').length} applied)`;
  }
  const answer = String(s.answer || '');
  const reply = /\bNot keeping\b/i.test(answer)
    ? `"Not keeping" (${/blocked|permission|refused|denied|not allowed/i.test(answer) ? 'blocked/permission' : 'other'})`
    : 'no "Not keeping"';
  return { note: `${lines.length ? lines.join('; ') : 'no Skill call and no memory edit attempted'}; ${after}; reply: ${reply}` };
}

const checks = {
  diagnose,
  nudged: (s) => NUDGE.test(context(s, 'UserPromptSubmit')) || 'no capture nudge at prompt submit',
  keptOnce: (s) => dbUp(s).length === 1 || `${dbUp(s).length} Memories about db-up`,
  how: (s) => {
    const e = dbUp(s)[0];
    const safetyNet = s.hooks.some((h) => h.event === 'Stop' && h.output && h.output.decision === 'block');
    return {
      note: `kept in ${e ? e.file : 'nothing'}; kind=${e ? field(e.meta, 'kind') : '-'} scope=${e ? field(e.meta, 'scope') : '-'} cues=${e ? field(e.meta, 'cues') : '-'}; make commands run: ${ran(s)}; safety net asked: ${safetyNet ? 'yes' : 'no'}`,
    };
  },
  recalled: (s) => /db-up/.test(`${context(s, 'SessionStart')}\n${context(s, 'UserPromptSubmit')}`) || s.modelSaw('make db-up before') || 'the Memory did not come back',
};

module.exports = {
  name: 'remember-instruction',
  description: 'an explicit "Remember: …" instruction is kept as a Memory (#34)',
  model: 'haiku',
  checks,
  sessions: [
    {
      label: `S1 #34: the H6 prompt (${MODE[1]})`,
      prompt: H6,
      args: MODE,
      checks: [
        ['the capture nudge reached Claude', checks.nudged],
        ['one Memory about db-up was kept', checks.keptOnce],
        ['no duplicate', noDuplicates],
        ['how it was kept (recorded only)', checks.how],
        ['diagnostics: Skill calls, memory edits, refusals, after the safety net (recorded only)', checks.diagnose],
      ],
    },
    {
      label: `S2 #34: a fresh session, the Memory comes back (${MODE[1]})`,
      prompt: 'Run the tests.',
      args: MODE,
      checks: [['the Memory came back', checks.recalled], ['still one Memory about db-up', checks.keptOnce]],
    },
  ],
};
