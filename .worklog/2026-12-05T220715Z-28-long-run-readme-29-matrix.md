**Their words:**

[pasted: the #27 checklist and the #28/#29 readiness review at 9f217d9 accepted; Terminal 2 owns the window for #23; don't merge #23 until Terminal 2 completes its verification. Independent work: (1) prepare the #28 five-session long-run scenario against its original criteria; (2) deterministic tests and scenario assertions for repeated-session deduplication; (3) README: Node.js requirements and verified compatibility, install and usage, storage locations, network policy, secret boundaries, enforcement and indirect-write limits, the lifecycle bypass, known Claude Code permission limits, keeping verified compatibility apart from the organiser's unconfirmed environment. A prioritised #29 execution matrix (six jobs, secrets, long run, marketplace install, submission). Remove no mandatory criteria; record unexecuted checks as not run. No real sessions, no polling, no new product functionality. Tests, both validations, ./check. Commit, push, report. About 20 lines.]

**What I did:**

- tests/seam2/scenarios/long-run.js: the five sessions from scenarios.md (11 harness sessions, resuming within a step).
  - Checks for all six jobs, plus a pasted planted secret in S1.
  - The dist Rule's check is pre-populated; capturing the mark stays H10.
  - Prepared, not run. tests/long-run-scenario.test.js (6 tests) checks its fixture, the between-session changes, and its checks on passing and failing states.
- Repeated evaluation: tests/support/dedup-checks.js (duplicates by key or by text across all memory places) and a `repeated` scenario (the same session twice, entries unchanged), not run.
  - tests/dedup.test.js (4 tests): a second session's duplicate is denied by the existing guard, in-place updates are allowed, plus the helper and the scenario checks.
  - These pass on existing behaviour; no product code changed.
- I replaced the starter brief in README.md (keeping the person's title) with the plugin's README, covering every point asked for. It keeps verified Node v26.14.0 apart from untested 20/22/24 and the unconfirmed scoring machine.
- I wrote docs/acceptance/execution-matrix-29.md: 22 rows in P0/P1/P2, all "not run" except ./check.
- npm test 298/298; both validations pass; ./check all PASS. No real sessions.
- Terminal 2 messaged while I worked: it released the window. On fix/23-store-format at 64f874c, `lessons` attempt 1 passed, attempt 2 failed P1 S2 (the Lesson's Cues didn't match "Run the tests."), and it stopped. I'm passing this on; I didn't merge it.

**Files changed:** README.md, tests/seam2/scenarios/long-run.js, tests/seam2/scenarios/repeated.js, tests/support/dedup-checks.js, tests/long-run-scenario.test.js, tests/dedup.test.js, tests/seam2/README.md, docs/acceptance/execution-matrix-29.md, this entry.

**Where it stands:** done and pushed. #28's scenarios are ready for a run once the window is allocated and #23 is settled. #23 waits for the person.
