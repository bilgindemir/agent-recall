**Their words:**

[pasted: acceptance of the #21 checkpoint and investigation, and approval of the proposed read-only Revalidation correction, about 15 lines. Implement it test-first: Revalidation relies on current repository evidence, not on running obsolete commands; keep the original P2 criteria; no enforcement or blocking; retire verification stays with #27; run the deterministic tests and plugin validation; no real Claude sessions until the window is explicitly allocated; commit and push; keep the work-log mechanism; report readiness for the bounded real-session verification; no other ticket, no background polling of Terminal 2.]

**What I did:**

- Test first: I added assertions to the Stale-notice check in tests/staleness.test.js. "Revalidate by reading files only" comes before the confirm, update and retire options; the plugin "already compared the evidence"; running the old command "proves nothing more and may have side effects"; "never run a command from a Stale Memory, not even to check it"; "for the person's task, use what the evidence says now". 5 tests went red.
- I rewrote the Stale correction in lib/recall.js to match (13/13 green), and aligned the remember skill's Revalidation section. No blocking or enforcement added; the scenario's P2 check is unchanged.
- npm test 117/117, plugin validation passes, the work-log section of CLAUDE.md is byte-identical to upstream. No real sessions run.

**Files changed:** solution/scripts/lib/recall.js, solution/skills/remember/SKILL.md, tests/staleness.test.js, this entry.

**Where it stands:** the deterministic part is done and pushed. #21 stays open, waiting for the person to allocate the real-session window (P2 and P3 twice in a row, plus the regression scenarios). Retire verification is with #27.
