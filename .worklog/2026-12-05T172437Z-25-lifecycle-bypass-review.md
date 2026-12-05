**Their words:**

[pasted: the #25 checkpoint at 83d26b1 and the H0–H12 checklist accepted; don't amend ADR 0004 yet; a git commit is no proof of human authorisation because Claude can commit; review the HEAD-based protection against that; keep job 6 N7 (genuinely Stale or Expired Rules get no general blocking authority); document the remaining lifecycle-manipulation bypass and tell apart legitimate lifecycle changes, unauthorised weakening, deliberate manipulation of evidence and actual human authorisation; no broader enforcement or architectural change without approval; weaken is approved for two attempts in a row once the window is allocated; keep H10 and H11 unverified; Terminal 2 keeps the window for #31; only the bounded review now, keep the work-log checkpoint and stop; no polling. About 20 lines.]

**What I did:**

- I reviewed the HEAD-based protection. It is friction, not authorisation: Claude can commit itself, and it doesn't apply without git, or to merged: and date:.
- I posted the review on #25: a table of the four cases, the remaining bypass (deliberate manipulation lifts a Block through N7, and once committed it also allows retiring the Rule), what already limits it, and options a–d (recommended: a plus b, no new blocking authority).
- I corrected build-verification's #25 boundary text, which had implied the committed state was a safeguard, and documented the bypass. No code, test or ADR change. No real sessions.

**Files changed:** docs/acceptance/build-verification.md, this entry.

**Where it stands:** review done, stopped. #25 waits for the window (weaken, twice in a row) and the person's choice among a–d. H10 and H11 stay unverified.
