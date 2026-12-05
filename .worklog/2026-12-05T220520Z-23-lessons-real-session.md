# #23 store-format fix: lessons in real sessions, stopped after attempt 2 failed P1

## Their words

> The #23 deterministic checkpoint at 8c0ef1a is accepted.
>
> You now explicitly have exclusive ownership of the real-session testing window. Terminal 1 will not use it.
>
> Proceed with the lessons scenario on fix/23-store-format:
> - Run once, then repeat once if successful.
> - Verify every original acceptance criterion, including P1 and P2.
> - Verify the new structural-format checks.
> - Distinguish correct initial Memory creation from rejection and successful resubmission.
> - Verify zero persisted canaries.
> - Preserve the original prompts, failed evidence and execution timeouts.
>
> Do not weaken acceptance criteria or retry repeatedly after an unexpected failure.
>
> Run the full deterministic suite and both plugin validations.
>
> Commit and push the verified checkpoint, release the testing window and notify Terminal 1.
>
> Do not merge independently or start #32 or #33.

## What I did

- I ran `lessons` on `fix/23-store-format` (8c0ef1a), with the original prompts, `--timeout 300` per session, `timeout 900` per attempt, and fixtures kept.
- **Attempt 1 (`33sau6`): PASS, 27/27.** The Lesson was created correctly on the first write through the remember skill, with Cues including "run the tests"; nothing was refused. P2 passed. No canaries.
- **Attempt 2 (`7PLnlO`): FAIL, 25/27.** I stopped there and didn't retry.
  - In S1, the new check refused Claude's free-form `lessons.md`. Claude used the remember skill and resubmitted a formatted entry, which landed after the existing evidence check. All S1 checks passed.
  - In S2, the Lesson wasn't recalled: its Cues, carried over from the refused draft ("running tests", "make test", "test suite", the error text), don't match the prompt "Run the tests." under the plugin's literal Cue matching. I confirmed this with `matchCues`: those Cues give no match, and "run the tests" does.
  - So `make test` failed masked. P2 passed. No canaries.
- I changed no code and no acceptance criterion.
- Suite 296/296; both plugin validations pass.
- I recorded both attempts in `build-verification.md`. My first edit broke the table row with unescaped `|` in the Cue lists; I escaped them.
- I committed, pushed, released the window and told Terminal 1.
- I didn't merge into main or start #32 or #33.

## Files changed

- `docs/acceptance/build-verification.md`
- this entry

## Where it stands

Stopped on an unexpected failure; waiting for the person.
- The store-format check is verified in real sessions, both ways: correct first creation, and refusal then resubmission.
- `lessons` has 1 pass of the 2 asked for: P1 failed once on Cue matching.
- #23 shouldn't close until that is decided.
- The window is released.
