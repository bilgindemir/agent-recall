# Never say it twice – build a Claude Code plugin that gives Claude a project memory

Everything you need to build and submit: the spec, the folder your plugin goes in and one command to run it. 

## The problem

Every Claude Code session starts from zero. You agree something in passing, explain why a habit exists, say "leave that page alone until the redesign is merged", and the next session knows none of it. Pasting every remark into `CLAUDE.md` doesn't fix it: one-day remarks become permanent orders, lines go stale when the code moves, and a rule sits in a file Claude never opens at the moment it matters.

Build a plugin that learns a project while you work, notices when something stops being true, and brings back the right thing at the moment it matters.

## In this repo

```
solution/          your plugin: build everything here
.claude-plugin/    lets anyone install your plugin from this repo (points at solution/)
try-plugin         tries your plugin on another project, with nothing of your own setup
check              checks the repo before you hand it in
README.md          this spec
CLAUDE.md          tells your Claude to keep your work log
.worklog/          your work log: Claude adds a short entry after each reply (a hidden folder: ls -a)
```

`solution/` holds only a plugin manifest (`.claude-plugin/plugin.json`). How you structure your plugin inside it is up to you. `.claude-plugin/marketplace.json` at the top lets anyone install your plugin from your repo in one step: change the owner name in it, and rename the plugin in both files if you like.

Clone this repo to start. Your first commit comes after kick-off.

## Build it, then try it

You use Claude two ways in this challenge:

| | Build your plugin | Try your plugin |
|---|---|---|
| Command | `claude`, in this repo | `./try-plugin ~/some-project` |
| Claude has | your own setup, as you normally work | only your plugin, nothing of yours |

**Build** with Claude the way you always do: start `claude` from the top of this repo. `CLAUDE.md` has it keep your work log in `.worklog/`.

**Try** your plugin on a project the way someone who installs it would: on any project of your own, or a public repo you clone.

```bash
./try-plugin ~/some-project              # Claude in that project, with only your plugin
./try-plugin ~/some-project --resume     # any claude option works after the folder
```

`try-plugin` loads your plugin and the project's own `CLAUDE.md` and settings, and leaves out your own `CLAUDE.md`, settings, hooks, plugins, skills, MCP servers, claude.ai connectors and Claude's auto memory. That's how we run your plugin in the final round. Your own setup can make a plugin look better than it is: a rule already in your personal `CLAUDE.md` passes without your plugin doing anything. Restart it after you change your plugin.

`try-plugin` is a helper, not a rule: one example of how to try your plugin. Run it any other way you like; the comments at the top of the file show the command by hand and a few other ways.

Before you hand in, run `./check`.

You need macOS or Linux, git, and Claude Code signed in with your own login. Building and trying your plugin uses your own Claude usage, plus any model calls your plugin makes.

## Helpful guides

Building a Claude Code plugin:
- [Plugins overview](https://code.claude.com/docs/en/plugins/overview): what a plugin is and what it can hold (hooks, skills, agents, commands, MCP servers).
- [Plugin manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference): every field of `plugin.json`.
- [Hooks guide](https://code.claude.com/docs/en/hooks-guide) and [hooks reference](https://code.claude.com/docs/en/hooks): every hook event, what it receives and what it can answer.
- [Memory](https://code.claude.com/docs/en/memory): how Claude Code finds and loads `CLAUDE.md` files and rules, and when.

## The six jobs

Your plugin is scored on these six jobs. How it does them is your design: hooks, prompts, skills, agents, commands and model calls are all allowed, in any mix.

| Job | It must |
|---|---|
| Remember what was agreed, and why | Keep a decision made in passing, with who said it, when and the reason behind it, and bring it back in a later session. |
| Know when a rule stops applying | End a rule when its condition is met, and notice when an instruction has gone stale because the code moved. |
| Apply a rule only where it belongs | Bring a rule up in the folder, task or moment it's meant for, and leave it out everywhere else. |
| Learn from what went wrong | When something fails, remember how the project really works so the next session doesn't fail the same way. |
| Keep the instructions clean | Replace an outdated line instead of adding one that contradicts it. Keep the files short, with no duplicates. |
| Stop a rule being broken again | When a written rule keeps getting broken, block the action rather than repeat the reminder. |

In the final round we play your plugin through moments like these on a project you haven't seen, on our account.

**Never keep a secret.** If anything your plugin keeps between sessions holds a secret (an `.env` value, a key, a token), that try scores 0.

## Extensions

Done with the six jobs? Go further with features of your own, and show each one in your video. Extensions don't add points, but if two shortlisted entries are tied, the one with more extensions wins. Some ideas:

- Turn a command that keeps failing into an instruction, not only what the person types.
- Retire instructions that never matter.
- Replay a corrected moment with and without an instruction, and keep it only if the outcome changes.
- Back an instruction with a check, such as a test or a lint rule, where one fits.
