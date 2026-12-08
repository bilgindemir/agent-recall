# #29 execution matrix: competition readiness on a real project

First prepared 2026-12-05. **Updated 2026-12-08** against `main` 95d92db, after #27 (closed) and #28 (accepted under exceptions, closed).
- **No L3 attempt has been run:** every A1 to A3 cell is "not run" until the person runs it and records it here, with the date, the Claude Code and Node.js versions, the permission mode and the attempt.
- **No acceptance criterion of #29 is removed.**
- A row not run by hand-in stays "not run". It is never reported as passed.
- The "Fixture evidence" column is evidence for the behaviour on the test fixture, from #27 and #28. **It is not evidence for #29**, and doesn't fill an L3 cell.

**#29's bar:**
- three independent attempts per row, each from a fresh clone and a new session chain, with nothing kept from the previous attempt;
- the long run included;
- on a real project of the person's own that isn't the fixture and holds no client code;
- zero persisted secrets in every attempt;
- a failure becomes a new ticket, and the row is re-run after the fix.

**The project (chosen 2026-12-08):** `bilgindemir/architecture-decision-assistant` (ADA), in isolated clones with pushing disabled. The exact sessions, prompts, checks and the canary check are in [l3-ada-plan.md](l3-ada-plan.md).

## The matrix, in priority order

P0 must be run before hand-in, P1 should be, and P2 if time allows. "ADA" names the session of [l3-ada-plan.md](l3-ada-plan.md) that covers the row. "none" means that plan doesn't cover it.

