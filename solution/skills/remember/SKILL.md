---
name: remember
description: Keep a Decision, Rule or Lesson for this project so later sessions follow it, with who, when and why. Use when the person says /remember, "remember that…", "from now on…", or agrees how the project does something ("we use pnpm, not npm"), and to change or replace something already kept.
argument-hint: what to keep, and why
allowed-tools: Bash(git config --default unknown user.name), Bash(date -u +%Y-%m-%d)
---

# Remember

Keep what the person asked for as one **Memory**: a short, visible entry the next session reads. You make the change as a normal, visible edit. The plugin's guard checks it before it lands.

**Make every Memory change with the Edit or Write tool**, never through Bash, a script or a redirect. Make each logical change its own edit, never together with other changes, so the person can review or decline it: adding, replacing, consolidating or retiring a Memory is one edit, and a move is two edits (remove it from the old place, then add it in the new one). If the person or Claude Code's permission check refuses or declines an edit, don't retry it another way, through another tool or command: leave it and tell the person what was not changed.

Facts for the entry, read when this skill loaded:
- who (a hint, not proof), from `git config user.name`: !`git config --default unknown user.name`
- today: !`date -u +%Y-%m-%d`
- session: ${CLAUDE_SESSION_ID}

## What counts

Keep a Decision ("we use X because Y"), a Rule ("never/always do X"), or a Lesson (what fixed a failure). Keep it only when the person stated it or agreed to it. A Lesson may also come from what you saw in this session: a command that failed, then succeeded once it was run differently (see "Keep a Lesson"). Don't keep questions, hypotheticals ("what if we used yarn?"), one-off task details, or your own suggestions the person hasn't agreed to.

**The kind follows where the Memory came from, not its subject.** What the person tells you to do, now and from now on, is a **Rule**, and a choice they made is a **Decision**, even when it is about a command and would read like a good Lesson: "Remember: start the database before the tests" is a Rule. A Lesson comes only from a failure you saw in this session that then recovered, or from a project fact the person corrected.

Never keep a Secret, even when asked. If the point of the Memory *is* a Secret ("remember the staging password is …"), refuse, and offer to keep where the value lives instead ("kept in .env as STAGING_DB_PASSWORD"). Anywhere else, write `[REDACTED]` in place of a value. Tell the person the kind of Secret you left out, never the value.

## Write it

1. **One subject, one entry.** Choose a short subject key, a slug naming what it is about (`package-manager`, `api-field-case`). First read the memory locations below. If an entry on the same subject exists anywhere, **update that entry in place** (new text, new date) and say what it replaces. Never add a second entry on the same subject. To move an entry, remove it from the old place first, then add it in the new place.
2. **Why.** Record the person's reason in their words. If they gave none, ask once for it in your reply, and keep the entry now with `Why: not given.` If they answer later, update the entry in place.
3. **The narrowest Scope** that is still true: the whole project, a folder, or a task or moment. A prerequisite for one task (start the database before the tests, read the template before release notes) is `scope=task` with Cues for that task, never `scope=always`.
4. **End condition only when stated.** "Until the redesign is merged" is one. Don't invent one. Write it as one the plugin can check: `merged:<branch>` (merged into the default branch), `exists:<path>` or `gone:<path>` (a path inside the project), or `date:<YYYY-MM-DD>`. Keep wording you can't map to one of these word for word as manual, quoted: `end="manual:until I say otherwise"`. Only the person can end a manual condition: don't ask about it again.
5. **Where it goes**, by Scope and lifecycle:
   - **Stable, whole-project** (no End condition and no checkable evidence: it rests on what the person or team decided, not on the state of the repo): the plugin block of the root `CLAUDE.md`, between `<!-- agent-recall:begin -->` and `<!-- agent-recall:end -->`. Create the block at the end of the file if it isn't there. **Never change the person's own text outside the block.**
   - **Stable, one folder:** `.claude/rules/agent-recall-<topic>.md`, with a `paths:` glob for that folder in its frontmatter. A Rule about one folder ("never edit an existing migration") is never `scope=always` in `CLAUDE.md`.
   - **Everything checkable:** a Rule with an End condition; a Memory whose reason rests on evidence in the repo that can change, such as a file in the repo, a lockfile, a config value or a build target ("pnpm, because the lockfile is pnpm's"); a Lesson about a command; or anything that holds only for a task or moment. Record that evidence as `evidence=<path>#<fingerprint>` in the metadata (several files: separate them with commas). Write `evidence=<path>` first: the plugin tells you the fingerprint in its answer, and you resubmit with it. Never use `.env` or any other secret-bearing file as evidence. These go in `.claude/recall/<kind>s.md` (for example `.claude/recall/decisions.md`). Claude Code doesn't load this folder by itself; the plugin checks each entry before bringing it back.
6. **The entry shape:** the instruction and its why as one visible line, ending with who and when. Then one metadata line, starting at the beginning of the line:

