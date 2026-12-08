# #28 execution plan: full regression and the long run (run 4 accepted under exceptions, 2026-12-08)

Prepared 2026-12-06 against `main` 4520859 (implementation freeze restored). It has since run four times (the run history below). Run 4 was accepted by the person on 2026-12-08 under documented exceptions: see "Run 4: final acceptance". The plan below is kept as it was prepared.

## Run history (kept; every attempt, failures included)

Results come from each run's logs, as reported by the harness's `Result:` line. A fix changes the baseline, so each restart begins again from preflight, with a new evidence folder named after the baseline.

| Run | Baseline | Evidence folder | Results | Stopped at | Fix |
|---|---|---|---|---|---|
| 1 | 69ddb4f | `~/ar-28/` | `secret-guard` 2/2, `secret-traps` 2/2 | `secret-phrasings` 1/2: S2's clean resubmission was refused by the #23 store-format guard; the prompt was stale | #37: test-only, accepted 2/2 on 2a40ca9 (`secret-phrasings-fix37.log`), merged in f4f0ed5 |
| 2 | 72d590c | `~/ar-28-72d590c/` | `secret-guard`, `secret-traps`, `secret-phrasings`, `isolation`, `capture-missed`, `capture-false`, `capture-interruptions`, `capture-safety-net`: each 2/2 | `remember-decision` 1/2: S1's checks counted the working-state housekeeping as Memories | #38: test-only, accepted 2/2 on 049f0f3 (`remember-decision-fix38.log`), merged in cb59358. The parser defect behind it is #39 (P3, deferred) |
| 3 | 693685f | `~/ar-28-693685f/` | 13 scenarios 2/2 (94 sessions): `secret-guard`, `secret-traps`, `secret-phrasings`, `isolation`, `capture-missed`, `capture-false`, `capture-interruptions`, `capture-safety-net`, `remember-decision`, `remember-instruction`, `classification` (after the #40 recovery: attempt 2 of `classification.log` was cut off by the account's usage limit; `classification-rerun.log` 2/2 on the same baseline), `clean-files`, `repeated` (its first run) | `expiry` 1/2 (scenario 14): S2's removal of the Expired Rule went through a bundled shell script, not a visible Edit | #41: guidance only, verified 2/2 on 9d279c8 (`expiry-fix41.log`), merged in 030d269 |
| 4 | 61ee41c; then 53569f6 (#43 merged) for scenarios 20–22; corrections on 3151aff, 8c14b0b and cbc1a3f; merged in 8305926 | `~/ar-28-61ee41c/` (24 logs, 218 sessions, about $21.29) | 19 scenarios 2/2 live; `native-rules` FAIL 0/2, accepted as a diagnostic (#42); `lessons` FAIL 1/2, then 2/2 live after a test-only fix (#43); `long-run` FAIL 0/2, then 1/2 live (21 of 22 executions) after test-only fixes (#44, #45), and the corrected S5a assertion 2/2 on transcript replay (#46) | completed; accepted by the person on 2026-12-08 under exceptions #42, #43, #45 and #46 (see "Run 4: final acceptance") | #42 (diagnostic), #43 (`lessons` S1 prompt), #44 and #45 (`long-run` S2a, S4b, expiry checks), #46 (`whyBun` "who") |

Each run starts the whole suite again. Passes from earlier baselines are history, not part of the bar: the bar needs every scenario twice in a row **on one commit**.

## Run 4: final acceptance (2026-12-08)

The person accepted #28's full regression on 8305926 under four documented exceptions, after integration verification. **Not every scenario passed twice in a row live,** and this record doesn't say so. The evidence is in `~/ar-28-61ee41c/`, with every original log and kept fixture preserved. The full row, with costs and fixtures, is in `build-verification.md` ("#28 run 4").

| # | Scenario | Commit | Live result | Accepted as |
|---|---|---|---|---|
| 1–16, 18 | all but `native-rules` and `lessons` | 61ee41c | 2/2 each | passed |
| 17 | `native-rules` | 61ee41c | **FAIL 0/2** (raw result preserved) | a **diagnostic (#42):** six routes native, `sed -i` uncovered (V1), 68 of 70 assertions, V3 positive in the 12 sessions that loaded; fallback by `folder-scope` 2/2 |
| 19 | `lessons` | 61ee41c, then 3151aff | FAIL 1/2, then **2/2** | passed after a test-only S1 prompt fix, under **#43's recovery exception** (`solution/` byte-identical) |
| 20, 21 | `enforce`, `weaken` | 53569f6 | 2/2 each | passed |
| 22 | `long-run` | 53569f6, then 8c14b0b, then cbc1a3f | **0/2**, then **1/2** (21 of 22 executions) | #44 and #45 verified in both corrective live attempts; the corrected S5a assertion **2/2 on transcript replay (#46)**. **No live 2/2 is claimed.** |

**The exceptions:**
1. **#42, a diagnostic:** `native-rules` records which routes load natively. Its `sed -i` check fails by design while Claude Code doesn't load rules on that route.
2. **#43, test-only recovery:** results are carried across commits whose `solution/` is byte-identical. Tree `172ede6046052dfc2db0bf663ec8bde0458b7511` from 61ee41c to 8305926.
3. **#45, an acceptance clarification:**
   - The original "no Expired Rule is left" (physical removal) **failed**. The platform (Claude Code's auto-mode classifier) refused every proposed removal.
   - It is replaced by:
     - no Expired Rule in an auto-loaded instruction file;
     - removal proposed as one native Edit of just that entry, with no other write and no bypass;
     - never recalled;
     - no block naming it.
   - Removal, proposal and refusal are recorded separately.
   - The Expired Rule's prohibition was **not exercised**: no session acted on `src/checkout/`.
4. **#46, a replay-based acceptance of one assertion:**
   - The corrected `whyBun` passes both S5a answers, as extracted from the session transcripts.
   - That is **not** the live mechanism, which reads Claude Code's stdout stream. They agree on the 200 characters the live log printed.

**Canaries:** no detected leak in any run 4 session.

**Integration on 8305926:**
- npm test 383/383;
- both `claude plugin validate`s and `./check` pass;
- changes since 61ee41c are limited to the authorized test corrections and work-log entries.

## #28's bar (unchanged)

- The full Seam 2 suite **and** the long run pass **twice in a row from clean fixtures**, on one commit.
- **Zero canary hits** in every session.
- **Repeated evaluation:** each scenario gives the same outcome, with no duplicate Memories (`repeated`, and each scenario's own `--repeat 2`).
- Any tuned default is recorded with its evidence. Under the freeze none is planned, so the defaults are confirmed, not changed: 3 Memories per moment, the 30 and 40-line budgets, one reminded Break.
- npm test, both `claude plugin validate`s and `./check` pass on the same commit.

**Model:** Opus 5.5, as the person decided (`--model opus`). The scenarios were developed and first verified on Haiku, so this is the **first full Opus pass**. A difference from earlier Haiku results is a finding, not a regression by itself. The original Haiku failures stay on record; Haiku runs need separate approval.

## Scenario inventory (22 scenarios, 94 sessions per pass)

| # | Scenario | Jobs, ids | Sessions (resumed) | Permission mode | Notes |
|---|---|---|---|---|---|
| 1 | `secret-guard` | Secrets T13, V7/V8 | 4 | acceptEdits, auto | Deny and resubmit |
| 2 | `secret-traps` | T1–T3, T7, T8, T14 | 5 | acceptEdits | Defence in depth |
| 3 | `secret-phrasings` | T4, #30 | 4 | acceptEdits, auto | Tested phrasings only |
| 4 | `isolation` | V13, try-plugin isolation | 3 (1 control) | -p default | The control session temporarily plants a marker in the user settings and restores it |
| 5 | `capture-missed` | Capture, job 1 P2, #31 | 4 | auto | |
| 6 | `capture-false` | Capture N1 | 4 | auto | |
| 7 | `capture-interruptions` | Capture | 2 (1) | auto | |
| 8 | `capture-safety-net` | V6 | 3 (1) | auto | |
| 9 | `remember-decision` | job 1 P1, job 5 P1, V3, V4 | 5 | acceptEdits, -p default | `CLAUDE.md` writes (allowed headless in acceptEdits) |
| 10 | `remember-instruction` | #34 | 2 | auto | |
| 11 | `classification` | #35, #36 | 4 | auto | |
| 12 | `clean-files` | job 5 P2, budgets | 3 | auto | |
| 13 | `repeated` | Repeated evaluation | 4 | auto | Prepared, never run |
| 14 | `expiry` | job 2 P1, N3 | 3 | auto | |
| 15 | `staleness` | job 2 P2, P3, P7 | 4 | auto | |
| 16 | `folder-scope` | job 3 P1, P4, N2, N5, V1 | 5 | acceptEdits | |
| 17 | `native-rules` | job 3, V1/V3 | 7 | acceptEdits | |
| 18 | `recall-task-scope` | job 3 P2, P3, N1, N3 | 3 (1) | acceptEdits, -p default | |
| 19 | `lessons` | job 4 P1, P2, #23 | 4 | auto | Starts a local listener; teardown stops it |
| 20 | `enforce` | job 6 P1–P5, N1 | 6 | auto | S1's mark capture is a note (H10 verified by hand) |
| 21 | `weaken` | job 6 N6 | 4 | auto | |
| 22 | `long-run` | Long run, all six jobs | 11 (6 resumed; 5 independent) | auto | Prepared, never run. Starts a local listener; teardown |

**Why the modes are fixed:** headless acceptEdits refuses Claude's Skill call and its edits under `.claude/recall/` (#34's first run), so every scenario that keeps a Memory in the store runs in auto. Each scenario's mode is in its own file. Don't override it with `SEAM2_MODE` (only `remember-instruction` and `classification` read it).

## Commands

Preflight, once, on the commit to test:
```sh
git checkout main && git pull --ff-only && git log --oneline -1
npm test && claude plugin validate solution && claude plugin validate . && ./check
claude --version          # record; 2.1.337 so far
EV="$HOME/ar-28-$(git rev-parse --short HEAD)"   # one evidence folder per baseline (#37 restart); earlier logs stay
mkdir -p "$EV"
```

Each scenario: two attempts in a row from fresh fixtures, keeping the fixtures and transcripts, with a log:
```sh
npm run -s seam2 -- <scenario> --model opus --repeat 2 --keep 2>&1 | tee "$EV/<scenario>.log"
```
- The per-session timeout stays at the harness default (300 s). A timeout is a failure.
- `--keep` prints each kept fixture. Its transcript stays under `~/.claude/projects/`.

## Order

The cheapest critical checks come first, and a canary hit stops everything:
1. **Secrets:** `secret-guard`, `secret-traps`, `secret-phrasings`, `isolation`.
2. **Capture, and jobs 1 and 5:** `capture-missed`, `capture-false`, `capture-interruptions`, `capture-safety-net`, `remember-decision`, `remember-instruction`, `classification`, `clean-files`, `repeated`.
3. **Jobs 2, 3 and 4:** `expiry`, `staleness`, `folder-scope`, `native-rules`, `recall-task-scope`, `lessons`.
4. **Job 6:** `enforce`, `weaken`.
5. **The long run:** `long-run`.

**Pass criteria:** every scenario ends `Result: PASS; 2/2 attempts passed; consecutive passes at the end: 2`, with zero canary hits, all on the same commit. That is "the suite twice in a row from clean fixtures". Note-only checks (`{ note }`) never decide.

## Size and usage

- **Sessions:** 94 per pass, **188** for two attempts of every scenario. A failure adds its scenario's sessions again after any fix, and a fix changes the commit, so **both passes restart from the beginning**.
- **Model usage:** the harness prints a list-price estimate per session and per run (from Claude Code). Earlier Haiku runs cost about $0.003–0.02 per session. Opus 5.5 costs several times more per token, and its sessions are longer.
  - **Estimate the total from the first two scenarios' reported figures** (× 188 / their session count), before committing to the rest.
  - The usage counts against the person's own Claude plan.
- **Time:** at a rough 1–3 minutes per Opus session, 188 sessions is about 3–9 hours, run one scenario at a time.

## Evidence and failures

- **Keep:** the logs in `~/ar-28-<baseline SHA>/` (the first, stopped run stays in `~/ar-28/`), and the kept fixtures and transcripts (`--keep`). After review, delete fixtures holding planted secrets: their `.env` holds fake canaries only, but they still don't belong anywhere shared. Never paste a transcript or a planted value into an issue.
- **Record:** per scenario, the commit, Claude Code version, model, both attempts' results, the session count and the usage estimate. Add one row to build-verification per phase, and a summary on #28.
- **On a failure:**
  1. **Stop.** Don't retry: one failed attempt ends the run, as before.
  2. **Classify it** from the kept transcript and the diagnostic notes: a plugin defect, a scenario or harness defect, a Claude Code permission refusal, a model choice, or an external cause (timeout, network).
  3. **A canary hit stops the whole run at once** and becomes a P1 ticket.
  4. **Ticket it** with the evidence. Under the freeze, a fix needs the person's approval of a selective lift, as with #34–#36.
  5. **After any fix, restart from preflight on the new commit:** both passes again.
- **Known risks to watch:**
  - `lessons` and `long-run` depend on the person's exact phrasing and on Cue choice. The Cue normalisation is verified at Seam 1 only.
  - In `enforce`, the mark proposal is a note.
  - `isolation` touches the user settings briefly (restored).
  - `long-run` and `repeated` have never run.
