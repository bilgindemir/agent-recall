## Their words

[pasted: report that #28 run 4 stopped at scenario 19, lessons, on 61ee41c, about 30 lines. It said isolation passed 2/2 and recall-task-scope 2/2, and lessons 1/2 with zero canaries, and gave the log and the two kept fixtures. It asked for a read-only investigation of both transcripts on five points: whether Claude found the database prerequisite itself, whether a real test failure occurred, whether no Lesson was correct, the real Lesson count in S2, and interference from settings, earlier Memories, #39 or the harness. It asked for a review of lessons.js, a minimal scenario-only correction that reliably gets a first real `make test` failure (S2 unchanged, all criteria kept), a linked triage issue under #28, and a proposed recovery procedure. Don't modify files, rerun, commit, push or lift the freeze; use Opus 5.5.]

## What I did

- I read `lessons.log`, `lessons.js` and the fixture's test runner, and traced the S1 and S2 transcripts of both kept fixtures.
  - **Failed S1:** Claude read the Makefile and `tests/run.js`, whose comment names `make db-up`. It then ran only `make db-up && make test`, which passed, so there was no failure, no nudge and no Lesson. Claude offered to save it, unanswered.
  - **Passing S1:** Claude ran `make test` alone first. It failed, Claude recovered, the nudge reached it, and it kept one Lesson after a guard refusal for a missing fingerprint.
  - **Failed S2:** 0 Lessons in the store. "duplicated" is the check's message for any count other than 1.
- I ruled out interference: isolation passed 2/2 on 61ee41c, there was no earlier store or `CLAUDE.md`, no failed command for #39, and the harness listed the commands correctly.
- I confirmed the isolation and recall-task-scope logs show 2/2.
- I filed #43 (`needs-triage`), linked it under #28 and set it to Todo. It proposes changing only S1's prompt plus a test-first deterministic guard, and a recovery procedure. The body is sanitised and checked against both fixtures' `.env` values: no hits.
- I changed no repository file other than this entry, ran nothing live, and committed nothing.

## Files changed

- `.worklog/2026-12-07T204131Z-run4-lessons-triage-43.md` (this entry, uncommitted)

## Where it stands

Waiting for the person to approve #43's correction and recovery procedure. The baseline is still 61ee41c, frozen, and three work-log entries are uncommitted.
