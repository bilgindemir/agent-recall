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

## Open questions for a later investigation

- Can the assignment layer accept more phrasings ("password X", "X as its password", "password for staging is X") without false positives on ordinary prose and code? T11 (no false positives) is the constraint.
- Should the 20-character, mixed-classes and 3.5-bit thresholds drop when the token sits right next to a secret word, and what would that cost in false positives (commit hashes, ids, words)?
- Should a short value right after a secret word be recognised at all, and should passphrases?
- Any change should be measured with this script before and after, and with the existing false-positive tests in `tests/secret-guard.test.js`.
