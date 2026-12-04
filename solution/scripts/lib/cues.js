'use strict';
// Deterministic prompt-Cue matching (no model calls). A Cue is a short phrase written when the Memory was
// kept, several per Memory to cover paraphrases ("release notes", "what changed", "changelog"). A Cue matches
// when its words appear in the prompt next to each other and in the same order, after light normalisation
// (case, punctuation, plural and tense endings). Sharing one word with a Cue is not a match.

const STOP = new Set(['a', 'an', 'the', 'of', 'for', 'to', 'in', 'on', 'and', 'or', 'with', 'at', 'by', 'is', 'are', 'be', 'it', 'this', 'that', 'what', 'we', 'our', 'up']);

/** A crude, consistent stem: the same function runs on Cues and prompts, so only consistency matters. */
function stem(word) {
  let w = word;
  for (const suffix of ['ing', 'ed', 'es', 's']) {
    if (w.length > suffix.length + 2 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

function tokens(text) {
  return (String(text).toLowerCase().match(/[a-z0-9]+/g) || []).map(stem);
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
  let matched = 0;
  let content = 0;
  for (const cue of cues) {
    const cueWords = tokens(cue);
    if (cueWords.length === 0 || cueWords.every((w) => STOP.has(w))) continue;
    if (containsSequence(words, cueWords)) {
      matched += 1;
      content += cueWords.filter((w) => !STOP.has(w)).length;
    }
  }
  return matched ? { cues: matched, words: content } : null;
}

module.exports = { matchCues, tokens };
