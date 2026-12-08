# Claude Code plugin that gives Claude a project memory

**Agent Recall** keeps what a project agreed and learned while you work, brings it back only where it belongs, notices when it stops being true, and blocks a rule that keeps being broken. It is built never to keep a secret: a memory edit holding one is denied before it lands. The exact boundary, including what is only cleaned up afterwards, is under [Secrets](#secrets-what-is-protected-and-what-isnt).

Everything it keeps is plain Markdown in your project, in files you can read, review in a diff and commit. Claude makes every change as a visible edit. The plugin's hooks check and recall; they never call a model or the network.

## What it does: the six jobs

| Job | How Agent Recall does it |
|---|---|
| Remember what was agreed, and why | `/remember`, or Claude keeping something you said in passing, writes one entry with who said it, when, and why. The next session gets it back. |
| Know when a rule stops applying | A Memory can carry an **End condition** (`merged:<branch>`, `exists:<path>`, `gone:<path>`, `date:<YYYY-MM-DD>`, `manual:`). Once it's met, the Memory is **Expired**: no longer recalled, and its removal is proposed. A Memory that rests on a file keeps that file's fingerprint. When the file changes, the Memory is **Stale**: not trusted, and its own old command isn't run, until it is revalidated. |
| Apply a rule only where it belongs | A **Scope** (a folder, a task, or always) decides where a Memory comes up. Folder Rules load when Claude works in that folder; task Memories come with the prompts and tools they're about. Everything else stays out of context. |
| Learn from what went wrong | When a command fails and then a fix works, Claude is asked to keep a **Lesson** (how the project really works), tied to the file it rests on. Raw output is never kept. |
| Keep the instructions clean | One entry per subject: a second entry on the same subject is refused, and the old one is updated in place. The plugin's `CLAUDE.md` block and rules files have line budgets (30 and 40 lines). An Expired entry is left out of recall at once; its removal is proposed as an edit you can accept or decline (see the permission limitations below). |
| Stop a rule being broken again | A Rule with a **check** (`check=write:dist/**` or `check=run:"npm publish"`) gets one reminder when it's broken. The next matching attempt is **blocked** before it runs. Only you can weaken a Block. |

## Requirements

- **Claude Code**, signed in. Real sessions verified on **2.1.336** and **2.1.337** (Linux).
- **Node.js on your `PATH`.** Every hook runs `node`. Claude Code's native installer doesn't bring Node with it.
- **git.** End conditions and evidence are checked against the repository.
- macOS or Linux.

**Runtime compatibility: what is verified, and what isn't.**

| | Status |
|---|---|
| Node.js **v26.14.0** (the development machine, through nvm), with Claude Code 2.1.336 and 2.1.337 on Linux | **Verified:** the deterministic suite (383 tests) and real headless sessions |
| Node.js **v20.20.2, v22.23.5, v24.23.0** (Linux, 2026-12-08, `main` 95d92db) | **Deterministic suite verified:** `npm test` passes 383/383 on each, with the hooks run as registered under that Node. Before #47, `npm test` ran `node --test tests/`, which on 22 and 24 stopped before any test ("Cannot find module …/tests"), a problem in the dev script, not the plugin. It now runs `node --test tests/*.test.js`: the same 34 files and the same 383 tests, none skipped. **No real Claude Code session** has been run on these versions yet (#29). The plugin uses only Node's built-in modules and no npm packages. |
| macOS | **Not run yet** |
| **The organiser's scoring machine** | **Unconfirmed.** The organiser is checking the Node.js version with the challenge owner. Until then the minimum supported version is not stated. |

**Without Node** (verified on the development machine for the registered command): each hook exits with "node: not found".
- **Memory writes are blocked:** the secret guard fails closed (`onFailure: "block"`).
- **Everything else is skipped:** recall, capture, the checks and enforcement fail open, so the session goes on, but without memory.
- Not verified per hook: what the person sees for each hook without Node hasn't been recorded yet (#29). #27 (H2) saw noisy hook errors.

## Install

From this repository's marketplace, in Claude Code:

```
/plugin marketplace add bilgindemir/agent-recall
/plugin install agent-recall@agent-recall
```

Or try it without installing, with only this plugin and none of your own setup (from a clone of this repo):

```bash
./try-plugin ~/some-project                       # Claude in that project, with only Agent Recall
./try-plugin ~/some-project --permission-mode auto
```

Or load it directly: `claude --plugin-dir /full/path/to/agent-recall/solution`.

## Use it

- **Keep something:** `/remember we use pnpm, because of its workspace support`. Or just say it ("from now on…", "never edit an existing migration"). Claude is nudged to keep it, and you see the edit.
- **Give it an end:** "leave `src/checkout/` alone until the redesign branch is merged". It's kept with `end=merged:redesign`.
- **Make a Rule blockable:** when you ask for a Rule that a file path or a command can check, Claude adds `check=write:<glob>` or `check=run:"<words>"`. After one reminded Break, the next attempt is blocked. You can make the Block survive a fresh machine by adding `block=<date>` to the Rule's metadata yourself.
- **Change your mind:** "we moved to bun" updates the pnpm entry in place.
- **Lift a Block:** edit or remove the Rule yourself, in your editor or with `!`. Claude can't do it for you (see the limits below).

## What it writes, and where

All in your project. Nothing is kept in your home folder or the plugin's data folder.

| Where | What | Commit it? |
|---|---|---|
| The root `CLAUDE.md`, between `<!-- agent-recall:begin -->` and `<!-- agent-recall:end -->` | Stable, project-wide Memories (team Decisions, always-on Rules). Your own text outside the block is never changed. | Yes |
| `.claude/rules/agent-recall*.md` | Folder-scoped Rules (with `paths:`), loaded by Claude Code when Claude works there | Yes |
| `.claude/recall/*.md` | Memories that rest on evidence (a file fingerprint) or carry an End condition, Lessons, and task-scoped Memories. Checked by the plugin before they're recalled. | Yes |
| `.claude/recall/state.local.json` (git-ignored through `.claude/recall/.gitignore`) | Working state for this machine: hex ids of sessions, Breaks, escalations and notices given. No Memory text, no paths, no command arguments. | No. Deleting it is safe. |

Each entry is a visible line plus one metadata comment, for example:

```
- Use pnpm, not npm. Why: workspace support. (Decision by Ada, 2026-12-05)
<!-- agent-recall: key=package-manager kind=decision scope=always when=2026-12-05 session=1a2b3c4d -->
```

## Network and model calls

**None.** The hooks are plain Node.js scripts using only built-in modules. They make no network requests, call no model, and send nothing anywhere. Claude itself does the writing, in your session, under your permission mode.

## Secrets: what is protected, and what isn't

A secret in anything the plugin keeps is the one failure that matters most, so this is stated precisely.
- **Prevented:** Claude's Write or Edit to a memory file (the `CLAUDE.md` block, the plugin's rules files, `.claude/recall/`) holding a secret is **denied before it lands**. Claude is told the kind of secret, never the value, and resubmits without it. This guard **fails closed**: a crash, a timeout or a missing Node blocks the write.
- **Denied, best effort:** a shell command that visibly writes to a memory path (redirects, `tee`, `sed -i`, `cp`/`mv` targets and similar, also inside `sh -c`). This check fails open, so a bug can never stop every shell command.
- **Cleaned afterwards, not prevented:** a secret that reaches a memory file another way (a script, an outside process) is replaced with `[REDACTED]` by the file watch while a session runs, or at the next session start. Until then it was on disk. If it was in the `CLAUDE.md` block, it may already have reached that session's context.
- **What counts as a secret:** values in the project's root `.env*` files, secret-named environment variables, and a fixed set of phrasings ("password is X", quoted values after a secret word, known token formats). Some phrasings are not recognised (for example "If prompted for a password, enter X"). Values kept elsewhere (`config/secrets.yml`, a subfolder's `.env`) are recognised only by those patterns.
- **Never touched:** your own text outside the plugin block (a secret there is reported, never edited), other `CLAUDE.md` files, and Claude Code's own transcripts.

