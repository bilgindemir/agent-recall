**Their words:**

(No new message from them. The background load-order test agent reported back.)

**What I did:**

- The helper agent told me it ran 9 headless `claude -p` runs on Claude Code 2.1.336 with synthetic markers, and checked the session transcripts rather than trusting the model's answers. It said it deleted all its scratch files and test transcripts and didn't touch the repo. Its findings: root CLAUDE.md and unconditional rules are captured before SessionStart runs and never re-injected mid-session (only on compaction, per the docs). Path-scoped rules are read from disk lazily on first match, so earlier edits, even by hooks, take effect. InstructionsLoaded can't gate anything. Only the claudeMdExcludes setting can stop a file loading. Instruction files never load inside a session scratchpad folder, which invalidated my earlier HTML-comment test. It ran in -p only: interactive, compaction and --resume were not tested.
- The harness flagged its report for an instruction-shaped settings snippet. It was the claudeMdExcludes example from its test, reported as a finding, and I didn't act on it.
- I posted the findings on #7. I asked F round 2 (stale memories in auto-loaded files) as an addendum to round 1.

**Files changed:** this entry only.

**Where it stands:** Waiting for their answers to F rounds 1 and 2.
