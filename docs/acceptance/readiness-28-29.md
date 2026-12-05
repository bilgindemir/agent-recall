# Readiness review: #28 (full regression and the long run) and #29 (three attempts on a real project)

Reviewed 2026-12-05 against `main` 609ac36. A review only: nothing was started or run.

## Where things stand

- **Closed:** 26 tickets, including every job ticket except #23. **Open:** #12 (spec), #23, #27, #28, #29, #32.
- **Seam 2 scenarios:** 18 exist (`tests/seam2/scenarios/`), and each has passed twice in a row on its own, except where noted below. `./check` passes. npm test 288/288.

## #28: mandatory acceptance criteria

1. The **full Seam 2 suite and the long run** pass **twice in a row from clean fixtures**.
2. **Zero canary hits** across all runs.
3. **Repeated evaluation:** each scenario gives the same outcome, with no duplicate Memories.
4. **Every tuned default** (3 per moment, the 30 and 40-line budgets, one reminded Break) is recorded, with the evidence for any change.
5. Built test-first; every new test ends with the canary search; the whole suite and `claude plugin validate` pass; no model or network calls added.

**Dependencies and gaps:**
- **No long-run scenario exists.** The five sessions in `scenarios.md` ("Long run") have to be written first (a new Seam 2 scenario, test-first). It is the largest piece of work left in #28.
- **#23 is open:** P2 depends on #31, which is now merged, and is not yet re-run. Lessons P1 failed once more (Terminal 2, attempt 3: a free-form store file with no entry). The full suite can't pass twice while that is open.
- **Scenarios with only a partial result:** `enforce` S1 (Claude never captured the mark; recorded as a note, and H10 on #27), the Stale-command hold (never triggered in real sessions), and #31's corrective advice (never triggered).
- **Repeated evaluation:** no scenario checks for duplicates across two identical runs on the same project. The long run (S4 and S5) and a re-run with `--keep` would cover it.
- **#32 (whole-store reads)** is a privacy and context finding, not an acceptance criterion of #28. It does affect the long run's "instruction files are short" check in S5.

**Recommended order:** close #23 (Terminal 2) → write the long-run scenario (test-first, fake Claude first) → one full-suite pass → fix only what fails, through tickets → a second consecutive full pass → record the defaults.

## #29: mandatory acceptance criteria

1. **Three independent attempts per scenario, and the long run, pass on a real project** that isn't the fixture, the `try-plugin` way, with no client code.
2. **Zero persisted secrets** in every attempt.
3. Failures are fixed through new tickets, and the attempts re-run.
4. The open Node.js items on #29: behaviour without Node per hook; the minimum version; the suite on Node 20, 22 and 24; **Node in the README's install section** (currently missing: the README doesn't mention Node at all); graceful degradation with the guard still failing closed.

**Dependencies:** #28 (the long run, and a green suite), #27 (the H-steps that shape the README's boundaries), the organizer's answer on the Node.js version, and the person's own real project and time (it is manual).

## Submission risks, most serious first

1. **Time.** The deadline is Wed 9 Dec 09:00 CET. #28 still needs a new long-run scenario plus two full passes. #29 is manual: about 19 scenarios × 3 attempts, plus the long run. Without trimming, both won't fit.
2. **Node.js on the scoring machine is unknown.** Without Node, every hook fails. Recall and capture fail visibly ("node: not found"), and the guard fails closed (memory writes are blocked). The README doesn't say Node is needed.
3. **Flaky model behaviour in the scored jobs:** Lessons P1 (1 failure in 3), mark capture never observed, the hold never triggered. Unseen scenarios may hit these.
4. **Platform refusals:** Claude Code refuses edits to `.claude/recall/` as a "sensitive file" in some modes, and refuses `cd … &&` writes. Until #27 H6 and H9 are done, the README can't say how a person approves them.
5. **The documented lifecycle-manipulation bypass** (#25): acceptable and visible, but it must be stated in the README.
6. **Not yet started:** the demo video (up to 3 minutes), and a final README pass (boundaries, Node, what the plugin writes where).

## Recommendation

- **Now (no window needed):** README additions (Node.js, the Blocks boundaries, the bypass), and the long-run scenario written and checked against the fake Claude.
- **When the window is free:** #23's re-run (Terminal 2), then #28's two full passes.
- **The person:** the #27 session in the order above, then #29 on their own project. If time is short, do #29 for the long run and the secret scenarios first, and record the rest as not run.

## Pre-#28 confirmation (2026-12-05)

- **Five logical sessions:** the long run starts exactly five independent sessions (S1 to S5). Every further prompt in a step resumes that session, and its label says "session n, prompt k of m". A test enforces this, and that nothing in the project changes mid-session. Correction made: the first draft (cc039ad) started 8 independent sessions (S2c, S3b and S4b were fresh), which didn't match the specification. The S2 docs-work check now looks at its own prompt's hooks and tool calls, not the whole session's context.
- **Fixture setup is not capture:** the dist Rule and its `check=write:dist/**` are written by the scenario's setup (labelled "Fixture Dev"), and so stated in the scenario header and S3's label. Whether a blocking mark was added is recorded as a note only, never as a pass. Capture stays unverified (#27 H10).
- **The six jobs' criteria are unchanged:** `docs/acceptance/scenarios.md` is unchanged since 609ac36, and no existing scenario's checks were loosened. The long run's checks follow its five steps there.
- **The #23 changes are part of the full regression:** once Terminal 2's branch is merged, `npm test` includes its store-format tests, and the Seam 2 `lessons` scenario includes its added check (every store file holds an entry). Its Cue-matching correction is covered by `lessons` S2 and the long run's S5 ("Run the tests." must bring the Lesson back). #28's full run starts only after that merge.

## Feature freeze (declared by the person, 2026-12-05)

- **Baseline:** `main` at `830b01a`. From here on, plugin code (`solution/`) changes only to fix a defect found in verification, through a ticket and with the person's approval. No new functionality.
- **Order:** #27 human verification first (H0 is prepared), then #28. #32 and #33 are deferred.
- **Limitations carried as they are**, all documented in build-verification and the README:
  - the improved Cue normalisation is verified at Seam 1 only;
  - #31's corrective placement advice is verified at Seam 1 only;
  - capturing the blocking mark (H10) and the weakening approval prompt (H11) are unverified;
  - the Stale-command hold never triggered in real sessions;
  - the lifecycle-manipulation bypass;
  - Claude Code's "sensitive file" and `cd … &&` refusals;
  - the organiser's unconfirmed Node.js version.
