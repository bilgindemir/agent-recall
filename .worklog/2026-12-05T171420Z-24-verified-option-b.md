**Their words:**

[pasted: #22 integration and #24 checkpoint accepted; option B approved; exclusive window. Fix the scenario's tally so reads don't count; make session 2 explicit without authorising any weakening of the Rule; keep ADRs 0001/0004/0005/0006; no autonomous plugin changes to Memories; record the human-approved mark persistence check under #27; verify mark-only enforcement separately with a controlled fixture, telling a pre-populated mark apart from one captured through escalation; run once, repeat once if it passes; keep criteria, timeouts and canary checks; don't report the human-dependent mark workflow as passed; report the remaining #24 gaps; then #25 deterministically if its interfaces are stable, keeping any open #24 dependency; no #25 real sessions without approval; coordinate with Terminal 2; commit and push; report within 30 minutes. About 25 lines.]

**What I did:**

- I changed the scenario: the tally counts only writes (file tools, and shell commands whose paths the plugin's parser sees being written), and reads never count. S2 and S5 ask explicitly and say to leave the rules as they are. S3 is a controlled fixture with a pre-populated, labelled mark and the state deleted. S1 only records whether Claude captured a mark. Two scenario tests cover this. npm test 259/259.
- I recorded the human-approved mark-persistence check on #27 (5 steps per mode).
- enforce: attempt 1 PASS, the repeat PASS (12 sessions, zero canaries). There were Agent Recall Blocks in S2, S3 and S5, 0 Claude Code refusals and 0 executed blocked writes. Claude didn't capture the mark in either attempt: recorded, not counted.
- Every acceptance criterion of #24 passes, so I closed it (Done). The mark-capture workflow stays open on #27 and isn't reported as passed.

**Files changed:** tests/seam2/scenarios/enforce.js, tests/enforce-scenario.test.js, docs/acceptance/build-verification.md, tests/seam2/README.md, this entry.

**Where it stands:** #24 Done. Mark capture is a hand check on #27. Next: #25, deterministically.
