**Their words:**

[pasted: approval of the final consistency fix, about 40 lines. 1: remove automatic quarantine; auto-loaded files hold only stable Memories; lifecycle-sensitive ones stay in .claude/recall/; staleness and expiry evaluated at check time and excluded from recall and blocking; all changes are visible guarded edits by Claude; update ADR 0001 and scenarios P5 and N5. 2: accept duplicate handling, but don't trust the newest entry by file time; use reliable ordering and validity; if there's no authoritative entry, flag the conflict instead of applying or blocking. 3: update the map's storage decision for scope and lifecycle; sync the glossary list in the map; record that no model calls are needed; keep latency, permission behaviour and environment assumptions as verification items; carry Terminal 2's unverified behaviours; reconcile the enforcement approval mechanism with ADR 0004; make sure no mandatory requirement is missed. 4: verify all ten tickets are closed, ADRs 0001-0004 consistent and scenarios covering six jobs and constraints; commit and push without rewriting history; close the map and mark it Done; report the checkpoint, verification items and /to-spec readiness. No implementation; no new discovery tickets unless critical.]

**What I did:**

- I pulled main (aab2602, Terminal 2's ADR 0004 and closed H). I confirmed all ten tickets #2 to #11 are closed.
- I rewrote ADR 0001: automatic quarantine is now a rejected option, Expired and Stale are worked out at check time, every change is a visible edit, and interrupted moves are never resolved by file time (no authoritative entry means nothing applies or blocks, and the conflict is flagged). I reworded scenarios P5 and N5, and the job 6 N6 mention.
- Reconciling with ADR 0004, I found and fixed two more points. The quarantine wording went. "Stale or unverifiable: no Block" now separates an End condition that can't be evaluated (not met, still blocks) from evidence that can't be checked (Stale, no Block), matching F. I added the weakening-edit exception to ADR 0002 and the glossary's Proposal.
- I wrote docs/acceptance/build-verification.md: V1 to V14 verification items with fallbacks (including Terminal 2's unverified guard and enforcement cases), the environment assumptions, the no-model-calls fact, and a mandatory-requirements traceability table. It notes that marketplace.json owner.name is still a placeholder.
- In the map, I rewrote the storage line (scope and lifecycle), synced the glossary list to 15 terms, added the no-model-calls note, and replaced the fog with a pointer to the verification doc.
- Checks: the work-log section is identical to upstream/main, all six job headings are present, the secret grep is clean, and ./check shows the two expected FAILs (empty plugin, README) only.
- I committed 6b66a5c and pushed. I posted a completion comment on map #1, closed it, and set it Done in Project #1, so all 11 items are Done and no issues are open. Then I committed this entry.

**Files changed:** docs/adr/0001-hybrid-memory-storage-in-the-project.md, docs/adr/0002-capture-by-the-main-claude.md, docs/adr/0004-block-after-one-reminded-break.md, docs/acceptance/scenarios.md, docs/acceptance/build-verification.md (new), GLOSSARY.md, .worklog entries.

**Where it stands:** Wayfinding is done. Ready for /to-spec. No implementation started.
