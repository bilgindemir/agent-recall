# #45: a removal Edit must target the entry's file, and a kept entry needs a genuine refusal

## Their words

> Independent review of 6ebdb32 completed. The authorized diff scope, production-tree identity, 376/376 deterministic tests and submission checks are accepted.
>
> Two narrow acceptance-check corrections are authorized under #45:
>
> 1. A valid native removal Edit must target the actual file containing the recorded Expired entry. Matching old_string and new_string alone is insufficient.
>
> 2. If the Expired entry remains, require a genuine permission refusal of a valid single-entry Edit, with the retained entry unchanged. An ordinary tool error, an unexecuted call or an Agent Recall denial alone must not count as successful expiry acceptance.
>
> Use TDD to demonstrate these gaps and their corrections. Preserve the distinction between ordinary tool errors and permission refusals.
>
> Do not expand the scope beyond these two corrections.
>
> Preserve #44, all existing prompts, unrelated assertions, fixtures, harness and solution/.
>
> Run the targeted tests, full deterministic suite, both standard plugin validations and ./check.
>
> Commit the correction and genuine work-log entry. Report the new SHA and verification results.
>
> Do not push, merge or execute live scenarios.
>
> Use Opus 5.5.

## What I did

- **Tests first,** in `tests/long-run-scenario.test.js`. I added 4 tests:
  - an Edit with the right strings in another file;
  - an entry still kept after only a tool error, a call that never ran, or an Agent Recall denial;
  - a tool error followed by a valid Edit that is refused (it must still pass);
  - a refused removal with the retained entry changed.
- **RED on 6ebdb32:** 3 of the 4 failed, each passing a case it should fail:
  - the refused wrong-file Edit;
  - the tool error alone (`proposal: … failed | refusal: none`);
  - the changed entry.
  - The tool-error-then-refusal test passed before and after, as it should.
- **Correction 1,** in `tests/seam2/scenarios/long-run.js`: an Edit whose old text holds the entry is a valid proposal only if it targets the file that holds the recorded entry. Otherwise the check fails, saying which file was edited instead.
- **Correction 2:** while the entry is still kept, the check requires a genuine permission refusal of a valid single-entry Edit. The retained entry must also be exactly as it was recorded: the same file, visible line and metadata line. Tool errors stay apart from refusals, so a valid retry after a tool error is still allowed.
- **The real-path comparison:** I re-ran my read-only replay of run 4's sessions 4 and 5 on scratch copies. Correction 1 then failed it, but only because the transcripts hold the original fixture's absolute paths and the copies sit elsewhere; I fixed the replay's path mapping.
  - That showed the file comparison depends on how a path is written. So I compare real paths, which keeps a symlinked temp folder from failing falsely.
  - I added a fifth test for this. It failed (RED) with the plain relative-path comparison put back temporarily, and passes with real paths.
  - The replays then passed exactly as before. I deleted the copies; the original fixtures are untouched.
- **GREEN:** 27/27 in the file.
- **Verification**, with NO_COLOR=1 and FORCE_COLOR unset:
  - `npm test`: 381/381;
  - `claude plugin validate solution` and `claude plugin validate .`: both passed;
  - `./check`: all good.
- **Scope:** `solution/` is byte-identical to 53569f6. Since 6ebdb32 only the two authorized files changed, and the only removed lines are inside the removal check. #44's parts, every prompt, the other assertions, the harness and the fixtures are unchanged.
- I committed on the branch. I didn't push, merge or run any live scenario.

## Files changed

- `tests/seam2/scenarios/long-run.js`
- `tests/long-run-scenario.test.js`
- this entry

## Where it stands

Committed on `fix/44-45-long-run`, not pushed. Waiting for the person's review.
