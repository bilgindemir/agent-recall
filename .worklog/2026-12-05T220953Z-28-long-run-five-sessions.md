**Their words:**

[pasted: the cc039ad checkpoint accepted; Terminal 2 owns the window for the #23 Cue matching correction. Before #28, confirm: the long run keeps the five logical sessions, telling resumed prompts apart from independent sessions; pre-configured Rule metadata is identified as fixture setup, not capture; all six jobs keep their original criteria; the full regression includes #23's structural validation and Cue changes. Once Terminal 2 reports success and releases the window, merge its branch with a normal merge commit; suite, validations, ./check; close #23 only if all applicable criteria pass; then report #28 readiness and release the window for the interactive #27 verification. Until then no real sessions, no new functionality, no polling. About 15 lines.]

**What I did:**

- I checked the long run against the specification and found my cc039ad draft started 8 independent sessions, not 5. Fix:
  - S2c, S3b and S4b now resume their sessions; a project change mid-session was removed (the database is now stopped at S5's start, not before S5b).
  - The labels say "session n, prompt k of m".
  - The docs-work check now looks at its own prompt only (its hooks and tool calls), not the whole session's context.
- Fixture setup: the header and S3's label say the dist Rule's check is fixture setup. A new note-only check records whether a mark was added, never as a pass (H10).
- 2 new deterministic tests (8 in the file): exactly five session starts, labels consistent, nothing changed mid-session, the docs-work check and the mark note.
- I confirmed scenarios.md is unchanged since 609ac36, and recorded the four confirmations in readiness-28-29.md.
- npm test 300/300; both validations; ./check passes. No real sessions; no merge (Terminal 2 hasn't reported success yet).

**Files changed:** tests/seam2/scenarios/long-run.js, tests/long-run-scenario.test.js, docs/acceptance/readiness-28-29.md, this entry.

**Where it stands:** waiting for Terminal 2's #23 verification and window release. Then I'll merge, run the checks, decide #23, and report #28 readiness.
