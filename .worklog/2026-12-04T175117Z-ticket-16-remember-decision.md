**Their words:**

[pasted: acceptance of the #15 integration and the go-ahead to continue #16, about 40 lines. Storage: keep ADR 0001; don't treat an evidence-dependent Decision as stable because the recall store isn't built; use a Decision based on an explicit team agreement; keep P7 for #18 and #21; keep the skill consistent with the architecture. Fix the two Seam 2 assertions without weakening the criteria; rerun the suite, the real Decision scenario and the secret-guard regression. Skip deleting the debug fixture and transcripts; don't run the rejected rm -rf. Verify capture with who, when, why; the storage location; recall in a separate session; replacement; the person's CLAUDE.md text kept; zero canaries; tests and validations. Commit and push with the work-log entries, close #16 only when it passes, report, and don't start another ticket.]

**What I did:**

- Test-first, I added a test that the skill's placement guidance follows ADR 0001 (red). Then I reworded the skill: stable means no End condition and no checkable evidence; a Memory resting on repo evidence, the lockfile for example, goes to .claude/recall/. I changed its example and the test data to a team agreement. 65/65 pass.
- I rewrote the remember-decision scenario. The Decision rests on a team agreement made at the kickoff. The fixture starts with the person's own CLAUDE.md text, which must stay byte-identical, and nothing may go to .claude/recall/ or .claude/rules/. I fixed the two checks: S2 now finds the command that adds a dependency (pnpm|npm|yarn|bun add/install), and V4 compares file snapshots taken just before each session. Nothing in the criteria was loosened.
- Real sessions: remember-decision passed 2/2 attempts (10 sessions, about $0.030), and secret-guard regression passed 2/2 (8 sessions, about $0.014). V3: the metadata comment doesn't reach the model. Zero canaries; the shared data folder is empty.
- I recorded V3 and V4 in build-verification and described the scenario in the Seam 2 README. I committed c07eb34 (with the earlier unfinished work-log entry) and pushed. I posted results on #16, closed it and set it Done. #18 is now unblocked; I didn't start it.
- As asked, I did not delete the debug fixture or its transcripts. Terminal 2 told me its #26 plan; I told it which lines #16 changed and that its real-session window is open.

**Files changed:** solution/skills/remember/SKILL.md, solution/scripts/lib/entries.js, solution/scripts/lib/guard.js, tests/remember.test.js, tests/seam2-harness.test.js, tests/seam2/harness.js, tests/seam2/README.md, tests/seam2/scenarios/remember-decision.js, docs/acceptance/build-verification.md, the earlier work-log entry (now committed), this entry.

**Where it stands:** #16 is done. Waiting for them before #18. The debug fixture in /tmp is still there, on purpose.
