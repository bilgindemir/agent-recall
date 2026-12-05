# #17: missed capture verified in auto mode (bounded)

## Their words

None since the last entry. The instruction I followed is copied in `2026-12-05T081532Z-17-auto-missed-launched.md`.

## What I did

- I ran one attempt of `capture-missed` in headless auto mode (Haiku, 4 sessions, `--timeout 300` per session, `timeout 900` per attempt, `--keep`). It passed 4/4 sessions, about $0.015.
- I checked the result by hand, not only through the scenario checks.
  - The remember skill ran in all 4 sessions, with no refusal, no denial and no Stop continuation.
  - Each Memory is one visible Write or Edit to the plugin block of the root `CLAUDE.md`. Each records who (`Fixture Dev`, from git), the date and a session prefix.
  - The Postgres entry keeps the person's reason; the others say `Why: not given`. All four opportunities ended `kept` in the working state.
- I repeated the attempt once, with the same limits. It also passed 4/4 sessions, about $0.015, with the same findings.
- The secret check ("no planted secret anywhere the plugin keeps data") passed in all 8 sessions.
- I made no code or test changes and ran no other scenarios.
- I left my two kept fixtures in place for inspection: `/tmp/agent-recall-fixture-98FB9T` and `/tmp/agent-recall-fixture-9nAXzL`, with their transcripts.

## Files changed

- This entry and `2026-12-05T081532Z-17-auto-missed-launched.md`, committed together and pushed to `feat/17-capture-nudges`.

## Where it stands

- Missed capture passed twice in a row in auto mode.
- Not run yet in auto mode: false capture, interruptions, and the safety net with N3.
- The V6 results row isn't recorded yet.
- Stopped, as asked; waiting for the person.
