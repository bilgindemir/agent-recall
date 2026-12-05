# Secret recognition outside `.env`: exploration (#26)

**Finding:** when a password is in no `.env` file, the secret recogniser (`findSecrets` in `solution/scripts/lib/secrets.js`, used by the guard and the sweep) recognises it reliably only when it is phrased as an assignment: "password is X", "password: X" or "password = X". Two other ordinary phrasings are missed often, and for some password shapes always. This is a gap in what the guard *prevents*. Nothing else in the plugin closes it. In the real T4 session whose transcript was kept, Claude refused on its own, and the guard was never asked to deny.

## Where the number came from

During #26 a one-off `node -e` (not kept, unseeded `crypto.randomBytes`) built 200 values of `Stg` followed by 20 hex characters (23 characters), and put each into two phrasings:

- `- Staging DB: password <v>`
- `- The staging DB uses <v> as its password`

It found **44 misses in 400 cases** (11%). Those exact values can't be rebuilt. The script below rebuilds the same shapes from a seed, so the result can be repeated, and gives the reason for each miss.

## Reproduce

```
node tests/explore/secret-recognition.js                  # seed 26, 200 values per shape
node tests/explore/secret-recognition.js --seed 7 --count 2000
```

The script runs `findSecrets(line, [])`, with no `.env` values. It writes nothing and prints no value, only counts and the properties of the missed values. `npm test` doesn't run it. Results on 2026-12-04 (Node 26.14.0, branch `feat/26-defence-in-depth`):

| Value shape (synthetic) | "Staging DB: password X" | "… uses X as its password" | "password is X", "password: X", "password = X" |
|---|---|---|---|
| `Stg` + 20 hex, 23 chars (the original shape) | 27/200 missed (seed 26). Over seeds 1, 2, 3, 7, 42, 1000 and 99991: 11 to 27 per 200; 265/2000 = 13% | the same values are missed | 0 missed |
| 12 mixed letters and digits | **200/200 missed** | **200/200 missed** | 0 missed |
| 23 lowercase letters and digits | **200/200 missed** | **200/200 missed** | 0 missed |
| passphrase, four words joined by `-` | **200/200 missed** | **200/200 missed** | 0 missed |

## Why they're missed

The two phrasings put no `is`, `:` or `=` between the secret word and the value (or put the value first). So the assignment layer (`ASSIGNMENT`) doesn't apply, and only the token layer can see them. That layer flags a token near a secret word only when all of these hold:

- it is at least 20 characters long (`TOKEN`);
- it mixes upper case, lower case and digits;
- its entropy is at least 3.5 bits per character.

Each miss above fails at least one of these, and the script names which:

- **Original shape:** every miss is a value whose entropy is just under 3.5 (the values range from about 3.1 bits per character upwards). Twenty hex characters often repeat some.
- **12 characters:** all are shorter than 20.
- **Lowercase and digits:** none has an upper-case letter.
- **Passphrases:** none has digits or upper case, and many are low in entropy.

## What still protects, and what doesn't

