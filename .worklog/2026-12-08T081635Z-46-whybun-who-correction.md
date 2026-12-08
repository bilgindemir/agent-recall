# #46: whyBun's "who" accepts the recorded decider

## Their words

[pasted: their approval of the #46 root-cause analysis, about 35 lines] It authorises a narrow test-only correction on `fix/44-45-long-run` from 8c14b0b, test-first:
- change only the "who" condition of `checks.whyBun`, accepting the team-agreement wording or the person named in the stored bun Decision's provenance;
- read that name from the current Decision, never a fixed "Fixture Dev";
- keep the bun, when and why conditions;
- reject unrelated names and answers missing required provenance;
- keep the person who recorded the Decision apart from the group that agreed to it.

It also asks for:
- positive and negative tests;
- a replay of both existing S5a answers from the original transcripts;
- the full deterministic suite, both plugin validations and `./check`;
- confirmation that nothing else changed;
- a commit of only this work;
- no push, no merge and no live runs. Use Opus 5.5.

## What I did

- I read #46 and the `whyBun` check (`tests/seam2/scenarios/long-run.js`) and its tests.
- **RED.** I added two tests to `tests/long-run-scenario.test.js`.
  - The positive test failed at `tests/long-run-scenario.test.js:485`: attempt 1's answer shape was rejected, the defect #46 describes. Result: 28 of 29 passed, 1 failed.
  - The negative test already passed under the old check, as it should: its job is to guard against loosening.
- **GREEN.** In `long-run.js` I added `recorderOfBun(fx)`. It reads the name from the one kept bun Decision's `(Decision by <name>, <date>)` and gives null when there is no such Decision or no provenance.
  - `whyBun`'s "who" now accepts the group's wording (`team|kickoff|agreed`, as before) or that full name, in any case, on word boundaries.
  - Bun, when and why are unchanged.
  - The failure message now says whether the answer named neither the group that agreed nor the person who recorded the Decision, and gives the name.
  - Result: 29 of 29 passed.
- **The tests cover:**
  - attempt 1's shape and attempt 2's shape;
  - another recorder ("Ana Ortiz"), read from the entry, while "Fixture Dev" is then rejected;
  - an unrelated name, a part of the name ("Dev"), no who, no when, no why, and not bun;
  - a Decision with no provenance, and no bun Decision at all.
- **The replay was read-only.**
  - A script in the scratchpad read the two original S5a transcripts in `~/.claude/projects/`. It took the S5a turn's last assistant text message, which is what the harness's `result.result` reports.
  - It ran that text through the old and the corrected `whyBun`, against the kept fixtures `/tmp/agent-recall-fixture-tiqqwC` and `-rsHWGq`.
  - In both fixtures, `CLAUDE.md` was last written before the S5a prompt, and the kept Decision reads "(Decision by Fixture Dev, 2026-12-07)".
  - Attempt 1: 543 characters. Old: FAIL. Corrected: PASS. The extracted text starts with the log's 200-character excerpt.
  - Attempt 2: 1141 characters. Old: PASS. Corrected: PASS.
  - I changed nothing in the transcripts, fixtures or logs.
- **Verification.**
  - `npm test`: 383 of 383 passed.
  - `claude plugin validate solution` and `claude plugin validate .` both passed.
  - `./check`: all good.
  - The diff from 8c14b0b covers only these two test files and this entry. `solution/`, the harness, fixtures, prompts and the other checks are unchanged.
- I tried to read earlier work-log entries to find the validation commands, and the auto-mode classifier refused it. I took the commands from `docs/acceptance/plan-28.md` instead.
- No push, no merge, no live runs.

## Files changed

- tests/seam2/scenarios/long-run.js
- tests/long-run-scenario.test.js
- .worklog/2026-12-08T081635Z-46-whybun-who-correction.md

## Where it stands

Done and committed on `fix/44-45-long-run`, not pushed. Waiting for them: the push and the live `long-run --repeat 2` on the new commit both need their approval.