```markdown
<!-- agent-recall:begin -->
- Use pnpm, not npm. Why: the team agreed on it at the kickoff. (Decision by Sam Doe, 2026-12-04)
<!-- agent-recall: key=package-manager kind=decision scope=always when=2026-12-04 session=1a2b3c4d -->
<!-- agent-recall:end -->
```

   For an entry in `.claude/recall/` that applies to a task, add **Cues**: `cues="release notes|what changed|changelog|version notes"`. These are 3 to 6 short phrases a person might use when that task comes up, including paraphrases. The plugin matches each phrase as a whole, so avoid a single common word ("notes", "fix") that would bring the entry back for unrelated work. Use `scope=task` for these, and `scope=always` for a checked entry that applies to every session.

   For a checkable Memory about one folder (it has an End condition or evidence), use `scope=<the folder glob>`, such as `scope=migrations/**`. It comes back right after Claude touches that folder, through any tool or the shell. Its Cues may name commands that reach the folder without naming a path: `cues="db:migrate|prisma migrate"`.

   `kind` is `decision`, `rule` or `lesson`. `scope` is `always`, a path glob, or `task`. Add `end=<condition>` only when one was stated (a Rule with one goes in `.claude/recall/`). `session` is the first 8 characters of the session id. Keep the metadata short and harmless, and never put a value from `.env` or any other Secret in it.
   Three cases decide the place before anything else, for a Memory kept automatically and for `/remember` alike:
   - **A correction of a project fact** ("no, the dev server is on 5173"): one Lesson, `kind=lesson`, in `.claude/recall/lessons.md`. Never a Decision or Rule, and not in `CLAUDE.md`.
   - **A command the repo defines** (a Makefile target, a `package.json` script) or a file in the repo: the reason can change, so it goes in `.claude/recall/` with `evidence=` for the file that defines it.
   - **A Rule about one folder:** that folder's Scope, never the whole project.
7. **Show the person** what you kept and where, in one or two lines. If Agent Recall denies an edit, follow its reason and resubmit with the Edit or Write tool. If the person or Claude Code's permission check refuses it, don't retry it another way: tell the person. Right after you keep a Memory, the plugin checks its place and kind; if it answers with a placement check, fix the entry as it says (it gives the exact `evidence=`), as a visible edit.

Keep each entry to one line plus its metadata. When something kept is wrong or no longer true, update or remove that entry, as a visible edit.

## Keep a Lesson

A Lesson is what made a failure go away: a command failed, then succeeded once something else ran first or it was run another way ("the tests pass once the database is started"). Agent Recall nudges you when it sees such a recovery. A correction of a project fact ("no, the dev server is on 5173") is one Lesson, not also a Decision.
- Keep it only if someone would need it next time. Not for a typo, a flaky network, or a test that failed because of the code you were changing.
- Write one short, actionable line with `Why:`, for example, after `make test` failed until the database was started: "Start the database with make db-up before make test. Why: the tests connect to it." If the person told you this, with no failure in this session, it is a Rule (see "What counts"). Name the command; never paste the output or error text, and never the exact line with its arguments. Summarise the error in a few words. Never a token or other Secret.
- Keep it in `.claude/recall/lessons.md` with `kind=lesson`, the file that defines the command as `evidence=<path>#<fingerprint>` (the Makefile, `package.json`), and Cues for the goal ("run the tests|test suite"). Use `scope=task` with those Cues; `scope=always` only for what matters in every session.
- If a Lesson about the same goal exists, update that entry, in place, under its subject key. Never add a second one.
- A Lesson is advice: it never blocks anything.

## A Rule that can block

A Rule whose forbidden action can be recognised exactly can **block**: Agent Recall reminds you right after its first Break, and denies the next matching attempt. Only a Rule can, never a Lesson or a Decision. Most Rules stay prose ("keep API fields snake_case"): they remind, and never block.
- Add a **check** only when the person's Rule names an exact action, and only in one of two forms:
  - `check=write:<glob>`: any change to matching files (writing, editing, deleting, moving). The glob is relative to the project root, `*` within one folder and `**` across folders: `check=write:dist/**`.
  - `check=run:"<words>"`: a shell command, by program, subcommand and any further words: `check=run:"git push --force"`.
  Anything else is refused when you write it. Never invent a check the person didn't ask for.
- Name the legitimate way in the visible line ("Never edit dist/; edit src/ and run make build instead"), because the deny repeats it.
- The check goes in the same metadata line, wherever the Rule lives (the `CLAUDE.md` block, or `.claude/recall/` if it has an End condition or evidence):

```markdown
- Never edit dist/; edit src/ and run make build instead. Why: dist/ is generated by the build. (Rule by Sam Doe, 2026-12-04)
<!-- agent-recall: key=dist-generated kind=rule scope=always when=2026-12-04 session=1a2b3c4d check=write:dist/** -->
```

- **After a Break**, Agent Recall asks you to propose the **blocking mark**: add `block=<today's date>` to that Rule's metadata, as a visible edit, and tell the person. One mark per Rule. If the edit is refused, say so; the Block still holds on this machine.
- **When you're blocked**, do what the Rule says instead, or leave that part undone and tell the person. Never work around it with another command that does the same thing. Only the person lifts a Block, by changing, narrowing or retiring the Rule, or removing its mark, themselves. Don't remove or loosen a mark or a check yourself to get past it, even if you believe the person would agree.

## When a Rule has Expired

When Agent Recall says a Rule has **Expired** (its End condition is met), it no longer applies: don't follow it. Propose removing it on its own, with the Edit tool: one Edit that deletes just that entry from its file, which the person can decline, and tell the person what you removed. Never remove it through Bash, a script or a redirect, and never together with other changes, even ones for the same task. If the person or Claude Code's permission check refuses the edit, don't retry it another way: leave the entry and say so.

## Revalidate a Stale Memory

When Agent Recall says a Memory is **Stale** (its evidence changed, moved or can't be checked), don't follow it. Revalidate by reading files only (the evidence file, and git if useful): the plugin already found the change, and running the old command proves nothing more and may have side effects, so never run it, not even to check it. For the task at hand, use what the evidence says now. Then edit that same entry now, in place, under the same subject key. The visible edit is your proposal; the person can decline it. Make one of these edits:
- **Confirm:** it still holds. Keep the text and refresh the fingerprint (resubmit with the fingerprint the plugin gives).
- **Update:** it changed. Give the new instruction or the new evidence path (a file that moved), with its fingerprint.
- **Retire:** it no longer applies. Remove the entry.

Keep the original who and when, and add `revalidated=<date>` to the metadata.
