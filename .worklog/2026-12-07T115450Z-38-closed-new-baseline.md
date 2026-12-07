**Their words:**

[pasted: #38 live acceptance approved on 049f0f3; Terminal 3 independently confirmed the branch, a clean tree, no solution/ changes against ce4bc0d, remember-decision 2/2 in a row, 10 Opus 5.5 sessions passed, zero canary hits, about $0.9129, evidence log and two fixtures [removed paths]. Record it on #38; merge with a normal merge; update build-verification and plan-28 with the failure, root cause, fix and new baseline; close #38 as Done; keep #39 open and deferred; keep all historical results; restore the freeze; npm test, both validations and ./check with NO_COLOR=1 and FORCE_COLOR unset; commit and push; confirm the final main SHA, a clean tree, remote sync and no production changes against 72d590c. Don't start #28. Report the baseline for Terminal 3. Opus 5.5. About 25 lines.]

**What I did:**

- Merged fix/38-remember-decision-housekeeping into main with --no-ff (cb59358).
- Added a #38 row to build-verification next to #37's: the failure as evidence, the root cause (the scenario counted housekeeping; the parser defect is #39), the fix, and the live acceptance figures as reported by the person and Terminal 3.
- Replaced plan-28's restart note with a run history table built from each log's Result line (read locally):
  - Run 1 on 69ddb4f stopped at secret-phrasings.
  - Run 2 on 72d590c passed 8 scenarios, then stopped at remember-decision.
  - Run 3 is not started.
- With NO_COLOR=1 and FORCE_COLOR unset: npm test 352/352, both validations and ./check pass; no file under solution/ differs from 72d590c.
- Committed and pushed main; commented the acceptance on #38 and closed it (Done); commented the new baseline on #28. #39 stays open and deferred.
- The freeze is restored. No real sessions.

**Files changed:** docs/acceptance/build-verification.md, docs/acceptance/plan-28.md, this entry (plus the merge).

**Where it stands:** done. The new baseline waits for Terminal 3's independent check and the person's go-ahead for #28 run 3.