Details: [docs/acceptance/build-verification.md](docs/acceptance/build-verification.md), "Secret protection boundary".

## Blocks: what is enforced, and the limits

- **Only an active Rule with a check blocks.** Prose-only Rules, Lessons and Decisions only remind. A Stale or Expired Rule, or one in an unresolved subject conflict, never blocks.
- **What is recognised:** Claude's Write, Edit, MultiEdit and NotebookEdit on a matching path, and shell commands whose text visibly writes, moves or deletes one (redirects, `tee`, `sed -i`, `cp`/`mv`/`rm`/`touch`, `git rm`, also inside `sh -c`, `eval`, `$(...)` and after a `cd`). Run checks match by program, subcommand and every further word.
- **Indirect writes are not recognised**, and are never counted or blocked: a script, a build tool or an interpreter (`make build`, `npm run gen`, `node script.js`, `python -c`), a path in a variable or a generated name, aliases, outside processes, and your own edits. A build that writes `dist/` still runs.
- **Enforcement fails open.** An error, a timeout or a missing Node lets the action through. It only ever denies or stays silent, and never approves anything.
- **Only you can weaken a Block.** Claude's edits that remove a blocking Rule or its mark, or change its check, kind or Scope, are denied in every permission mode. Nothing Claude says counts as your approval. No permission mode is yet verified to show such an edit to you for approval (#27), so that path stays disabled.

