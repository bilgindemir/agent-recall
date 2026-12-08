## Their words

[pasted: approval of the final #28 regression acceptance under exceptions #42, #43, #45 and #46, conditional on integration verification, about 40 lines. It asked me to:
- verify the pushed fix/44-45-long-run branch;
- commit the pending work-log entries;
- merge with --no-ff;
- verify the `solution/` tree 172ede6046052dfc2db0bf663ec8bde0458b7511 across all run 4 baselines and corrective commits, and that only authorized test corrections changed;
- run the 383 tests, both validations and ./check;
- update plan-28.md and build-verification.md with consolidated evidence (commits, costs, original failures, exceptions, limitations), distinguishing 0/2 live, 1/2 live with 21/22, 2/2 replays, #44 and #45 verified live, platform-refused removal, the preserved native-rules failure and no canary leaks, without claiming every scenario passed twice live;
- preserve logs and fixtures;
- commit, push and confirm the SHAs, and close #42–#46 and #28, keeping #29 and #12 open.
No production changes or live runs; report the SHA, totals, closures, evidence and #29 readiness; use Opus 5.5.]

## What I did

- I verified the remote `fix/44-45-long-run` at 232452a. It is cbc1a3f plus one work-log entry from Terminal 2.
- I committed the four pending entries (5c0d0b3) and merged the branch with `--no-ff` (8305926).
- The `solution/` tree is 172ede6046052dfc2db0bf663ec8bde0458b7511 at 61ee41c, 3151aff, 6ef57f2, 53569f6, 6ebdb32, 8c14b0b, cbc1a3f, 232452a and 8305926.
- Since 61ee41c, the only changes outside `.worklog/` are `lessons.js`, `lessons-scenario.test.js`, `long-run.js` and `long-run-scenario.test.js`. The harness, fixtures, `tests/support`, `package.json`, `CLAUDE.md` and `.claude-plugin` are unchanged, and the `CLAUDE.md` work-log section matches upstream.
- On 8305926: npm test 383/383, both plugin validations pass, and `./check` passes.
- Every run 4 transcript I sampled is Claude Code 2.1.337. The CLI here is now 2.1.339, which I used only for the validations.
- I tabulated the 24 logs in `~/ar-28-61ee41c/`: 218 sessions, about $21.29.
- I added a consolidated "#28 run 4" row to `build-verification.md`, and a run 4 history row and a "Run 4: final acceptance" section to `plan-28.md`, with every exception stated as an exception and no live 2/2 claimed for `long-run`. I corrected my own first figure for the 17 scenarios on 61ee41c from 140 sessions to 124 before committing.
- I commit this entry with the docs, push main, confirm the SHAs, then post the closing records and close #42–#46 and #28. #29 and #12 stay open.
- No logs or fixtures were touched. There were no production changes and no live runs.

## Files changed

- `docs/acceptance/build-verification.md`
- `docs/acceptance/plan-28.md`
- `.worklog/2026-12-08T082644Z-28-run4-accepted-closed.md` (this entry)
- Committed earlier in this reply: four work-log entries (5c0d0b3) and the merge of fix/44-45-long-run (8305926)

## Where it stands

Done once the push and the closures succeed. #29 (competition readiness) and #12 (the spec) stay open, along with the deferred #39, #32 and #33.
