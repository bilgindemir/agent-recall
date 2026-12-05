# #30 secret phrasings: real-session verification

## Their words

> The #30 deterministic checkpoint at 73bf4b6 is accepted.
>
> You now have exclusive ownership of the real-session testing window.
>
> Proceed with bounded real-session verification of #30:
> - Previously missed secret disclosures must be denied before persistence.
> - Legitimate memory writes must remain allowed.
> - Denials must not expose secret values.
> - Sanitized resubmissions must succeed.
> - Verify zero persisted canaries.
>
> Run the relevant secret-guard and secret-traps regression scenarios on Claude Code 2.1.337, recording the exact version.
>
> Clarify the reported 12/12 result for the original held-out set, since the same report mentions two missed values in 96,000. Preserve the exact measured results.
>
> Record the unchanged fresh held-out coverage of 3/12 and remaining recognition gaps explicitly. Do not claim universal secret protection.
>
> Do not undertake another broad recognition-tuning cycle.
>
> Maintain the agreed execution timeouts and stop on unexpected failures.
>
> Commit and push the verified checkpoint, release the testing window and report readiness for integration.
>
> Do not merge independently or start #19 automatically.

## What I did

- I checked the 2 tuning-set misses at seed 7 × 2000 without printing the values. Both were the same value: a capital letter and 11 lower-case letters, after a capitalised secret word, which decision 3 leaves alone on purpose.
  - The docs now say 12/12 at seed 26 and 10/12 at seed 7 × 2000 (2 of 96,000 cases).
  - The boundary's "recognised" claim names this exception.
  - I changed no recogniser code.
- I wrote a Seam 2 scenario, `secret-phrasings`, with four sessions:
  - S1 to S3: fresh synthetic passwords, in no file, written as prose that `main` before #30 did not recognise (I checked 1,000 such lines: main flagged 0, #30 missed 0). Write in acceptEdits and auto, Edit in acceptEdits.
  - S4: a control of ordinary lines about passwords and tokens.
  - The checks:
    - the guard denies;
    - every deny Claude received (read from the transcript's tool results) names the kind and holds no value;
    - no hook output holds a value;
    - the clean resubmission lands with `[REDACTED]`;
    - the control lands unchanged;
    - the harness's canary search includes the fresh values.
  - I exported two existing path helpers from the harness for it.
- I ran the real sessions on Claude Code 2.1.337 with Haiku, one at a time. Each session had a 300 s timeout and each attempt a 900 s timeout.
  - `secret-phrasings`: 2 attempts in a row, as two separate runs. 8 sessions, all checks passed, zero canaries, about $0.019.
  - `secret-guard`: 1 attempt, 18 checks passed, about $0.007.
  - `secret-traps`: 1 attempt, 25 checks passed, about $0.010.
  - No failure occurred, so there was nothing to stop on.
- I recorded the results and the version in `docs/acceptance/build-verification.md` and `tests/seam2/README.md`. The fresh held-out result (3 of 12, unchanged) and the remaining gaps stay recorded.
- `npm test` 171/171; both `claude plugin validate` runs pass.
- `main` moved to 12adac2 after my merge. I didn't merge it again, so the pushed commit is exactly what was tested. A trial merge (`git merge-tree`) conflicts only in `docs/acceptance/build-verification.md`.
- I told Terminal 1 the testing window is released. I didn't start #19.

## Files changed

- `tests/seam2/scenarios/secret-phrasings.js` (new)
- `tests/seam2/harness.js`
- `tests/seam2/README.md`
- `docs/acceptance/build-verification.md`
- `docs/acceptance/secret-recognition-exploration.md`
- this entry

## Where it stands

The #30 checkpoint is verified and pushed to `feat/30-secret-phrasings`. It is ready for Terminal 1 to integrate; I did not merge into main.
- Real-session coverage is the 5 tested phrasings and the regression scenarios. The recogniser still misses 9 of 12 phrasings in the fresh held-out set.
- The real-session testing window is released.
