# #19 folder Scope: bounded real-session verification

## Their words

> The #19 deterministic checkpoint at 22f775a is accepted.
>
> You now have exclusive ownership of the real-session testing window.
>
> Proceed with bounded real-session verification:
>
> 1. Run native-rules to establish actual Claude Code behaviour for each supported tool route.
> 2. Record which routes trigger native loading and which require plugin-assisted recall.
> 3. Correct the route assumptions if necessary, using TDD.
> 4. Run folder-scope twice consecutively.
> 5. Verify relevant recall, unrelated-memory exclusion, lifecycle checks, overlapping Scopes and duplicate prevention.
> 6. Verify zero persisted canaries.
>
> Pay particular attention to the distinction between recall before an action and a reminder after an action. Do not claim that a post-tool reminder prevented the initial action.
>
> Record the exact Claude Code version and V1/V3 verification results.
>
> Maintain the agreed execution timeouts. Stop on unexpected failures rather than entering repeated retry cycles.
>
> Commit and push the verified branch, release the testing window and report readiness for integration.
>
> Do not merge independently or start #22 automatically.

## What I did

- I ran `native-rules` once on Claude Code **2.1.337** (Haiku, acceptEdits, 300 s per session, 900 s per attempt, kept fixture `wE9bU4`, about $0.011). From the transcripts:
  - Each session used exactly the intended tool.
  - The rule loaded natively on Read, Write of a new file, Edit and NotebookEdit (both after the Read they need), plain `cat` and plain `head`. It did not load on `sed -i`.
  - On every route, the rule arrived as a `nested_memory` attachment **after** the tool result.
  - V3: the rule's HTML comment never reached the model.
- Route correction, test first: my code had assumed no shell command loads rules natively, so it would have injected a rules file's Memory a second time after `cat` or `head`. I wrote 2 tests (1 failed), then made a plain `cat` or `head` count as native. Breaking the new rule makes tests fail. 203/203. Committed as 8a5805a before any `folder-scope` run.
- I extended `folder-scope` to check from the transcript:
  - that the Rule loaded before the write in S1;
  - that the `sed -i` ran (nothing prevented) and the reminder came once, after it, with no native load as well;
  - each Rule once;
  - that an Expired Rule is never recalled.
- `folder-scope` attempt 1 (kept `KICFKF`): PASS, 28 checks, zero canaries, about $0.011.
- `folder-scope` attempt 2 (kept `juFODI`): FAIL, 2 checks (S2 exclusion, S4 Expired).
  - I stopped there and did not retry.
  - From the transcripts: the session-start Expired nudge (#20) led Claude to Read `.claude/recall/rules.md` itself, so every entry reached the model as file content.
  - The plugin recalled no other folder's Rule and never the Expired one.
  - Claude's attempt to remove the Expired entry was refused by Claude Code as a "sensitive file" in acceptEdits (#27).
- I narrowed those two checks to what the plugin recalls and what Claude Code loads natively, read from the transcript.
  - Replayed on both kept attempts, they pass in both docs sessions and fail in every session where a Rule was recalled, so they can fail.
  - I did not re-run live.
- I recorded the version, V1, V3, the timing and both attempts in `build-verification.md`, ADR 0001 (the verified load-order note) and the Seam 2 README.
- Main moved to 46f103d. I didn't merge it. A trial merge conflicts only in `build-verification.md`.
- I told Terminal 1 the window is released. I didn't start #22.

## Files changed

- `solution/scripts/lib/folder.js`
- `tests/folder-scope.test.js`
- `tests/seam2/scenarios/folder-scope.js`
- `tests/seam2/scenarios/native-rules.js`
- `tests/seam2/README.md`
- `docs/acceptance/build-verification.md`
- `docs/adr/0001-hybrid-memory-storage-in-the-project.md`
- this entry
- Kept fixtures in /tmp: `wE9bU4`, `KICFKF`, `juFODI`.

## Where it stands

Not finished: waiting for the person.
- Verified: V1 and V3, and job 3 once (attempt 1).
- Job 3 has not passed twice in a row live. Attempt 2 failed on a scenario confound, and the narrowed checks have only been replayed on recorded transcripts. A re-run of `folder-scope` twice needs their go-ahead.
- Open:
  - for the uncovered `sed -i` route, a rules file's Memory comes back only after the command (no prompt-Cue fallback for rules files yet);
  - the Expired nudge makes Claude read the whole store (#20 follow-up).
- The testing window is released.
