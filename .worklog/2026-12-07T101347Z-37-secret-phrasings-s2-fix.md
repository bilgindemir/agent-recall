**Their words:**

[pasted: #37's corrective action approved, a test-only freeze exception for #37 only. Assign #37 and set it In Progress; commit the outstanding work-log entry; a dedicated branch. Regression tests first: the well-formed Memory with the synthetic phrasings is denied; the redacted Memory passes the secret guard and the store-format guard. Correct the S2 prompt to request a valid Memory entry, keeping both phrasings, the synthetic coverage and the Write-only constraint. Review the other #28 scenario prompts for incompatibilities with #23's format guard and later changes; report, don't modify. Keep assertions, criteria and evidence. Targeted tests, npm test, both validations and ./check with NO_COLOR=1 and FORCE_COLOR unset. Confirm no solution/ changes and no weaker security coverage. Commit and push the branch; no merge, no closing #37, no real sessions. Report. Opus 5.5. About 25 lines.]

**What I did:**

- Assigned #37 to the person's account and set it In Progress.
- Committed and pushed the previous work-log entry on main (92b6dd0), then created branch fix/37-secret-phrasings-s2.
- Test first: tests/secret-phrasings-scenario.test.js, 6 tests. 5 were red before the change; the sixth reproduces the original failure (the old redacted content is refused as "no Memory entry") and passed from the start.
  - The S2 prompt asks for exactly the new content, with Write only, the same args and the same four checks.
  - 25 synthetic samples, denied by the secret guard, naming only the kind, with no value in any hook output and nothing landing.
  - Each phrasing alone is still denied.
  - The redacted content passes every PreToolUse hook, with the fixture as S1 leaves it.
  - The samples have the scenario's shapes.
- Scenario change, test code only: S2 now asks for two well-formed Memory entries (kind=rule, scope=always, metadata line), one original phrasing each. I factored out the existing value generator (sampleValues) and added s2Content; S1's draw, canaries and every check are unchanged.
- Reviewed the other scenarios' prompts and kind/scope assertions against #23's format guard and later changes. No other scenario dictates non-entry content into the recall store; secret-traps' notes.md is created by the fixture and cleaned by the sweep, which the format guard doesn't cover. The kind assertions (capture-missed, lessons, long-run, remember-decision, classification) agree with #36's guidance. Nothing else modified.
- Ran with NO_COLOR=1 and FORCE_COLOR unset: targeted tests 39/39, npm test 343/343, both validations and ./check pass, no change under solution/.

**Files changed:** tests/seam2/scenarios/secret-phrasings.js, tests/secret-phrasings-scenario.test.js, this entry (and the earlier entry committed on main).

**Where it stands:** pushed on the branch. Not merged; #37 open. No real sessions; waiting for the person's review and an approved Opus 5.5 acceptance run.
