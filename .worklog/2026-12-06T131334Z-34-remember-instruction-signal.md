**Their words:**

[pasted: the freeze is lifted for #34 only. A minimal, test-first implementation per triage-34-35-36.md: claim #34 and update its project status; a branch from current main; failing deterministic tests first; recognise explicit Remember instructions ("Remember: …", "Remember to …", and the existing "Remember that …"); keep existing capture behaviour; exclude questions, recollection, negated and other non-memory uses; verify the nudge and the safety net, keeping it at-most-once; no dependencies, architecture, broader semantic matching or network calls; not #35 or #36. Full suite, validation, ./check. Report the root cause and changes, failing-before and passing-after evidence, positive and negative cases, regression results, changed files and SHA, and the commands and prompts for real-session acceptance. Opus 5.5 for implementation and live verification; keep the Haiku failure evidence; more Haiku testing needs approval. Don't merge or close #34 until acceptance is reviewed. #32, #33, #35, #36 stay frozen. About 25 lines.]

**What I did:**

- I assigned #34 to the person's account (project status In Progress) and created branch feat/34-remember-instruction from main 441c991.
- Test first, in tests/capture.test.js: 4 #34 tests with 12 positive and 14 negative prompts, the nudge, and the safety net (once, never while active, nothing after a kept Memory).
  - Before the fix, 3 of 4 failed: "should nudge: Remember: start the database …", "no output for: I remember that the build was slow.", and the safety net with no nudge.
- The fix in lib/capture.js: one start-anchored "remember" instruction signal. It replaces the bare "remember that" in an existing signal, which used to match recollection and negation ("I remember that…", "No need to remember that.").
- After: 4/4 pass; npm test 324/324; both validations pass; ./check passes. I checked the recogniser on all 57 Seam 2 scenario prompts: none changes classification against main.
- I added the tests/seam2/scenarios/remember-instruction.js acceptance scenario (the H6 prompt, the nudge, kept once, recalled next session; kind, Scope, commands run and safety net recorded only) and 2 tests for it. Not run.
- No real sessions; not merged; #34 not closed.

**Files changed:** solution/scripts/lib/capture.js, tests/capture.test.js, tests/seam2/scenarios/remember-instruction.js, tests/remember-instruction-scenario.test.js, this entry.

**Where it stands:** on the branch, pushed; waiting for the person's real-session acceptance with Opus 5.5 and their review before any merge.
