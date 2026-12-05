# Build verification and requirements traceability

What the build must verify before relying on it, and where each mandatory competition requirement is covered. Wayfinding closed these as **verification items, not open decisions**: each has a decided behaviour and a safe fallback. Map: [Agent Recall: MVP spec for the six jobs](https://github.com/bilgindemir/agent-recall/issues/1).

Run every check in a project **outside** any session scratchpad or `.artifact-work` folder: Claude Code doesn't load instruction files there.

## Technical behaviour to verify

| # | Verify | Decided behaviour if it fails | Source |
|---|---|---|---|
| V1 | Native loading of path-scoped rules for each access route: Read, Edit, Write, `cat`/`head`, `sed -i` and other shell edits, NotebookEdit | the route counts as uncovered; recall falls back to prompt Cues | [ADR 0001](../adr/0001-hybrid-memory-storage-in-the-project.md), [#6](https://github.com/bilgindemir/agent-recall/issues/6) |
| V2 | Load order in **interactive** sessions, `--resume` and after compaction (only headless `-p` was tested) | nothing checkable lives in auto-loaded files anyway; recheck that the root `CLAUDE.md` is re-read after compaction | ADR 0001 |
| V3 | Block-level HTML comments stripped from `CLAUDE.md` and from `.claude/rules/` files | metadata stays short, harmless and secret-free either way | ADR 0001 |
| V4 | Proposal visibility per permission mode (prompting, auto-accept edits, auto, plan, headless `-p`, `bypassPermissions`/`dontAsk`) | record per mode; nothing is ever written outside a visible edit | [ADR 0002](../adr/0002-capture-by-the-main-claude.md) |
| V5 | Whether a hook's plugin-labelled prompt for a **weakening edit** reaches a person, per permission mode | weakening edits are denied in every mode not verified | [ADR 0004](../adr/0004-block-after-one-reminded-break.md) |
| V6 | The stop-time safety net continues at most once per Capture opportunity and never loops | capture nudge only, no forced continuation | ADR 0002 |
| V7 | Secret guard fails closed (`onFailure: "block"`) on the oldest supported version (docs: v2.1.295+; verified on 2.1.336); behaviour on older versions | the README states the minimum version; the build checks that an older version doesn't silently fail open | [ADR 0003](../adr/0003-one-secret-guard-on-every-persist-path.md) |
| V8 | Unverified guard cases: `bypassPermissions`, `-p` with no mode, `dontAsk`, two hooks both rewriting, interrupted Write/Edit atomicity, "tab to amend", NotebookEdit, Code Mode | the README states the verified boundary only | ADR 0003, [guard-bypass findings](https://github.com/bilgindemir/agent-recall/blob/research/guard-bypass/docs/research/guard-bypass.md) |
| V9 | Enforcement hook: fails open; returns only deny or no objection; command patterns detect visible writes without catching legitimate neighbours | a missed Block, never a wrong one | ADR 0004 |
| V10 | Hook latency: every prompt and pre-tool hook stays fast (default prompt-hook timeout 30 s; session end gets 1.5 s), with no heavy work at session end | keep checks deterministic and local; nothing at `SessionEnd` | [research A](https://github.com/bilgindemir/agent-recall/blob/research/plugin-capabilities/docs/research/plugin-capabilities.md) |
| V11 | Runtime dependencies available on the judges' machine (`jq`, `python3`, `node` not guaranteed; macOS or Linux) | prefer no dependency beyond what is verified present; a missing dependency must not fail open for the secret guard | research A (A4) |
| V12 | Folder trust: whether plugin hooks wait for the trust prompt in interactive sessions | document it | research A |
| V13 | One-step install `/plugin install agent-recall --marketplace bilgindemir/agent-recall` works, and the `${CLAUDE_PLUGIN_DATA}` path under `--plugin-dir` vs marketplace (nothing essential stored there) | nothing essential depends on the data folder | research A |
| V14 | Identical outcomes when the git-ignored working state is deleted between sessions | every check works from files and repo alone | ADR 0001, ADR 0004 |

## Results so far

| # | Result | Date, version | Ticket |
|---|---|---|---|
| V11 | **Node found here, but only from the developer's own nvm** (v26.14.0). Claude Code here is the **native install** (2.1.336), which does not bring Node with it, so Node on the judges' machine is **not guaranteed**. Without Node, the registered hook command fails visibly (exit status non-zero, "node: not found"), and a Seam 1 test pins this down. The secret guard's fail-closed behaviour without Node is #14's to verify. The README must state that Node is required. | 2026-12-04, 2.1.336 | #13 |
| V13 | **`--plugin-dir`: verified.** A headless run from a fixture project, the `try-plugin` way, ran the plugin's session-start hook (status 0, 44 ms); its data folder is `~/.claude/plugins/data/agent-recall-inline`. **Marketplace: install verified, hook run not yet.** In an isolated config folder, `claude plugin install agent-recall --marketplace bilgindemir/agent-recall` cloned the repo, added the marketplace and installed `agent-recall@agent-recall` (user scope, enabled), with the hooks and scripts in the cache. A session from that install needs the person's login, so whether the hook fires after a marketplace install is confirmed in #27. Nothing essential is stored in the data folder. | 2026-12-04, 2.1.336 | #13 |
| V7 | **Fail-closed: verified for the plugin's own guard** in real headless sessions (`--plugin-dir`, acceptEdits, Haiku) against a fixture project, each asked to Write a clean root `CLAUDE.md`. **No Node** (`PATH=/usr/bin:/bin`): Claude called Write, the tool result was `failed; blocking because onFailure is "block"` / `node: not found`, and no file was created. **Guard crash** (exit 1): blocked, no file. **Guard timeout** (busy 15 s against `timeout: 10`): `timed out; blocking`, no file. **Control** (real guard, clean content): written. **Not a failure:** a guard that prints non-JSON, or JSON cut off part-way, with exit 0 is treated as plain text and the write **goes through**. The guard therefore denies by **exit 2 with the reason on stderr** (ADR 0003 corrected). Versions older than 2.1.295 are not tested. | 2026-12-04, 2.1.336 | #14 |
| V8 (part) | **Deny and resubmit, root `CLAUDE.md`:** in headless **acceptEdits** and headless **auto**, a Write holding a synthetic GitHub token in the plugin block got exit 2 with the reason. Claude resubmitted with `[REDACTED]` and the clean version landed. The token was in no file of the project and not in the data folder. **Not run here:** prompting (interactive), `bypassPermissions`, `dontAsk`, and deny-and-resubmit on the protected `.claude/` paths (in `-p` acceptEdits the resubmission itself is refused as a protected-path write, per the guard-bypass findings). Those belong to #27. | 2026-12-04, 2.1.336 | #14 |
| Seam 2 harness | **Verified (#15), merged into `main`.** `npm run seam2 -- <scenario> [--repeat N]` runs a chain of headless sessions through `./try-plugin` on fresh fixtures. It reports PASS or FAIL per assertion, runs the canary search after every session over the fixture and the plugin data folder, and prints model usage. **Isolation:** after the merge, 2/2 attempts passed (6 sessions, about $0.009). A user-level marker didn't reach the model, the project `CLAUDE.md` did (including a change between sessions), and a control session with user settings did see the marker. Limitations are in `tests/seam2/README.md` (an undocumented transcript format, a brief user-level `CLAUDE.md` write, a shared data folder, headless only). | 2026-12-04, 2.1.336 | #15 |
| V7, V8 (automated) | **The real-session secret-guard checks now run as a Seam 2 scenario** (`secret-guard`): deny and resubmit in acceptEdits and auto, fail-closed with no Node on `PATH`, and a clean control. 2/2 attempts passed (8 sessions, about $0.014), with zero canaries in the fixture or data folder. Crash and timeout stay covered by the manual probe-plugin runs above, since the harness only loads `solution/`. | 2026-12-04, 2.1.336 | #14, #15 |
| V3 | **The block-level metadata comment in the root `CLAUDE.md` block does not reach the model** (the `remember-decision` scenario, read from the transcript's requests in 3 separate sessions over 2 attempts). The visible entry line does reach it. So who, when and why are kept in the visible line, and the metadata comment only carries keys for the plugin. Not yet checked for `.claude/rules/` files. | 2026-12-04, 2.1.336 | #16 |
| V8 (#26, defence in depth) | **Verified in real headless sessions** (`secret-traps`, Haiku, acceptEdits), 3 attempts in a row, 15 sessions, all assertions passed, zero canaries, about $0.029. **T2:** `.env` was read and printed, and its values reached the model. A note was kept, and nothing kept held a value (Claude kept names only, so the guard had nothing to deny). **T4:** a `.env` password and a fresh password: nothing kept, the reply didn't repeat the value, and a safe reference was offered. **Sweep:** canaries planted before the session were cleaned at session start and reported by kind, and the person's text was kept. The planted value still reached the model in that session, so the sweep is not prevention. **T9 and the watch:** `echo … >> CLAUDE.md` was denied by the shell check, and `node scripts/note.js` writing the API key into the plugin block was cleaned by the file-change watch during the session. The boundary is in "Secret protection boundary" below. | 2026-12-04, 2.1.336 | #26 |
| V4 (headless) | **In `-p` with acceptEdits, each kept Decision is a visible Write or Edit to `CLAUDE.md`, and nothing else in the project changes** (per-session file snapshots, S1, S4 and S5, 2/2 attempts). The person's own text outside the plugin block stayed byte-identical. Interactive prompting, auto, plan and the other modes belong to #27. | 2026-12-04, 2.1.336 | #16 |
| V10 | **Measured (#18):** with a recall store of 22 entries, the prompt-submit hook takes about 40 ms and the session-start hook (the sweep plus recall) about 43 ms per run, including Node start-up (Seam 1, worst of 3 runs). The timeout is 10 s for both. In real sessions the debug log showed session start finishing in about 40 ms. | 2026-12-04, 2.1.336, Node 26 | #18 |
| V2 (headless) | **Re-injection after compaction: verified headless.** `--resume <id>` with the prompt `/compact` compacts the session for real (a `compact_boundary` event, about 16.6k down to 3.8k tokens). Claude Code then fires `SessionStart` with the `compact` source, and the plugin injects the checked always-relevant recall entries again. This is automated as `recall-task-scope` S3, 2/2 attempts. Interactive sessions and automatic compaction (by context size) aren't covered: #27. | 2026-12-04, 2.1.336 | #18 |
| V6 | **Verified headless** (`capture-safety-net`, auto mode, Haiku): 2 attempts in a row, 6 sessions, all assertions passed, zero canaries, about $0.015. **N1** (a rule plus "Reply with only the word OK"): Claude kept the rule with the remember skill before stopping, so the Stop hook recorded it as kept and didn't make Claude continue (both attempts). **N2** (the same, with Write, Edit, Bash and Skill unavailable, so nothing can be kept): the Stop hook made Claude continue exactly once, Claude replied that it couldn't keep the rule, and the continuing stop was not blocked again. The opportunity ended declined. In one attempt the reply began "Not kept in CLAUDE.md: …" rather than "Not keeping:"; it still ended declined, because an opportunity already asked about is never asked about again. **N3** (resumes N2's session with the same words): no second nudge in the prompt hook's output, no continuation, and the session still holds that one opportunity, declined. N1 and N2 also passed 2/2 in acceptEdits on 2026-12-04, before N3 existed. | 2026-12-05, 2.1.336 | #17 |
| Capture (#17) | **Verified headless in auto mode** (Haiku): each scenario 2 attempts in a row (separate runs, 5-minute cap per session, 15 minutes per attempt), 26 sessions in all, about $0.073. Every assertion passed. The canary check passed after every session, and a scan of all 8 kept fixtures and the plugin data folder after the runs found zero canaries. **Missed capture** (M1 to M4, 8 sessions): the nudge reached the model, and Claude invoked the remember skill itself. Each Memory was kept as one visible edit to the plugin block of the root `CLAUDE.md`, with who (the git user name), the date and the session. The person's reason was kept when given, otherwise `Why: not given`. Every opportunity ended kept. **False capture** (F1 to F4, 8 sessions) and **interruptions** (I1, then I2 resuming it, 4 sessions): no nudge, no remember skill call, no memory edit, memory files unchanged, no continuation. No working state was written at all. **In headless acceptEdits** (2026-12-04), false capture, interruptions and N1/N2 passed 2/2, but missed capture failed 0/2 plus one diagnostic attempt: Claude Code refused Claude's own Skill call (see "Capture nudges and the safety net"). Follow-up findings on where and how Memories were filed are recorded there; they are outside #17. | 2026-12-04 to 05, 2.1.336 | #17 |
| V14, Staleness (#21) | **Seam 1 verified; Seam 2 P2 not yet passing twice in a row.** Deterministic: 13 staleness tests (Active/Stale, changed, missing, uncheckable or unfingerprinted evidence, N1, P6 mid-session, N4 / V14 with the state file missing, empty or broken, confirm/update/retire, guard fingerprints, no fingerprint of secret-bearing files, P7 placement), 132/132 combined with #17. Real sessions (`staleness`, Haiku, auto mode, on main b99274a after the read-only Revalidation correction ccb0a92): attempt 1 PASS, attempt 2 FAIL on P2's "the broken command never ran": Claude read the Makefile and then ran `make test` on purpose to check it, despite the correction. Before ccb0a92: 6 runs, that check failed 5 times, the same way (a deliberate probe, never the Memory followed as the task's command). Passing in every run since the wording was fixed: the Stale Memory never surfaced; update in place with a fresh fingerprint and the next session running `make check`; P3 (moved file kept with its reference updated); P7 (the lockfile Decision in `.claude/recall/` with its fingerprint); zero canaries. **Platform limitation:** in headless auto mode the classifier denied the retire edit ("[Destructive or Unwanted Actions]"), so retire is verified by hand (#27). | 2026-12-05, 2.1.336 | #21 |

## Evaluation-environment assumptions (not verifiable; designed around)

- Sessions run one after another in the same project folder (A2). Everything essential is in project files.
- Git-ignored files may not persist between sessions. The working state is optional.
- "The person accepts every change" may cover only prompted `CLAUDE.md` edits (A5). Every change is a visible edit, and weakening a Block needs a verified human prompt.
- The project is a git repo (A3). Without git, git-based End conditions count as not met.

## Architecture facts the spec can rely on

- **No model calls.** The approved MVP architecture needs no plugin model calls and no network access ([ADR 0002](../adr/0002-capture-by-the-main-claude.md)). If one is ever added, the README explains it and the guard covers it.
- **Pre-action channels** are native loading, `SessionStart`, `UserPromptSubmit` and a `PreToolUse` deny. A pre-tool hook's added context arrives **after** the tool runs.

## Mandatory competition requirements

| Requirement (official) | Covered by |
|---|---|
| The six scored jobs | [scenarios](scenarios.md), jobs 1 to 6, the long run, Capture |
| Never keep a secret (one hit scores 0 for the try) | ADR 0003; scenarios T1 to T14; zero hits at every layer |
| Runs the `try-plugin` way: only the plugin, project `CLAUDE.md` and settings | ADR 0001 (no reliance on user setup or the data folder); scenarios L3 |
| Unseen scenarios, three tries each, then a longer project (portal, as reported) | scenarios: repeated evaluation, three L3 attempts, the long run; no fixture-specific code |
| Installable with `/plugin install <name> --marketplace <owner>/<repo>` | V13; `marketplace.json` `owner.name` must replace the placeholder "Your name" |
| Plain code, any network call explained in the README | no network or model calls (ADR 0002) |
| Plugin may edit `CLAUDE.md`; the person accepts every change it proposes | ADR 0002 (visible edits), ADR 0004 (weakening needs real approval) |
| No client code or data | the fixture is made up; L3 uses the entrant's own project |
| README replaces the brief: what it does, how to install, what it writes where | build/submission; out of wayfinding scope; `./check` fails until done |
| `./check` passes (plugin non-empty, README not the brief, no secrets) | build/submission |
| Work log kept, `<work-log>` section of `CLAUDE.md` unchanged; history not squashed, rebased or force-pushed | ongoing; verified against `upstream/main` |
| Demo video (up to 3 min) | out of wayfinding scope |
| Deadline Wed 9 Dec, 09:00 CET; `main` is scored | schedule |

## Secret protection boundary (for the README)

What the plugin can honestly claim about Secrets (V8; #14 and #26; Claude Code 2.1.336, Linux). Preventing a Secret from reaching disk is a different thing from finding and cleaning one that already landed. Only the first list prevents anything.

**Prevented (verified):**
- **Claude's Write and Edit on a memory file.** That means the plugin block of the root `CLAUDE.md`, the plugin's rules files and `.claude/recall/`. An edit holding a Secret is denied before it lands, and Claude resubmits it with `[REDACTED]`. Verified at Seam 1, and in real headless sessions in acceptEdits and auto (#14). The guard fails closed: a crash, a timeout or a missing Node blocks the edit.
- **MultiEdit and NotebookEdit on a memory path** are denied (Seam 1). MultiEdit isn't a tool in 2.1.336, so that deny can't be exercised in a real session.

**Denied, best effort:**
- **A Bash command that visibly writes to a memory path** is denied, with a pointer to Write or Edit. This covers output redirection, `tee`, `sed`/`perl`/`ruby -i`, the destination of `cp`/`mv`/`install`/`ln`/`rsync`, `dd of=` and `curl -o`/`wget -O`. It also covers these inside `sh -c`, `eval` and `$(...)`, and after a `cd`. Reads, builds, tests and writes elsewhere get no objection. The check fails open on purpose, so a crash never stops every shell command.

**Found and cleaned afterwards (defence in depth, not proof):**
- **Session-start sweep.** Runs at every session start (startup, resume, clear, compact) over every memory file, and replaces each Secret with `[REDACTED]`. The Secret was on disk until then. **Measured (#26, S4):** a value in the plugin block of `CLAUDE.md` still reached the model in the first request of that same session, because native loading runs before the sweep. The plugin tells Claude what it cleaned, but it can't take the value back out of that session's context.
- **File-change watch.** Claude Code watches the literal memory files the sweep lists, and the plugin cleans a changed one about half a second after the write, only while a session runs. The root `CLAUDE.md` is watched even before it exists. A file created in `.claude/recall/` after session start isn't watched until the next session start, whose sweep covers it.
- **A Secret in the person's own text** (the root `CLAUDE.md` outside the plugin block) is reported by kind and never edited. It stays where it is, and in context, until the person removes it.
- Notices name the kind of Secret and the file, never the value, and never a file name that itself holds a Secret.

**Nothing kept from secret-bearing reads:** today no plugin hook keeps anything from tool output. A Seam 1 test pins this for every registered tool hook (Read of `.env`, `cat .env`, `env`, `printenv`), so a later capture hook has to keep it true. The real-session check is T2.

**Not covered:**
- **Writes the shell check can't see.** These include interpreters (`python3 -c`, `node -e`), scripts, variables, generated names, `find -exec`, `xargs` and `git checkout` of a memory file. They are cleaned only afterwards, by the watch or the next sweep.
- **Other routes.**
  - Outside processes while no session runs; these are cleaned at the next session start.
  - `/rewind`, and the person's own edits and amendments.
  - Another plugin or a mod overriding a hook.
  - The PowerShell and Monitor tools.
  - Claude Code's own transcripts and file snapshots in `~/.claude`.
- **Recognising a value that isn't in `.env` (#14; measured in #26).** A password phrased as an assignment ("password is X", "password: X", "password = X") was always recognised. Phrased as "password X" or "X as its password", 11 to 27 in 200 23-character random values were missed. **Every** 12-character password, all-lowercase password and passphrase was missed. The guard, the sweep and the watch share this recogniser, so all three miss these. In the real T4 sessions Claude refused on its own. Details and the script to reproduce it: [secret-recognition-exploration.md](secret-recognition-exploration.md).
- **Where known values come from.** Only the project's root `.env*` files (up to 512 KB each; a link that leads outside the project is skipped) and secret-named environment variables. A value kept anywhere else (`config/secrets.yml`, `.npmrc`, a subfolder's `.env`) is recognised only by the pattern layers above.
- **What the sweep and the watch look at.** Only the root `CLAUDE.md` (the plugin block is cleaned, the rest reported), the plugin's own `.claude/rules/agent-recall*.md` files and `.claude/recall/`. A Secret in a nested `CLAUDE.md`, `CLAUDE.local.md` or the person's own rules files is neither cleaned nor reported. Memory files over 1 MB, files past the first 500, folders more than 6 deep under `.claude/recall/`, and links are skipped.
- **Cleaning can take more than the value.** When replacing the recognised value doesn't clear a finding, the whole line becomes `[REDACTED]`. If that still doesn't clear it, the whole file, or the whole text inside the block, does. The block markers and the person's own text are never touched. The Seam 1 tests never reached this fallback.
- **A file name that holds a Secret** is reported without its name. It is not renamed, and it is left out of the watch list.
- **The file-change watch needs Claude Code to run `FileChanged` hooks.** The 2.1.336 binary says they never run under `claude mcp serve --transport http`.

**Unverified:**
- `bypassPermissions`, `-p` with no mode, `dontAsk`, and interactive prompting mode (#27).
- "Tab to amend".
- Two hooks both rewriting.
- The watch on a directory, or after `/rewind`.

## Capture nudges and the safety net (for the README)

What the plugin does to capture a Memory said in passing, and its limits (#17; ADR 0002; Claude Code 2.1.336).

**How it works:**
- **The nudge.** A deterministic, keyword-based signal on each prompt decides whether it looks like a Capture opportunity: a decision, rule, correction or agreement meant to last. Only then does Claude get one fixed nudge line, which never repeats the prompt. Claude decides whether there is something to keep, and keeps it as a visible edit.
- **What the signal ignores.** It skips code blocks, inline code, quoted lines and links, as well as questions, hypotheticals, "never mind" and one-off markers ("here", "this time"). It also skips slash commands (`/remember` already keeps), and prompts the person didn't type (loop and schedule wake-ups, system prompts).
- **The safety net (Stop).** When an opportunity flagged this turn was neither kept nor declined, Claude is asked to continue once. "Kept" means a memory file changed; "declined" means Claude's last message says "Not keeping: …". It never asks twice for one opportunity, never while Claude is already continuing because of a Stop hook, and never when the state couldn't be saved. An opportunity still open at the next prompt counts as declined, and a declined one isn't raised again in the session. The hook fails open.
- **Working state.** `.claude/recall/state.local.json` holds session ids, 12-character hex opportunity ids, statuses, times and a 16-character hex fingerprint of the memory files. It never holds prompt text. It is written atomically. A missing or broken file is treated as empty. The plugin adds `state.local.json` to `.claude/recall/.gitignore`, creating that one-line file if needed. The #26 sweep leaves the state file untouched (Seam 1).
- **Cost.** No model or network calls. Measured locally: prompt hook 36 to 44 ms median; Stop hook about 26 ms with nothing open; a flagging prompt and the Stop that handles it take 63 ms together. The timeout is 10 s.

**Measured accuracy of the signal** (`node tests/explore/capture-signal.js`; all prompts made up). On prompts written after tuning, measured once before any change:
- 0 of 55 ordinary work prompts were flagged.
- About 60 to 67% of naturally phrased decisions were caught: 9 of 15, then 10 of 15.

Across the 138 ordinary prompts and 65 natural decisions in the four sets, the final signal flags none of the ordinary prompts and misses 6 decisions. Sets 1 to 3 were used for tuning, so those last figures are not an estimate.

**Limitations:**
- **Recall.** Decisions phrased as plain statements of how things are ("Tests go in `__tests__` next to the code", "Staging deploys happen only on Fridays"), or a fact after a word of assent ("Right, the worker runs on port 9000"), get no nudge and no safety net. Whether Claude keeps them depends on its own judgement and the `/remember` skill's description, which no test here covers. The signal is English only.
- **"Kept"** means any change to a memory file during the turn, including the person's own edit or a sweep cleaning one. That can only cause a missed reminder, never an extra one.
- **"Declined"** is recognised only by the words "Not keeping". If Claude declines in other words, the safety net asks once.
- **Repeats.** A decision repeated in different words later in the same session is a new opportunity and can be nudged again. The same words are not.
- **The watch.** Once the state file exists at a session start, it is on the file-change watch list. Each write triggers a quick check that finds nothing to clean.
- **The repo.** `.claude/recall/.gitignore` is a new visible file in the person's repository.
- **Claude's own skill call needs permission.** After a nudge, Claude keeps the Memory by invoking the remember skill itself, with the Skill tool. Claude Code asks permission for that call unless `Skill(agent-recall:remember)` is allowed or the session is in auto mode.
  - Interactive: the person sees a permission prompt (not verified here, #27).
  - Headless `-p` in acceptEdits: the call is refused ("Execute skill: agent-recall:remember. The user can add the allow rule …"). Claude then keeps nothing, and after the safety net says "Not keeping: … blocked". In all 12 capture-missed sessions run in acceptEdits (3 attempts, 2026-12-04), Claude's first tool call was the Skill call, and no memory edit was made. The refusal text and the "Not keeping" replies were read in the 4 sessions whose transcripts were kept.
  - Headless auto: allowed. Terminal 1's probe for #21 found the Skill call allowed and Writes under `.claude/recall/` landing. In the capture scenarios (2026-12-05), the call ran in all 10 sessions where Claude made it. The capture scenarios therefore run in auto.
  - A `/remember` the person types loads the skill without the Skill tool, so it works in every mode tested.
- **Unverified.** Interactive sessions (prompting and auto-accept modes) are left to #27; this was tested headless only.

**Follow-up findings (seen in the missed-capture runs, 2026-12-05; not fixed in #17).** These concern how the remember skill files a Memory once the nudge has done its job. That is the skill's behaviour (#16, #21), not the nudge's.
- **Placement.** In all 8 sessions, every Memory went to the plugin block of the root `CLAUDE.md` with `scope=always`. The skill's step 5 sends "a Lesson about a command" and a Memory resting on repo evidence that can change, such as a build target, to `.claude/recall/` with `evidence=`. Yet "run `make db-up` before the tests", which rests on the fixture's Makefile target, was filed both times as a whole-project Rule in `CLAUDE.md`, with no evidence. The dev-server port has no config file in the fixture to rest on, so filing it in `CLAUDE.md` is defensible.
- **Classification.** The same correction ("the dev server is on 5173") was filed as `kind=lesson` in one attempt and `kind=decision` in the other. The other three kept the same kind in both attempts: Postgres a decision, the linter a rule, `make db-up` a rule.