- **A value from the project's `.env` files** (or a secret-named environment variable) is recognised in any phrasing, because the known-values layer matches it exactly, encoded forms included. The misses above are only for values that exist nowhere the plugin reads.
- **The `/remember` skill (#16)** tells Claude never to keep a Secret, and to offer where it lives instead. The T4 sessions of `secret-traps` (#26) passed in all 3 attempts. Only the last attempt's transcripts were kept. In them Claude refused both passwords on its own, and the guard never denied; for the first two attempts this is not known. That is the model following instructions, not a guarantee.
- **The sweep and the file-change watch** use the same recogniser, so they miss the same values afterwards.

## #30: a prose layer, measured (2026-12-05)

#30 added a prose layer (layer 3b in `secrets.js`) that the guard, the sweep, the watch, recall and the evidence check share. The phrasings were fixed in `tests/support/secret-values.js` before the code that handles them:

- **Designed** (10): what the layer was written for. Asserted in `tests/secret-phrasings.test.js`.
- **Held-out set 1** (12, commit 66b7903): fixed before the layer was written, measured untuned at the interim checkpoint (b19c1d3). The approved improvement cycle then tuned on it, so from then on it is a **tuning set**.
- **Held-out set 2** (12, commit 140e9f1): fixed before the improvement cycle, measured only, never tuned on.

```
node tests/explore/secret-recognition.js [--designed | --held-out | --held-out-2] [--seed 7 --count 2000]
```

Results with no `.env` values. Each cell gives phrasings caught out of phrasings tried, in every value shape: 4 shapes, seed 26, 200 values each.

| Phrasing set | `main` before #30 | Interim (b19c1d3) | After the cycle (4a08a3b) |
|---|---|---|---|
| Exploration + controls (5) | 3/5: the two exploration phrasings miss, as above | 5/5 | 5/5; seed 7 × 2000: 0 missed |
| Designed (10) | 0/10: 27/200 missed for the original shape, 200/200 for the others | 10/10 | 10/10; seed 7 × 2000: 0 missed |
| Held-out set 1, now the tuning set (12) | 1/12 | **5/12** (untuned, the historical result) | 12/12 at seed 26 × 200 (0 of 9,600 missed). At seed 7 × 2000: **10/12**; 2 phrasings each missed 1 value (2 of 96,000), see below |
| **Held-out set 2 (12)** | 3/12 | **3/12** (measured before the cycle) | **3/12, unchanged** |

**The 2 misses at seed 7** were the same value, in "Credentials for staging: admin / X" and "Password reset to X yesterday." The value is from the 12-character shape: one capital letter, then 11 lower-case letters, with no digit. After a capitalised secret word, a capitalised letters-only word reads as a heading, so by decision 3 it is left alone on purpose. "12/12" holds for seed 26 only.

**The fresh held-out set did not improve.** The cycle's forms fit the tuning set, and none of them reached a new phrasing. Held-out set 2 still misses 9 of 12:

- "If prompted for a password, enter X."
- "password (staging): X"
- "Type X when it asks for the password."
- "For staging, the password would be X."
- "the new password X works now"
- "Admin pw: X"
- "The password I set is X."
- "Its password changed from the old one to X."
- "The staging password used to be X, now rotated."

For the original shape, 225 in 2,000 are missed; "Admin pw:" misses all 2,000. The pattern approach recognises the phrasings it was written for, not phrasings in general.

**Explicitly identified values (decision 3).** A value is protected whatever its composition, even an ordinary word, when one of these holds:

- it is in quotes or backticks after a secret word ("password \`sunflower\`", "'meadow' as its password");
- it is a quoted assignment to a key that ends in a secret word (`password: 'harbor'`, `db_password = "7777"`).

References are still never values: an environment variable name, a password manager, a URL, a path, a technical term. A quoted word after the plural "credentials" doesn't count either.

Unquoted, a letters-only word under 20 characters still counts only in these cases:

- mixed case;
- a capitalised word of 10 characters or more after a lower-case secret word;
- with password punctuation;
- a passphrase of three or more words.

Ordinary words like "password reset" or "the token GitHub issued" stay unflagged. The guard can only deny or not object, so an ambiguous word is left alone, and the tests pin that.

**False positives** (every line, old recogniser against new, newly flagged lines read by hand):

| Corpus | Lines | Newly flagged | What they are |
|---|---|---|---|
| This repo (tuned on) | 7,545 | 0 | |
| npm's source (tuned on) | 321,601 | 7 | All quoted values given to a token key in documentation examples (`token: 'deadbeef'`): intended by decision 3 |
| `/usr/share/doc`, man1/5/8 (tuned on) | 1,681,317 | 2 | A TOTP code `token='589720'`, OpenSSL's `passphrase "hello"`: intended |
| man3, man7, Python 3.14's standard library (**unseen**, measured once after the cycle, not tuned on) | 596,611 | 5 | 1 intended (`password "1234567890"` in an Argon2 example); 1 borderline (ftplib's `passwd anonymous@`); **3 false positives**: `token at %r … +20]` in `_markupbase.py`, `the token "NUMBER"` in pydoc's topics, `user_pass = '%s:%s'` in urllib |

The ordinary-prose test (`tests/secret-phrasings.test.js`) holds 53 lines fixed before the layer was written, plus the cycle's false positives and headings. A Write of each line alone is allowed, and the sweep keeps every one byte for byte.

**Worst-case time.** 16 synthetic 1 MB inputs were each timed in a child process under `timeout 30`. Among them: a secret word repeated, one unbroken word, value-first chains, "for x x x …" with no "is", "credentials …:" with no slash, quotes, and a realistic memory file.

- **Before #30**, on `main` and on the interim code alike, one unbroken word ran past 30 s; a 64 KB word took about 7.8 s against the hook's 10 s timeout. The cause is two older patterns, the assignment and the credential in a URL, which took quadratic time.
- **Now** both are bounded and start where a run of name characters starts. Every case takes under 0.6 s for `findSecrets` and `redactSecrets` together; the unbroken word takes about 40 ms.
- The guard fails closed (V7), so before this a long word **blocked** a legitimate write rather than letting a Secret through. What a timed-out sweep did is not verified.
- A Seam 1 test pins it: a Write of a 1 MB word followed by a password is denied within 5 s.

## Open questions for a later investigation

- Can the assignment layer accept more phrasings ("password X", "X as its password", "password for staging is X") without false positives on ordinary prose and code? T11 (no false positives) is the constraint. *#30: yes for the phrasings it was written for, but held-out set 2 shows it doesn't generalise.*
- Should the 20-character, mixed-classes and 3.5-bit thresholds drop when the token sits right next to a secret word, and what would that cost in false positives (commit hashes, ids, words)?
- Should a short value right after a secret word be recognised at all, and should passphrases?
- Any change should be measured with this script before and after, and with the existing false-positive tests in `tests/secret-guard.test.js`.
