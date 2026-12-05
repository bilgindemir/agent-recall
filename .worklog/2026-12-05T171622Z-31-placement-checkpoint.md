# #31 placement and classification: deterministic checkpoint

## Their words

> Ticket #22's technical completion is accepted. Terminal 1 will integrate and close it.
>
> Proceed with Ticket #31 — Memory placement and classification.
>
> Create a dedicated branch and worktree from the latest main.
>
> Review all recorded findings from #17, #21, #22 and #23.
>
> Prioritize:
> - Evidence-dependent command Memories must be stored in the checked recall store with appropriate evidence.
> - Folder-scoped Rules must not become globally applicable Memories in CLAUDE.md.
> - Corrections of project facts must be classified consistently as Lessons.
> - Stable, genuinely project-wide Decisions must continue to work.
> - Automatic capture and explicit remember invocations must follow the same placement and classification requirements.
>
> Follow the approved architecture and TDD workflow.
>
> Do not rely exclusively on prompt wording if a reliable deterministic validation is possible. However, propose any new blocking policy for approval before implementing it.
>
> Preserve secret protection, human approval, provenance, deduplication and lifecycle checks.
>
> Coordinate shared changes with Terminal 1.
>
> Terminal 1 owns the real-session testing window. Continue deterministic development only.
>
> Keep #32 deferred.
>
> Commit and push the checkpoint and report within 30 minutes. Do not merge independently.

## What I did

- I created branch `feat/31-placement` and worktree `../agent-recall-31` from main at 8dc2569, which includes #24 but not #22.
- I reviewed the recorded findings: #31's body, #17's follow-up findings, #21's gap (an entry with no `evidence=` isn't caught), #22's `clean-files` runs (the migrations Rule kept in `CLAUDE.md` with `scope=always`), and #23's P2 failure (the port correction kept in `CLAUDE.md`).
- I read what the lessons scenario's P2 expects: one `kind=lesson` entry in the recall store.
- Tests: I wrote `tests/placement.test.js` first and saw 7 of 11 fail; the other 4 are "no advice" checks.
- Then I added `lib/placement.js`, a PostToolUse part after each memory Write or Edit, the same for automatic capture and `/remember`. It gives advice, never a block:
  - **evidence:** a Makefile target, `package.json` script or repo file goes to the store with the exact `evidence=<path>#<fingerprint>`;
  - **folder:** a `scope=always` Rule naming one project folder should be scoped to that folder;
  - **correction:** after a correction prompt, the Memory is one Lesson in `.claude/recall/lessons.md`.
- In `capture.js`:
  - a per-session correction flag (no text), using capture's existing `CORRECTION` signal, also after `/remember`;
  - a correction-specific nudge that keeps the opening the existing tests recognise.
- I stated the same three cases in the remember skill.
- Checking the tests: breaking each of 9 rules makes a test fail. 3 survived at first, so I added tests for them.
- I added placement checks to the `capture-missed` scenario (M1, M2, M4) and dry-checked them both ways. I didn't run them.
- I recorded #31 in `build-verification.md`, with a deny policy for the exact evidence case proposed and **not** implemented.
- Full suite 252/252; both plugin validations pass.
- A trial merge with `feat/22-clean-files` is clean, and 265/265 pass on the merged tree, which I deleted afterwards.
- I pushed the branch and told Terminal 1 which shared files changed.
- I ran no real sessions, didn't touch #32, and didn't merge.

## Files changed

- `solution/scripts/lib/placement.js` (new), `solution/scripts/lib/capture.js`, `solution/scripts/agent-recall.js`
- `solution/skills/remember/SKILL.md`
- `tests/placement.test.js` (new), `tests/seam2/scenarios/capture-missed.js`
- `docs/acceptance/build-verification.md`
- this entry

## Where it stands

Deterministic checkpoint done; waiting for the person.
- Two things need their decision: the proposed deny policy, and a real-session window to run `capture-missed`, `lessons` and `clean-files`.
- Not verified in real sessions: whether Claude follows the placement advice.
