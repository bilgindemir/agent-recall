**Their words:**

[pasted: acceptance of the #17 integration, about 20 lines. Keep #21 open with P2 marked unmet; no weakening, no further tuning; record P2 for architectural review alongside #24, keeping stale-memory exclusion separate from enforcing active Rules; release the window to Terminal 2 now; proceed with #20 (End conditions and expiry) per spec, ADRs, criteria and TDD; keep Active, Stale and Expired distinct; deterministic only, no real sessions, polling or waiting; commit and push; report readiness for real-session verification; don't start another ticket.]

**What I did:**

- I released the window to Terminal 2 by message. I marked P2 unmet in #21's body (a status section), and posted the architectural-review note on #24: Stale exclusion versus enforcing active Rules (obsolete Rules never block, ADR 0004).
- I claimed #20 and set it In Progress. Test first, I wrote tests/expiry.test.js (15 tests; 12 red at first):
  - each End condition type: merged (a merge commit and a fast-forward), exists, gone, date, manual;
  - N2 cases all not met: a missing branch, a branch with no commits of its own, the default branch, bad names, an ambiguous default branch, no git;
  - N1 and N3;
  - Expired before Stale, the two kept distinct;
  - P4: after a shell merge, and after a merge outside Claude;
  - a once-per-session nudge;
  - N4 with the state missing or broken;
  - no Memory content in the state;
  - the guard: placement and format.
- I built lib/endconditions.js (local read-only git with a timeout, no network). It plugs into lifecycle CHECKS before evidence. Recall nudges about Expired entries: all of them at session start, otherwise once per session, using hex ids in the working state. A new PostToolUse Bash hook (fails open, never blocks) picks up mid-session merges. The guard keeps end= entries in .claude/recall/ and accepts only the supported forms or manual:"…". Then the skill, test first (End-condition formats, a manual condition not re-asked, an "Expired" section).
- I wrote the expiry Seam 2 scenario (P1, N3) and documented the staleness and expiry scenarios. None were run.
- npm test 148/148, both plugin validations pass, the post-tool hook takes about 50 ms.

**Files changed:** solution/scripts/lib/{endconditions,lifecycle,recall,entries}.js, solution/scripts/agent-recall.js, solution/hooks/hooks.json, solution/skills/remember/SKILL.md, tests/expiry.test.js, tests/remember.test.js, tests/fixtures/events/post-tool-bash.json, tests/seam2/scenarios/expiry.js, tests/seam2/README.md, this entry.

**Where it stands:** the deterministic part of #20 is done and pushed. The real-session checks (P1 and N3, twice in a row) wait for an allocated window. #21 open (P2 unmet).
