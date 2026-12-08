## Their words

[pasted: acceptance of the #29 documentation and ADA plan, with corrections, about 40 lines. It authorised a new ticket for the npm test defect on Node 22 and 24, and asked me to:
- preserve the original failing logs;
- change only the test command to `node --test tests/*.test.js`;
- confirm an identical, complete test inventory;
- run npm test on Node 20, 22, 24 and 26, expecting 383/383;
- run both plugin validations and ./check;
- confirm `solution/` is byte-identical to 95d92db;
- correct the README statistics (19 passed live without recovery; lessons after its test-only correction, so 20 of 22; native-rules and long-run under exceptions);
- record the npm test failures and results;
- commit the tooling fix and the docs separately, keeping the work-log entries;
- push and verify main;
- close only the new ticket;
- keep #29 and #12 open;
- not change `solution/`, plugin.json, hooks, fixtures, LICENSE or the icon;
- record plugin.json's absolute secret wording as a remaining concern;
- give the final SHA and the exact ADA step 0 and prompts;
- run no live sessions;
- use Opus 5.5.]

## What I did

- **Original logs:** I copied the Node logs from my scratchpad to `~/ar-29/node-compat-95d92db/` [removed path prefix], with checksums.
- **Ticket:** I filed #47 with the repro table, linked it as a sub-issue of #29, and found the project board had already added it.
- **The fix:** I changed only the `test` script in `package.json`.
- **Verification:**
  - **Inventory:** the same 34 files. On every version, a TAP run's 383 test names were identical to the original `node --test tests/` run on Node 20. Skipped 0, todo 0.
  - `npm test` passed 383/383 on Node 20.20.2, 22.23.5, 24.23.0 and 26.14.0.
  - Both `claude plugin validate` runs passed. `./check` showed no FAIL.
  - `solution/` is tree 172ede6…, identical to 95d92db.
- **Docs:**
  - **README:** the corrected statistics (19 live without recovery, plus lessons after its fix, so 20 of 22; native-rules and long-run under exceptions), and the npm test before and after.
  - **Matrix:** the runtime row records the original failure and the fix, and plugin.json's "Never keeps a secret." is recorded as a remaining metadata concern.
  - **ADA plan:** the runtime note.
- **Commits:** 736880c (the tooling fix) and 2c6f601 (the docs). I pushed, and local and remote `main` matched at 2c6f601.
- **#47:** I posted the verification on it, closed it and set it to Done. #29 and #12 are open.
- **Next:** I'm committing this entry and the two earlier uncommitted entries in a separate work-log commit, then pushing.
- **Not done:** no live session run; `solution/`, plugin.json, hooks, fixtures, LICENSE and icon not changed.

## Files changed

- `package.json`
- `README.md`
- `docs/acceptance/execution-matrix-29.md`
- `docs/acceptance/l3-ada-plan.md`
- `.worklog/2026-12-08T092526Z-47-npm-test-fix-docs-commit.md`

## Where it stands

#47 is done and closed, and the docs are pushed. #29 is waiting for Terminal 3 to run the ADA plan (step 0, the runtime checks, then attempts a1 to a3) and for the person's demo.
