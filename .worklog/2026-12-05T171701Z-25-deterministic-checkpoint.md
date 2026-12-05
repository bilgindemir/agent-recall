**Their words:**

(The person's message is copied in the previous entry, 24-verified-option-b: after #24's bounded verification, implement #25 deterministically if its interfaces are stable, keeping any open #24 dependency; no #25 real sessions without approval; coordinate with Terminal 2; commit and push; report within 30 minutes.)

**What I did:**

- Test first: tests/weaken.test.js (7 tests, 5 red at first). It covers:
  - removing the mark, or changing the check, kind or Scope, or removing the Rule, or an already-met End condition: denied, in the store and in the CLAUDE.md block;
  - a Rule escalated only in the working state is protected;
  - denied in all six permission modes, and an "approved" claim changes nothing;
  - not weakening: rewording, adding a mark, another entry, a Rule that never escalated;
  - the lifecycle exceptions: an Expired Rule can be retired, a Stale one revised with a fresh fingerprint;
  - a claim of expiry by Claude is weakening;
  - the secret guard is untouched.
- I added the weakening check to lib/rules.js, inside the fail-open enforcement hook. The verified-mode list is empty, so the approval path is disabled. I kept a copy of the guard's resulting-text reading so I didn't have to touch guard.js.
- I wrote the #25 boundary into build-verification. npm test 266/266; both validations pass; the work-log section is unchanged. No real sessions.
- Terminal 2 told me #31's deterministic checkpoint is on feat/31-placement at 669447a.

**Files changed:** solution/scripts/lib/rules.js, tests/weaken.test.js, docs/acceptance/build-verification.md, this entry.

**Where it stands:** #25's deterministic work is done. Open: V5 for interactive modes and any mode-specific approval (#27), and whether #25 needs a real session (it lists none; that's the person's call).
