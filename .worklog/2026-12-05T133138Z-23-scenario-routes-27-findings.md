**Their words:**

[pasted: approval of the #23 assertion correction with safeguards, about 20 lines: tell apart a failure delivered through PostToolUseFailure, a masked failure detected through PostToolUse, and a failure the plugin recorded; verify recording whichever route delivered it, keep a separate check that PostToolUseFailure works, don't weaken confirmed recovery; add the acceptEdits "sensitive file" refusal to #27 with the exact platform behaviour and the required human verification; record that an Expired notice can make Claude read the whole recall store, exposing unrelated Memories; Terminal 2 has the window; run the deterministic tests, commit and push, report readiness for #23; no real sessions, no polling, no other ticket.]

**What I did:**

- Test first: the Seam 2 harness now gives each tool call its error flag and result text (in memory, test side only).
- The lessons scenario now:
  - records in S1 how a failing `make test` was delivered ("N via PostToolUseFailure, N masked and seen by PostToolUse");
  - checks separately that the plugin recorded it in the working state (hex id, open or recovered);
  - keeps the nudge and one-Lesson checks unchanged;
  - has a new S4 that runs a plain failing `make lint` and requires the PostToolUseFailure hook and its recording, so a masked run can't pass it;
  - counts a masked failure as a failed command in S2 (stricter).
- I added 6 deterministic tests for these checks (tests/lessons-scenario-checks.test.js).
- On #27 I recorded the acceptEdits "sensitive file" refusal, as Terminal 2 reported it. I didn't observe it, and the exact message wasn't captured. I added the human checks per mode and the whole-store-read finding. I put the same finding on #20 and in build-verification's #20 row.
- npm test 195/195; both validations pass; the work-log section is unchanged. No real sessions.

**Files changed:** tests/seam2/harness.js, tests/seam2-harness.test.js, tests/seam2/scenarios/lessons.js, tests/lessons-scenario-checks.test.js, docs/acceptance/build-verification.md, tests/seam2/README.md, this entry and the previous one (19-window-released-relayed).

**Where it stands:** #23 is ready for real-session verification (lessons, twice in a row) when the window is allocated. It is Terminal 2's now. #23 stays open.