**The remaining bypass, stated honestly: lifecycle manipulation.**
- **How it works:** Claude could lift a Block without touching the Rule, by making the Rule genuinely Stale or Expired. It could edit the file the Rule rests on, create the path an `exists:` condition waits for, delete a `gone:` path, or merge the `merged:` branch locally. A Stale or Expired Rule never blocks, by design, and the plugin can't tell such a change from a legitimate one.
- **What still holds:** edits that weaken the Rule itself stay denied while the last commit still says the Rule holds. That is friction, not authorisation, because Claude can commit.
- **What you see:** when a Rule that was blocking becomes Stale or Expired, you get one message naming the Rule and the condition that changed, and saying its Block is no longer active. The message doesn't guess why or by whom.

## Known Claude Code permission limitations

Measured on Claude Code 2.1.337, in headless sessions and in the interactive checks of #27:
- **Claude Code may refuse edits under `.claude/`.** In some permission modes it refused Claude's edits to `.claude/recall/` as a "sensitive file". This affects keeping, updating and retiring Memories stored there, and adding a blocking mark. In auto mode, the classifier has also refused retiring a Memory as a "destructive" action. In those cases the Memory stays as it was, and Stale or Expired entries stay excluded from recall.
- **Headless Claude Code refused `cd <dir> && <write>` commands** before any hook runs. In interactive default, acceptEdits and auto (H9), such commands ran. A refusal like this isn't an Agent Recall Block, and isn't counted as one.
- **These refusals are Claude Code's, not the plugin's.** Agent Recall's own denials always start with "Agent Recall:".
- **Interactive (#27, 2.1.337):** Claude Code's folder-trust prompt came before any visible Agent Recall notice. Whether a hook ran before trust is not established.
- **Store edits need approval:** in default and acceptEdits, Claude Code asked the person to approve edits to `.claude/recall/`; auto allowed them.
- **Not tested:** automatic compaction, and bypassPermissions.
- Results and the checklist: [docs/acceptance/build-verification.md](docs/acceptance/build-verification.md), [docs/acceptance/human-verification.md](docs/acceptance/human-verification.md).

## How it was verified

- **Deterministic tests:** `npm test` runs the hooks as registered, with recorded hook events against a temporary git project, ending every test with a search for planted fake secrets.
- **Real sessions:** `npm run seam2 -- <scenario>` runs scripted headless Claude sessions with only this plugin loaded.
  - **While building**, each job's scenarios were accepted with **Haiku**, after two passing attempts in a row.
  - **The final full regression** (#28 run 4, 2026-12-08) ran with **Opus 5.5** on Claude Code 2.1.337: 218 headless sessions, 22 scenarios.
    - **19 scenarios passed twice in a row live**, with no scenario-specific recovery.
    - **`lessons` (#43) passed twice in a row live after an authorised test-only correction.** It first failed 1/2, because its prompt let Claude avoid the failure.
    - **So 20 of 22 scenarios ultimately passed twice in a row live.**
    - **The other two were accepted under documented exceptions. These are not passes:**
      - `native-rules` (#42) is a diagnostic: raw result FAIL 0/2. Six of seven routes loaded the folder rule natively; `sed -i` loaded nothing (a known uncovered route, covered by the plugin's fallback, `folder-scope` 2/2).
      - `long-run` (#44, #45, #46) passed 1 of 2 live (21 of 22 steps). The one failing check was too narrow. Its correction passed 2/2 on a replay of the recorded transcripts, not in a new live run.
      - Within the long run (#45), removing an Expired Memory was refused by Claude Code's auto-mode classifier in every attempt. The acceptance bar was clarified to: the Expired Memory is excluded from recall, and its removal is proposed for your approval.
  - Zero planted secrets were found in any run.
- **Not yet done:** three attempts per job on a real project other than the test fixture (#29).
- **Results and open gaps:** [docs/acceptance/build-verification.md](docs/acceptance/build-verification.md). The competition-style plan is [docs/acceptance/execution-matrix-29.md](docs/acceptance/execution-matrix-29.md).
- **Design decisions:** [docs/adr/](docs/adr/).

## Repository

```
solution/          the plugin: hooks, scripts, the /remember skill
.claude-plugin/    the marketplace entry (points at solution/)
tests/             deterministic tests; tests/seam2/ holds the real-session scenarios
docs/              ADRs, acceptance scenarios, verification results
try-plugin         runs Claude in another project with only this plugin
check              checks the repo before hand-in
.worklog/          the work log, one entry per reply (hidden folder)
```
