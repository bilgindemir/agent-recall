**Their words:**

[pasted: #38 Option A approved, a test-only freeze exception. Assign #38 and set it In Progress; commit the outstanding work-log entry; a corrective branch. Tests first: attempt 2's housekeeping state passes; a Memory outside the plugin block fails; unexpected recall-store files or extra content fail; any unrelated new, modified or deleted file fails; Claude's own edits to .claude/recall/.gitignore fail even with legitimate content. Correct the exclusive-storage check to tell Memories from housekeeping; V4 to allow only the automatic creation of the .gitignore with exactly the state.local.json line, its origin confirmed through tool-call evidence, no other exemption. Keep the visible Write/Edit requirement, provenance, secret scans and criteria. A separate P3 issue for the quote-insensitive parser, with a reproduction and sanitised evidence, deferred. Targeted tests, npm test, both validations and ./check with NO_COLOR=1 and FORCE_COLOR unset. Confirm no solution/ changes. Commit and push. No merge, no closing #38, no parser fix, no real sessions. Report. Opus 5.5. About 30 lines.]

**What I did:**

- Assigned #38 to the person's account and set it In Progress.
- Committed and pushed the previous work-log entry on main (ce4bc0d), then created branch fix/38-remember-decision-housekeeping.
- Test first: tests/remember-decision-scenario.test.js, 9 tests, using the plugin's own state module to make the housekeeping. Before the change the file failed to load (the scenario exported no checks). After the change, one case (a deleted file) found that the scenario's snapshot threw on a deleted tracked file; I fixed that so a deletion is reported as a change.
- Scenario changes (test code only, remember-decision.js):
  - onlyInClaudeMd: fails on any file under .claude/rules/, and on any file in .claude/recall/ other than .gitignore and state.local.json; the .gitignore must hold exactly "state.local.json", sit next to the state file, and not have been touched by any Claude tool call.
  - onlyClaudeMdChanged (V4): exempts only an ignore file created in this session under the same conditions; everything else, including changes to or deletion of an existing ignore file, still fails; the visible Write/Edit requirement is unchanged.
  - The checks are exported for the tests.
- Ran the corrected storage check read-only against both real fixtures with their transcripts' tool calls: both pass. The fixtures are unchanged.
- Created #39 (P3, needs-triage, a sub-issue of #28, project Todo) with a local reproduction table; no fix.
- With NO_COLOR=1 and FORCE_COLOR unset: targeted 24/24, npm test 352/352, both validations and ./check pass; nothing under solution/ changed.

**Files changed:** tests/seam2/scenarios/remember-decision.js, tests/remember-decision-scenario.test.js, this entry (and the earlier entry committed on main).

**Where it stands:** pushed on the branch. Not merged; #38 open; #39 deferred. Waiting for the person's review and a live acceptance run.
