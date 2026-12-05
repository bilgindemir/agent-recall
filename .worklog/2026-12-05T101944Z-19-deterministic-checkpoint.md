# #19 folder Scope: deterministic checkpoint, and the #17 version corrected

## Their words

> Ticket #30's technical completion is accepted. Terminal 1 will integrate and close it.
>
> Proceed with Ticket #19 — Folder-scoped memory and recall.
>
> Create a dedicated branch and worktree from the latest main.
>
> Follow the approved specification, ADRs, acceptance criteria and TDD workflow.
>
> Pay particular attention to:
> - Relevant folder-scoped Memories.
> - Exclusion of unrelated folder Memories.
> - Native Claude Code path-scoped rules.
> - Lifecycle-aware placement of evidence-dependent and temporary Memories.
> - Avoiding duplicate recall and unnecessary context consumption.
> - Compatibility with the existing recall dispatcher and lifecycle checks.
>
> Coordinate shared file changes with Terminal 1.
>
> Terminal 1 has exclusive ownership of the real-session testing window. Continue deterministic development only, without polling or background waiting.
>
> Preserve #31 as a separate follow-up and do not expand #19 into that scope.
>
> Confirm the Claude Code version used for your previous #17 verification and correct the evidence if necessary.
>
> Commit and push the deterministic checkpoint and report readiness for real-session verification.
>
> Do not merge independently or start #22 automatically. Provide a checkpoint within 30 minutes.

## What I did

- I created branch `feat/19-folder-scope` and worktree `../agent-recall-19` from origin/main 12adac2. Local main had one more commit, Terminal 1's unpushed work-log entry, so I left it out. I told Terminal 1 which shared files I would touch.
- **#17 version:** every kept transcript of the runs that verified #17 (8 fixtures, 22 transcripts, 2026-12-05 08:14 to 08:24 UTC) records Claude Code **2.1.337**. 2.1.337 was installed on 2026-12-04 at 22:28 local time.
  - The evidence said 2.1.336. I corrected the V6 and Capture (#17) rows, the capture boundary heading and the Seam 2 README, each marked as corrected.
  - I also corrected issue #31's body, which quoted the same runs.
  - I didn't edit earlier work-log entries.
- **#19, test first:** I wrote 16 Seam 1 tests, saw 14 fail, then wrote `solution/scripts/lib/folder.js`.
  - A checkable folder Memory in the recall store (`scope=<glob>`) comes back right after a file tool or shell command touches its folder, or a shell command matches its Cues. It is stated as a reminder, never prevention.
  - A rules file's Memory is left to native loading for file tools. It is added only after a shell command, and not if it was already loaded natively in the session.
  - Each Memory comes back once per session, the most specific first, at most three, and only after recall's lifecycle checks.
- I added a 17th test for a prompt Cue followed by a tool call, and made recall record what the prompt brought, so the next tool call doesn't bring it again.
- Two of my own test expectations were wrong; the code was right, and I fixed the tests.
- I checked each rule by breaking it. Three breaks survived at first: two pieces of redundant code, which I simplified, and one test gap, which I closed. Now every break fails a test.
- Cost: about 36 ms per file-tool call.
- Other changes:
  - `hooks.json`: the PostToolUse matcher now also matches the file tools.
  - `agent-recall.js`: new parts for PostToolUse and SessionStart.
  - The remember skill: one paragraph on `scope=<folder glob>` and command Cues for checkable folder Memories.
- Lifecycle placement was already guarded: an End condition or evidence outside `.claude/recall/` is denied, rules files included. I didn't touch #31's scope (how Claude files Memories).
- I merged origin/main d112e6e (with #30 and #21) with a normal merge commit. I resolved the conflict in `build-verification.md` by keeping both sides and reapplying the version correction, as Terminal 1 asked.
- `npm test` 201/201; both `claude plugin validate` runs pass.
- I wrote two Seam 2 scenarios but did not run them: `native-rules` (V1 per route, V3 for rules files) and `folder-scope` (job 3 P1, P4, N2). I ran no real sessions.

## Files changed

- `solution/scripts/lib/folder.js` (new)
- `solution/scripts/lib/recall.js`
- `solution/scripts/agent-recall.js`
- `solution/hooks/hooks.json`
- `solution/skills/remember/SKILL.md`
- `tests/folder-scope.test.js` (new)
- `tests/fixtures/events/post-tool-read.json` (new)
- `tests/seam2/scenarios/folder-scope.js` (new)
- `tests/seam2/scenarios/native-rules.js` (new)
- `tests/seam2/README.md`
- `docs/acceptance/build-verification.md`
- this entry
- Outside the repo: issue #31's body (the version line).

## Where it stands

The deterministic checkpoint is pushed. #19 is not finished: V1, V3 for rules files, and the job 3 Seam 2 runs need the real-session window, which Terminal 1 owns.
- The scenarios are ready to run.
- Until V1 runs, the file tools are assumed to load rules natively and the shell not.
- Not merged into main; #22 not started.
