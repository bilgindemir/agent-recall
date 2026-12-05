# #23 gap: refuse a new recall-store file with no Memory entry

## Their words

> The #31 placement and classification results are accepted. Terminal 1 will integrate and verify the branch.
>
> Proceed with the newly discovered #23 structural validation gap as a narrowly scoped correction.
>
> I approve deterministic write-time format validation for newly created, non-empty Memory files inside the plugin-managed recall store when they contain no recognizable Memory entry.
>
> The denial should explain the required format and direct Claude to the remember skill.
>
> Requirements:
> - Build test-first.
> - Allow correctly formatted Memories.
> - Allow legitimate retirement and removal of entries.
> - Do not reject unrelated project files or user-authored content outside the managed store.
> - Do not automatically rewrite or delete malformed files.
> - Preserve human approval, secret protection and existing failure policies.
> - Do not introduce broader semantic or placement-based blocking.
> - Document the non-hex session ID finding separately without expanding this implementation.
>
> Coordinate the base commit and shared-file changes with Terminal 1.
>
> Prepare the lessons regression scenario without weakening its original acceptance criteria.
>
> Terminal 1 owns the real-session testing window. Perform deterministic development only.
>
> Run the full deterministic suite and both plugin validations.
>
> Commit and push the checkpoint and report readiness within 30 minutes.
>
> Do not merge independently, run real sessions or start #32.

## What I did

- I branched `fix/23-store-format` from `feat/31-placement` (fb69a01), because #31 wasn't in main yet and the `lessons` scenario carries #31's edits. I first created the branch inside the #31 worktree, then moved it to its own worktree, `../agent-recall-23fix`, and put the #31 worktree back on its branch.
- Terminal 1 then told me #31 is in main, so I merged main (609ac36) into the branch with a normal merge commit. A trial merge was clean first.
- Tests first: `tests/store-format.test.js`, 8 tests, each ending with the canary search. RED: the 2 deny tests failed; the 6 allow tests passed already and guard against over-blocking.
- Then `newStoreFileProblem` in `entries.js`, called at the start of `entryProblem`, so it runs after the secret guard and inside its existing failure policy. It refuses only a new, non-empty `.md` file in `.claude/recall/` with no `<!-- agent-recall: key=… -->` line. The reason names the file, gives the entry format, points to the remember skill, says nothing was written, and doesn't repeat the content.
- Breaking each of 7 conditions makes a test fail.
- The full suite then showed 7 failures in `secret-guard` and `secret-phrasings`. They write clean free text to a new `.claude/recall/decisions.md` to test the secret guard. I made their setup create that file empty first. It isn't registered as a planted source, so the canary search still covers it, and the text the secret guard checks is unchanged.
- I added a `#23` check to `lessons` S1 and S2 (every store `.md` file holds an entry), with a printed line for refusals. I changed none of the original checks (34 lines added, none removed), dry-checked it both ways, and didn't run it.
- I filed the non-hex session id finding as its own issue, #33 (needs-triage), and didn't touch that code.
- I recorded the fix in `build-verification.md`. My first wording there said Bash writes weren't covered. I checked `shell.js` and corrected it: visible shell writes to the store were already refused.
- Suite 296/296 before and after the merge; both plugin validations pass.
- I pushed the branch and told Terminal 1 the base and shared files.
- I ran no real sessions, didn't start #32, and didn't merge into main.

## Files changed

- `solution/scripts/lib/entries.js`
- `tests/store-format.test.js` (new), `tests/secret-guard.test.js`, `tests/secret-phrasings.test.js`, `tests/seam2/scenarios/lessons.js`
- `docs/acceptance/build-verification.md`
- this entry
- GitHub issue #33 (new)

## Where it stands

Deterministic checkpoint done; waiting for the person.
- The `lessons` regression run needs the real-session window, which is Terminal 1's.
- #23 stays open until that run.
