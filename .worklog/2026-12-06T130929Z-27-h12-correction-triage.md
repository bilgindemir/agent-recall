**Their words:**

[pasted: H12 evidence correction and defect triage, documentation and GitHub only, implementation frozen. Omitted results: H0 (WSL2 Ubuntu, Claude Code 2.1.337, Node 26.14.0, Git 2.53.0, baseline 7943d61, 1 plugin / 1 skill / 9 hooks / 7 events, SessionStart exit 0 in 347 ms, project unchanged, hidden startup notice not captured); H1 (trust prompt before any visible Agent Recall notice, trust accepted, no debug timing); H4 (Haiku, the snake_case prompt, the correct Rule scope=always with its reason in three modes; default Bash memory-write denial then an approved Write; no invented approval events); H5 (Haiku, default/acceptEdits/auto/dontAsk, four guard denials of direct Edits, cleaned Memory after approval in default, dontAsk native denial of the skill, partial scans, no final cumulative scan, bypassPermissions untested, model replies repeated the synthetic credential; don't reproduce it). Correct the rows and update #27. Triage #34, #35, #36: requirement and impact, confirmed vs suspected, core scoring, smallest correction, regression risk, retests, fix or defer; focus on #34; for #36, whether clearer Rule vs Lesson guidance in the skill suffices. No fixes, no closing, no #28. ./check, npm test, commit, push, report. About 50 lines.]

**What I did:**

- I replaced the wrong "no results reported" row with separate H0, H1, H4 and H5 rows, using the evidence labels, the limits as given, and no synthetic credential.
- I posted a correction comment on #27.
- Triage, reading the skill, capture.js, placement.js, the glossary, the scenarios and the tests. I called the exported `looksLikeOpportunity` read-only:
  - #34: the exact H6 prompt returns false, so no nudge and no safety net. "Remember that…" returns true.
  - #36: the skill's own Lesson example is nearly the H6 prompt.
  - #35: the skill and the placement advice both permit scope=always.
- I wrote docs/acceptance/triage-34-35-36.md and commented on each issue.
  - Recommendations: fix #34 before submission (one capture signal, test-first); #36 and #35 as one skill-text change if the freeze is lifted, otherwise defer.
- No code changed; nothing closed; npm test 318/318; ./check passes; no file under solution/ or tests/ changed.

**Files changed:** docs/acceptance/build-verification.md, docs/acceptance/triage-34-35-36.md, this entry.

**Where it stands:** done. Waiting for the person to decide whether to lift the freeze for #34 (and #35/#36).