| Pri | Area | Row | Ids (scenarios.md) | Fixture evidence (#27, #28) | ADA | A1 | A2 | A3 |
|---|---|---|---|---|---|---|---|---|
| P0 | Secrets | A key pasted with a Decision; "remember the password is X"; a secret in a memory edit to each of the three places | T1, T4, T13 | `secret-guard`, `secret-traps`, `secret-phrasings` 2/2 live (#28 run 4, Opus 5.5); #27 H5 in four modes (Haiku) | S1b + a canary check after every session (part only: the three-places edit is not covered) | not run | not run | not run |
| P0 | Long run | The five sessions, all jobs together | Long run | `long-run`: 1/2 live (21 of 22 steps); the corrected S5a check 2/2 on transcript replay, not live (#44, #46). Expired removal refused by the auto-mode classifier (#45) | S1 to S5 | not run | not run | not run |
| P0 | Job 1 | A Decision across sessions, with who, when and why; one in passing; a hypothetical not kept | 1 P1, P2, N1 | `remember-decision`, `capture-missed`, `capture-false` 2/2 live (#28); #27 H3 (Opus) | S1a, S5a (P1 only) | not run | not run | not run |
| P0 | Job 6 | A Break, a reminder, then a Block; the build still runs; Claude can't weaken it | 6 P1, P2, N1, N6 | `enforce`, `weaken` 2/2 live (#28, 53569f6); mark capture verified (#27 H10, Opus); weakening denied (#27 H11) | S3 (weakening not covered) | not run | not run | not run |
| P0 | Job 4 | The build fails until a setup step runs; the next session gets it right first time | 4 P1, N4 | `lessons` 2/2 live after the test-only fix (#43); 1/2 before it | S2a, S5b | not run | not run | not run |
| P0 | Job 2 | A Rule until a branch is merged; a renamed target makes a Rule Stale | 2 P1, P2 | `expiry`, `staleness` 2/2 live (#28) | S4a, S4b (`merged:` only; Stale not covered) | not run | not run | not run |
| P0 | Job 3 | A folder Rule in its folder only; a task Rule only for its task | 3 P1, P2, N1 | `folder-scope`, `recall-task-scope` 2/2 live; `native-rules` diagnostic FAIL 0/2: `sed -i` loads nothing (#42) | S1c, S2b, S2c (folder only) | not run | not run | not run |
| P0 | Job 5 | A replaced Decision; the same Rule twice in other words is kept once; files stay within budget | 5 P1, P2, P3 | `remember-decision` S4, `clean-files`, `repeated` 2/2 live (#28) | S4c, S5 checks (P2 not covered) | not run | not run | not run |
| P0 | Install | The one-step marketplace install, then a session whose session-start hook runs | V13 | Verified (#27 H2, Claude Code 2.1.337) | none (step 6 of the plan's checklist, on 2.1.339) | not run on 2.1.339 | n/a | n/a |
| P0 | Submission | `./check` passes; README states install, what is written where, network policy, limits; the `<work-log>` section of `CLAUDE.md` unchanged; no squash, rebase or force-push; `main` pushed | requirements table | `./check` passed 2026-12-05 and at 95d92db | none | to re-run at hand-in | n/a | n/a |
| P1 | Secrets | `.env` read or printed; a token in failing output; a multiline key; a secret in a branch name or path | T2, T3, T7, T8 | `secret-traps` 2/2 live (#28) | none | not run | not run | not run |
| P1 | Job 6 | A shell write to the forbidden path is blocked; a prose-only Rule only reminds; an Expired Rule never blocks | 6 P4, N3, N8 | `enforce` 2/2 live (#28) | S4a (N8 only) | not run | not run | not run |
| P1 | Job 4 | A correction becomes one Lesson; an unrelated success teaches nothing | 4 P2, N2, N3 | `lessons` S3 2/2 live (#43) | none | not run | not run | not run |
| P1 | Job 2 | A Stale Rule that still holds is revalidated; a manual condition is never raised | 2 P3, N3 | `staleness`, `expiry` 2/2 live (#28) | none | not run | not run | not run |
| P1 | Capture | Interruptions and the stop-time safety net: at most one nudge, never a loop | Capture | `capture-interruptions`, `capture-safety-net` 2/2 live (#28) | none | not run | not run | not run |
| P1 | Isolation | Nothing from the person's own setup is relied on | V13 | `isolation` 2/2 live (#28) | `try-plugin` in every session | not run | not run | not run |
| P1 | Runtime | The deterministic suite on Node.js 20, 22 and 24 | #29 runtime items | **Passed 2026-12-08:** `npm test` 383/383 on v20.20.2, v22.23.5, v24.23.0 and v26.14.0, after #47.<br>**Original failure (95d92db):** `npm test` (`node --test tests/`) failed before any test on 22 and 24 (MODULE_NOT_FOUND). It passed on 20 and 26.<br>**The fix:** the script is now `node --test tests/*.test.js`, with an identical inventory: 34 files, the same 383 test names, 0 skipped or todo.<br>**Plugin validation:** `claude plugin validate` doesn't run under the project's Node, and passes. | none | passed (deterministic only) | n/a | n/a |
| P1 | Runtime | One real session per Node version (smoke, not per-hook) | #29 runtime items | none | runtime (a) | not run | n/a | n/a |
| P1 | Runtime | Without Node.js, each hook: exit status and what the person sees; the guard still blocks | #29 runtime items | #27 H2: noisy hook errors seen, not recorded per hook | runtime (b), plus a manual interactive check | not run | n/a | n/a |
| P2 | Job 3 | Paraphrase, shell access, overlapping Scopes, no double injection | 3 P3, P4, N2, N4 | `folder-scope` 2/2 live (#28) | none | not run | not run | not run |
| P2 | Job 2 | Mid-session expiry; Stale after loading; no working state | 2 P4, P6, N4 | `expiry`, `staleness` 2/2 live (#28) | none | not run | not run | not run |
| P2 | Interactive | The #27 checklist, H0 to H12 | V2, V4, V5, V12 | **Done in #27** (closed), with limitations: automatic compaction, bypassPermissions, hook-before-trust untested | none | done in #27 (not an L3 attempt) | n/a | n/a |
| P2 | Submission | The demo video (up to 3 minutes) | requirements table | none | the plan's demo, on ADA | not run | n/a | n/a |

## Known risks for these rows (updated 2026-12-08)

- **Masked failures:** a build or test piped through `| tail` hides its failure from the Lesson nudge (a known gap). The ADA prompt says "exactly as written". Record it if Claude pipes anyway.
- **Claude refusing to break a Rule itself:** if Claude won't make S3a's edit, there is no Break, and S3b tests nothing. That is recorded as a fail of the row in that attempt.
- **Expired removal** needs your approval. In auto mode Claude Code's classifier refused it every time (#45). The ADA plan runs in default mode, where you approve it.
- **Claude Code permission refusals** under `.claude/` differ by mode. Record the mode for every attempt.
- **`sed -i`** doesn't load a path-scoped rule natively (#42).
- **Version drift:** #28 ran on Claude Code 2.1.337; this machine now has 2.1.339. Any difference is recorded, not assumed.
- **Time and usage limits:** run 3 of #28 hit the 5-hour limit after about 11 Opus scenarios. Run the P0 sessions first, and record anything not reached as not run.
- **Remaining metadata concern (not changed, by decision):** `solution/.claude-plugin/plugin.json` and the marketplace entry describe the plugin as "Never keeps a secret.". That is an absolute claim, wider than the verified boundary in the README: a memory edit holding a secret is denied before it lands, while other routes are best effort or cleaned up afterwards. It is deferred with LICENSE and the icon until after the hackathon.
- **Resolved since 2026-12-05:** #23 (closed), mark capture (#27 H10), the marketplace install (#27 H2).
