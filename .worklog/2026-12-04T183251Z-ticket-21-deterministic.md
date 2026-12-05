**Their words:**

[pasted: acceptance of #18 and the go-ahead for #21 (Staleness and Revalidation) from main 930a8d8, about 30 lines. Follow the spec, ADRs, criteria and TDD; keep Stale, Expired and Active distinct; use the existing recall check and stay consistent with #20; cover evidence-dependent Memories, changes between and during sessions, confirm/update/retire, missing or unverifiable evidence, missing working state, Stale excluded from recall, provenance and one authoritative Memory; include P7. Terminal 2 owns the real-session window for #17: develop deterministically and coordinate first. Complete only #21, commit and push, report; don't start another ticket; keep the work log and history.]

**What I did:**

- I claimed #21 and wrote 13 Seam 1 staleness tests first (9 red): Active/Stale, P2, missing and uncheckable evidence, N1, several evidence files, P6 mid-session, N4 with a missing or broken state file, confirm/update/retire, guard fingerprints, secret-bearing files (canary test) and P7 placement.
- I built lib/lifecycle.js (status Active/Stale, with a CHECKS list #20 extends) and wired it into recall's check: Stale entries are left out, and a correction names only the subject key, file and evidence. I added evidence checks to the guard's entry hygiene: only in .claude/recall/, never a secret-bearing file, and the current fingerprint, given in the deny reason. I added evidence and Revalidation guidance to the /remember skill (test first). #18's tests and scenario now carry real fingerprints via a shared helper. 117/117, validation passes.
- I wrote the staleness Seam 2 scenario (P5/P2, P3, P7, in auto mode) but haven't run it: Terminal 2 holds the real-session window for #17 and asked for a diagnostic run first. I agreed, and pointed it to a possible cause (writes to .claude/recall/ are refused in headless acceptEdits).
- I committed and pushed a90b00e (the deterministic part).

**Files changed:** solution/scripts/lib/{lifecycle,recall,entries,guard}.js, solution/skills/remember/SKILL.md, tests/staleness.test.js, tests/recall.test.js, tests/remember.test.js, tests/support/recall-entries.js, tests/seam2/scenarios/{recall-task-scope,staleness}.js, this entry.

**Where it stands:** not finished. The deterministic part is done and pushed; the real-session checks are blocked until Terminal 2 releases the window. #21 stays open.
