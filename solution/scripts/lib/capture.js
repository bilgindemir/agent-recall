'use strict';
// Automatic capture nudges with an at-most-once safety net (ADR 0002, #17).
//
// Prompt submit: a deterministic, keyword-based signal decides whether a prompt looks like a Capture
// opportunity (a decision, rule, correction or agreement meant to last). Only then does Claude get one fixed
// nudge line. The signal decides when to ask Claude, never what counts: Claude, with the whole conversation,
// decides whether there is something to keep and keeps it as a visible edit.
//
// Stop: if an opportunity flagged this turn was neither kept (a memory file changed) nor declined (Claude said
// "Not keeping: …"), Claude is asked to continue once. Never while it is already continuing because of a stop
// hook, never twice for one opportunity, and never for a declined one.
//
// The working state (lib/state.js) holds only short hex ids, statuses, times and a hex fingerprint of the
// memory files, never prompt text. No output ever repeats the prompt. No model or network calls.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const state = require('./state');
const { memoryFiles } = require('./sweep');

const NUDGE =
  'Agent Recall: this prompt may hold something meant to last (a decision, rule, correction or agreement the person stated). ' +
  'If so, keep it now as a visible edit, as the remember skill describes. If it is only a question, a hypothetical, ' +
  'a one-off task detail or your own suggestion, keep nothing and say "Not keeping:" with a few words of why.';

const ASK =
  'Agent Recall: earlier in this turn the person may have stated something meant to last, and nothing was kept. ' +
  'If they stated or agreed to a decision, rule or correction, keep it now as a visible edit, as the remember skill describes. ' +
  'Otherwise reply with one short line starting "Not keeping:". This is asked only once.';

// A correction of a project fact (#31): always one Lesson in the recall store, the same for capture and /remember.
const NUDGE_CORRECTION =
  'Agent Recall: this prompt may hold something meant to last: a correction of a project fact. If so, keep it now as one ' +
  'Lesson (kind=lesson, in .claude/recall/lessons.md) as the remember skill describes, and remove any Decision or Rule ' +
  'that said otherwise. If not, keep nothing and say "Not keeping:" with why.';

// For a Lesson opportunity (#23): a failed command recovered after how it was run changed.
const ASK_LESSON =
  'Agent Recall: earlier in this turn a failed command recovered after how it was run changed, and nothing was kept. ' +
  'If that is project knowledge worth keeping, keep it now as a Lesson, as the remember skill describes. ' +
  'Otherwise reply with one short line starting "Not keeping:". This is asked only once.';

const NOT_TYPED_BY_THE_PERSON = new Set(['loop_wakeup', 'schedule_wakeup', 'poll_event', 'system']);
const DECLINED = /\bnot keeping\b/i;

// --- The signal ------------------------------------------------------------------------------------

/** The prompt without what the person pasted rather than said: code, quotes and links. */
function spoken(text) {
  return text
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/^\s*>.*$/gm, ' ')
    .replace(/\bhttps?:\/\/\S+/g, ' ');
}

const sentencesOf = (text) =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

// A question: a wh-word, or an auxiliary followed by its subject ("do you…", "should we…"), so "do not use X" is not one.
const QUESTION_START =
  /^(?:what|why|how|when|where|who|which)\b|^(?:do|does|did|is|are|was|were|can|could|would|should|will|shall|may|might|have|has)\s+(?:i|you|we|they|it|he|she|this|that|these|those|the|our|my|your|there)\b/i;
