**Their words:**

[pasted: their final decisions on H, about 25 lines. They accept H and ADR 0004 and approve deferring the one-off exception command, since explicit Rule changes are enough for the MVP. They accept the human-approval mechanism for removing or weakening a blocking mark or Rule check, provided that Claude can't approve its own exception, automatically accepted edits aren't taken as human authorisation, the operation is denied when genuine approval can't be established, expiry and staleness are handled separately under F, and the secret guard can't be bypassed. Carry permission-mode behaviour into the build's verification requirements. Record and commit. Terminal 1 owns the final consistency review, map closure and /to-spec. No other review, no new tickets, no implementation; report the final checkpoint and stop.]

**What I did:**

- I recorded their conditions in docs/adr/0004-block-after-one-reminded-break.md: a weakening edit needs genuine approval; an automatically accepted edit isn't approval; the prompt is used only in modes verified to reach a person, and every other mode denies; expiry and staleness that the plugin itself verified follow F's path; nothing bypasses the secret guard. I added a build verification requirement for each permission mode, and sharpened scenario job 6 N6 to match.
- I posted the final decisions on the closed #9. I didn't edit the map, since Terminal 1 owns its closure.
- I committed only my own paths (ADR 0004, scenarios and this entry) and pushed. The other session's untracked work-log entry stays for it to commit.

**Files changed:** docs/adr/0004-block-after-one-reminded-break.md, docs/acceptance/scenarios.md, this entry.

**Where it stands:** Done. This session stops here, as they asked. The consistency review, map closure and /to-spec belong to Terminal 1.
