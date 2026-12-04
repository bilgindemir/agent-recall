**Their words:**

[pasted: acceptance of #13 (the marketplace hook check tracked in #27) and the go-ahead for #14, about 12 lines. Follow the spec, ADR 0003, the acceptance criteria and TDD. Treat fail-closed when Node is missing or the guard crashes as critical, and don't mark it verified without execution evidence. Coordinate with Terminal 2, which does #15 in a separate worktree. Complete only #14; commit and push; update GitHub; report acceptance results, test evidence, limitations and the checkpoint SHA. Preserve the work-log mechanism and history.]

**What I did:**

- I claimed #14 and read the secret scenarios T1 to T14 and the guard-bypass research on onFailure. I recorded real PreToolUse Write and Edit payloads from a headless session on a fixture and saved them as templates (probe files and transcript deleted).
- Test-first: I wrote 24 Seam 1 guard tests (23 red at first) and taught the hook runner to honour matchers. Then I built the guard: a separate PreToolUse registration for Write, Edit and NotebookEdit with onFailure "block". It rebuilds the file after the edit and checks exact .env and secret-named env values (in memory, never following a link out of the project), encoded copies, key formats, private keys, assignments, and random strings near a secret word. In CLAUDE.md it checks only the plugin block and added lines.
- I ran real headless sessions (Haiku, --plugin-dir, fixture projects). The secret write was denied and the [REDACTED] resubmission landed, in acceptEdits and in auto. No Node, a crash and a timeout each blocked the write, with no file left. A clean control wrote normally. I found that non-JSON or truncated stdout with exit 0 lets the write through, so I changed the tests first (17 red), then made a deny exit 2 with the reason on stderr. I re-ran the real sessions on the final code and kept direct evidence for the no-Node block (the tool result text).
- I made every guard test end with the canary search, checked that this does fail a test, and added a T12 test (it passed at once). The suite is 38/38, 20 of 20 runs. Both validators pass. ./check fails only on the README.
- I looked read-only at Terminal 2's worktree: it touches package.json and tests/seam2*, with no overlap with my files.
- I committed ea9c4fa (guard and tests) and 7899193 (V7 and V8 results, ADR 0003 correction) and pushed. I posted results on #14, ticked its criteria, closed it and set it Done. I added the untestable modes to #27. I deleted all fixtures, probe plugins, debug logs and session transcripts.

**Files changed:** solution/hooks/hooks.json, solution/scripts/agent-recall.js, solution/scripts/lib/ (guard.js, secrets.js, locations.js), tests/support/hook.js, tests/fixtures/events/pre-tool-write.json, tests/fixtures/events/pre-tool-edit.json, tests/secret-guard.test.js, docs/acceptance/build-verification.md, docs/adr/0003-one-secret-guard-on-every-persist-path.md, this entry.

**Where it stands:** #14 is done. Interactive, bypassPermissions, dontAsk and the protected-path modes are moved to #27. #26 is now unblocked. Waiting for them before the next ticket.
