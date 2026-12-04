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
| V4 (headless) | **In `-p` with acceptEdits, each kept Decision is a visible Write or Edit to `CLAUDE.md`, and nothing else in the project changes** (per-session file snapshots, S1, S4 and S5, 2/2 attempts). The person's own text outside the plugin block stayed byte-identical. Interactive prompting, auto, plan and the other modes belong to #27. | 2026-12-04, 2.1.336 | #16 |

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
