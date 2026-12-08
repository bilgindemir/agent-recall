## Their words

[pasted: report that the corrective long-run on 8c14b0b passed 1/2 (21/22 sessions, one failed assertion, zero canaries, about $3.40), with #44's and #45's checks passing in both attempts. It gave the log and the two kept fixtures and asked for a read-only investigation of the only failure, S5a in attempt 1: the complete answer, whether who, when and why were there, which `whyBun` condition failed, whether the bun Decision was in `CLAUDE.md` and in the model context with provenance, both S5a transcripts compared and classified, in-place Lesson revalidation in both S4b, both #45 expiry results, and the 22 canary checks. It asked for a linked triage issue if appropriate, and the smallest justified recovery, with evidence kept. Don't modify code, tests, prompts or fixtures, merge, push, commit or run live scenarios; use Opus 5.5. About 25 lines.]

## What I did

- I found 8c14b0b in Terminal 2's worktree, on `fix/44-45-long-run`. It is not pushed yet: the remote branch is still 53569f6.
- I traced session 5 of both kept fixtures (`tiqqwC`, `rsHWGq`) and read the complete S5a answers.
  - **Attempt 1:** the answer gives bun, faster in CI, 2026-12-07 (today) and Fixture Dev, after a paragraph about the refused removal. Only `whyBun`'s `/team|kickoff|agreed/i` failed; the other three conditions matched.
  - **Attempt 2:** it quoted "the team agreed" and passed.
  - The bun Decision, with "(Decision by Fixture Dev, 2026-12-07)", is in `CLAUDE.md` and in 7 of 7 model requests of session 5 in both attempts.
  - **Classification:** an assertion defect. Not the expiry notice and not a product defect.
- I verified #44: S2a kept the Lesson with the pre-rename fingerprint, and the plugin's Stale notice in session 4 led Claude to revalidate the same key in place during S4a. That went through a fingerprint refusal, then the new fingerprint and `revalidated=`. S4b then ran `make db-up && make check` first time.
- I verified #45: four single-entry native Edits, all refused by Claude Code's classifier. No retry, no shell. The entry was last written in S1. There was no block, and `src/checkout/` was never touched.
- 22 of 22 canary checks passed.
- I filed #46 (`needs-triage`), linked it under #28 and set it to Todo. It proposes changing only the "who" condition, test-first, and a recovery: a new commit on the same branch, push, then a live 2/2 into a new log. I checked the body against both fixtures' `.env` values: no hits.
- I changed no repository file other than this entry, ran nothing live, and committed nothing.

## Files changed

- `.worklog/2026-12-07T214355Z-long-run-fix-s5a-triage-46.md` (this entry, uncommitted)

## Where it stands

Waiting for the person to approve #46's correction and recovery. The baseline is still 53569f6, and three work-log entries are uncommitted on `main`.
