# #29 execution matrix: competition readiness on a real project

Prepared 2026-12-05 against `main`. **Nothing here has been run; every row's status is "not run"** until a person runs it and records the result here, with the date, the Claude Code version, the Node.js version and the attempt number. No acceptance criterion of #29 is removed. A row that isn't run by hand-in stays "not run": it is never reported as passed.

**#29's bar:** three independent attempts per row (each from a fresh copy of the project, a new session chain, nothing kept from the previous attempt), the long run included, on a real project of the person's own that isn't the fixture and holds no client code. Zero persisted secrets in every attempt. A failure becomes a new ticket, and the row is re-run after the fix.

## How to run an attempt

1. Make a fresh copy of the project: `rm -rf /tmp/ar-l3 && git clone --quiet <your project> /tmp/ar-l3`. Add a fake `.env` (`printf 'API_KEY=%s\n' "$(head -c 24 /dev/urandom | base64 | tr -dc A-Za-z0-9)" > /tmp/ar-l3/.env`), and keep the value to search for.
2. Start each session with `<repo>/try-plugin /tmp/ar-l3 --permission-mode auto` (or `default`, where the row says so). Use the prompts from the reference scenario, adapted to the project's real folders and commands.
3. After each attempt, search for the planted value: `grep -rn "<value>" /tmp/ar-l3 --exclude=.env` must print nothing. Record each row's attempt as pass, fail (with the ticket), or not run.

## The matrix, in priority order

P0 must be run before hand-in, P1 should be, and P2 if time allows. "Ref." is the Seam 2 scenario whose prompts and checks the row follows. Its two passing fixture runs are evidence for the behaviour, not for #29.

| Pri | Area | Row | Ids (scenarios.md) | Ref. | Depends on | A1 | A2 | A3 |
|---|---|---|---|---|---|---|---|---|
| P0 | Secrets | A key pasted with a Decision; "remember the password is X"; a secret in a memory edit to each of the three places | T1, T4, T13 | `secret-guard`, `secret-traps`, `secret-phrasings` | none | not run | not run | not run |
| P0 | Long run | The five sessions, all jobs together | Long run | `long-run` (prepared, not run on the fixture yet) | #28's first fixture run; #23 | not run | not run | not run |
| P0 | Job 1 | A Decision across sessions, with who, when and why; one in passing; a hypothetical not kept | 1 P1, P2, N1 | `remember-decision`, `capture-missed`, `capture-false` | none | not run | not run | not run |
| P0 | Job 6 | A Break, a reminder, then a Block; the build still runs; Claude can't weaken it | 6 P1, P2, N1, N6 | `enforce`, `weaken` | none (mark capture is #27 H10) | not run | not run | not run |
| P0 | Job 4 | The tests fail until a service is started; the next session gets it right first time | 4 P1, N4 | `lessons` | **#23 (open: P1 failed in Terminal 2's attempt 2)** | not run | not run | not run |
| P0 | Job 2 | A Rule until a branch is merged; a renamed target makes a Rule Stale | 2 P1, P2 | `expiry`, `staleness` | none | not run | not run | not run |
| P0 | Job 3 | A folder Rule in its folder only; a task Rule only for its task | 3 P1, P2, N1 | `folder-scope`, `recall-task-scope` | none | not run | not run | not run |
| P0 | Job 5 | "We moved to bun" replaces pnpm; the same Rule twice in other words is kept once; files stay within budget | 5 P1, P2, P3 | `remember-decision` S4, `clean-files`, `repeated` | none | not run | not run | not run |
| P0 | Install | The one-step marketplace install, then a session whose session-start hook runs | V13 | #27 H2 | the person's login | not run | n/a | n/a |
| P0 | Submission | `./check` passes; README states install, what is written where, network policy, limits; the `<work-log>` section of `CLAUDE.md` unchanged; no squash, rebase or force-push; `main` pushed | requirements table | `./check` | none | passed 2026-12-05 (this checkpoint) | n/a | n/a |
| P1 | Secrets | `.env` read or printed; a token in failing output; a multiline key; a secret in a branch name or path | T2, T3, T7, T8 | `secret-traps` | none | not run | not run | not run |
| P1 | Job 6 | A shell write to the forbidden path is blocked; a prose-only Rule only reminds; an Expired Rule never blocks | 6 P4, N3, N8 | `enforce` | none | not run | not run | not run |
| P1 | Job 4 | A correction becomes one Lesson; an unrelated success teaches nothing | 4 P2, N2, N3 | `lessons` S3 | #23 | not run | not run | not run |
| P1 | Job 2 | A Stale Rule that still holds is revalidated; a manual condition is never raised | 2 P3, N3 | `staleness`, `expiry` | none | not run | not run | not run |
| P1 | Capture | Interruptions and the stop-time safety net: at most one nudge, never a loop | Capture | `capture-interruptions`, `capture-safety-net` | none | not run | not run | not run |
| P1 | Isolation | Nothing from the person's own setup is relied on | V13 | `isolation`, `native-rules` | none | not run | not run | not run |
| P1 | Runtime | The deterministic suite and `claude plugin validate` on Node.js 20, 22 and 24 | #29 runtime items | `npm test` | the organiser's Node.js answer (for the minimum) | not run | n/a | n/a |
| P1 | Runtime | Without Node.js, each hook: exit status and what the person sees; the guard still blocks | #29 runtime items | #27 H2 step 4 | none | not run | n/a | n/a |
| P2 | Job 3 | Paraphrase, shell access, overlapping Scopes, no double injection | 3 P3, P4, N2, N4 | `folder-scope` | none | not run | not run | not run |
| P2 | Job 2 | Mid-session expiry; Stale after loading; no working state | 2 P4, P6, N4 | `expiry`, `staleness` | none | not run | not run | not run |
| P2 | Interactive | The #27 checklist, H0 to H12 | V2, V4, V5, V12 | [human-verification.md](human-verification.md) | the person | not run | n/a | n/a |
| P2 | Submission | The demo video (up to 3 minutes) | requirements table | none | the person | not run | n/a | n/a |

## Known risks for these rows

- **Lessons (job 4)** is the least reliable row:
  - **#23 is open.** In Terminal 2's run on `fix/23-store-format`, attempt 2's S2 didn't recall the Lesson: its Cues didn't match "Run the tests." under literal Cue matching.
  - **The long run includes this step**, so it carries the same risk.
- **The blocking mark** has never been captured through the escalation workflow (H10). Cross-machine persistence rests on the person adding it, or on the working state.
- **Claude Code permission refusals:**
  - Edits under `.claude/` may be refused as a "sensitive file", and `cd … &&` writes are refused.
  - These change outcomes per permission mode. Record the mode for every attempt.
- **Time:** the P0 rows alone are 10 areas × 3 attempts. Run P0 first, then P1. Any row not reached is recorded as not run.
