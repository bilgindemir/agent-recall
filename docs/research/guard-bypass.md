# Which writes can bypass the secret guard?

Research for [#11](https://github.com/bilgindemir/agent-recall/issues/11) (part of map #1), feeding [ADR 0003](../adr/0003-one-secret-guard-on-every-persist-path.md). Gathered 2026-12-04 on Claude Code **v2.1.336** (Linux/WSL2). It reuses the platform facts in `research/plugin-capabilities:docs/research/plugin-capabilities.md` (#2) and adds new ones from the official docs, fetched as Markdown from `https://code.claude.com/docs/en/<page>.md` that day:

| Short | Page |
| :- | :- |
| HOOKS | `hooks` |
| PERM | `permissions` |
| MODES | `permission-modes` |
| TOOLS | `tools-reference` |
| AGENTS | `sub-agents` |
| SANDBOX | `sandboxing` |
| CODE | `code-mode` |
| CKPT | `checkpointing` |

**Experiments (E1 to E3)** ran in a throwaway git project under the session scratch folder, with a probe plugin loaded through `--plugin-dir` and `--setting-sources project,local` (the `try-plugin` shape). Its hooks were: `PreToolUse` on `Write|Edit|Bash|NotebookEdit`, which logged the input and redacted `RECALLCANARY-*` canaries through `updatedInput`; a second `PreToolUse` handler with `onFailure: "block"`; `PostToolUse`; `PostToolUseFailure`; `FileChanged`; and a `SessionStart` that returned `watchPaths`. Only made-up canaries were used. The project, the plugin and the session transcripts were deleted afterwards.

- **E1:** `claude -p --permission-mode acceptEdits --allowedTools Bash` (Haiku).
- **E2:** `claude -p --permission-mode auto` (Sonnet).
- **E3:** an interactive `claude` session in Manual (`default`) mode, driven through tmux, with the hook returning `ask` + `updatedInput`.

A `--dangerously-skip-permissions` run was **not** done: the environment the research ran in refused it. So `bypassPermissions` facts below come from the docs only.

Paths in scope (ADR 0001): the plugin block of the root `CLAUDE.md`, `.claude/rules/*.md`, `.claude/recall/`, and git-ignored working state.

---

## 1. Verified facts

### 1.1 What a `PreToolUse` hook sees, write path by write path

"Sees path / sees final content" means: does the hook input carry the target file and the bytes that will be on disk after the call?

| # | Write path | Hook fires? | Sees target path | Sees final content | Can rewrite before disk | Class |
| :- | :- | :- | :- | :- | :- | :- |
| 1 | **Write** tool | yes (E1, E2, E3) | yes, `tool_input.file_path`, always absolute (HOOKS "PreToolUse input") | yes, `content` is the whole file | yes, `updatedInput` (E1, E2, E3), except on protected paths in auto mode (row 1a) | **supported** |
| 1a | Write/Edit into **`.claude/…`** (protected path) | yes | yes | yes | Only where a prompt can be answered: in E3 (interactive Manual mode) the redacted content landed after approval. In E1 (`-p` acceptEdits) the call was refused as a "sensitive file" even though the hook returned `allow` + `updatedInput`. In E2 (`-p` auto) it was refused with "a hook changed this call's input after auto mode reviewed it". A deny always works | **constrained** |
| 2 | **Edit** tool | yes (E1, E2) | yes | **no**: only `old_string`, `new_string`, `replace_all` (HOOKS "Edit"). The hook has to rebuild the result from the current file itself | yes: the redacted `new_string` landed (E1 `notes/plain.md`, E2 `CLAUDE.md`) | **supported** (if the hook rebuilds the whole file) |
| 3 | **MultiEdit** | n/a | | | | Legacy: not in the current tool list (TOOLS). PERM still names it under `Edit(...)` rules. Match it anyway, as a cheap safeguard |
| 4 | **NotebookEdit** | yes, it is matchable (TOOLS; HOOKS matcher notes) | `notebook_path` | the cell source only | `updatedInput` applies (HOOKS "updatedInput in auto mode" lists NotebookEdit) | **constrained**: the memory files aren't notebooks, so deny it on those paths |
| 5 | **Bash/PowerShell** with a literal secret (`echo 'S' >> f`, `sed -i 's/x/S/' f`) | yes (E1, E2) | **no structured path**: only the `command` text | only when the secret appears literally in the command text (E1, E2: canary visible) | rewriting shell text is not a reliable guard | **constrained** (pattern deny on the command text, best effort) |
| 6 | **Bash** with indirection (`cp seed f`, `python3 -c "open(f,'w').write(open(src).read())"`, scripts, `base64 -d`, heredoc from a variable) | yes (E1) | no | **no**: the canary never appeared in the hook input (E1 `cp`, `python3` rows) | no | **unsupported** (catch afterwards only) |
| 7 | Bash **`>` / `>>` / `tee`** into a protected path | yes | text only | text only | n/a | Claude Code itself checks redirect and `tee` targets against protected paths and `Edit` rules (PERM "Redirections"). An indirect writer such as python is not checked: E1 wrote `.claude/recall/py.md` through `python3` with only `Bash` allowed. **unsupported** for indirect writers |
| 8 | **Subagent** using Write/Edit | yes, plugin hooks run inside subagents; the input carries `agent_type` (AGENTS "Define hooks for subagents"; HOOKS "Hook locations") | yes | as rows 1 and 2 | yes: the redacted file landed (E2 `notes/sub.md`, `agent_type: general-purpose`) | **supported** (same limits as rows 1, 2 and 5) |
| 9 | **Code Mode** (`REPL`) tool calls | `PreToolUse` fires per inner call, under the tool's usual name (CODE "Permission checks") | as the inner tool | as the inner tool | as the inner tool | **supported** like rows 1 and 2. In Code Mode a hook timeout refuses the call by default (CODE "Tool call refused by a hook"). Not run here |
| 10 | **Skill injected commands** (`` !`cmd` ``) | **no `PreToolUse`**: they fire `PreSkillShellCommand` (v2.1.332+), which can block but **cannot** allow or rewrite (`updatedInput` there means block) (HOOKS "PreSkillShellCommand") | text only | text only | no | **constrained**: the plugin ships its own skills, so it simply doesn't write from injected commands |
| 11 | **`@file` mention** | no hook at all (HOOKS "PreToolUse" warning) | n/a | n/a | n/a | Not a write. It is a **read** route, though: an `@.env` mention puts the secret in context with no Read call, so "never capture from reads of secret-bearing files" can't rely on seeing a Read |
| 12 | **MCP tools** that write files | yes, matcher `mcp__…`; the input has the server's own schema and `mcp_server.source` (HOOKS "PreToolUse input") | only if the schema names a path | depends on the server | `updatedInput` applies | **constrained** (unknown schemas) |
| 13 | **Monitor** command | a `Bash` matcher fires, but `allow`/`updatedInput` have no effect unless the matcher names Monitor (HOOKS "Match Monitor commands") | text only | no | partly | **unsupported** as a guard |
| 14 | **Outside processes** (the person's editor, `git checkout`/`stash pop`/`merge`, another Claude session, a formatter) | **no** | no | no | no | **unsupported** (catch afterwards only) |
| 15 | **`/rewind` code restore** | no tool call, so no `PreToolUse` (CKPT) | no | no | no | **unsupported**. It can only bring back bytes that were once on disk, and Claude Code's file snapshots in `~/.claude` are, like transcripts, outside the plugin's control |
| 16 | **The person amends the edit in the prompt** ("Tab to amend", seen in E3) | **unverified** whether the amended input goes through `PreToolUse` again | | | | treat as the person's own text |
| 17 | **The plugin's own writes** (working state, logs, temp files) | not a tool call | n/a | n/a | n/a | **supported by construction**: the guard is a function inside the plugin's own write routine (ADR 0003) |

Other documented facts behind the table:
- `updatedInput` "replaces the entire input object". "Claude Code evaluates permission rules … against the input your hook returns, not the input Claude sent". With `"allow"` it approves, with `"ask"` it shows the modified input (HOOKS "PreToolUse decision control").
- A hook's `"allow"` does not override deny or ask rules (PERM "Precedence among rules, hooks, and mods"). On a protected path, E1 shows it doesn't override the protected-path check either: settings allow rules "do not pre-approve protected-path writes" (MODES "Protected paths"). In plan mode, `"allow"` has no effect on edits, "and Claude Code still applies any `updatedInput`" (PERM "Hook approvals in plan mode").
- With several hooks, the decision precedence is `deny > defer > ask > allow`. The docs **don't say** what happens when two hooks both return `updatedInput` (searched HOOKS).
- **Protected directories** include `.claude` (except worktrees, plan files and some memory dirs). Their writes are: prompted in `default`/`acceptEdits`, classifier-decided in `auto`, **denied in `dontAsk`**, allowed in `bypassPermissions` (MODES "Protected paths"). The sandbox also write-protects `.claude/skills|agents|commands|hooks` and the settings files, but not `.claude/rules` or arbitrary `.claude/recall` (SANDBOX "Protected paths"). The sandbox is off by default, and a plugin can't turn it on for the person.
- A `Read` deny rule also blocks Edit/Write on that path, but not NotebookEdit. Read/Edit rules don't stop "a subprocess that reads or writes files indirectly, like a Python or Node script" (PERM "Read and Edit").

### 1.2 Is the rewritten edit what the person sees and what lands on disk?

| Situation | What lands on disk | What the person sees | What Claude believes | Evidence |
| :- | :- | :- | :- | :- |
| Interactive Manual (`default`), hook `ask` + `updatedInput`, normal path | the redacted content | the prompt shows the **redacted** diff with the hook's reason labelled `[plugin:<name>]` | the **original** content: its reply quoted the canary back as written | E3 |
| Interactive Manual, protected path `.claude/recall/` | the redacted content | the protected-path prompt shows the **redacted** diff (no hook label), with the option "allow Claude to edit … this project's .claude folder for this session" | the original | E3 |
| `-p` acceptEdits, hook `allow` + `updatedInput`, normal path | the redacted content | no prompt. The `Write(...)` line shows only the path | the original; the tool result says "file state is current in your context" | E1 |
| `-p` acceptEdits, protected path | **nothing** ("requested permissions to edit … sensitive file") | — | the call failed | E1 |
| `-p` auto, normal path (`CLAUDE.md` Edit; subagent Write) | the redacted content | no prompt | the original (both Claude and the subagent reported the canary as written) | E2 |
| `-p` auto, protected path | **nothing**: "a hook changed this call's input after auto mode reviewed it" | — | told to retry with the rewritten input | E2; HOOKS "PreToolUse `updatedInput` in auto mode" |
| `-p` with no mode (starts in Manual since v2.1.302) | documented: an unapproved call is denied unless an allow rule or hook approves it, so a hook's `allow` + `updatedInput` should land on normal paths | — | — | MODES "Tool calls denied in `claude -p`". Not run |
| `dontAsk` | protected-path writes are denied | — | — | MODES. Not run |
| `bypassPermissions` | documented: no prompts; protected-path writes allowed | — | — | MODES. **Not run** (refused in this environment) |

**Consequences:**
1. Where the rewrite applies, the bytes on disk are the rewritten ones. Claude's context and the transcript keep the original, because the `tool_use` input is logged as Claude sent it (E1 transcript).
2. A later Edit whose `old_string` contains the secret will then fail to match. Claude may also repeat the secret in chat. Both are outside the persisted files.
3. Because `permissionDecisionReason` on `"allow"` goes only to the debug log (HOOKS), the guard should tell Claude through `additionalContext` that it redacted something, naming the kind of Secret but never the value.

### 1.3 What can catch a write after the fact

| Mechanism | Catches | Latency | Limits |
| :- | :- | :- | :- |
| **`FileChanged`** + `watchPaths` from `SessionStart` | **any** writer while the session runs: Edit (E1), `echo >>` (E1, `add` event for a listed file that didn't exist yet), `cp` (E1), `sed -i` (E2) | about **0.5 to 0.7 s** after the tool's `PostToolUse` (E1, E2 timestamps) | Only literal files: the matcher builds a list of literal names in cwd, and `watchPaths` takes absolute paths (HOOKS "FileChanged"). New file names in `.claude/rules/` or `.claude/recall/` aren't covered unless listed; whether a directory can be watched is **unverified**. No decision control: it can't block, but the hook may rewrite the file (the docs' own example does), which fires the event again, so the cleanup must be idempotent. Nothing runs while no session is open |
| **`PostToolUse`** (no matcher, then `git status --porcelain` or a re-scan of the memory paths) | after every successful tool call, including Bash | immediate | Doesn't fire for outside processes (HOOKS "PostToolUse"). `tool_response.bashEditDiff` is beta and best effort, skips git-ignored files (the working state is git-ignored), and appears by default only in auto/bypass mode. It didn't appear in E1 (acceptEdits) (HOOKS "Bash"). `updatedToolOutput` changes only what Claude sees, not the disk |
| **`PostToolUseFailure`** | a Bash call that failed after it started (E2: the redirect into a missing dir) | immediate | not for calls refused before they run (HOOKS) |
| **`SessionStart` scan** | everything, including outside processes and anything a previous session left | at the next session start (`startup`, `resume`, `clear`, `compact`) | The secret sat on disk in between. The scan must finish before Claude reads `CLAUDE.md`, which native loading already does at launch, so a secret already in `CLAUDE.md` reaches context in that same session (ADR 0001 "native loading runs before our code") |

### 1.4 Hook failure, timeout and interrupted writes

- **Default is fail-open.** A `PreToolUse` command hook that exits non-zero (other than 2), can't start, prints bad JSON or times out does **not** block. "The call continues through the normal permission flow" (HOOKS "Timeouts", "Other exit codes"). E1: a crash (exit 1) let `fail-open.md` be written. A 10 s sleep against a 5 s timeout let `slow.md` be written after about 5 s.
- **`onFailure: "block"`** (v2.1.295+, on `command`/`http`/`mcp_tool`) turns can't-start, exit not 0/2, HTTP error, timeout and invalid output into a block, the same as exit 2 (HOOKS "Block the action when a hook fails"). E1: a crash gave `failed; blocking because onFailure is "block"`, a timeout gave `timed out; blocking …`, and **neither file was created**. No effect on `Stop`/`SubagentStop`/async hooks. Exit 1 even with an `allow` JSON counts as a failure, so return decisions with exit 0.
- Hooks run **in parallel**, so the guard must be one self-contained handler, not a chain. A deny from any handler wins.
- **A blocked call writes nothing.** The decision comes before the tool runs, and `PostToolUseFailure` doesn't fire for it (HOOKS; E1 log). So a timed-out guard with `onFailure: "block"` can't leave a partial memory file.
- A hook that decides in a background process and exits: a late deny is ignored (HOOKS "Hooks that start a background process").
- **Interrupting** (Esc) cancels `PostToolUse` hooks at once. A `Ctrl+Enter` interrupt leaves them 10 s (HOOKS "PostToolUse after an interrupt"). So an after-the-fact check on `PostToolUse` can be skipped.

---

## 2. Assumptions and unverified points

| # | Point | Status |
| :- | :- | :- |
| U1 | Whether Write/Edit replace a file atomically, so that an interrupted tool can't leave half a file | **not documented, not tested**. A partial file holds only part of content the guard already approved, so it can't contain a secret the guard missed |
| U2 | The plugin's own writes: temp file in the same dir + `rename` gives all-or-nothing | standard POSIX behaviour, not Claude Code specific. The temp file must be guarded before it's written, git-ignored, and removed on failure |
| U3 | `bypassPermissions`: `updatedInput` lands on protected paths | docs say protected writes are allowed. Not run |
| U4 | Two hooks (ours and another plugin's or the person's) both return `updatedInput` | **undocumented**. Our rewrite might be lost, so a redaction must not depend on being the only rewriter |
| U5 | A mod (`tool.check`) can approve a call our hook blocked when the setup has no managed settings or Team/Enterprise login | documented (PERM "Precedence…"). We can't prevent it |
| U6 | `FileChanged` on a directory, and whether `/rewind` fires `FileChanged` | not tested |
| U7 | "Tab to amend" in the permission prompt: is the amended input re-checked by `PreToolUse`? | not tested |
| U8 | The final-round mode: `try-plugin` starts interactive `claude`, whose built-in default is **auto** on v2.1.283+ (MODES "Which mode a session starts in") | if the evaluators run in auto, row 1a applies: **redacting through `updatedInput` on `.claude/` paths fails**, and a deny is the only thing that reliably works there |

---

## 3. Recommended verified boundary

What the README and ADR 0003 can honestly claim:

1. **Guaranteed before the write (fail-closed):** Claude's **Write and Edit** calls, in the main conversation, in subagents and in Code Mode, to the plugin's memory paths. The guard is one `PreToolUse` command hook with `onFailure: "block"`. It rebuilds the final file for Edit and scans that file. A crash or timeout blocks the write. NotebookEdit and legacy MultiEdit on those paths are denied.
2. **Prefer deny-and-retry over a silent rewrite.** `updatedInput` redaction is verified to land on non-protected paths (root `CLAUDE.md`) in Manual, acceptEdits and auto, and in the interactive prompt the person sees the redacted diff. On `.claude/rules/` and `.claude/recall/` it **fails in `-p` and auto**, and the docs don't say how two rewriting hooks combine. A **deny** with a reason ("contains a Secret of kind X; resubmit with `[REDACTED:secret]`") works in every mode, keeps what Claude believes in step with the disk, and needs no knowledge of the other hooks. Use the rewrite only as a convenience on `CLAUDE.md`, and always add an `additionalContext` notice.
3. **Plugin-owned writes** (working state, logs, temp files): guarded inside the plugin's write routine, written atomically, and never containing raw transcript text.
4. **Best effort, not guaranteed:** Bash/PowerShell commands naming a memory path, or carrying a known value or pattern in their text, are denied. Commands writing through indirection (`cp`, scripts, interpreters, encodings) are not seen.
5. **After the fact (defence in depth):** a `FileChanged` watch on the known memory files (about 0.6 s after the write, while a session runs), a `PostToolUse` re-scan of the memory paths after Bash, and a `SessionStart` sweep over everything the plugin keeps. Each cleans a secret that landed, but it was on disk until then.
6. **Out of scope, stated plainly:** outside processes, `/rewind`, the person's own amendments, other plugins or mods overriding the guard, and Claude Code's own transcripts and file snapshots in `~/.claude`.
