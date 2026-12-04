# Memories live in the project, in three places chosen by Scope

Every **Memory** is kept inside the target project, in exactly one place chosen by its **Scope**:
- an always-relevant Memory goes in a plugin-managed block of the root `CLAUDE.md`;
- a folder-scoped Memory goes in a path-scoped `.claude/rules/` file;
- a task- or moment-scoped Memory goes in a project-local `.claude/recall/` store that Claude Code never auto-loads and that hooks surface only at the right moment.

We chose this because project files are the only instructions Claude Code loads by itself. They survive the `try-plugin` way of running, they stay readable and reviewable, and path-scoped rules give folder Scope with no hook at all. Decided in [Where memories live](https://github.com/bilgindemir/agent-recall/issues/4).

## Considered options

- **A single plugin-managed store, surfaced only by hooks.** One place is simpler to keep consistent, and Scope is evaluated entirely by our code. Rejected because every Memory would then depend on hooks running: a hook that fails, times out or is untrusted is skipped silently, and the job fails with no trace. It would also throw away the built-in path-scoped loading, and the person would no longer see the project's instructions in the files they already know.
- **The plugin data folder (`${CLAUDE_PLUGIN_DATA}`).** Rejected for anything essential. It isn't loaded as context, its path differs between `--plugin-dir` and a marketplace install, uninstalling deletes it, and it would be lost if evaluation sessions don't share a machine.

## Consequences

- **Single source of truth.** A Memory's rationale (the "why") is visible text. Its provenance (who, when), Scope, End condition and evidence sit beside it in that same entry. When a Memory changes Scope it **moves**, it isn't copied. When it's retired, it's removed.
- **Native loading runs before our code does.** A Rule in `CLAUDE.md` or `.claude/rules/` reaches Claude without asking the plugin. So an **Expired** or **Stale** Rule must be taken out of, or flagged in, the natively loaded files **before** it can influence a session, not merely ignored by our hooks. This is owned by [Expiry, staleness and keeping files clean](https://github.com/bilgindemir/agent-recall/issues/7) and [How a memory comes back](https://github.com/bilgindemir/agent-recall/issues/6).
- **Metadata in HTML comments is not guaranteed to be invisible.** The docs only say that *block-level* HTML comments in *`CLAUDE.md` files* are stripped before injection. They don't say this for `.claude/rules/` files or imports, and comments are visible whenever a file is read with a tool. A quick headless check on 2026-12-04 was inconclusive. So metadata must be short, harmless if Claude sees it, and **secret-free like everything else**. The build verifies the stripping before relying on it to save context.
- **Working state** (break counts, pending proposals, evidence pointers) lives in a git-ignored project file. It never holds Memory content. It may be missing or invalid in any session, because we can't assume the organizers keep git-ignored files between evaluation sessions. The plugin then carries on safely without it and rebuilds what it can.
- **Security covers every byte the plugin persists:** visible content, metadata, working state, pending proposals and any diagnostic output. Owned by [Keeping secrets out of every memory](https://github.com/bilgindemir/agent-recall/issues/10).
- The plugin never commits, and it never changes instructions the person wrote themselves.
