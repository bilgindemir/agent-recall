**Their words:**

[pasted: Stage 1 accepted for #34 under Opus 5.5. Part A: record the results in build-verification and on #34 (329/329; headless auto passed on b0c352d; interactive default, acceptEdits and auto captured with no corrective prompt and recalled; one Memory per fixture, scope=task, Cues, fingerprint c095b3f50b462848; classification correct in headless auto and interactive acceptEdits, wrong in interactive default and auto, attributed to #36; interactive command order model-reported; keep the failed acceptEdits result; Haiku not retested). Merge with a normal merge commit, test, push, close #34 with its limits. Part B: lift the freeze for #35 and #36 only. A branch from main, claim both. Skill guidance: kind follows origin (an explicit instruction is a Rule, a Lesson comes from a failure, recovery or correction); revise the database Lesson example to state its origin; a one-task prerequisite is scope=task with Cues. Concise, test-first, no enforcement, dependencies, network or architecture changes, no capture.js changes. Acceptance coverage for Rules, failure-derived Lessons, task scope and global Decisions. Suite, validations, ./check. No real sessions, no merge, no closing #35/#36. Report the SHAs, branch, skill changes, results and Opus commands. #32 and #33 deferred; no #28. About 40 lines.]

**What I did:**

- Part A:
  - I merged feat/34-remember-instruction into main with --no-ff (af2aa63), recorded the #34 acceptance row in build-verification (b2332fe), and pushed.
  - On main: npm test 329/329, both validations and ./check pass.
  - I commented the results and limits on #34 and closed it (project Done).
- Part B:
  - I created branch feat/35-36-skill-guidance from main and assigned #35 and #36 to the person's account (project In Progress).
  - Test first: tests/skill-guidance.test.js (5 tests, 3 red at first, 2 guarding existing guidance), the classification scenario's tests (3, red before the scenario existed), and tests/seam2/scenarios/classification.js (4 fresh auto sessions: the explicit instruction is a Rule with scope=task; the release-notes prerequisite is scope=task; the UTC Decision stays global; a correction is one Lesson; failure Lessons via `lessons`).
  - SKILL.md, 4 edits: the kind-follows-origin paragraph; the task-prerequisite sentence in step 3; the Lesson example now states its failure origin, with "If the person told you this… it is a Rule"; and "scope=task with those Cues; scope=always only for what matters in every session".
  - npm test 337/337; both validations and ./check pass; only SKILL.md changed under solution/ (capture.js untouched).
- No real sessions; Stage 2 not merged; #35 and #36 open.

**Files changed:** docs/acceptance/build-verification.md (main); on the branch: solution/skills/remember/SKILL.md, tests/skill-guidance.test.js, tests/classification-scenario.test.js, tests/seam2/scenarios/classification.js, this entry.

**Where it stands:** #34 done. Stage 2 is on its branch, waiting for the person's Opus 5.5 acceptance runs and review.
