# #17 capture nudges: recovery checkpoint

## Their words

> The #26 checkpoint is accepted. Proceed with Ticket #17 — Automatic capture nudges with an at-most-once safety net. Create a dedicated branch and worktree from the latest main, including checkpoint dd12202. Terminal 1 is implementing #18 in parallel. Coordinate shared changes before editing agent-recall.js, hooks.json or operational state handling. Follow the approved specification, acceptance criteria and TDD workflow. Carry forward the security and working-state compatibility requirements established in #26. Coordinate real-session testing with Terminal 1. Complete only #17 and report acceptance results, test evidence, known limitations, branch and commit SHA. Do not merge independently into main. After #17, our next priority for your workstream will be #30 — Secret guard misses passwords not phrased as an assignment. Do not start it automatically.

> You have been running for almost 3 hours. Stop further implementation and testing.
>
> Provide an immediate recovery checkpoint:
> - Current status of #17.
> - Completed and outstanding acceptance criteria.
> - Last successful test results.
> - Any hanging processes, timeouts or retry loops.
> - Current branch, commit SHA and uncommitted changes.
> - Whether the real-session testing window can be released to Terminal 1.
>
> Do not rerun tests, delete files or make additional implementation changes. Report the current state only.

## What I did

- I created the `feat/17-capture-nudges` branch and the `../agent-recall-17` worktree from main.
- I agreed the shared changes with Terminal 1: a Stop registration in `hooks.json`, a capture part and a Stop handler in `agent-recall.js`, and the working-state file, which is mine.
- I built the work test-first at Seam 1:
  - the keyword signal and its one-line nudge;
  - the at-most-once Stop safety net;
  - the git-ignored working state, which holds ids only.
  15 tests; 14 of 14 mutations caught.
- I merged main into the branch twice (930a8d8 for #18, a90b00e for #21 Seam 1), as merge commits.
- I wrote four Seam 2 scenarios and ran them in real sessions (Haiku, headless acceptEdits), twice each:
  - capture-false passed 2/2;
  - capture-interruptions passed 2/2;
  - capture-safety-net (V6) passed 2/2;
  - capture-missed failed 0/2.
- I ran one diagnostic attempt with `--keep` (4 sessions). It showed that in headless acceptEdits, Claude Code refuses Claude's own Skill call to the remember skill, so nothing was kept. I then deleted that kept fixture and its transcripts, which were mine.
- I tried putting a fallback entry format in the nudge, then reverted it (never committed).
- I moved the scenarios to auto mode, based on Terminal 1's probe, and added an N3 step (a declined opportunity is not raised again). Neither change has been run in a real session.
- I recorded the findings and limitations in `docs/acceptance/build-verification.md` and `tests/seam2/README.md`.
- I gave Terminal 1 the real-session window, then asked to have it back after their #21 runs.
- When the person asked me to stop, I stopped waiting for that window. I ran no further tests and made no changes except this entry.

## Files changed

- Committed on the branch:
  - `solution/hooks/hooks.json`, `solution/scripts/agent-recall.js`;
  - `solution/scripts/lib/capture.js`, `solution/scripts/lib/state.js`;
  - `tests/capture.test.js`, `tests/fixtures/events/stop.json`, `tests/explore/capture-signal.js`;
  - `tests/support/capture-checks.js`, `tests/seam2/scenarios/capture-{missed,false,interruptions,safety-net}.js`, `tests/seam2/README.md`;
  - `docs/acceptance/build-verification.md`.
- Not committed: this entry.

## Where it stands

Not finished; stopped at the person's request. Branch `feat/17-capture-nudges` at a88b1aa, not pushed, not merged.
- Missed capture has no passing real-session evidence.
- The auto-mode scenario set and N3 have never been run.
- V6 still has to be recorded in the results table.
- Waiting for the person.
