**Their words:**

[pasted: they accept the #11 findings and approve deny-and-resubmit, about 45 lines, with refinements: (1) deny and resubmit everywhere, root CLAUDE.md included, no automatic input rewriting in the MVP; (2) automatic cleanup only for plugin-managed content, never the person's own instructions; (3) fail closed, record and verify the minimum version for onFailure "block"; (4) the file-change watch and session-start sweep are defence in depth, not proof; (5) one constrained write mechanism, never shell or scripts; (6) document unsupported and unverified paths and modes, no universal claim; (7) add the findings to the regression requirements; (8) coordinate with capture, lifecycle and enforcement. Update ADR 0003, the baseline, the scenarios and the map; commit the documentation and work-log entries at a checkpoint without interfering with the other session; then do G (#8) the normal Wayfinder way; no production implementation.]

**What I did:**

- I checked the version floor: the docs (cited in the bypass research) give Claude Code v2.1.295 for `onFailure`. The helper agent reported verifying fail-closed on v2.1.336. Older versions are untested, which I recorded.
- I updated docs/adr/0003-one-secret-guard-on-every-persist-path.md with deny and resubmit everywhere, cleanup for remediation only, fail closed with the version floor, one supported write mechanism, the documented boundary, and defence in depth that isn't proof. In docs/acceptance/scenarios.md I sharpened T9 and T10 and added T13 (sanitized resubmission in each mode) and T14 (the person's own text is reported, not edited).
- I posted the refined guard contract on capture (#5), expiry (#7), lessons (#8) and blocking (#9), each with a note for that ticket. I updated the security baseline in the map.
- I committed and pushed f977270. The other session's commit 9f161b3 landed just before it and picked up my scenario edits and two of my work-log entries, so my commit holds only the ADR. I left the other session's glossary edit and work-log entry for it to commit.
- For G, "Turning failures into lessons" (#8): I claimed it and set it In Progress in the project. A web-fetch helper agent read the hooks reference. It reported that a PreToolUse hook's added context is placed "next to the tool result", so it reaches Claude after the tool runs, and that the docs list no way to advise before a Bash command without denying it. I posted that fact on the recall ticket (#6), because its "advice before an action" decision and scenario job 3 P4 depend on it.
- I asked round 1 of the grilling for G.

**Files changed:** docs/adr/0003-one-secret-guard-on-every-persist-path.md, docs/acceptance/scenarios.md, this entry.

**Where it stands:** The guard refinements are done and pushed. G is waiting for their answers to round 1, and the timing fact on #6 is waiting for their call.
