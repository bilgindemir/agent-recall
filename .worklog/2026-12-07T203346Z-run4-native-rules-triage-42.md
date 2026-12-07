## Their words

[pasted: instructions for investigating the #28 run 4 stop at native-rules on 61ee41c, about 30 lines. It said both attempts failed only because `sed -i` didn't load the rule natively, listed the log and the two kept fixtures, and summarised an independent source review. It asked me to confirm this against the spec and both transcripts, to create a linked triage issue under #28, and to propose a narrow same-baseline acceptance exception: keep the FAIL logs, record native-rules as a completed diagnostic rather than a PASS, verify the evidence independently, keep the accepted scenarios, change no code, tests, assertions or prompts, and don't restart or rerun. It also asked me to confirm from their saved logs that secret-phrasings and isolation passed in run 4, to report for approval, to keep the baseline frozen and the work-log entries uncommitted, and to use Opus 5.5.]

## What I did

- I read `native-rules.log` and the scenario's source, and checked them against build-verification V1, the #19 row, `folder.js` and the spec (#12).
- I parsed all 14 kept transcripts in `agent-recall-fixture-3OfooT` and `agent-recall-fixture-6s9E1B`:
  - Six routes loaded the rule natively. Each did it once, as `nested_memory` after the tool result, with the HTML comment only in `rawContent` (V3 holds).
  - In the `sed -i` session, the command ran (a non-error result, the file rewritten at that time) and nothing loaded. The substitution changed no text, because the earlier Edit session had already changed `alpha`.
- I confirmed folder-scope's run 4 log: S3 (fallback before) and S5 (reminder after) passed 2/2, with a `sed -i` that did change the migration.
- I checked every run 4 log:
  - `secret-phrasings` passed 2/2.
  - **`isolation` did not run in run 4:** there is no log, fixture or transcript for it after 61ee41c, and 126 sessions in 16 logs is two passes of scenarios 1–17 without isolation.
  - Zero canary hits in all 126 sessions.
- I filed #42 (`needs-triage`), linked it as a sub-issue of #28 and set it to Todo on the project. The body is sanitised and I checked it against the fixtures' `.env` values: no hits.
- I ran no sessions, changed no repository file other than this entry, and committed nothing.

## Files changed

- `.worklog/2026-12-07T203346Z-run4-native-rules-triage-42.md` (this entry, uncommitted)

## Where it stands

Waiting for the person. The exception proposed in #42 needs their approval, and isolation still has to run 2/2 on 61ee41c before run 4 can count. The baseline 61ee41c is unchanged and frozen.
