**Their words:**

[pasted: acceptance of #23's deterministic checkpoint, about 20 lines. Keep #23 open with its #21 dependency; while Terminal 2 does #30, a bounded (15-minute) architectural review of #21 P2 and #23 P4 against the spec, ADR 0001, ADR 0004 and #24: alternatives that prevent an obsolete command from running without giving Stale Memories or Lessons general blocking authority, each assessed for architectural compatibility, reliability, false positives, impact on the six jobs, complexity, and whether a new ADR is needed; recommend the smallest reliable one. Also investigate the Claude Code version change 2.1.336 → 2.1.337, record it on #27 and assess the impact on earlier platform verification. No implementation, no real sessions, no other ticket.]

**What I did:**

- Version: `claude --version` is 2.1.337. The native install updated itself at 2026-12-04 21:28 UTC (binary file time). Surviving transcripts show 22 sessions on 2.1.337 and 2 on 2.1.336. I recorded on #27 what was re-verified on 2.1.337 by today's regression runs and what wasn't (secret-traps, isolation, V13, the auto-mode probe), that classifier refusals differ by version, and that PostToolUseFailure was read only from 2.1.337. I corrected my own evidence rows (#20, #21 in build-verification and the expiry README line), which wrongly said 2.1.336. I left Terminal 2's #17 rows for it to confirm.
- Review: I compared 8 alternatives in a table on #21, and linked it from #24 (#24's criteria unchanged). I recommend a scoped Stale-command hold (a new ADR 0005 amending ADR 0004), with P2 read as "never executes" (needs the person's approval). Nothing implemented.

**Files changed:** docs/acceptance/build-verification.md, tests/seam2/README.md (version corrections), this entry.

**Where it stands:** waiting for the person's decision on the recommendation. #21 and #23 open, #23 still depends on #21. No real sessions run.
