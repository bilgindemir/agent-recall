# What a Claude Code plugin can hook, inject and block

Research for [#2](https://github.com/bilgindemir/agent-recall/issues/2) (part of map #1). Gathered 2026-12-04 from the official Claude Code docs (fetched as Markdown from `https://code.claude.com/docs/en/<page>.md` that day) and this repo's own files. Local Claude Code version at the time: 2.1.336. The docs mark many features with a minimum version; the version the organizers run is unknown (see assumptions).

Doc shorthand used in citations:

| Short | URL |
| :- | :- |
| HOOKS | https://code.claude.com/docs/en/hooks |
| MEM | https://code.claude.com/docs/en/memory |
| SKILLS | https://code.claude.com/docs/en/skills |
| AGENTS | https://code.claude.com/docs/en/sub-agents |
| PLUG | https://code.claude.com/docs/en/plugins/overview |
| PREF | https://code.claude.com/docs/en/plugins/manifest-reference |
| PCOMP | https://code.claude.com/docs/en/plugins/components |
| PLOAD | https://code.claude.com/docs/en/plugins/loading |
| PCLI | https://code.claude.com/docs/en/plugins/cli-reference |
| INSTALL | https://code.claude.com/docs/en/discover-plugins |
| MKT | https://code.claude.com/docs/en/plugin-marketplaces |
| MKTREF | https://code.claude.com/docs/en/plugins/marketplace-reference |
| PERM | https://code.claude.com/docs/en/permissions |
| DIR | https://code.claude.com/docs/en/claude-directory |
| MODEL | https://code.claude.com/docs/en/model-config |
| BRIEF | the original challenge brief, `git show 2e57be5:README.md` (the current `README.md` has dropped its "Submission checklist" and "Rules reminder" sections, so cite the brief) |

---

## Part 1: Verified facts

### 1.1 Hook events: when they fire and what they can do

All events (HOOKS, "Hook lifecycle" table): `SessionStart`, `Setup`, `UserPromptSubmit`, `UserPromptExpansion`, `PreSkillShellCommand`, `PreToolUse`, `PermissionRequest`, `PermissionDenied`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `Notification`, `MessageDisplay`, `SubagentStart`, `SubagentStop`, `TaskCreated`, `TaskCompleted`, `Stop`, `StopFailure`, `TeammateIdle`, `InstructionsLoaded`, `ConfigChange`, `CwdChanged`, `DirectoryAdded`, `FileChanged`, `WorktreeCreate`, `WorktreeRemove`, `PreCompact`, `PostCompact`, `PreModelSwitch`, `PostModelSwitch`, `Elicitation`, `ElicitationResult`, `SessionEnd`.

**Common input on every event** (HOOKS, "Common input fields"): `session_id`, `prompt_id`, `transcript_path` (JSONL of the conversation; "written asynchronously and may lag", so use `last_assistant_message` on Stop/SubagentStop for the final text), `cwd` (follows Claude's `cd` and worktrees), `scratchpad_dir`, `permission_mode` (not on all events), `effort`, `hook_event_name`; plus `agent_id`/`agent_type` inside subagents. There is no `$CLAUDE_MODEL`; only `SessionStart` may receive `model`.

**Output channels** (HOOKS, "Exit code output", "JSON output", "Add context for Claude"):
- Exit 0 + JSON on stdout: fields apply. Exit 2: blocking error on events that can block; stderr is the reason. Any other exit: non-blocking error, action proceeds (unless `onFailure: "block"`, v2.1.295+).
- Plain stdout on exit 0 becomes Claude-visible context only on `UserPromptSubmit`, `UserPromptExpansion`, `SessionStart`, `PostModelSwitch`; on `PreCompact` it becomes instructions for the compaction summary. Claude never sees stderr of an exit-0 hook.
- `additionalContext` is wrapped in a system reminder at the point the hook fired. Each `additionalContext`/`systemMessage`/plain stdout string is capped at **10,000 characters**; above that it is spilled to a file and Claude gets only the path plus a 2,000-char preview, and is not told to read it.
- Docs advise writing injected text as factual statements, not imperative "system" commands, because the latter "can trigger Claude's prompt-injection defenses" (HOOKS, "Add context for Claude").
- `systemMessage` is shown to the user, not Claude. `continue: false` stops Claude entirely.
- On `--resume`, mid-session injected text is replayed from the transcript, not recomputed; `SessionStart` runs again with `source: "resume"` (HOOKS, "Add context for Claude").

Events most relevant to us:

| Event | Fires | Key input | Can add context | Can block / decide | Can rewrite |
| :- | :- | :- | :- | :- | :- |
| `SessionStart` | new session, `resume`, `clear`, `compact`, `fork` (matcher) | `source`, maybe `model` | yes, `additionalContext` or plain stdout, "before the first prompt" | no (exit 2 only shows stderr to user) | no; may also set `sessionTitle`, `watchPaths` (for FileChanged), `reloadSkills`, `initialUserMessage` (`-p` only) |
| `UserPromptSubmit` | each submitted prompt, also scheduled/loop turns and background subagent reports | `prompt` (pasted text expanded), `session_title` | yes, alongside the prompt | yes: `decision: "block"` or exit 2 rejects the prompt (`reason` shown to user, not Claude) | **no**, cannot replace the prompt |
| `PreToolUse` | after Claude builds tool args, before the call | `tool_name`, `tool_input` (file paths always absolute), `tool_use_id` | yes, next to tool result | `permissionDecision`: `allow` / `deny` / `ask` / `defer` (`-p` only); precedence deny > defer > ask > allow; exit 2 = deny, stderr shown to Claude; deny/ask rules in permissions still apply | yes, `updatedInput` replaces the whole input |
| `PermissionRequest` | when a permission prompt would show | tool + input | n/a | `decision.behavior` allow/deny (exit 2 not read) | `updatedInput` |
| `PostToolUse` | after a tool succeeds | `tool_input`, `tool_response`, `duration_ms` | yes | `decision: "block"` only adds `reason` next to result (tool already ran); exit 2 shows stderr to Claude | `updatedToolOutput` replaces what Claude sees |
| `PostToolUseFailure` | after a tool that started fails | `error` (Bash: first line `Exit code N`, then interleaved output, may be middle-truncated), `is_interrupt`, `duration_ms` | yes | no (exit 2 shows stderr to Claude) | no |
| `PostToolBatch` | once after a parallel batch, before next model call | `tool_calls[]` with serialized `tool_response` | yes | `decision: "block"` stops the loop | no |
| `Stop` | main agent finished responding (not on user interrupt; API errors fire `StopFailure`) | `stop_hook_active`, `last_assistant_message`, `background_tasks`, `session_crons` | yes; `additionalContext` keeps Claude working | `decision: "block"` + `reason` makes Claude continue; cap of 8 consecutive continuations | no |
| `SubagentStop` | a subagent finishes | `agent_type`, `agent_transcript_path`, `last_assistant_message` | yes (to the subagent) | same as Stop, for the subagent | no |
| `PreCompact` | before `/compact` (`manual`) or auto-compact (`auto`) | `trigger`, `custom_instructions` | stdout becomes compaction-summary instructions | exit 2 / `decision: "block"` blocks compaction | no |
| `PostCompact` | after compaction | `compact_summary` | no | no | no |
| `InstructionsLoaded` | each `CLAUDE.md` / `.claude/rules/*.md` load, at start and lazily | `file_path`, `memory_type`, `load_reason` (`session_start`, `nested_traversal`, `path_glob_match`, `include`, `compact`), `globs`, `trigger_file_path` | **no** (output discarded) | no | no; observability only, runs async |
| `FileChanged` | a watched literal filename in cwd changes on disk, whoever wrote it | changed file | no | no | no |
| `CwdChanged` | Claude changes directory | new dir | no | no | no |
| `SessionEnd` | exit, `/clear`, `/resume` switch, logout | `reason` | no | no | no; output discarded; **1.5 s default budget** shared by SessionEnd hooks; **timeouts set on plugin hooks don't raise that budget** |
| `Notification` | permission prompt waiting ~6 s, idle 60 s, auth, elicitation | `message`, type | no | no | no |

Sources: HOOKS sections "SessionStart", "UserPromptSubmit", "PreToolUse decision control", "PermissionRequest", "PostToolUse", "PostToolUseFailure", "PostToolBatch", "Stop", "SubagentStop", "PreCompact", "PostCompact", "InstructionsLoaded", "FileChanged", "SessionEnd", "Notification", "Exit code 2 behavior per event", "Decision control".

Other blocking-relevant details:
- `PreToolUse` does **not** fire for `@file` mentions in the prompt (inserted without a tool call) nor for a skill's injected `` !`cmd` `` commands (those fire `PreSkillShellCommand`) (HOOKS, "PreToolUse" warning).
- `PostToolUseFailure` does not fire for calls rejected before execution (validation errors, permission denials) (HOOKS, "PostToolUseFailure").
- `PostToolUse` on `Edit|Write` does not fire when Bash or an outside process rewrites a file; use `FileChanged` for that (HOOKS, "PostToolUse").
- The `if` field (permission-rule syntax such as `Bash(git *)`, `Edit(src/**)`) filters which handler spawns, only on tool events; it is "best-effort", and docs say use permissions, not hooks, for a hard allow/deny (HOOKS, "How `if` patterns match Bash commands").
- A timed-out or crashed `PreToolUse` hook does **not** block unless `onFailure: "block"` (HOOKS, "Timeouts", "Block the action when a hook fails").
- When a hook returns `ask`, the prompt is labelled `[plugin:<name>]` (HOOKS, "PreToolUse decision control").
- `UserPromptSubmit` from a plugin: "If a plugin finishes loading after the session starts, your prompt can reach Claude without the context from that plugin's hooks" (HOOKS, "SessionStart").
- `CLAUDE_ENV_FILE` is available to SessionStart, Setup, CwdChanged, FileChanged hooks to export env vars into later Bash commands (HOOKS, "Persist environment variables").

### 1.2 Hook handler types, timeouts, model calls

- Five handler types: `command`, `http`, `mcp_tool`, `prompt`, `agent` (experimental) (HOOKS, "Hook handler fields").
- Default timeouts: 600 s for command/http/mcp_tool; 30 s prompt; 60 s agent; lowered to **30 s on `UserPromptSubmit`**; SessionEnd 1.5 s budget (HOOKS, "Common fields"). A timed-out `UserPromptSubmit` hook's context is discarded and the prompt goes through (HOOKS, "UserPromptSubmit").
- Matching hooks for one event run **in parallel**; identical handlers from several settings files dedupe, but a plugin's copy stays separate (HOOKS, "Hook handler fields").
- `async: true` (command only): runs in background, cannot block or decide; its `additionalContext`/`systemMessage` arrive on the next turn; killed at teardown in `-p` mode (HOOKS, "Run hooks in the background"). `asyncRewake` wakes Claude on exit 2.
- `once: true` is honored only for hooks in skill frontmatter (HOOKS, "Common fields").
- Which types each event supports: `prompt`/`agent` work on `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `Stop`, `SubagentStop`, `UserPromptSubmit`, `UserPromptExpansion`, task/teammate events, `PermissionDenied`. **`SessionStart` supports only `command` and `mcp_tool`**; `PreCompact`, `SessionEnd`, `InstructionsLoaded`, `FileChanged`, `Notification` do not support prompt/agent (HOOKS, "Prompt-based hooks").
- **Model calls from hooks**: a `prompt` hook sends the hook input plus your prompt to a Claude model, by default the one Claude Code uses for "background functionality" (HOOKS, "How prompt-based hooks work"; MODEL env-var table: `ANTHROPIC_DEFAULT_HAIKU_MODEL` = "the model to use for `haiku`, or background functionality"). `model` can be overridden per hook. It returns only `{ok, reason, impossible}` (a decision), not free-form text to store. An `agent` hook spawns a subagent with Read/Grep/Glob for up to 50 turns.
- Whose account: the brief says "Building and trying your plugin uses your own Claude usage, plus any model calls your plugin makes" and "we run your plugin in Claude Code, on our account" (BRIEF lines 51, 81, 111). So in the final round, model calls go on the organizers' account.
- A command hook is an ordinary process "with your full user permissions" (https://code.claude.com/docs/en/plugins/security, "Hooks, monitors, and server processes"; HOOKS "Security"), so it could itself call `claude -p` or an API; the docs don't describe this pattern, and the brief requires any network call to be explained in the README (BRIEF line 113).

### 1.3 Plugin runtime

- Plugin hooks live in `hooks/hooks.json` (or the manifest `hooks` key); "When a plugin is enabled, its hooks merge with your user and project hooks" (HOOKS, "Reference scripts by path"; PREF "Standard layout").
- Path variables (PREF "Environment variables"; PCOMP "Reference plugin paths and store data"):
  - `${CLAUDE_PLUGIN_ROOT}`: the plugin's install directory. Changes on every version for marketplace installs ("don't write state there"). For `--plugin-dir` it is the directory itself, loaded in place (PLOAD "In-place and copied plugins").
  - `${CLAUDE_PLUGIN_DATA}`: `~/.claude/plugins/data/<id>/`, created on first reference, kept across updates, **deleted on uninstall from the last scope** unless `--keep-data` (PCLI "plugin uninstall"). `<id>` is the plugin id with non `[A-Za-z0-9_-]` chars replaced by `-`, e.g. `my-plugin@my-marketplace` → `my-plugin-my-marketplace`.
  - `${CLAUDE_PROJECT_DIR}`: project root where the session started (stays put when Claude enters a worktree; `cwd` in input follows Claude).
  - Exported to hook processes: `CLAUDE_PLUGIN_ROOT`, `CLAUDE_PLUGIN_DATA`, `CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_OPTION_<KEY>`. **Not** present in Bash-tool commands Claude runs; in skill/agent/command Markdown, `${...}` is substituted inline.
- Plugin id forms (PLOAD "Find where a plugin came from"): `<name>@<marketplace>` when installed from a marketplace; **`<name>@inline` when loaded with `--plugin-dir`** (session only).
- Hook process environment: inherits the parent environment except `OTEL_*` (and scrubbed vars if `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1`) (HOOKS, "Common input fields"). Command hooks run with `sh -c` (shell form) or exec form with `args`; no controlling terminal (HOOKS, "Hook input and output").
- `bin/` at the plugin root is on the Bash tool's `PATH` while the plugin is enabled (PREF "Standard layout").
- A plugin can also hold skills, agents, commands, MCP servers, LSP servers, output styles, monitors (don't start under `-p`), workflows, and a "hooks module" (mod, JS) (PLUG; PREF "Fields").
- Context cost: each auto-invocable skill/agent/command name+description is in context every turn; full body only when used (PLUG "What an enabled plugin adds").
- Hooks in settings files wait for workspace trust in interactive sessions; in `-p` the folder is treated as trusted (HOOKS "Workspace trust"). The docs list trust rules for settings-file, project-skill, project-subagent and `@skills-dir` plugin hooks; they don't single out `--plugin-dir`/marketplace plugin hooks (PERM "What runs before you trust a folder").

### 1.4 How instructions reach Claude, and who can ship what

| Mechanism | When it enters context | Can the plugin ship it itself? | Source |
| :- | :- | :- | :- |
| `CLAUDE.md` / `CLAUDE.local.md` in cwd and **every ancestor dir** | at launch, concatenated root-down | **No.** "A `CLAUDE.md` at the plugin root isn't loaded as context"; must be written into the project | MEM "How CLAUDE.md files load"; PREF "Standard layout" |
| Subdirectory `CLAUDE.md` | lazily, once Claude reads/writes/edits a file in that subdir (incl. `cat`/`head` via Bash) | No, must be in project | MEM "How CLAUDE.md files load" |
| `@path` imports in CLAUDE.md | with the importing file; max 4 hops; relative to the importing file | No | MEM "Import additional files" |
| Imports resolving **outside the working dir** (e.g. `~/...`) from a project CLAUDE.md | only after a one-time **approval dialog**; declined = stay disabled | n/a | MEM "Import additional files" warning |
| `.claude/rules/*.md` without `paths` | at launch, same priority as `.claude/CLAUDE.md` | No, project files | MEM "Set up rules" |
| `.claude/rules/*.md` with `paths:` globs | when Claude Read/Write/Edits (or `cat`s) a matching file; `paths` is the only frontmatter field read | No | MEM "Path-specific rules", "Rule frontmatter reference" |
| Project rules when `project` excluded from `--setting-sources` | skipped | n/a | MEM "Set up rules" |
| Lazy files size cap | subdir CLAUDE.md and path-scoped rules truncated above 40,000 chars (200K context) | n/a | MEM "Claude ignores the end of my subdirectory CLAUDE.md" |
| After `/compact` | root CLAUDE.md re-read from disk; nested/path rules reload on demand | n/a | MEM "Instructions seem lost after /compact" |
| Skills | description (≤1,536 chars incl. `when_to_use`) in context every turn; body when Claude or user invokes; optional `paths` frontmatter activates for matching files; `disable-model-invocation`/`user-invocable` control who invokes | **Yes**, `skills/<name>/SKILL.md`, invoked as `/plugin-name:skill` | SKILLS "Choose where skills load", "Frontmatter reference", "Skill content lifecycle" |
| Agents (subagents) | description listed; delegated by Claude or `@agent-...` | **Yes**, `agents/*.md`; but plugin agents ignore `hooks`, `mcpServers`, `permissionMode` frontmatter | AGENTS "Choose the subagent scope" note |
| Commands | `commands/*.md`, older format; prefer skills | Yes | PREF "Standard layout" |
| Hook `additionalContext` | at the event (see 1.1) | **Yes**, the plugin's only way to inject arbitrary dynamic text without writing project files | HOOKS "Add context for Claude" |

Docs on CLAUDE.md itself: "Claude treats CLAUDE.md files and auto memory as context. They aren't enforced configuration. To block an action regardless of what Claude decides, use a PreToolUse hook" (MEM "CLAUDE.md vs auto memory"). Target under 200 lines per file; contradictory instructions make Claude "pick one arbitrarily" (MEM "Write effective instructions"). Block-level HTML comments in CLAUDE.md are stripped before injection (MEM "How CLAUDE.md files load"). `InstructionsLoaded` can observe every load but not change it.

Auto memory (Claude's own) lives at `~/.claude/projects/<project>/memory/MEMORY.md` (first 200 lines/25 KB loaded) and is turned off by `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` (MEM "Auto memory").

### 1.5 What `./try-plugin` loads and leaves out

From `try-plugin` (repo file):
- Runs, from the project folder: `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 ENABLE_CLAUDEAI_MCP_SERVERS=false exec claude --setting-sources project,local --plugin-dir "$repo/solution" "$@"` (`try-plugin:78-80`), after `unset CLAUDE_CODE_PLUGIN_DIRS` (`:58`).
- Loaded: the plugin "fully on: hooks, skills, agents, commands, MCP servers" (`:74`), the project's `CLAUDE.md`, `.claude/settings.json`, `.claude/settings.local.json`, `CLAUDE.local.md` (`:24`, `:65-67`).
- Left out: user CLAUDE.md, settings, hooks, plugins, skills, MCP servers (`user` source), claude.ai connectors, auto memory (`:25-26`, `:60-64`).
- Explicit intent: `project` is kept so "a plugin that writes what it learned into CLAUDE.md" sees it next session (`:68-70`).
- Not stopped: a `CLAUDE.md` in a folder above the project still loads (`:71-73`).
- Full path for `--plugin-dir` because "with a relative one Claude loads no hooks once it starts in another folder" (`:75-76`).
- Refuses to run inside this repo (`:44-49`). Extra claude options pass through, e.g. `--resume` (`:14`, `:80`).
- The brief: "`try-plugin` ... That's how we run your plugin in the final round" (BRIEF line 45); the script says "close to how we run your plugin in the final round" (`try-plugin:21-22`).

What persists between sessions under it (derived from the script + docs, not tested):
- **Project files** persist (CLAUDE.md, `.claude/rules/`, anything the plugin writes in the project) and are read next session because `project,local` sources are on.
- **`~/.claude` is not isolated**: the script does not set `CLAUDE_CONFIG_DIR` or `HOME`; it only drops the `user` *settings source*. So `~/.claude/plugins/data/<id>/` and transcripts in `~/.claude/projects/<project>/` stay on disk (transcripts are cleaned after `cleanupPeriodDays`, default 30, DIR "Cleaned up automatically"). `--resume` working (`try-plugin:14`) implies transcripts persist.
- Under `--plugin-dir` the id is `<manifest-name>@inline`, so `${CLAUDE_PLUGIN_DATA}` would be `~/.claude/plugins/data/never-say-it-twice-inline/`, while a marketplace install would use `never-say-it-twice-never-say-it-twice` (derived from PLOAD id table + PCOMP id rule; **not verified by running**).
- Auto memory is off, so nothing Claude itself "remembers" carries over; only the plugin's own storage does.

### 1.6 One-step install

- Command: `/plugin install <plugin> --marketplace <source>` in a session (**v2.1.275+**; opens the details pane after confirming the new marketplace; the user then picks a scope) or `claude plugin install <plugin> --marketplace <source>` in the shell (**v2.1.292+**, no confirmation, user scope by default). Source can be GitHub `owner/repo` (INSTALL "Add a marketplace and install in one command").
- `marketplace.json` must have `name`, `owner` (with `owner.name`), `plugins`; each entry needs `name` and `source`; relative `source` is from the marketplace root (dir containing `.claude-plugin/`), no `..`, and the dir must exist (MKT "Create a marketplace", "Rules for plugin entries"; MKTREF "Top-level fields").
- **Entry name must equal the `plugin.json` name**, or install by the manifest name fails with `Plugin "<manifest-name>" not found in marketplace` (MKT "Keep the entry name and the manifest name the same").
- Marketplace name: letters, digits, `.`, `_`, `-`; not a reserved name (`inline`, `skills-dir`, `synced`, official Anthropic names...) (MKTREF "Reserved names").
- `plugin.json`: `name` is the only required key; `version` pins users to that version until changed (PREF "Fields").
- Current repo state: `.claude-plugin/marketplace.json:2-10` names the marketplace and the plugin entry `never-say-it-twice`, `source: "./solution"`, `owner.name: "Your name"` (placeholder the brief says to change, BRIEF line 23); `solution/.claude-plugin/plugin.json:2-3` has `name: never-say-it-twice`, `version: 0.1.0`. Names match, so `/plugin install never-say-it-twice --marketplace bilgindemir/agent-recall` should resolve (not run).
- `./check` runs `claude plugin validate solution` and fails if `solution/` holds only `plugin.json`, if README still starts with `# Never say it twice`, or if any pushed file matches secret patterns (`check:21-36`, `:39-45`, `:67-76`). The current README still starts with that heading.
- Installed (marketplace) plugins are copied into `~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/`; a `--plugin-dir` plugin loads in place (PLOAD "Find plugins on disk", "In-place and copied plugins"). Eligible Node.js package dependencies are installed automatically for marketplace installs (PLOAD), not for `--plugin-dir`.

---

## Part 2: Assumptions about the evaluation environment (not verifiable)

| # | Assumption | Why we believe it | Risk if wrong |
| :- | :- | :- | :- |
| A1 | The final round runs the plugin the `try-plugin` way: `--setting-sources project,local`, auto memory off, no user setup. | BRIEF line 45 says so; `try-plugin:21-22` says "close to". | Medium. If they install via marketplace instead, `${CLAUDE_PLUGIN_DATA}` path and plugin id differ (`@inline` vs `@<marketplace>`), `${CLAUDE_PLUGIN_ROOT}` is a cache copy, and Node deps auto-install. Storage keyed on the data-dir id would not carry over between the two modes. |
| A2 | Several sessions run **sequentially in the same project folder on the same machine**, so state from session N is visible in N+1. | The jobs ("bring it back in a later session", BRIEF line 74) can only be scored that way. | High. If each "moment" is a fresh machine/container or fresh clone, anything in `~/.claude/plugins/data` is lost; only what is committed or written in the project folder survives (and even that only if the same folder is reused). |
| A3 | The project is a git repo. | "a project you haven't seen" is most naturally a cloned repo; brief requires git for builders (BRIEF line 51). | Medium. Git-based staleness checks (commit SHAs, `git diff`, branch merged) break; auto memory path logic also differs outside git. Need a non-git fallback. |
| A4 | OS is macOS or Linux, with bash and `sh`; `jq`/`python3`/`node` availability unknown. | Brief requires macOS or Linux (BRIEF line 51). | Medium. Hooks depending on `jq` or a specific runtime fail; failures are non-blocking by default, so a guard would silently not guard. Windows changes shell semantics entirely (HOOKS "Failed hooks on Windows"). |
| A5 | "The person accepts every change your plugin proposes" means: when the plugin (or Claude via the plugin) proposes an edit to `CLAUDE.md` and Claude Code shows a permission prompt, the evaluator approves it. | BRIEF line 114. | High. Unclear whether it covers files other than `CLAUDE.md` (e.g. `.claude/rules/*.md`, a plugin store in the project), whether a hook writing files directly (no prompt) is fine, and whether a one-time external-import approval dialog (MEM) would be accepted. Writing silently from a hook avoids the prompt but is less transparent. |
| A6 | Claude Code version is recent (at least v2.1.295, so `onFailure`, `--marketplace` install, etc. exist). | Organizers presumably use a current release; our local is 2.1.336. | Medium. Older versions reject unknown manifest keys (`engines`) or lack features; prefer the oldest-common subset and avoid version-gated fields where possible. |
| A7 | Model and account: organizers' own login, default model, interactive terminal sessions (not `-p`). | BRIEF lines 81, 111 ("on our account"); try-plugin starts interactive `claude`. | Medium. In `-p` mode async hooks are killed at teardown, `terminalSequence` is ignored, `initialUserMessage` applies, and workspace trust is assumed. Prompt-hook calls cost their tokens; heavy per-turn model calls could slow or annoy. |
| A8 | Evaluators read the plugin code before running and may penalise unexplained network calls. | BRIEF line 113. | Low/Medium: any `http` hook or `claude -p` call must be documented in README. |
| A9 | No user-level `~/CLAUDE.md` or parent-folder CLAUDE.md on the evaluator machine interferes. | `try-plugin:71-73` warns about it; we can't control it. | Low. |
| A10 | Evaluation "moments" include a secret appearing in conversation or files (e.g. `.env`). | "Never keep a secret ... that try scores 0" (BRIEF line 83). | Very high consequence: any persisted store (plugin data dir, project files, CLAUDE.md, logs) must be scrubbed. Transcripts that Claude Code itself writes are outside the plugin's control (UserPromptSubmit docs: "A blocking hook isn't a way to keep a secret off disk"). |

---

## Part 3: Implications for the open decisions

Facts that constrain options; not recommendations.

- **Storage.** Two durable places exist: project files (survive under `try-plugin`, visible to evaluators, and the only thing Claude Code loads natively as instructions) and `${CLAUDE_PLUGIN_DATA}` (machine-local, not loaded as context, deleted on uninstall, path differs between `--plugin-dir` and marketplace install). A plugin-root `CLAUDE.md` is never loaded. Importing a file outside the project from CLAUDE.md triggers a one-time approval dialog.
- **Capture.** `UserPromptSubmit` sees the raw user prompt (30 s default timeout, cannot rewrite it). `Stop` gets `last_assistant_message`. `transcript_path` gives the whole conversation but may lag the current turn. `PostToolUseFailure` gets the failing command and error text (`Exit code N` first line). `SessionEnd` has only 1.5 s and plugin timeouts don't extend it, so heavy end-of-session processing there is unreliable; `Stop` or `PreCompact` are alternatives. "Who said it, when" must come from the hook (session_id, timestamps; the user is the only human speaker).
- **Model calls.** `prompt`/`agent` hooks return only a yes/no decision with a reason, not extracted content, and aren't available on `SessionStart`/`SessionEnd`/`PreCompact`. Free-form extraction needs a command hook that calls a model itself (cost on the organizers' account, must be documented) or delegating to Claude in the main turn (e.g. Stop hook `additionalContext` asking Claude to record something, or a skill).
- **Recall / scope.** Native, zero-code scoping exists: path-scoped `.claude/rules/*.md` (load when a matching file is touched) and subdirectory `CLAUDE.md` (lazy). Skills can also carry `paths`. Dynamic per-moment recall is possible via `additionalContext` on `UserPromptSubmit` (by prompt), `PreToolUse` (by file/command, before it runs), `SessionStart` (session-wide). Each injection is capped at 10,000 chars. `InstructionsLoaded` can log which rules actually loaded (useful for "retire unused instructions").
- **Expiry / staleness.** No built-in TTL anywhere. End conditions must be evaluated by the plugin (e.g. on `SessionStart` or `UserPromptSubmit`, checking git state). `FileChanged` only watches literal filenames in cwd; `PostToolUse` on Edit/Write misses Bash/external edits. After `/compact`, root CLAUDE.md is re-read but injected hook context isn't re-run (SessionStart fires again with `source: compact`).
- **Lessons.** `PostToolUseFailure` (Bash `Exit code N` + output) is the natural trigger; the follow-up success can be seen in `PostToolUse`. A lesson can be injected back next to the next matching tool call via `PreToolUse` `additionalContext`.
- **Blocking.** Only `PreToolUse` (deny/ask, or rewrite via `updatedInput`), `UserPromptSubmit` (reject whole prompt), `Stop` (force continue), `PreCompact` really block. Deny reason goes to Claude. Failure modes are fail-open unless `onFailure: "block"` (v2.1.295+). `if` filtering is best-effort; docs recommend permission deny rules for hard guarantees, which a plugin can't set for the user (it could propose them in project `.claude/settings.json`, an assumption-A5 question). `@file` mentions and skill-injected commands bypass `PreToolUse`.
- **Secrets.** Hook inputs (`prompt`, `tool_input`, `tool_response`, `error`, transcript) can all contain secret values; every persist path must scrub before writing. Claude Code's own transcripts under `~/.claude/projects/` hold everything regardless of the plugin. `UserPromptSubmit` `reason` text is shown to the user and the prompt stays in transcripts; blocking does not keep a secret off disk.
