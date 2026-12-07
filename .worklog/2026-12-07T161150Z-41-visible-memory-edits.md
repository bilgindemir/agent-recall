# #41: name the Edit tool for Memory changes; an Expired removal is its own edit

## Their words

> git merge-base --is-ancestor a115529 HEAD \
>   && echo "Work-log integrated" \
>   || echo "Work-log integration needs review"

> Implement #41 on the dedicated corrective branch fix/41-visible-memory-edits, based on 693685f.
>
> Use Opus 5.5 and TDD.
>
> 1. Add deterministic regression tests first, demonstrating the missing explicit tool guidance.
> 2. Update the expiry notice in recall.js to instruct Claude to propose each expired entry's removal separately using the Edit tool, never through Bash, scripts or redirects, and never bundled with unrelated changes.
> 3. Update the remember skill to require native Edit or Write tools for Memory changes, keeping each logical Memory change separately reviewable.
> 4. Explicitly reinforce this requirement in the skill's expiry guidance.
> 5. Preserve existing human approval semantics. Do not bypass Claude Code's permission classifier or retry through alternative tools when approval is denied.
> 6. Ensure the guidance remains compatible with legitimate Memory replacement, relocation, deduplication and retirement.
> 7. Run targeted deterministic tests, the complete deterministic suite and standard plugin validations with NO_COLOR=1 and FORCE_COLOR unset.
> 8. Inspect the complete diff and confirm that no acceptance assertion, scenario prompt, enforcement mechanism or unrelated production behaviour has changed.
>
> Do not fix #39, the harness diagnostic gap or long-run acceptance checks.
>
> Do not execute live model scenarios, merge into main or restart #28.
>
> Commit the scoped correction and required work-log entries on the corrective branch.
>
> Report:
> - Branch and commit SHA.
> - Exact files changed.
> - Before/after guidance.
> - RED/GREEN test evidence.
> - Full deterministic test results.
> - Validation results.
> - Remaining limitations.

## What I did

- **The ancestry check.** I ran the person's command in the main checkout (HEAD `main` at 693685f, the same as `origin/main`). It printed "Work-log integrated".
- **The branch.** I read #41. `fix/41-visible-memory-edits` already existed, locally and on origin, exactly at 693685f with no commits of its own. My `git worktree add -b` refused to create it again, and nothing changed. I then added a worktree for the existing branch at `../agent-recall-41`.
- **Tests first:** `tests/visible-memory-edits.test.js`, 6 tests.
  - The Expired notice, through the session-start hook with two Expired Rules, ending with the canary search.
  - The skill's opening paragraph, step 7, the Expired section, and compatibility with update in place, moves, consolidation, retirement and Stale revalidation.
  - A pin that the skill's allowed tools are unchanged.
  - RED: 5 of 6 failed, each on the missing guidance ("names the Edit tool", "names the native tools", the no-retry wording, "Edit tool" in the Expired section, "a move is two edits"). The allowed-tools pin passed.
- **The changes:** the Expired notice text in `recall.js`, and three passages of the remember skill: a new paragraph after the opening, step 7 (Agent Recall denials vs refusals by the person or the permission check), and the Expired section.
  - GREEN, 6/6. Reverting each of the 4 changes alone makes a test fail.
- **Runs**, all with `NO_COLOR=1` and `FORCE_COLOR` unset:
  - targeted (`visible-memory-edits`, `expiry`, `skill-guidance`, `remember`): 41/41;
  - full suite: 358/358, nothing skipped or cancelled;
  - `claude plugin validate solution` and `claude plugin validate .`: both pass;
  - `./check`, after I confirmed it only reads: All good.
- **The diff.** I inspected the complete diff: 2 files changed (8 lines added, 4 removed) plus the new test file. Nothing under `tests/seam2`, `tests/support` or `docs/acceptance` changed, and no guard, shell, rules, entries, hooks or dispatcher file. No existing test line was removed.
- I committed the correction as 0595ac1, and this entry after it.
- I didn't push or merge into main, didn't run live scenarios, and didn't touch #39, #28, the harness or `long-run`.

## Files changed

- `solution/scripts/lib/recall.js` (the Expired notice text only)
- `solution/skills/remember/SKILL.md`
- `tests/visible-memory-edits.test.js` (new)
- this entry

## Where it stands

Done and committed on `fix/41-visible-memory-edits` (not pushed); waiting for the person.
- The guidance is pinned at Seam 1.
- Whether it changes Claude's behaviour needs the `expiry` acceptance run in real sessions, which wasn't run.
