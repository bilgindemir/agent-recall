**Their words:**

[pasted: #19's checkpoint accepted, not to be merged until Terminal 2 finishes real-session verification; release the window to Terminal 2; Option 1 approved for #23 with strict boundaries, about 25 lines: TDD fix for compound commands that mask an earlier failure; recognise explicit, reliable evidence such as a reported non-zero exit status; words like "error" or "failed" never count; ambiguous output treated conservatively; never persist raw output, errors or secrets; keep the confirmed-recovery requirement and the protections against false learning, unrelated successes and transient failures; no new blocking authority; full suite and both validations; confirm the status of #21, #30 and ADR 0005 with their real-session evidence; commit and push; no real sessions, no polling, no other ticket.]

**What I did:**

- I told Terminal 2 the window is theirs, and that I won't merge #19 before their real-session verification.
- Test first: 5 new Lesson tests (3 red at first):
  - `make test; echo "exit=$?"` and its recovery give the nudge, with no output kept;
  - `|| echo … $?` and single-quoted reports;
  - "error"/"failed" in ordinary output is no failure;
  - ambiguous reports (several goals, missing/repeated line, another variable) count as neither failure nor success;
  - transient, missing-program, code-changed and unrelated filters still apply.
- I added maskedStatus to lessons.js. It reads only the line printed by the command's own `echo … $?`, matched to that echo's template, and attributes it to exactly one goal. A reported 0 after an &&-only list means all succeeded. A masked failure is recorded with the same hex-only record as a hook-reported one. Nothing returned is new; no blocking.
- npm test 189/189; both plugin validations pass. Docs: build-verification "Lessons (#23)" and the Seam 2 README say it's corrected at Seam 1, not yet re-run.
- I checked the tracker: #21 and #30 closed and Done; #23 open, In Progress; ADR 0005 in main since 12adac2.
- I left the lessons scenario's check "the failure reached the PostToolUseFailure hook" unchanged. If Claude masks the status again, it fails even when the fix works. That's for the person to decide.

**Files changed:** solution/scripts/lib/lessons.js, tests/lessons.test.js, docs/acceptance/build-verification.md, tests/seam2/README.md, this entry and the previous one (19-checkpoint-relayed).

**Where it stands:** the #23 correction is done deterministically and pushed. Its real-session re-run waits for the window, now Terminal 2's. #23 stays open.
