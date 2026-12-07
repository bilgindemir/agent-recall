## Their words

[pasted: approval of the #42 root-cause analysis and of a narrow same-baseline diagnostic exception for #28 run 4, about 20 lines. It said to keep baseline 61ee41c and `native-rules.log` as FAIL 0/2, and to accept native-rules as a completed diagnostic: six covered routes, `sed -i` uncovered, 68/70 assertions, zero canaries. V3 is positively verified only in the 12 sessions where native loading occurred. folder-scope 2/2 is the fallback verification, and the other accepted scenarios stay accepted. Isolation must pass 2/2 before scenario 18. Record the exception on #42 and #28, and defer the plan-28.md and build-verification.md updates until run 4 completes. Don't modify code, tests or assertions, commit work-log entries, rerun native-rules or start regression. Keep #42 open, and use Opus 5.5.]

## What I did

- I confirmed that local and remote main are both still at 61ee41c, and that the working tree holds only the uncommitted earlier work-log entry.
- I posted the approved exception on #42 and a run 4 status summary on #28.
  - Both comments carry the person's V3 correction: 12 sessions positively verified, and in the 2 `sed -i` sessions neither marker reached the model.
  - Both say isolation must pass 2/2 on 61ee41c before scenario 18, and that the docs are deferred.
- Before posting, I checked both comments against the kept fixtures' `.env` values: no hits.
- #42 stays open. I ran no sessions, changed no repository file other than this entry, and committed nothing.

## Files changed

- `.worklog/2026-12-07T203530Z-42-exception-recorded.md` (this entry, uncommitted)

## Where it stands

The exception is recorded. Waiting for the person to run isolation 2/2 on 61ee41c. Run 4 then continues at scenario 18. The docs updates and #42's closure wait until run 4 completes.
