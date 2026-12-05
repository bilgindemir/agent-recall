# #30 secret phrasings: improvement cycle and deterministic checkpoint

## Their words

> The #30 interim checkpoint and creation of #31 are accepted.
>
> My decisions:
>
> 1. Approve one bounded improvement cycle for the missed held-out phrasings where the surrounding context clearly indicates disclosure of a secret.
>
> 2. Create a fresh held-out test set before further tuning. Preserve the existing results as historical evidence.
>
> 3. Do not indiscriminately flag ordinary letters-only words. However, explicitly identified password values should receive protection regardless of their entropy or character composition. Assess conservative handling of ambiguous cases.
>
> 4. Preserve legitimate memory operations and avoid broad false-positive regressions.
>
> Complete the remaining #30 work:
> - Worst-case timing on large and adversarial synthetic inputs, with enforced timeouts.
> - Merge the latest main using a normal merge commit.
> - Run the full deterministic suite and both plugin validations.
> - Compare baseline, tuned and held-out recognition results.
> - Update the security boundary documentation.
> - Commit and push the feature branch and work-log entries.
>
> Terminal 1 now has exclusive ownership of real-session testing. Do not run real Claude sessions, poll or wait in the background.
>
> Do not expand the scope into #31.
>
> Report the completed deterministic checkpoint, remaining security limitations and readiness for real-session verification.
>
> Limit this improvement cycle to 30 minutes before reporting another checkpoint.

## What I did

- I fixed a fresh held-out set of 12 phrasings and committed it (140e9f1) before changing any code. I measured it once: 3 of 12 caught.
  - The first held-out set keeps its untuned result (5 of 12) as the historical record. It is now labelled a tuning set.
- I made one improvement cycle on the 7 phrasings still missed from the first set, adding only forms where the context clearly gives a value:
  - "Set the DB password to X";
  - "password here is X";
  - "password? It's X";
  - "password, X,";
  - "admin / X" and "pass X" after a credentials or login word.
- For decision 3, a value in quotes or backticks after a secret word counts whatever it is made of, and so does a quoted assignment to a key ending in a secret word. References (environment variable names, URLs, paths, password managers) never count. Unquoted letters-only words are still left alone unless they are mixed case, a long passphrase, or contain password punctuation.
- I narrowed two rules after they produced false positives in the tuning corpora: a bare word count, and a quoted word after the plural "credentials".
- I added tests for explicit values, the new false positives and headings, and a 1 MB timing case. I checked each new rule by breaking it and seeing a test fail.
- I timed 16 synthetic 1 MB inputs, each under `timeout 30`:
  - two patterns older than #30 took quadratic time on one long word (over 30 s, against the hook's 10 s timeout);
  - I bounded them, made prose redaction linear, and every case now takes under 0.6 s.
- I measured false positives again on the three tuning corpora and once on the unseen corpus.
- I committed (4a08a3b), merged `origin/main` 8f4d756 with a normal merge commit (c839f68), then ran:
  - `npm test`: 171/171;
  - `claude plugin validate solution` and `claude plugin validate .`: both pass;
  - `./check`: 1 FAIL, the README still being the brief; it is the same on main.
- I updated `docs/acceptance/secret-recognition-exploration.md` and `docs/acceptance/build-verification.md`: the secret protection boundary and a new V8 (#30) row.
- I stopped my own leftover background wait loop from earlier. I ran no real Claude sessions.
- Terminal 1 sent two messages: it released the real-session window, then reported that #23 is on main (8f4d756). I didn't use the window, because the person gave it to Terminal 1.

## Files changed

- `solution/scripts/lib/secrets.js`
- `tests/secret-phrasings.test.js`
- `tests/support/secret-values.js`
- `tests/explore/secret-recognition.js`
- `docs/acceptance/secret-recognition-exploration.md`
- `docs/acceptance/build-verification.md`
- this entry
- Merged from main: Terminal 1's #20 and #23 files.

## Where it stands

The deterministic checkpoint is done, and it is pushed to `feat/30-secret-phrasings`. #30 is not merged; Terminal 1 integrates.
- The fresh held-out set did not improve (3 of 12). The recogniser catches the phrasings it was written for, not phrasings in general.
- 3 false positives are known in unseen text.
- Ready for real-session verification; none has been run for #30.