/** A leading word of assent, dropped before the start-anchored checks: "Fine, go with Redis…". */
const ASSENT = /^(?:yes|yeah|yep|ok|okay|correct|right|fine|sure|good call|great|perfect|so)\b[,!.:]?\s*/i;
const HYPOTHETICAL = /\b(?:what if|suppose|supposing|imagine|hypothetical(?:ly)?|in theory|let's say|say we)\b/i;
const CANCEL = /\bnever ?mind\b/i;
const ONE_OFF = /\b(?:(?<!from )here\b(?! on)|this time|just this once|for this (?:one|file|function|change|task|pr|commit)|in this (?:file|function|pr|commit))\b/i;

const SIGNALS = [
  // durable: "from now on", "going forward", "always", "never", "every time", "keep doing", "anymore"
  /\b(?:from now on|going forward|from here on|in (?:the )?future|moving forward|every time|whenever|by default|as a rule|keep doing|keep it (?:that|this) way|any ?more|no more|stop (?:using|doing)|for (?:every|each|all )?new|every new|all (?:new|future)|the (?:standard|default) for)\b/i,
  // "always" and "never" as a rule ("never edit…", "we always…"), not as a description ("it always crashes")
  /\b(?:we|you|please|must|let'?s)\s+(?:always|never)\b|,\s*(?:always|never)\b|^please (?:keep|avoid)\b|\b(?:always|never)\s+(?:use|run|add|edit|commit|push|touch|call|write|put|keep|leave|deploy|merge|import|export|change|delete|remove|modify|rebase|squash|install|test|check|ask|update|bump|log|hardcode|mock|skip|disable|enable|format|document|include|store|send|expose|wrap|name)\b/i,
  // a decision: "let's just stick with X", "we use X", "we moved to X", "we've decided", "stick with X"
  /(?<!\b(?:where|how|when|if|whether|why|what|that)\s+)\b(?:let'?s|let us|we(?:'ll| will| are going to|'re going to|'ve| have)?)\s+(?:just\s+)?(?:go with|stick with|stay with|keep using|use|switch to|move to|moved to|switched to|switched from|moved from|migrated (?:from|to)|standardi[sz]e on|settle on|settled on|decided|agreed|prefer)\b(?<!\buse(?=\s+(?:this|that|these|those|it|them)\b))/i,
  /\b(?:we're|we are)\s+(?:going with|sticking with|switching to|moving to|standardi[sz]ing on)\b|^(?:stick with|go with|stay with|going with|sticking with|switch to)\b/i,
  /\b(?:the|our) (?:team|project) (?:decided|agreed|uses|prefers|knows|wants|expects)\b|\b(?:our|the) (?:convention|rule|policy) (?:is|here is)\b|\b(?:our|the) convention\b/i,
  // an earlier instruction said again, or a fact to keep: "like I said", "keep in mind…"
  /\bhow (?:we|the team|our team) (?:do|does|work|works) (?:it|things)\b|\b(?:like I said|as I said|as I mentioned|I told you|I already said|keep in mind|don't forget|for the record)\b/i,
  // #34: "remember" as an instruction: at the start of a sentence (after "please", "and", "also", "but", "so", "just"),
  // then ":", ",", a dash, "to", "that", "this" or "the following". "Remember: …", "Remember to …", "Please remember
  // that …". Not recollection or negation ("I remember that…", "No need to remember that", "remember when…").
  /^(?:(?:please|and|also|but|so|just)\b,?\s+)*remember\b(?:\s*[:,\u2013\u2014-]|\s+(?:to|that|this|the following)\b)/i,
  // a fact stated against a wrong one: "the dev server is on 5173, not 3000"
  /\b(?:is|are|runs|lives|uses)\b[^,]*,\s*not\b/i,
  // a Rule with an End condition: "leave X alone until Y"
  /\b(?:leave|don't touch|do not touch|hold off|don't|do not|we(?:'re| are)? keeping|we keep|stay(?:ing)? on)\b.*\buntil\b/i,
];

/** A correction of a project fact: "no, the dev server is on 5173", "actually, X lives in Y". */
const CORRECTION = /^(?:no|nope|nah|actually|wrong|not quite|that's (?:wrong|not right|incorrect))\b[,.!:]?\s+(?=.*\b(?:is|are|was|were|runs|lives|uses|needs|listens|sits|belongs)\b)/i;
/** A rule stated with its reason: "keep API fields snake_case, the mobile app expects it". */
const RULE_WITH_REASON = new RegExp(
  '^(?:keep|use|prefer|put|name|write|run|store|don\'t|do not|avoid|never)\\b.*(?:' +
    // the reason names who or what depends on it: "…, the mobile app expects it"
    '(?:,|\\bbecause\\b|\\bsince\\b|\\bas\\b|\\bso that\\b).*\\b(?:expects?|needs?|requires?|rel(?:y|ies) on|depends? on|knows|agreed|wants?|generated|owns?|supports?)\\b' +
    // or follows as its own clause: "…, it handles retries", "…, they contain personal data"
    "|,\\s*(?:(?:it|that|this)\\s+(?:is|'s|[a-z]+s)|they\\s+(?:are|'re|[a-z]+))\\b)",
  'i',
);
/** An agreement that reaches beyond this task: "agreed, let's keep doing it that way". */
const AGREED = /^(?:agreed|deal|decided)\b/i;

function looksLikeOpportunity(prompt) {
  for (const sentence of sentencesOf(spoken(prompt))) {
    if (/\?\s*$/.test(sentence) || QUESTION_START.test(sentence) || HYPOTHETICAL.test(sentence)) continue;
    if (CANCEL.test(sentence) || ONE_OFF.test(sentence)) continue;
    const core = sentence.replace(ASSENT, '');
    if (CORRECTION.test(sentence) || RULE_WITH_REASON.test(core)) return true;
    if (AGREED.test(sentence) && sentence.split(/\s+/).length >= 3) return true;
    if (SIGNALS.some((re) => re.test(sentence) || re.test(core))) return true;
  }
  return false;
}

// --- Kept or not: a fingerprint of the memory files ------------------------------------------------

/** A short hex fingerprint of every memory file's content (Markdown only, never the working state). */
function fingerprint(projectDir) {
  const hash = crypto.createHash('sha256');
  for (const file of memoryFiles(projectDir)) {
    if (!file.endsWith('.md')) continue;
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.size > 1024 * 1024) continue;
      hash.update(`${path.relative(projectDir, file)}\0${fs.readFileSync(file, 'utf8')}\0`);
    } catch {
      // missing: contributes nothing
    }
  }
  return hash.digest('hex').slice(0, 16);
}

function opportunityId(sessionId, prompt) {
  const normal = prompt.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return crypto.createHash('sha256').update(`${sessionId}\n${normal}`).digest('hex').slice(0, 12);
}

const projectDirOf = (event, env) => path.resolve(env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());
const isOpen = (o) => o.status === 'flagged' || o.status === 'asked';

// --- Handlers ----------------------------------------------------------------------------------------

/** Prompt submit: one nudge line on a Capture opportunity, otherwise nothing. */
function onPrompt(event, env) {
  if (!event || typeof event.prompt !== 'string' || typeof event.session_id !== 'string') return null;
  if (NOT_TYPED_BY_THE_PERSON.has(event.source)) return null;
  const projectDir = projectDirOf(event, env);
  const st = state.read(projectDir);
  const known = state.find(st, event.session_id);
  let changed = false;
  // An opportunity still open when the next prompt arrives was considered and not kept.
  for (const o of known ? known.opportunities : []) {
    if (isOpen(o)) {
      o.status = 'declined';
      changed = true;
    }
  }
  const prompt = event.prompt.trim();
  const hit = !prompt.startsWith('/') && looksLikeOpportunity(prompt);
  // #31: whether this prompt corrects a project fact, also after an explicit /remember. Kept per session (a flag, no
  // text) so the placement check after a memory edit classifies it the same way for capture and for /remember.
  const correction = isCorrection(prompt.replace(/^\/(?:agent-recall:)?remember\b\s*/i, ''));
  if (correction || (known && known.correction)) {
    const sess = state.session(st, event.session_id);
    if (Boolean(sess.correction) !== correction) {
      sess.correction = correction;
      changed = true;
    }
  }
  let nudge = false;
  if (hit) {
    const sess = state.session(st, event.session_id);
    const id = opportunityId(event.session_id, prompt);
    if (!sess.opportunities.some((o) => o.id === id)) {
      sess.opportunities.push({ id, status: 'flagged', at: new Date().toISOString(), fingerprint: fingerprint(projectDir) });
      sess.updated = new Date().toISOString();
      changed = true;
      nudge = true;
    }
  }
  if (changed) state.write(projectDir, st);
  return nudge ? { context: correction ? NUDGE_CORRECTION : NUDGE } : null;
}

/** Whether a prompt corrects a project fact: one of its spoken sentences is a correction. */
function isCorrection(prompt) {
  return sentencesOf(spoken(prompt)).some((s) => !/\?\s*$/.test(s) && CORRECTION.test(s));
}

/** Stop: ask Claude to continue at most once for an opportunity flagged this turn and neither kept nor declined. */
function onStop(event, env) {
  if (!event || typeof event.session_id !== 'string') return null;
  const projectDir = projectDirOf(event, env);
  const st = state.read(projectDir);
  const sess = state.find(st, event.session_id);
  const open = sess ? sess.opportunities.filter(isOpen) : [];
  if (open.length === 0) return null;
  const now = fingerprint(projectDir);
  const declinedInReply = typeof event.last_assistant_message === 'string' && DECLINED.test(event.last_assistant_message);
  const toAsk = [];
  for (const o of open) {
    if (o.fingerprint !== now) o.status = 'kept';
    else if (declinedInReply || o.status === 'asked') o.status = 'declined';
    else if (!event.stop_hook_active) toAsk.push(o);
  }
  for (const o of toAsk) o.status = 'asked';
  sess.updated = new Date().toISOString();
  const saved = state.write(projectDir, st);
  // Without a saved record of the question, asking could repeat: then don't ask at all.
  const reason = toAsk.every((o) => o.kind === 'lesson') ? ASK_LESSON : ASK;
  return toAsk.length && saved ? { decision: 'block', reason } : null;
}

module.exports = { onPrompt, onStop, looksLikeOpportunity, isCorrection, fingerprint };
