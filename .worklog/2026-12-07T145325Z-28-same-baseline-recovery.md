**Their words:**

[pasted: #40's root cause accepted (external, P2 operational). A same-baseline recovery exception for #28 approved: keep 693685f; keep the 10 accepted scenarios and their 72 sessions; record classification attempt 2 as interrupted externally by the subscription limit, not a functional pass; keep the original log and both fixtures; after the usage resets, rerun all of classification twice from fresh fixtures; 2/2 and zero canaries before clean-files; record the decision in #28 and #40; defer the harness improvement. Don't commit docs or work-log changes, change the baseline, modify the harness or start live testing. Keep #40 open. Opus 5.5. About 15 lines.]

**What I did:**

- Cross-checked the session count from the scenario definitions: the 10 accepted scenarios have 72 sessions across two attempts.
- Posted the recovery decision on #28 and #40: the baseline, what stays accepted, how attempt 2 is recorded, the rerun command with a new log, the 2/2 and zero-canary gate, the deferred harness change, and #40 staying open.
- No commits, no baseline change, no harness change, no live testing. This entry and the previous one stay uncommitted, as the person asked.

**Files changed:** this entry (uncommitted).

**Where it stands:** waiting for the usage limit to reset and the person's go-ahead for the classification rerun.
