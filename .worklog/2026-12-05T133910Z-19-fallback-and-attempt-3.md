# #19 folder Scope: the prompt-Cue fallback, and folder-scope attempt 3

## Their words

> The V1 and V3 verification results are accepted.
>
> I approve the narrowed folder-scope assertions, provided they correctly distinguish plugin recall, native loading and Claude's explicit file reads.
>
> Preserve the original acceptance criteria and failed-run evidence. Do not treat the narrowed assertions as proof that unrelated Memories never reach Claude through other routes.
>
> Before rerunning:
> - Review the missing prompt-Cue fallback for native rules files against #19's original acceptance criteria.
> - If it is a mandatory criterion, implement the smallest compatible correction using TDD.
> - Preserve lifecycle-aware placement and duplicate prevention.
> - Record the Expired Memory notice's indirect context exposure as a follow-up finding.
>
> You now have exclusive ownership of the real-session testing window.
>
> Run folder-scope twice consecutively, using the agreed execution timeouts. Verify zero persisted canaries.
>
> Stop on unexpected failures rather than entering repeated retry cycles.
>
> Run the full deterministic suite and both plugin validations.
>
> Commit and push the verified checkpoint, report all acceptance criteria individually, and release the testing window.
>
> Do not merge independently or start #22 automatically.

## What I did

- I checked #19's acceptance criteria. V1 says "recall falls back to prompt Cues for it", so the fallback is mandatory.
- Test first, I built it (54eac32).
  - Tests: I wrote 3 Seam 1 tests and saw them fail.
  - Behaviour: a prompt naming a path in a rules file's folder brings that file's Memory with the prompt, before the action.
  - Limits on it:
    - once per session;
    - within the shared limit of three;
    - never for an entry holding a Secret;
    - not when the file was already loaded natively or brought.
  - It is recorded, so the reminder after the command doesn't repeat it.
  - A first try also matched an entry's own `cues=`. That broke #18's test that a rules file's key isn't injected on a prompt, so I dropped it and kept path Cues only. #18's test is unchanged.
  - Breaking each of 6 rules of the fallback makes a test fail.
  - I moved the glob and rules-file helpers to `lib/scope.js`.
  - Placement guards weren't touched.
- I changed `folder-scope` so its checks tell three sources apart from the transcript:
  - plugin hook context;
  - native `nested_memory`;
  - Claude's own reads, which are never asserted on.
- I also changed its sessions: S3 now checks the fallback before the command; a new S5 checks the reminder after it.
- I checked that 2.1.337 records prompt-hook context in the transcript, before the first tool use.
- Attempt 3 (kept `pt5VJa`, 300 s per session, 900 s cap, about $0.017): FAIL, 34 of 37 checks.
  - S1 to S4 passed, including the fallback.
  - S5's `cd migrations && sed -i` was refused by Claude Code before it ran (cd-then-write needs approval in headless acceptEdits), so there was no reminder to check.
  - Canaries: zero in all 5 sessions.
  - I stopped and did not run attempt 4.
- I redesigned S5 to run `sed -i` from the project root, with a prompt naming no path and no file-reading tool. I haven't run it live.
- From all three attempts' transcripts I recorded Claude's own reads.
  - Claude read `.claude/recall/rules.md` in 6 of 13 sessions after the Expired notice.
  - 5 edits of it were all refused as a "sensitive file".
  - I wrote this up as a follow-up finding in `build-verification.md`, with the cd-then-write refusal.
- I recounted attempt 1: 27 checks, not 28 as I had reported and recorded. I corrected the record. Attempts 1 and 2 are otherwise kept as written.
- Full suite 206/206; both plugin validations pass.
- I pushed `feat/19-folder-scope` and told Terminal 1 the window is released. I did not merge or start #22.

## Files changed

- `solution/scripts/lib/scope.js` (new), `solution/scripts/lib/folder.js`, `solution/scripts/lib/recall.js`
- `tests/folder-scope.test.js`, `tests/seam2/scenarios/folder-scope.js`, `tests/seam2/README.md`
- `docs/acceptance/build-verification.md`, `docs/adr/0001-hybrid-memory-storage-in-the-project.md`
- this entry
- Kept fixture: `/tmp/agent-recall-fixture-pt5VJa`.

## Where it stands

Not finished: waiting for the person.
- Done: V1, V3, the fallback (built, passed live once in S3), canaries, the suite and the validations.
- Not met: Seam 2 job 3 twice in a row. 1 pass, 2 fails in 3 attempts. The last failure was in my new S5's design.
- A live re-run of the redesigned scenario, twice, needs their go-ahead.
- The testing window is released.
