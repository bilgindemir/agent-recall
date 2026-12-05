# #17: bounded verification started (missed capture, auto mode)

## Their words

> Recovery checkpoint accepted.
>
> You now have exclusive ownership of the real-session testing window.
>
> Proceed with #17 using the following bounded execution approach:
>
> 1. Commit the outstanding work-log entries and push your feature branch as a recovery checkpoint.
> 2. Run only one missed-capture scenario in auto mode.
> 3. Report whether the permission issue is resolved and whether the Decision is captured correctly.
> 4. If successful, repeat the scenario once to establish consecutive passing attempts.
> 5. If unsuccessful, investigate the specific failure and allow at most one targeted fix before reporting back.
>
> Do not launch all 26 sessions until the missed-capture scenario is proven to work.
>
> Use a maximum execution timeout of 5 minutes per headless session and 15 minutes per scenario attempt.
>
> Do not wait or poll for Terminal 1. Do not start #30.
>
> Preserve all acceptance criteria, secret checks and the original work-log mechanism.
>
> Stop and report after this bounded verification.

## What I did

- I committed the two earlier work-log entries as 459c428 and pushed `feat/17-capture-nudges` to origin. This is its first push.
- I started one attempt of `capture-missed` in auto mode, in the background: 4 sessions, `--timeout 300` per session, the whole attempt under `timeout 900`, with `--keep` so a failure can be diagnosed without a rerun.
- My short reply saying the run had started got no work-log entry of its own. This entry covers it.
- Terminal 1 sent a message: the window is mine, they run nothing, and their kept fixture `asPNU9` and the debug fixture `ydfC9a` are to be left alone. They also noted that the auto-mode classifier denied an Edit that removed a recall entry. I didn't reply, as they said no reply was needed, and I won't touch their fixtures.

## Files changed

This entry only, not yet committed.

## Where it stands

Not finished: the auto-mode attempt is running, and I'll report when it finishes.
