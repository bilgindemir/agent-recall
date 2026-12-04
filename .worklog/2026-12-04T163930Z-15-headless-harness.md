**Their words:**

[pasted: ticket #15 instructions, about 15 lines. #13 is complete and main is at 0256a31. Proceed with #15, "Headless session harness", while Terminal 1 implements #14 in parallel. First set up a separate git worktree and a dedicated branch from the latest main, without touching Terminal 1's folder or branch. Follow the spec, the acceptance criteria and TDD for Seam 2. Coordinate integration with Terminal 1 and keep the work-log mechanism and git history. Complete only #15, and report the test evidence, acceptance results, known limitations, branch and commit SHA. Don't start another ticket.]

**What I did:**

- I created a separate worktree at a sibling folder of the repo, on a new branch, feat/15-headless-harness, from origin/main at 0256a31. I removed its upstream link so a plain push can't land on main. I didn't touch the main checkout.
- I read #15, spec #12, the #13 skeleton, try-plugin and the build-verification document.
- I ran one real probe session on Haiku (about $0.0015) to learn the formats. The transcript's `api-request-blob` entries hold what reached the model, `--include-hook-events` streams the hook responses, and the result event carries the usage. I then deleted the probe's fixture and transcript.
- I wrote the harness test-first against a stand-in `claude`, so `npm test` makes no model calls. I checked three behaviours by breaking them on purpose: the environment scrub, the canary search, and restoring the marker on a signal. Each break was caught.
- I built tests/seam2/: harness.js, run.js (`npm run seam2 -- <scenario>`), scenarios/isolation.js, fake-claude/claude and a README. Each session starts through ./try-plugin. Checks can read the requests, the hook events and the project files, and a check refuses to pass vacuously when the transcript has no request blobs. The canary search covers the fixture and the plugin data folder after every session. There are N repeats with pass streaks, and usage is printed per session and in total. A one-off control run showed that a marker in ~/.claude/CLAUDE.md does reach the model when user settings load, so I made a control session part of the isolation scenario.
- I ran the real isolation scenario three times, each with two attempts (about $0.005, $0.009 and $0.009). All assertions passed every time. The last run, on the final code, gave 32 PASS and 0 FAIL, with two consecutive passes. ~/.claude/CLAUDE.md didn't exist before and doesn't exist after.
- `npm test`: 29 pass, 0 fail. `claude plugin validate`: passed. `./check`: one FAIL, "README still the brief", which is also on main and outside #15.
- I saw six fixture transcript folders in ~/.claude/projects and six fixtures in /tmp from about 17:35 that aren't from my runs, likely Terminal 1's. I left them alone.
- I committed 454b536 and this entry on the branch and pushed only the branch. I didn't merge to main.

**Files changed:** package.json, tests/seam2-harness.test.js, tests/seam2/ (harness.js, run.js, scenarios/isolation.js, fake-claude/claude, README.md), this entry.

**Where it stands:** #15 is done on the feature branch, waiting to be integrated with Terminal 1 (#14). No other ticket started.
