**Their words:**

[pasted: approval of the backlog with refinements, about 50 lines. Keep 12/13 and 2/14 separate. Accept 12's edges on 7, 8, 9. Ticket 4 needs ticket 3's harness. 10 needs 4 and 6. Coordinate 11 with 9. 12 must use 10's conflict handling. Prioritise 14 right after 2. Review the graph for needless edges and parallel work. Split early platform verification from final readiness, and move the V-checks into the earliest relevant tickets. Traceability, measurable criteria, TDD on the approved seams, a working tested state per slice, zero persisted secrets, the six jobs first, no extra model or network calls, worktree parallelism, keep the work log and history. Publish with native dependencies, labels and Project #1. Report IDs and URLs, the graph, the critical path, Terminal 1/2 workstreams and the first ticket. Don't start implementing.]

**What I did:**

- I generated 17 ticket bodies with a throwaway script in the scratchpad. Each has Parent, What to build, measurable acceptance criteria (including shared criteria for agent tickets: TDD at the seams, canary search, suite green, validate passes, no model or network calls) and Traceability to spec stories, ADRs, scenario ids and V-items. I moved the V-checks into the earliest tickets: V11/V13 into 1; V7/V8 into 2; V3/V4 (headless) into 4; V6 into 5; V2 (headless)/V10 into 6; V1/V3 into 7; V14 into 8/9; V9 into 12; V5 (non-interactive) into 13; V8 into 14. The human ones (V2/V4/V5/V12) went to 15. The old final ticket became 15 (human verification), 16 (full suite plus long run) and 17 (L3 readiness).
- I published them as #13 to #29 in dependency order: ready-for-agent, except #27 and #29 (ready-for-human). They're sub-issues of #12, with 25 native blocking edges. I dropped two redundant edges (10<-4 is implied via 6; 11<-6 via 9). They're in Project #1 as Todo: 29 items, no duplicates. I didn't change #12.
- I wrote no code.

**Files changed:** this entry only.

**Where it stands:** The backlog is published. The first unblocked ticket is #13 (walking skeleton). Implementation hasn't started.
