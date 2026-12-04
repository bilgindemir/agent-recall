**Their words:**

(none: no new message from them since the last entry. This entry covers the background research finishing.)

**What I did:**

- The helper agent I started for "Which writes can bypass the secret guard?" (#11) reported back. It said it pushed docs/research/guard-bypass.md to the throwaway branch research/guard-bypass (164b051), commented on #11, opened no PR, and deleted its scratch project and worktree. I checked that the branch commit exists on origin. I didn't re-run its experiments.
- Its findings, as reported:
  - Write and Edit can be guarded before they land with PreToolUse plus `onFailure: "block"`. Rewriting the edit is unreliable on `.claude/rules` and `.claude/recall` in some headless modes, and it leaves the original in Claude's context. So deny-and-resubmit is the safer main path.
  - Bash's indirect writers, outside processes and `@file` mentions can't be intercepted.
  - FileChanged on literal paths and the session-start sweep catch writes afterwards.
  - Several modes and cases are verified from the docs only.
- I posted the resolution on #11 and closed it, set it to Done in the project, and added its line to the map's "Decisions so far".

**Files changed:** this entry only. Earlier entries from this session are still uncommitted.

**Where it stands:** #11 is done. One choice it raises is open and waiting for them: should the guard deny-and-resubmit as its main mechanism, with rewrites only on root CLAUDE.md? ADR 0003 currently allows either.
