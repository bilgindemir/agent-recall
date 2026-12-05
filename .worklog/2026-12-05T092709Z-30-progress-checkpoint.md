# #30 secret phrasings and #31 follow-up: progress checkpoint

## Their words

> Ticket #17's technical completion is accepted. Terminal 1 will integrate it into main.
>
> Proceed with Ticket #30 — Secret guard misses passwords not phrased as an assignment.
>
> Create a separate branch and worktree from the latest main, coordinating with Terminal 1.
>
> Follow the approved TDD workflow and use the reproducible secret-recognition exploration as the baseline.
>
> Verify improvements against previously missed password phrasings while preserving legitimate memory writes and minimizing false positives.
>
> Ensure prevention occurs before persistence, not merely through post-write cleanup.
>
> Also create a separate follow-up issue for the automatic capture placement and classification inconsistencies. Record the real-session evidence, prioritize the evidence-dependent storage problem and link it as a blocker for #29.
>
> Do not fix that separate issue within #30.
>
> Terminal 1 owns the real-session testing window. Continue deterministic development without polling or waiting in the background.
>
> Report the deterministic results, security coverage improvements, remaining limitations and readiness for real-session verification.
>
> Preserve all work-log entries and do not merge independently.

> Provide an immediate progress checkpoint for #30.
>
> Report:
> - Current implementation status.
> - Completed and outstanding acceptance criteria.
> - Latest deterministic test results.
> - Secret-recognition improvements and false-positive findings.
> - Current commit and uncommitted changes.
> - Whether you are ready for real-session verification.
> - Status of the memory-placement follow-up issue.
>
> Preserve all existing work.
>
> Do not start another testing cycle or additional implementation until I review your checkpoint.

## What I did

- I created branch `feat/30-secret-phrasings` and worktree `../agent-recall-30` from main at ccb0a92, and told Terminal 1 which files I would touch.
  - Terminal 1 later told me #17 was merged into main and #20 landed (main at c436284). Neither touches `secrets.js` or `guard.js`.
  - Terminal 1 also wrote that the real-session window was mine "by the person's decision". I didn't act on that, because the person told me Terminal 1 owns it. I ran no real sessions.
- I filed #31 for the capture placement and classification findings, with the real-session evidence and the evidence-dependent storage problem as the priority. It is a sub-issue of #12 and listed as a blocker of #29.
- I re-ran the exploration on main as the baseline, then fixed 10 designed phrasings and 12 held-out phrasings before writing any code. These are committed as 66b7903; the held-out set is measured only.
- I wrote `tests/secret-phrasings.test.js` (7 tests) first and saw 5 of them fail.
- I then added a prose layer to `secrets.js` (`findSecrets` and `redactSecrets`), shared by the guard, the sweep, the watch, recall and the evidence check.
- I moved the seeded value generator to `tests/support/secret-values.js`. The exploration's output is byte-identical after the move.
- I found and fixed one regression miss, a capitalised letters-only value. The fix was narrowed by context after it produced false positives on title-case headings.
- I measured false positives against the old recogniser:
  - on three local corpora (the repo, npm's source, `/usr/share/doc` and man pages; about 2.0 million lines), then fixed what they showed: troff escapes, compounds like `--export-secret-key`, HTML entities, dotted names, slash-joined words;
  - once on unseen text (man3, man7, Python 3.14's standard library; 597k lines), without tuning: 1 false positive and 1 borderline case.
- The person stopped my worst-case timing run before it ran. I made no change after that.

## Files changed

- Committed (66b7903): `tests/explore/secret-recognition.js`, adding the designed and held-out sets.
- Not committed:
  - `solution/scripts/lib/secrets.js`, `tests/explore/secret-recognition.js`;
  - new: `tests/secret-phrasings.test.js`, `tests/support/secret-values.js`;
  - this entry.
- Outside the repo: GitHub issue #31, created and linked.

## Where it stands

Not finished; paused for the person's review.
- `tests/secret-phrasings.test.js` passes 7/7. The last full-suite run passed 124/124, but it predates the final narrowing of the recogniser.
- Not done yet:
  - worst-case timing;
  - merging the current main;
  - the docs updates (exploration write-up, build-verification);
  - commit and push;
  - deciding about the 7 held-out phrasings that are still missed.
- Not ready for real-session verification yet.
