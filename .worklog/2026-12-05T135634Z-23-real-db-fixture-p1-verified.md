**Their words:**

[pasted: the #19 integration and ADR 0006 accepted; option A approved for #23 (a small, functional local listener with synthetic data, no external services or dependencies, processes reliably terminated; the original prompt and criteria kept); exclusive window; run lessons once, repeat once if successful; keep timeouts and zero-canary checks; record P2's placement failure as dependent on #31 and keep #23 open if unmet; then proceed with #24 following ADRs 0004/0005/0006 and TDD, keeping all boundaries; report the #24 deterministic checkpoint within 30 minutes; no #24 real sessions or #25 without approval; coordinate shared changes with Terminal 2; keep the work log. About 25 lines.]

**What I did:**

- Test first: the Seam 2 harness runs a scenario teardown after every attempt, even when a step throws and with --keep.
- I built the fixture database: tests/seam2/fixtures/lessons-db (db.js, a detached synthetic TCP listener on a free local port, a pid file, a 15-minute lifetime; run-tests.js connects to it). The lessons scenario uses it, stops it before S2 and in teardown. A Seam 1 test checks fail-before, pass-after, idempotence, no tracked change and that the process is gone. npm test 219/219.
- lessons attempt 1: P1 passed fully, S3 (P2) failed (CLAUDE.md, #31), S4 passed, zero canaries.
- P1 succeeded and P2's failure was the expected #31 one, so I ran the one approved repeat. It gave the same result. No listener was left after either attempt.
- I recorded everything on #23 and in build-verification and the Seam 2 README. #23 stays open with P2 dependent on #31.

**Files changed:** tests/seam2/harness.js, tests/seam2-harness.test.js, tests/seam2/fixtures/lessons-db/{db.js,run-tests.js}, tests/seam2/scenarios/lessons.js, tests/lessons-scenario-checks.test.js, docs/acceptance/build-verification.md, tests/seam2/README.md, this entry.

**Where it stands:** the #23 bounded verification is done: P1 verified twice in a row, P2 unmet (#31). Next: #24, deterministically.
