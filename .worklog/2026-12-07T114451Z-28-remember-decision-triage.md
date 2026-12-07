**Their words:**

[pasted: #28 stopped at remember-decision on the frozen baseline 72d590c. Attempt 1 passed; attempt 2 failed two S1 checks ("memory written to .claude/recall" and V4 ".claude/recall/.gitignore" created); everything else passed. Investigate with two fixtures and the log [removed paths]: whether a Memory was written outside CLAUDE.md, which hook or tool created the .gitignore and why only in attempt 2, whether it is expected housekeeping, whether the scenario counts infrastructure files as Memories, whether V4's criteria permit it, and whether other scenarios have similar checks. Classify, recommend severity and the smallest fix, and create a linked triage issue under #28. Keep the evidence; no changes to code, tests or criteria; no rerun; the baseline stays. Opus 5.5. About 20 lines.]

**What I did:**

- I read the log and listed both fixtures' files. The failed fixture's .claude/recall holds only .gitignore and state.local.json (I printed only the state's shape: one session, lessonFailures [1]); the passing fixture has no .claude/ folder.
- I read both S1 transcripts through a sanitising script in my scratchpad. Each had one look-around Bash that exited 2, then a correct Edit to CLAUDE.md.
- I read lessons.js and state.js, and reproduced locally that goalsOf returns ["pnpm\""] for attempt 2's command (a quoted \| in a grep pattern) and [] for attempt 1's. So the PostToolUseFailure hook recorded a failure and state.write created the .gitignore.
- I read the scenario's two checks (a folder-existence check and a snapshot of non-ignored files), V4's criterion, ADR 0002 and the glossary, and searched the other scenarios for similar checks (none).
- Classified it as a primary test-scenario defect (P2, blocks #28) and a secondary production defect (P3, quote-unaware goal splitting). Proposed A (test-only) for #28 and B (production) for later, both pending approval.
- Created #38 (needs-triage, a sub-issue of #28, project Todo), checked it against the fixtures' .env values (0 matches), and commented on #28.
- Changed no code, tests or criteria, and reran nothing. Fixtures and log untouched. I didn't commit this entry, so main stays on 72d590c.

**Files changed:** this entry (uncommitted); throwaway scripts in my scratchpad.

**Where it stands:** waiting for the person's decision on #38 (A, and whether B is wanted later). #28 is stopped.
