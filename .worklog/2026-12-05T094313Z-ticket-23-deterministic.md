**Their words:**

[pasted: acceptance of #20, about 25 lines. Release the window to Terminal 2; start #23 (Lessons from recovered failures) despite #21 open, recording the authorization on #23 and keeping the #21 dependency for final acceptance; follow spec, ADRs, criteria and TDD; attention to recovered failures, transient failures, actionable Lessons with provenance and why, placement and evidence, no duplicate or contradictory Lessons, Lessons never blocking; reuse capture, recall and lifecycle; keep job 4 P4 unchanged and record its relation to #21's P2; deterministic only, no real sessions, no polling, no P2 workaround; commit and push; report readiness for real sessions; don't start another ticket.]

**What I did:**

- I messaged Terminal 2 that the window is released and which shared files #23 touches. On #23 I recorded the authorization, the kept #21 dependency, and that job 4 P4 is unchanged and shares P2's open problem (no workaround). I claimed #23 and set it In Progress.
- I read from the installed Claude Code (2.1.337) that a PostToolUseFailure hook exists, with tool_input, error ("Exit code N…") and is_interrupt, and accepts additionalContext. Not yet seen in a real session.
- Test first: tests/lessons.test.js (13 tests; 11 red at first) covers:
  - P1 (with the Stop safety net at most once), a different way to run the same goal, and a kept Lesson not asked about again;
  - N1: a single failure, an unchanged retry, a typo, a missing program, an interrupted command, a network blip;
  - N2, N3 (a code fix), no working state, and T3/N4 (state holds only hex ids, no token, command or output);
  - recall before the first attempt, P4 Stale through the lifecycle, N5 never blocks, and bounded state.
- I built lib/lessons.js and wired PostToolUseFailure (Bash) plus a second PostToolUse part. capture.js only gained an exported fingerprint and a Lesson-specific Stop question for Lesson opportunities. Then the skill, test first: a "Keep a Lesson" section.
- I wrote the lessons Seam 2 scenario (P1 across sessions, P2) and documented it; not run. npm test 162/162, both validations pass; the new hooks take about 30–40 ms.

**Files changed:** solution/scripts/lib/{lessons,capture}.js, solution/scripts/agent-recall.js, solution/hooks/hooks.json, solution/skills/remember/SKILL.md, tests/lessons.test.js, tests/remember.test.js, tests/fixtures/events/post-tool-failure-bash.json, tests/seam2/scenarios/lessons.js, tests/seam2/README.md, this entry.

**Where it stands:** the deterministic part of #23 is done and pushed. Real-session checks (P1, P2, twice in a row) wait for an allocated window. Final acceptance also waits on #21 (P2).
