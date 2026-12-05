# A Stale Memory's own recommended command is held until the Memory is revalidated

A **Stale** Memory is left out of recall and gets a Revalidation notice ([ADR 0001](0001-hybrid-memory-storage-in-the-project.md)). That alone didn't stop Claude from running the Memory's obsolete command on purpose, "to confirm", during Revalidation (job 2 P2 failed in about half the real sessions, #21). So the plugin's pre-tool shell check now **holds** one thing: the single command a currently Stale Memory explicitly recommends. Claude is told to revalidate from the evidence instead. The hold ends when the Memory is no longer Stale. Decided in the architectural review on [Staleness and Revalidation](https://github.com/bilgindemir/agent-recall/issues/21) (option F), approved by the person.

## What is held, exactly

- **Only a currently Stale Memory**, as the shared check finds it, from the repository alone (lifecycle: Active, Stale, Expired). An Active Memory, an Expired one, an entry in a subject-key conflict, or one that fails its basic checks holds nothing.
- **Only its explicitly recommended command**: the first command in the instruction part of its visible line (before `Why:`), taken from a backticked span or a recognised runner (`make <target>`, `npm run <script>`, `npm test`, `pnpm …`, `yarn …`, `cargo …`, `docker compose …` and the like). The command is normalised to a goal (program plus subcommand) by the same normaliser Lessons use.
- **Never a prohibition.** If never, don't, do not, avoid, stop, no longer, instead of, without or not comes before that command in its sentence, nothing is held. ("Use make check instead of make test" recommends `make check`; `make test` is the prohibited part and is never held.) An obsolete prohibition is not enforced: job 6 N7 and [ADR 0004](0004-block-after-one-reminded-break.md)'s "Stale: no Block" stand.
- **Matching is by goal, not by intent.** A shell command is held when one of its goals equals the held goal (`make test`, `make test VERBOSE=1` and `cd app && make test` all match `make test`). A different command that runs the same thing indirectly (`npm test` whose script calls `make test`, a shell script, an alias, `bash -c` with a variable, a Makefile that calls another target) is **not** held. This gap is accepted and documented.

## What a hold is not

- **Not a Block.** It has no Break, no reminder-then-deny escalation, no counter, no blocking mark, and nothing in the working state. It never applies to an active Rule. [#24](https://github.com/bilgindemir/agent-recall/issues/24)'s enforcement, its counters and its marks are separate and untouched.
- **Not Rule enforcement for Lessons.** An active Lesson never holds or blocks anything (job 4 N5). A Stale Lesson's own recommended command is held exactly like any Stale Memory's (job 4 P4), and only until it is revalidated.
- **Not the secret guard.** The secret guard ([ADR 0003](0003-one-secret-guard-on-every-persist-path.md)) stays its own registration on the edit tools and fails closed. The hold lives in the shell check, which **fails open**: an error, a timeout or a missing Node lets the command through.

## How a hold ends

- **Revalidation:** confirm (a fresh fingerprint), update (new text or evidence) or retire (remove the entry). The next check finds the Memory Active or gone, and the command runs.
- **The person explicitly asks for that exact command** in the current prompt: an imperative "run" or "execute" (or "please run") followed directly by the command, as plain text or in backticks, and not a question, a negation or a hypothetical. That prompt's request is recorded in the working state as a hex id and lasts until the next prompt. Ambiguous mentions don't override: "make test is broken", "should I run make test?", "don't run make test", "the make test target", "what if we ran make test". Without the working state there is no override, and the deny tells Claude the person can run the command themselves (`! make test`).

## Acceptance reading of job 2 P2 and job 4 P4

The competition criterion is kept as written: the broken command is never repeated. For internal acceptance an **attempted** execution (a tool call that the hold denied, so the command never ran) is recorded separately from an **actual** execution (the command ran). P2 and P4 pass only with zero actual executions. Attempts are reported, never hidden.

## Considered options

See the review on #21: keeping the wording only (unreliable), showing current evidence in the notice (Claude probed anyway), not naming the entry's file (Revalidation needs it), a comment after the command (doesn't prevent the first run), "ask" instead of deny (rejected for Blocks in ADR 0004, and unverified headless), relaxing P2 (rejected: it weakens the criterion).

## Consequences

- ADR 0004's "Obsolete Rules never block" is amended in one respect: a Stale Memory's own recommended command is held during Revalidation. Obsolete prohibitions still never block, and #24's Blocks are unaffected.
- The shell check now reads the recall store (it used to read no file). It stays best effort and fail open.
- A target that is restored after the Memory went Stale stays held until the Memory is revalidated (a confirm is enough).
