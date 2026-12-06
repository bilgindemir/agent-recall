**Their words:**

[pasted: approved, the test-only improvements for #34 on feat/34-remember-instruction: auto as the default mode for the remember-instruction scenario; document the headless acceptEdits limitation; diagnostics for remember skill calls, memory Write/Edit attempts, permission denials, guard denials and behaviour after the Stop safety net; sanitised, never credentials or raw secret-bearing arguments; keep the acceptance assertions, don't weaken pass criteria; test-first; full suite, validations, ./check; confirm no production files changed since c4822d0; commit and push. No real sessions, no merge, no closing #34. Report the SHA, files, results and the exact acceptance command with Opus 5.5 and --keep. #35 and #36 stay frozen. About 15 lines.]

**What I did:**

- Test first: 5 new tests, all 5 red at first.
  - The harness records each hook response's and tool call's position in the stream.
  - The default mode is auto, and the acceptEdits limitation is documented in the scenario.
  - The pass checks are unchanged, and the diagnostic is a note.
  - The diagnostic categories: refused by Claude Code (permission needed, sensitive file, classifier), denied by Agent Recall (secret guard, shell write, store format, duplicate subject, evidence, Block, weakening, other), applied, plus what followed the safety net and whether the reply says "Not keeping".
  - Sanitisation: a planted secret in arguments, refusal text and the reply never appears; only fixed categories and memory-file paths are printed.
- Implementation (test code only): an `at` position in tests/seam2/harness.js; in the scenario, auto by default, a header documenting the limitation, and a `diagnose` note check after the existing four.
- npm test 329/329; both validations pass; ./check passes; 0 files under solution/ changed since c4822d0. No real sessions; not merged.

**Files changed:** tests/seam2/harness.js, tests/seam2/scenarios/remember-instruction.js, tests/seam2-harness.test.js, tests/remember-instruction-scenario.test.js, this entry.

**Where it stands:** pushed on the branch. Waiting for the person's acceptance run with Opus 5.5 and --keep.
