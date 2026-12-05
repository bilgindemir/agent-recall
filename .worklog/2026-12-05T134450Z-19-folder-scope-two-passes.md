# #19 folder Scope: folder-scope passes twice in a row

## Their words

> The #19 checkpoint at 167f298 is accepted as an interim checkpoint.
>
> I approve the redesigned S5 scenario, provided it preserves the original acceptance criteria and tests the same shell-access behaviour.
>
> You now have exclusive ownership of the real-session testing window.
>
> Proceed with:
> - Run the complete folder-scope scenario once.
> - Repeat once if successful.
> - Preserve all previous failed-run evidence.
> - Verify zero persisted canaries.
> - Run the full deterministic suite and both plugin validations.
>
> If another attempt fails, stop and report the exact cause. Do not enter another redesign or retry cycle.
>
> Document the native-loading duplication limitation and indirect exposure of unrelated Memories through the Expired notice.
>
> Commit and push the final checkpoint, release the testing window and report readiness for integration.
>
> Do not merge independently or start #22 automatically.
>
> Maximum total execution window: 30 minutes.

## What I did

- I ran the complete `folder-scope` scenario at 167f298 on Claude Code 2.1.337, Haiku, headless acceptEdits.
  - Timeouts: 300 s per session, 900 s cap per attempt.
- **Attempt 4** (13:41 to 13:42 UTC, kept `qujPDZ`, about $0.017): PASS, 37 of 37 checks.
- **Attempt 5** (13:42 to 13:43 UTC, kept `SXpm1v`, about $0.015): PASS, 37 of 37 checks. Two in a row.
- Canaries: the canary check passed in all 10 sessions.
- From the transcripts, I recorded Claude's own reads separately (not asserted on):
  - Claude read `.claude/recall/rules.md` after the Expired notice in 3 of 5 sessions in each attempt;
  - all 6 of its edits were refused, and both stores still hold the Expired entry.
- I recorded both passes in `build-verification.md` and the Seam 2 README. Attempts 1 to 3, including the two failures, are kept as written.
- I updated the Claude-reads counts to all five attempts: 12 of 23 sessions, 11 edits, all refused.
- I documented the native-loading duplicate in ADR 0001; it was already in `build-verification.md` with the Expired-notice exposure.
- Full suite 206/206; both plugin validations pass.
- I pushed `feat/19-folder-scope` and told Terminal 1 the window is released. I did not merge or start #22.
- The whole run took about 7 minutes of the 30.

## Files changed

- `docs/acceptance/build-verification.md`
- `docs/adr/0001-hybrid-memory-storage-in-the-project.md`
- `tests/seam2/README.md`
- this entry
- Kept fixtures: `/tmp/agent-recall-fixture-qujPDZ`, `/tmp/agent-recall-fixture-SXpm1v`.

## Where it stands

Done; ready for Terminal 1 to integrate.
- Every #19 acceptance criterion is met.
- The branch doesn't include main since 46f103d; a trial merge conflicts only in `build-verification.md`.
- Follow-ups not fixed in #19:
  - the Expired notice's indirect exposure of the store;
  - the native-loading duplicate after the prompt fallback;
  - the cd-then-write refusal.
