'use strict';
// Deterministic prompt-Cue matching (no model calls). A Cue is a short phrase written when the Memory was
// kept, several per Memory to cover paraphrases ("release notes", "what changed", "changelog"). A Cue matches
// when its words appear in the prompt next to each other and in the same order, after light normalisation
// (case, punctuation, plural and tense endings). Sharing one word with a Cue is not a match.
// #23 (approved 2026-12-05): the normalisation also undoubles a final consonant before -ing or -ed ("running" is
// "run"), and skips filler words (articles, demonstratives, possessives) on both sides, so "running tests" matches
// "Run the tests." Negation, prepositions and particles are never filler, word order still counts, and a Cue that
// is a single word once its filler is skipped still needs its exact phrase: no single-word matching is added.

const FILLER = new Set(['a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'our', 'your', 'its', 'their']);
const STOP = new Set(['a', 'an', 'the', 'of', 'for', 'to', 'in', 'on', 'and', 'or', 'with', 'at', 'by', 'is', 'are', 'be', 'it', 'this', 'that', 'what', 'we', 'our', 'up']);

/** A crude, consistent stem: the same function runs on Cues and prompts, so only consistency matters. */
function stem(word) {
  let w = word;
  for (const suffix of ['ing', 'ed', 'es', 's']) {
    if (suffix === 's' && w.endsWith('ss')) continue; // pass, class, process: not plurals (#23)
    if (w.length > suffix.length + 2 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length);
      // A doubled final consonant before -ing or -ed: running is run, stopped is stop. Never l, s, z or f
      // (calling, passing, buzzing, stuffed keep theirs), and never down to two letters (adding is add).
      if ((suffix === 'ing' || suffix === 'ed') && w.length >= 4 && /([b-df-hj-np-tv-z])\1$/.test(w) && !/(?:ll|ss|zz|ff)$/.test(w)) w = w.slice(0, -1);
      break;
    }
  }
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

function tokens(text) {
  return (String(text).toLowerCase().match(/[a-z0-9]+/g) || []).map(stem);
}

/** The tokens with filler words left out, judged on the word as written. */
function coreTokens(text) {
  return (String(text).toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => !FILLER.has(w)).map(stem);
}

function containsSequence(haystack, needle) {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  outer: for (let i = 0; i + needle.length <= haystack.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) if (haystack[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/**
 * How well a prompt matches a list of Cues: { cues, words } = the number of Cues that matched and their
 * content words (stop words left out), or null when none matched.
 */
function matchCues(prompt, cues) {
  const words = tokens(prompt);
  const core = coreTokens(prompt);
  let matched = 0;
  let content = 0;
  for (const cue of cues) {
    const cueWords = tokens(cue);
    if (cueWords.length === 0 || cueWords.every((w) => STOP.has(w))) continue;
    const cueCore = coreTokens(cue);
    // As written, or with filler skipped on both sides when the Cue keeps at least two words without it.
    if (containsSequence(words, cueWords) || (cueCore.length >= 2 && containsSequence(core, cueCore))) {
      matched += 1;
      content += cueWords.filter((w) => !STOP.has(w)).length;
    }
  }
  return matched ? { cues: matched, words: content } : null;
}

module.exports = { matchCues, tokens };
