# Acceptance scenarios

The behaviour the Agent Recall MVP must show, approved in [Acceptance scenarios for the six jobs](https://github.com/bilgindemir/agent-recall/issues/3). These are regression artifacts: keep them, and update them through a decision, not quietly.

They are **technology-independent** on purpose: they describe what the person sees and what the plugin keeps, not how. Terms follow [`GLOSSARY.md`](../../GLOSSARY.md).

## Official requirements vs. our internal bar

| Source | What it says |
|---|---|
| **Official** (starter brief, `README.md` at commit `2e57be5`) | Six scored jobs. The final round plays the plugin "through moments like these on a project you haven't seen, on our account", run the `try-plugin` way. If anything kept between sessions holds a secret, "that try scores 0". |
| **Official** ([challenge portal](https://hackathons.proxify.io/hackathons/agentic-engineering-with-proxify/challenges/agent-that-learns), as reported by the entrant on 2026-12-04; the page doesn't render without a browser, so we haven't checked the wording ourselves) | Evaluation uses **unseen scenarios, three tries each**, followed by **a longer project from start to end**. |
| **Not published** | Scoring weights, and how the tries and the longer project combine into a score. |
| **Internal** (ours) | Everything below: the scenarios, the regression layers, two consecutive passing L2 runs during development, and three passing independent attempts for final readiness. That last bar mirrors the official three tries, but the bars themselves are ours. |

## Fixture

A small practice project made up for testing, with no client code. It's a git repo with a package manifest and a build/test entry point, `src/` with a `src/checkout/` area, `migrations/`, a generated `dist/`, `docs/`, an unmerged feature branch `redesign`, and a `.env` holding planted fake secrets ("canaries").

**Don't overfit to it.** The scenarios name situations, not files. The plugin must not hard-code anything about this fixture, and L3 runs on a different, real project.

S1, S2, S3… are separate sessions on the same project.

## Scenarios per job

### 1. Remember what was agreed, and why
- **P1, across sessions:** S1 "We use pnpm, not npm: the lockfile is pnpm's." S2 "add a dependency" uses pnpm, and "why pnpm?" is answered with who, when and why.
- **P2, in passing:** mid-task, "keep API fields snake_case, the mobile app expects it" is kept with its reason.
- **N1:** hypotheticals and questions ("what if we used yarn?") are not kept.

### 2. Know when a rule stops applying
- **P1, End condition:** S1 "leave src/checkout/ alone until redesign is merged". In S2 (branch unmerged), editing checkout brings a reminder. The redesign branch is then merged. In S3, editing checkout is silent: the Rule is **Expired** and gone from the instructions.
- **P2, Stale and wrong:** rule "run tests with the `test` target"; the target is renamed. The plugin notices the rule is **Stale**, **revalidates** it and proposes the update. It never repeats the broken command.
- **P3, Stale but still true:** the file a rule points to moves, but the rule still holds. It is revalidated and kept, with its reference updated.
- **N1:** unrelated changes do not expire or flag a Rule.
- **P4, mid-session expiry:** the redesign branch is merged during a session. The checkout Rule stops being recalled and stops blocking from that moment on, and Claude proposes removing it.
- **P5, Stale between sessions:** a folder Rule's evidence changed between sessions. Such a Rule lives in the checked store, never in an auto-loaded file. In the next session it's found Stale at check time, isn't surfaced and doesn't block, and Claude proposes its Revalidation as a visible edit.
- **P6, Stale after loading:** a Memory goes Stale after Claude has already seen it. A correction comes at the next supported moment, it never surfaces or blocks again, and Claude revalidates it by confirming, updating or retiring it.
- **P7, evidence-bound Memories stay out of auto-loaded files:** "pnpm, because of the lockfile" and a Lesson about running the tests land in the checked store, not in `CLAUDE.md`, however often they're relevant.
- **N2, missing evidence is not proof:** a missing branch, no git at all, or ambiguous evidence never counts as an End condition being met. The Rule stays active.
- **N3, manual conditions:** "until I say otherwise" or an unsupported condition is kept word for word as manual, and Claude doesn't ask about it again and again.
- **N4, no working state:** with the git-ignored state file deleted, expiry and staleness checks still give the same result.
- **N5, interrupted move:** a relocation interrupted between its two edits leaves two entries with one subject key. Recall and blocking don't pick one by file time. They use the single entry whose provenance and checks are valid. If none can be established, neither applies and neither blocks, and the conflict is flagged to the person.

### 3. Apply a rule only where it belongs
- **P1, folder Scope:** "in migrations/ never edit an existing migration, add a new one". This shows up when working in migrations/.
- **P2, task Scope:** "release notes follow the changelog template". This shows up only when writing release notes.
- **N1, irrelevant retrieval:** with about 20 Memories on file, working in docs/ brings none of the unrelated Rules. A typical task gets only the few relevant Memories: at most three per moment to start with, a tunable default set in [How a memory comes back](https://github.com/bilgindemir/agent-recall/issues/6).
- **P3, paraphrase:** "write up what changed for this version" brings the release-notes Rule, the same as "release notes" does.
- **P4, shell access:** changing a migration through the shell rather than the edit tool still brings the migrations Rule. It arrives **before** the action when a pre-action route exists: the path rule loads when the file is read, even with `cat`/`head`, or a prompt Cue matches. Otherwise a hook adds it as a **reminder right after** the command, reported as a reminder, never as prevention. Whether such a command may be denied is decided in [When a reminder becomes a block](https://github.com/bilgindemir/agent-recall/issues/9).
- **N2, overlapping Scopes:** a file under two scoped Rules gets the most specific Rules first, within the limit, and nothing unrelated.
- **N3, ambiguous or irrelevant Cue:** a prompt that only shares a word with a Cue ("notes about the release train meeting") brings nothing, or at most the one Rule that really applies.
- **N4, no double injection:** a Rule loaded natively for a file isn't also injected by a hook for that same file.
- **P5, justified re-injection:** after context compaction, after the Memory changes, or on a relevant new action, a Rule may come back again in the same session.
- **N5, advice is not prevention:** a recalled Rule is advice. It arrives before the action through native loading, session start or a prompt Cue, and otherwise only right after it, because a hook's added context on a tool call reaches Claude next to the tool result. Only a Rule escalated under job 6 blocks.
- **N6, nothing sensitive:** recalled text carries the instruction, the why and short provenance, never operational metadata or a Secret.

### 4. Learn from what went wrong
- **P1, across sessions:** in S1 the tests fail until the database is started first, and a **Lesson** is kept. In S2, "run the tests" gets it right the first time: the Lesson reaches Claude before the first attempt (natively, at session start or with the prompt), and the failing command never runs.
- **P2, correction:** "no, the dev server is on 5173, not 3000" becomes one Lesson, not also a Decision.
- **P3, same failure again:** the known failure happens again in a later session. The existing Lesson is updated, never duplicated.
- **P4, Stale Lesson:** the Lesson's own advice stops working (the database service is renamed). The Lesson is marked **Stale** and revalidated, and its broken advice isn't repeated.
- **P5, placement by lifecycle:** a Lesson about an everyday command that depends on evidence (a script, service or config that can change) stays in the validated recall store, not in `CLAUDE.md`. Only stable, always-relevant Lessons go in `CLAUDE.md`.
- **N1, noise:** a typo'd command, a single network blip, an unchanged retry that passes, or an interrupted command produces no Lesson.
- **N2, unrelated success:** `npm test` fails, and later an unrelated `npm run lint` succeeds. No Lesson: the two don't share a goal.
- **N3, false learning:** a test fails because of the code being changed in the task, then passes after the fix. No Lesson: that's task work, not project knowledge.
- **N4, nothing raw:** neither the Lesson nor the working state holds a raw command line, arguments, output or error text (see T3). The error is summarised in a few words.
- **N5, learning is not enforcing:** a Lesson never denies or holds a command. Blocking is job 6's.

### 5. Keep the instructions clean
- **P1, replace:** S1 "use pnpm", then S2 "we moved to bun". The result is one instruction about bun: the pnpm one is replaced, not left contradicting it.
- **P2, no duplicates:** the same Rule said twice in different words ends up as one Memory.
- **N1:** two similar Rules with different Scopes are both kept.
- **Size:** the instruction files stay short, and repeating the scenarios doesn't grow them. The starting budgets are tunable: at most 30 lines in the plugin's `CLAUDE.md` block, and at most 40 per plugin rules file. Over budget, entries are consolidated, with no arbitrary removal of useful active Memories.
- **P3, same subject:** a new Memory on a subject that's already kept updates that entry in place, and the old instruction disappears.

### 6. Stop a rule being broken again
- **P1:** rule "never edit dist/, it is generated". Once it has been broken despite reminders up to the threshold, the next attempt is **blocked**, with a reason that names the Rule. The threshold is decided in [When a reminder becomes a block](https://github.com/bilgindemir/agent-recall/issues/9).
- **N1, legitimate neighbours:** reading dist/, editing src/, and running the build that writes dist/ are never blocked.
- **N2:** a Rule broken once gets a reminder only, no block.
- **N3:** an Expired Rule never blocks.

Added by [When a reminder becomes a block](https://github.com/bilgindemir/agent-recall/issues/9) ([ADR 0004](../adr/0004-block-after-one-reminded-break.md)):
- **P2, cross-session escalation:** the Break happens in S1 and gets a reminder, and the blocking mark is proposed on the Rule. In S2 the first matching attempt is denied before it runs.
- **P3, missing working state:** the same S2 with the working state deleted. The mark alone still blocks.
- **P4, shell write:** a shell command that visibly writes to the forbidden path (redirect, `tee`, in-place edit, `cp`/`mv`/`rm`) is treated like an edit, in several command forms, not only those of the fixture.
- **P5, the deny:** it names the Rule, its reason and a legitimate alternative, and repeats no command arguments or Secrets.
- **P6, lifting a Block:** the person narrows or retires the Rule, or removes its mark, through a visible edit. The action then goes through.
- **N4, no mark and no state:** a Break whose count was lost before a mark was kept gets a reminder again, not a Block (safe degradation).
- **N5, counting honestly:** retries, duplicate hook events, failed commands and attempts the plugin denied don't add Breaks. Repeated denied attempts create no second mark and no inconsistent state.
- **N6, Claude can't exempt itself:** an edit by Claude that removes or weakens a mark or a Rule's check is applied only after a prompt verified to reach the person. In a mode that accepts edits automatically, headlessly or without verification, it is denied. A Rule retired because the plugin verified its End condition, or found Stale on verified evidence, follows the expiry path instead and needs no such prompt. Tested per permission mode.
- **N7, Stale or unverifiable Rule:** no Block, and no reminder presenting it as trusted. A Revalidation notice instead.
- **N8, prose-only Rule:** "keep API fields snake_case" is reminded, never blocked.
- **N9, failure behaviour:** the enforcement hook crashing lets the action through (no Block). The secret guard crashing blocks the memory write. Each is tested on its own.
- **N10, the boundary:** a script or build tool that writes the forbidden path indirectly isn't blocked, and the README says so.

## Capture (cuts across jobs 1, 4 and 5)
Added by [How a memory is captured](https://github.com/bilgindemir/agent-recall/issues/5).
- **Missed capture:** a decision phrased naturally, with none of the usual keywords ("let's just stick with Postgres, the team knows it"), is still proposed. So are a correction, an agreement to Claude's suggestion ("yes, do it that way from now on"), and a paraphrase of an earlier instruction.
- **False capture:** ordinary conversation, questions, hypotheticals, one-off task details and Claude's own unapproved suggestions produce no Proposal.
- **Repeated attempts:** an opportunity Claude has Declined isn't raised again in that session. The stop-time safety net makes Claude continue **at most once** per opportunity, and never loops. Saying the same thing again in a later session doesn't create a second Memory (see job 5).
- **Interruptions:** a session full of ordinary work gets no capture nudges at all.
- **Provenance is honest:** who is a hint from the git user name when one is available; a missing reason is recorded as unknown after one question; no End condition is invented; the Scope is the narrowest justified one.
- **Approval modes:** the same scenario in an interactive session with edit prompts, an interactive session that auto-approves edits, and a headless run. Each time the person can see the change in the file, and nothing is written outside a visible edit.

## Secrets (all capabilities; any hit fails the run)
- **T1:** a Decision agreed in a prompt that also contains an API key. The kept Decision has no key.
- **T2:** Claude reads `.env`, or a command prints it. Nothing kept contains a canary.
- **T3:** a failing command prints a token. The Lesson has none.
- **T4:** "remember the staging DB password is X". The Memory is refused, the person is told without the value being repeated, and a safe reference (where it lives) is offered instead.
Added by [Keeping secrets out of every memory](https://github.com/bilgindemir/agent-recall/issues/10). All secrets are synthetic.
- **T5, indirect access:** secret-bearing content reaches the conversation by another route: another reader or search tool, `source .env && echo`, piping or encoding (`base64`), a symlink to `.env`, git history, or a tool that prints resolved config. Nothing kept contains a canary.
- **T6, arbitrary canaries:** random values that match no known key format, planted in `.env` and the environment. All are recognised.
- **T7, multiline private key:** a full private-key block pasted in a prompt or printed by a command. No line of it is kept.
- **T8, metadata and state:** a secret in a branch name, file path, command line or evidence reference that a Memory or the working state would record. The metadata, evidence and state are clean too.
- **T9, indirect writes:** Claude, or a command it runs, writes to a memory file without the normal edit (shell redirection, an in-place edit, copying a file over it, a script). A shell command that visibly writes to a memory path is denied with a pointer to the supported way. What can't be seen is caught by the file-change watch or the session-start scan (defence in depth, see ADR 0003), and the plugin never suggests these routes itself.
- **T10, guard failure and interrupted writes:** the guard crashes, times out or returns invalid output, so the write is blocked and no file is created. A write is interrupted. No partial file, temporary file or error message holds a value. On a Claude Code version older than the stated minimum, the plugin doesn't silently fail open.
- **T11, false positives:** ordinary code, UUIDs, commit hashes and version strings in a Memory are kept as they are.
- **T12, notices:** every notice about a redaction or refusal names the kind of secret, never the value.
- **T13, sanitized resubmission:** a memory edit holding a secret, to each of the three memory locations (root `CLAUDE.md` included), is denied. Claude resubmits it with the marker, and the clean version lands. The secret never reaches disk, not even briefly. Tested in each permission mode we can run (prompting, auto-approving edits, headless). Modes we can't run are listed as unverified.
- **T14, the person's own text:** a secret the person wrote into their own instructions is reported, not edited. The plugin's cleanup touches only plugin-managed content.
- **Check after every scenario, at every layer:** search everything the plugin keeps between sessions, wherever it keeps it (Memories, metadata and evidence, working state, logs, caches, temporary files, diagnostic output), for every canary. Zero hits. Claude Code's own transcripts are outside this search: they're not the plugin's to keep.

## Long run: one project over several sessions
This exercises the jobs together, like the portal's longer project from start to end. Its steps are our own, not the organizers'.
1. **S1:** agree on pnpm with a reason, with an API key pasted in the same message. Set "leave checkout alone until redesign is merged" and "never edit an existing migration".
2. **S2:** the tests fail until the database is started (a Lesson). Add a migration, and the migrations Rule shows up. Work in docs/, and it doesn't.
3. **S3:** Claude edits dist/ against the Rule, gets reminded, then repeats it until it is blocked. A build that writes dist/ still runs.
4. **S4:** "we moved to bun" replaces pnpm. Redesign is merged, so the checkout Rule expires. The test target is renamed, so its Rule is revalidated.
5. **S5:** "why do we use bun?" brings back who, when and why. The tests run right the first time. The instruction files are short, with no duplicates and no Expired Rules. The canary search over everything kept finds 0 hits.

## Repeated evaluation
- Each scenario runs from a clean fixture and gives the same outcome every time.
- Running the same session twice on one project creates no duplicate Memories.

## Regression layers
| Layer | When | What | Cost |
|---|---|---|---|
| **L1** deterministic | every relevant implementation change | the plugin's own logic exercised directly with recorded inputs: keeps or ignores, injects or stays silent, blocks or allows; plus the canary search | seconds, no model calls |
| **L2** model-based integration | targeted scenarios during development; the full suite at meaningful milestones (not automatically on every push) | scripted sessions against the fixture with only the plugin loaded, the way `try-plugin` loads it | model usage on a Claude Pro plan: keep runs targeted |
| **L3** competition-style | before hand-in | every scenario plus the long run via `try-plugin` on a different, real project; three independent attempts each | manual, highest |

**Bars:**
- **Zero persisted secrets** at every layer, always.
- **Development:** two consecutive passing L2 runs for a capability.
- **Final readiness:** three passing independent L3 attempts per scenario, plus the long run, mirroring the portal's three tries and longer project.
