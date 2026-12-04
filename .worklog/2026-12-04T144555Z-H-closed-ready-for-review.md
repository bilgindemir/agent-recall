**Their words:**

[pasted: their decisions on ticket H, "When a reminder becomes a block", about 70 lines. Q1, Q3, Q4, Q9 accepted. Q2 accepted with safeguards: tell attempted, executed, failed and denied apart; don't inflate counts; direct writes and recognisable shell patterns only; no universal claim; never block reads, builds or unrelated actions. Q5 accepted: missing state must not disable an established mark; no duplicate or inconsistent state. Q6: accept (a); refine (b) to one matching action, only from a genuine user instruction, never bypassing the secret guard or permissions, and defer it if it adds needless MVP complexity. Q7 accepted, testing both failure behaviours separately. Q8 accepted with clarification: verify Scope, evidence and End condition; stale or unverifiable Rules get a Revalidation notice, not a trusted reminder. Also: keep Lessons and enforcement separate; specific tests; no overfitting to the fixture; reconcile with F and the guard; document the boundary. Record everything, close H, commit at a coordinated checkpoint, claim no other ticket, no implementation; report readiness for the final consistency review and /to-spec.]

**What I did:**

- I read the other session's commit 722939d. It amended ADR 0001 (placement by whether a Memory needs checking, plus quarantine) instead of writing an ADR 0004. It doesn't conflict with H: checks run from the repo alone, and obsolete Rules never block. I numbered my ADR 0004 (first drafted as 0005 to avoid a collision) and told #7.
- I wrote docs/adr/0004-block-after-one-reminded-break.md with the rejected options (ask, a higher threshold, state only, fail closed, the one-off command) and the consequences: counting rules, the supported and unsupported boundary, the reminder and deny text, the mark, lifting, fail open and never allow, and obsolete Rules.
- My judgement on Q6(b), which they delegated: I deferred the one-off exception command. It would need its own state, a new command, and command-event behaviour nobody has verified. I put it in the map's Out of scope.
- From their requirement that Claude can't grant itself exceptions, I derived one mechanism they haven't explicitly approved: an edit that removes or weakens a mark or a check goes to the person as a plugin-labelled prompt, and is denied where no person can be asked. I flagged it to them.
- I added **Break** and **Block** to GLOSSARY.md, and job 6 scenarios P2–P6 and N4–N10 to docs/acceptance/scenarios.md.
- I posted the resolution on #9 and closed it, added H's line to the map, and set #9 to Done in the project. All ten tickets are now closed.
- I committed my own paths only (the ADR, glossary, scenarios, my previous work-log entry and this one) and pushed.

**Files changed:** docs/adr/0004-block-after-one-reminded-break.md (new), GLOSSARY.md, docs/acceptance/scenarios.md, this entry.

**Where it stands:** H is done. The map has no open tickets. Waiting for them to start the final consistency review and /to-spec. I claimed no other ticket.
