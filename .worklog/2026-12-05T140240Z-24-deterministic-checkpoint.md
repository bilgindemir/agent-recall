**Their words:**

(The person's message is copied in the previous entry, 23-real-db-fixture-p1-verified: it also asked for #24 after the bounded #23 verification, test first, following ADR 0004/0005/0006, with a deterministic checkpoint within 30 minutes, no #24 real sessions or #25 without approval, and shared changes coordinated with Terminal 2.)

**What I did:**

- I told Terminal 2 which shared files I'd touch. Terminal 2 told me #22 is ready for real sessions at 827015d, filed #32, and offered `subjectConflicts()` (not on main yet).
- Test first: tests/enforce.test.js (17 tests, 13 red at first). It covers:
  - reminder then Block for Write, Edit and shell writes;
  - the deny text (Rule, reason, alternative, no arguments);
  - command-pattern Rules;
  - N1 neighbours;
  - N5 duplicates and denied attempts;
  - N8 prose-only, Lessons, Decisions; invalid checks;
  - N3 Expired, and an unevaluable End still blocks;
  - N7 Stale; conflicts;
  - P3 the mark alone, from CLAUDE.md and from the store;
  - P2/N4 escalation across sessions and safe degradation;
  - P6 narrowing or retiring lifts it;
  - folder Scope;
  - its own fail-open registration, and the guard still fails closed;
  - broken state; distinct from the ADR 0005 hold.
- I built lib/rules.js (checkEnforce, onBreak) and added shellEffects to the shared lib/shell.js parser. It's additive: writesToMemory and checkShell are unchanged, and guard.js is untouched. I added an `enforce` mode in agent-recall.js, a Break part in postToolParts and its own PreToolUse registration in hooks.json (fail open).
- The guard, defence-in-depth and phrasings suites assumed one hook per Write/Edit, so I filtered the enforcement registration out of their runHook at import. Their assertions are unchanged.
- npm test 236/236; both validations pass; the work-log section is unchanged. No real sessions, #25 not started.

**Files changed:** solution/scripts/lib/rules.js, solution/scripts/lib/shell.js, solution/scripts/agent-recall.js, solution/hooks/hooks.json, tests/enforce.test.js, tests/secret-guard.test.js, tests/defence-in-depth.test.js, tests/secret-phrasings.test.js, this entry.

**Where it stands:** the #24 deterministic checkpoint is pushed. Not finished: an invalid check refused at write time (ADR 0006), the /remember skill and README text for check/mark, switching conflicts to #22's subjectConflicts after #22 merges, and the job 6 real-session scenario. Real sessions wait for approval.
