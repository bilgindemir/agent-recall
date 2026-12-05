**Their words:**

[pasted: acceptance of #21's deterministic part as an interim checkpoint, about 15 lines. Keep #21 open; when Terminal 2 releases the window, run P2, P3, P5 and P7; if auto mode blocks writes to the recall folder, document the limitation and move the checks to #27, never reporting them as passed; verify Stale Memories are excluded, obsolete instructions not followed, and Revalidation keeps one authoritative Memory; run regressions, canary search, docs and work log; report results and readiness for #20; don't start another ticket.]

(Then the person interrupted my turn while the staleness scenario was finishing.)

**What I did:**

- Terminal 2 released the window (its fixture, transcripts and plugin data cleaned up, by its own report). I probed `-p --permission-mode auto`: a direct Write to .claude/recall/ landed, and Claude's own Skill call to remember was allowed (the guard asked for the fingerprint, Claude resubmitted, the write landed). I sent Terminal 2 these results and deleted my two probe fixtures and their transcripts.
- Staleness scenario, run 1 FAIL: Haiku ran `make test` "to confirm", and never revalidated. Test-first, I tightened the Stale correction: "edit that entry now" (the visible edit is the proposal) and "don't run commands from them". I aligned the skill's Revalidation wording. 117/117 tests pass, and validation passes.
- Run 2 FAIL (kept with --keep): the transcript showed Haiku again ran `make test`, then tried to retire the entry. The auto-mode classifier DENIED that edit: "Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Destructive or Unwanted Actions]". The update edit in S3 landed. I made the fixture's rename consistent (package.json and a commit).
- Runs 3+4: everything passed except "the broken command never ran" (Haiku ran `make test` as a check). Stronger wording ("not even to check it…"), runs 5+6: attempt 1 PASS, attempt 2 FAIL on the same check. Canary search passed in every session.

**Files changed:** solution/scripts/lib/recall.js, solution/skills/remember/SKILL.md, tests/staleness.test.js, tests/seam2/scenarios/staleness.js (all uncommitted), this entry.

**Where it stands:** interrupted by the person; not finished. #21 stays open. The kept fixture /tmp/agent-recall-fixture-asPNU9 and its transcripts are still there. I haven't yet told Terminal 2 that the window is free.
