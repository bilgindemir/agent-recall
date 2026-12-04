**Their words:**

[pasted: their decisions on F round 2, about 45 lines. Q7: accept; evidence-dependent memories are validated before injection and stored in the recall store; the CLAUDE.md block holds only stable, always-relevant memories needing no checks; update ADR 0001. Q8: accept conditionally; native folder rules only where validation before loading is verified, otherwise the recall store; don't generalise the nine headless tests; verify interactive, resumed, shell and compaction during the build; quarantine keeps one memory, is guarded, and leaves user text alone. Q9: accept; remove from future recall, correct at the earliest opportunity, revalidate, obsolete rules must not block; document that injected context can't be removed. Coordination: reconcile with E, G, H; evidence-dependent lessons not automatically in CLAUDE.md; include the PreToolUse advice-timing limitation; expiry must work without state; keep provenance on moves. Restate round 1 Q1-Q6 for explicit approval and don't infer it. No extra research unless blocking. Then reconcile the ADRs, scenarios and map, close F, and move on.]

**What I did:**

- I pulled main (f977270 from their other session) and read that session's G work-log entry. It records the timing fact: a PreToolUse hook's added context reaches Claude after the tool runs, and there's no pre-action advice for Bash without denying. That fact is on #6.
- I restated F round 1, Q1 to Q6, for explicit approval, adjusted for their round 2 answers and the timing fact. Q3 now says expired rules never block and work without state. Q4 covers moves keeping provenance. Q6 has a table of which check points can act before Claude does. I didn't treat any of it as approved.
- I made no file changes and didn't close F.

**Files changed:** this entry only.

**Where it stands:** Waiting for their explicit approval of F Q1 to Q6. Round 2 (Q7 to Q9) is approved.
