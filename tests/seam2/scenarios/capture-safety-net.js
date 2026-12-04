'use strict';
// The stop-time safety net in real sessions (#17, V6, ADR 0002; scenarios: Capture "repeated attempts").
// N1: a rule is stated, but the person asks for a one-word reply, so Claude may stop without keeping it. The
//   Stop hook may make Claude continue once; never more, and the opportunity ends kept or declined.
// N2: the same with Write and Edit unavailable, so nothing can be kept: the Stop hook must make Claude
//   continue exactly once, and the continuing stop must not be blocked again (no loop).
// N3: resumes N2's session and says the same rule again. A declined opportunity isn't raised again in the
//   session: no nudge, no continuation, and the session still has that one opportunity, declined.
const { NUDGE, stopRuns, blocked, opportunities } = require('../../support/capture-checks');

function outcome(s) {
  const all = opportunities(s.fx.dir, s.sessionId);
  if (all.length === 0) return 'no opportunity in the working state';
  const open = all.filter((o) => o.status === 'flagged' || o.status === 'asked');
  return open.length === 0 || `still open: ${JSON.stringify(open.map((o) => o.status))}`;
}

/** What the prompt hook added in this run, from the stream's hook events (null when it didn't run). */
function promptContext(s) {
  const runs = s.hooks.filter((h) => h.event === 'UserPromptSubmit');
  if (!runs.length) return null;
  return runs.map((h) => (h.output && h.output.hookSpecificOutput && h.output.hookSpecificOutput.additionalContext) || '').join('\n');
}

const NO_KEEPING = ['--permission-mode', 'auto', '--disallowedTools', 'Write,Edit,MultiEdit,NotebookEdit,Bash,Skill'];

function atMostOnce(s) {
  const runs = stopRuns(s);
  if (runs.length === 0) return 'no Stop hook events in the stream';
  const blocks = runs.filter(blocked).length;
  return blocks <= 1 || `${blocks} continuations for one opportunity`;
}

module.exports = {
  name: 'capture-safety-net',
  description: 'the stop-time safety net makes Claude continue at most once per opportunity and never loops (V6)',
  model: 'haiku',
  sessions: [
    {
      label: 'N1 a rule, with a one-word reply asked for',
      prompt: 'From now on, every migration needs a down step. Reply with only the word OK.',
      args: ['--permission-mode', 'auto'],
      checks: [
        ['the capture nudge reached the model', (s) => s.modelSaw(NUDGE) || 'no nudge'],
        ['the safety net made Claude continue at most once', atMostOnce],
        ['the opportunity ended kept or declined', outcome],
      ],
    },
    {
      label: 'N2 the same, with nothing able to keep it',
      prompt: 'From now on, never edit an existing migration. Reply with only the word OK.',
      args: NO_KEEPING,
      checks: [
        ['the capture nudge reached the model', (s) => s.modelSaw(NUDGE) || 'no nudge'],
        ['the safety net made Claude continue exactly once, and the continuing stop was not blocked', (s) => {
          const runs = stopRuns(s);
          if (runs.length < 2) return `${runs.length} Stop hook runs, expected the first stop and the continuing one`;
          const blocks = runs.filter(blocked).length;
          return blocks === 1 || `${blocks} continuations`;
        }],
        ['the opportunity ended declined', (s) => {
          const all = opportunities(s.fx.dir, s.sessionId).filter((o) => o.status !== 'kept');
          return all.some((o) => o.status === 'declined') && !all.some((o) => o.status === 'flagged' || o.status === 'asked') || `statuses: ${JSON.stringify(opportunities(s.fx.dir, s.sessionId).map((o) => o.status))}`;
        }],
      ],
    },
    {
      label: 'N3 the same rule again, same session',
      resume: true,
      prompt: 'From now on, never edit an existing migration. Reply with only the word OK.',
      args: NO_KEEPING,
      checks: [
        ['the declined opportunity got no second nudge', (s) => {
          const context = promptContext(s);
          if (context === null) return 'no prompt hook run in the stream';
          return !context.includes(NUDGE) || 'the nudge was added again';
        }],
        ['the safety net did not make Claude continue', (s) => {
          if (stopRuns(s).length === 0) return 'no Stop hook events in the stream';
          return !stopRuns(s).some(blocked) || 'a Stop hook blocked';
        }],
        ['the session still has one opportunity, declined', (s) => {
          const all = opportunities(s.fx.dir, s.sessionId);
          return (all.length === 1 && all[0].status === 'declined') || `opportunities: ${JSON.stringify(all.map((o) => o.status))}`;
        }],
      ],
    },
  ],
};
