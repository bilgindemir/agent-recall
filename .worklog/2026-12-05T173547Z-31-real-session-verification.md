# #31 real-session verification: stopped on a #23 P1 failure

## Their words

> The #31 deterministic checkpoint at 669447a is accepted.
>
> Do not introduce the proposed write-time blocking policy yet. First establish whether the deterministic placement advice achieves reliable correction in real sessions.
>
> Your verification plan is approved, subject to explicit allocation of the testing window.
>
> Once authorized, run:
> - capture-missed, twice consecutively;
> - lessons, including P2, twice consecutively;
> - clean-files, twice consecutively.
>
> Verify:
> - Evidence-dependent commands are ultimately stored with valid evidence.
> - Folder-specific Rules do not remain globally applicable.
> - Project-fact corrections become one Lesson rather than a Decision.
> - Stable project-wide Decisions remain unaffected.
> - Incorrect intermediate placement is corrected through visible edits.
> - No duplicate or contradictory Memories remain.
> - Zero persisted canaries.
>
> Distinguish correct initial placement from successful post-write correction and ignored corrective advice.
>
> Reconcile the branch with the latest main before final integration verification.
>
> Preserve the agreed execution timeouts and stop on unexpected failures.
>
> For now, do not run real sessions, poll Terminal 1, introduce new blocking policies or start #32.
>
> Report readiness and stop.

> You now have exclusive ownership of the real-session testing window.
>
> Proceed with the previously approved #31 verification plan.
>
> Reconcile your branch with the latest main, including #22, #24 and #25, using a normal merge commit.
>
> Run capture-missed first, followed by lessons and clean-files, requiring two consecutive passes for each applicable scenario.
>
> Verify correct evidence-dependent placement, folder Scope, Lesson classification, stable project-wide Decisions and zero persisted canaries.
>
> Distinguish correct initial placement from successful post-write correction.
>
> If Claude ignores the corrective advice, stop and report the specific failure before proposing a deterministic blocking policy.
>
> Maintain the agreed execution timeouts.
>
> Run the full deterministic suite and both plugin validations.
>
> Commit and push the verified checkpoint, release the testing window and report readiness for integration and #23 closure.
>
> Do not merge independently or start #32.

## What I did

- **Merges.** I merged main (e7f40eb) into `feat/31-placement` with a normal merge commit (60b807c). Later I merged the newer main (973e7bf) as c9beb4a. The second merge had a conflict in `agent-recall.js`: both sides added one PostToolUse part. I kept both, #25's `onLapse` and then #31's placement.
  - My chained command ran that second merge even though the trial merge had just shown the conflict. Separately, a stray `git checkout origin/main --` of mine detached the #31 worktree's HEAD. The tree was clean, so I switched back to the branch and nothing was lost.
- **Scenario checks.** I added `tests/support/placement-checks.js` and #31 checks to `capture-missed`, `lessons` (P2: nothing still saying 3000) and `clean-files` (the migrations Rule scoped to `migrations/`). Each check's verdict is the final state, and a printed line says how the session got there. I dry-checked them both ways on sample files and committed them (a43dc07) before any real session.
- **Real sessions on a43dc07**, with `--timeout 300` per session and `timeout 900` per attempt, one attempt per run. Fixtures kept:
  - `capture-missed` passed 2 in a row (`2OOWRK`, `pSfHYu`);
  - `lessons` passed 2 in a row (`lJXu66`, `q5cBef`);
  - `clean-files` passed 2 in a row (`6zemi7`, `Nbm0XE`).
  - Every session placed its Memory right on the first edit. The plugin gave no placement advice, so following or ignoring advice was never observed. No canary was found.
- **The replay.** I replayed every real memory edit through the check, unchanged and with the target moved to CLAUDE.md. It never threw. It also showed a gap: the guard lets an entry with a folder or task Scope into the CLAUDE.md block, where the Scope means nothing, and my check missed that. I fixed it test-first: one test, RED, then GREEN. Breaking the new rule 3 ways makes a test fail each time. Committed as 77df032.
- **Rerun on 77df032.**
  - `capture-missed` passed 2 more in a row (`xqbKLw`, `Y90SdN`).
  - `lessons` attempt 3 failed (`8bG4l9`), and my script stopped there. P2 passed. P1 failed: in S1, Claude wrote a free-form note into `.claude/recall/` without the remember skill and with no metadata line, the guard allowed it, and so S2 recalled nothing.
  - I confirmed #31 had no part in it: the guard and lessons code are unchanged from main, and the session shows no placement advice.
  - I didn't retry. `clean-files` wasn't rerun.
- **Another finding.** In `lessons` attempt 2, the guard accepted `session=868f21a-`, which isn't hex.
- **Suite and docs.** Suite 288/288 on the merged branch; both plugin validations pass. I recorded the results, the failed attempt and both findings in `build-verification.md`.
- I committed, pushed the branch, and told Terminal 1 that the window is released.
- I didn't add any blocking policy, start #32, or merge into main.

## Files changed

- `solution/scripts/lib/placement.js`, `solution/scripts/agent-recall.js` (merge resolution)
- `tests/placement.test.js`, `tests/support/placement-checks.js` (new), `tests/seam2/scenarios/capture-missed.js`, `tests/seam2/scenarios/lessons.js`, `tests/seam2/scenarios/clean-files.js`
- `docs/acceptance/build-verification.md`
- this entry

## Where it stands

Stopped on an unexpected failure; waiting for the person.
- Real sessions placed every Memory correctly on the first try, and all checks of #31's own behaviour passed in every attempt.
- The advice path is verified only at Seam 1.
- `lessons` didn't get 2 passes in a row on the final commit, because #23's P1 failed once.
- #23 shouldn't be closed on this evidence until that guard gap is decided.
- The window is released.
