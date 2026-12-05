# #22: follow-up issue #32 filed; ready for clean-files when the window is allocated

## Their words

> The #22 deterministic checkpoint at e901812 is accepted.
>
> I approve filing Option A as a separate follow-up issue.
>
> The issue should cover:
> - Targeted line-range retrieval for Expired, Stale, leftover and conflicting Memories.
> - Avoiding whole-store reads and unnecessary context exposure.
> - Avoiding retirement requests during unrelated tasks.
> - Verification that partial-file reads support subsequent visible edits.
> - Preservation of human approval, lifecycle checks and security boundaries.
>
> Record the measured evidence from #19.
>
> Do not implement Option B or change the storage architecture.
>
> Accept duplicate native loading as a documented platform limitation.
>
> The clean-files scenario verification is approved, subject to explicit allocation of the real-session testing window.
>
> Once authorized:
> - Run clean-files once.
> - Repeat once if successful.
> - Verify zero persisted canaries.
> - Run the full deterministic suite and both plugin validations.
> - Commit and push the verified checkpoint.
>
> For now, do not run real sessions, poll Terminal 1 or start implementing the follow-up issue.
>
> Coordinate shared files with Terminal 1, particularly guard.js and the conflict handling needed by #24.
>
> Report readiness and stop.

## What I did

- I filed #32 on `bilgindemir/agent-recall`: "Notices that lead to a memory edit expose unrelated Memories: targeted line ranges, no retirement requests mid-task".
  - It is labelled `needs-triage` and linked as a sub-issue of #12.
  - `gh` 2.46 has no `--parent`, so I linked it through the sub-issues API.
  - It covers the five points asked for, and records #19's measured evidence per attempt: Claude read the store in 12 of 23 sessions and tried 11 edits, all refused.
  - Option B and the duplicate native loading are listed as not in scope.
- In `build-verification.md`, I recorded that the person accepted the duplicate native loading as a documented platform limitation. I replaced the "possible fix" line with a pointer to #32.
- Full suite 230/230; both plugin validations pass.
- I pushed `feat/22-clean-files`.
- I sent Terminal 1 one message: #32 is filed, I'm stopped, and I'll run `clean-files` only once the window is allocated. The guard.js change and the conflict-flag interface had already been sent.
- I ran no real sessions, didn't poll Terminal 1, and didn't start #32.

## Files changed

- `docs/acceptance/build-verification.md`
- this entry
- Outside the repo: GitHub issue #32, created and linked under #12.

## Where it stands

Stopped, ready for real-session verification.
- `clean-files` waits for the real-session window to be explicitly allocated.
- Then: one run; a second if the first passes; zero canaries; the suite and both validations; commit and push.
