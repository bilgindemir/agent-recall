## Their words

[pasted: instructions to proceed with the #43 integration under the approved test-only recovery exception, about 25 lines. Verify Terminal 2's transcript findings and pushed branch, commit the four pending work-log entries and later genuine ones, and merge fix/43-lessons-s1-failure-path with --no-ff (no squash, rebase or force-push). Verify solution/ byte-identical across 61ee41c, the corrective commit and the merge, and the harness, fixtures, support files, package.json, assertions and unrelated scenarios unchanged. Run the 362 deterministic tests, both plugin validations and ./check. Record the #43 evidence and the recovery exception on #28, preserve lessons.log and native-rules.log, push main and confirm the SHAs match, and restore the freeze. Defer the plan-28.md and build-verification.md updates and the issue closures until run 4 completes, don't start live regression, report the merged baseline, identity evidence, totals and open issues, and use Opus 5.5.]

## What I did

- I reviewed the branch: 3151aff changes S1's prompt and its header comment in `lessons.js` and adds `tests/lessons-scenario.test.js`, and 558cc3f adds two work-log entries from Terminal 2. No check body changed.
- I traced both kept fixtures (`tEvtS9`, `l6CzyE`) myself, read-only. In each S1:
  - the first call was `make test`, which failed for real (exit 2);
  - Claude read the files and ran `make db-up && make test`, which passed;
  - the plugin's PostToolUse nudge came after the recovery;
  - Claude kept one database Lesson with `evidence=Makefile#…` after the guard refused the first Write.
  - In each S2, the Lesson came with the prompt, and the only command was `make db-up && make test`.
- `lessons-fix43.log` shows 2/2, with 8 of 8 canary checks passing. This matches Terminal 2's comment on #43.
- I committed the four pending entries (d291f8b) and merged the branch with `--no-ff` (6ef57f2).
- The `solution/` tree is `172ede6…` at 61ee41c, 3151aff, 558cc3f and 6ef57f2. The harness, fixtures, `tests/support`, `package.json`, `CLAUDE.md`, `.claude-plugin` and every other test file are unchanged. The only non-log change is S1's prompt line, plus comments, and the new test. The `CLAUDE.md` work-log section matches upstream/main.
- On 6ef57f2, with `NO_COLOR=1` and `FORCE_COLOR` unset: npm test 362/362, both plugin validations pass, and `./check` says "All good".
- I commit this entry, push main and confirm local and remote match. After pushing, I post the accepted evidence and the authorized recovery exception on #28, and a merge record on #43.
- #42 and #43 stay open. `plan-28.md` and `build-verification.md` are unchanged. `lessons.log` and `native-rules.log` are untouched. The freeze is restored. I ran no live session.

## Files changed

- `.worklog/2026-12-07T205341Z-43-merged-recovery-exception.md` (this entry)
- Committed on main: the four earlier entries (d291f8b) and the merge of fix/43 (6ef57f2): `tests/seam2/scenarios/lessons.js`, `tests/lessons-scenario.test.js`, and two of Terminal 2's entries

## Where it stands

#43 is merged and verified, and the freeze is restored. Run 4 continues with `enforce`, `weaken` and `long-run` on the new baseline when the person says go. The docs updates and the closure of #42 and #43 wait until run 4 completes.
