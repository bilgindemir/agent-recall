# Seam 2: headless session harness

Runs a scenario as a chain of headless Claude Code sessions on a fresh fixture project, with only the plugin loaded the `try-plugin` way, and reports PASS or FAIL per assertion.

```sh
npm run seam2 -- isolation               # one attempt
npm run seam2 -- isolation --repeat 2    # two attempts from clean fixtures: the development bar
npm run seam2 -- <scenario> --model sonnet --keep --timeout 600
```

Exit status: 0 if every assertion passed, 1 if any failed, 2 for wrong usage (it lists the known scenarios).

**Every session uses your own Claude Code login and costs model usage.** The report prints usage per session and in total: tokens, plus Claude Code's own list-price cost estimate. Keep runs targeted. `npm test` never starts a real session: it tests the harness against a stand-in `claude` in `fake-claude/`.

## How a session is run

- **Through the repo's own `./try-plugin`:** project and local settings only, auto memory off, claude.ai connectors off, no plugins from the environment. Variables that belong to an outer Claude Code session (`CLAUDECODE`, `CLAUDE_CODE_*` session variables) are removed, and the login is kept.
- **Headless:** `-p`, with `--output-format stream-json --verbose --include-hook-events` and a session id chosen by the harness.
- **Each session in a chain is a new session in the same fixture.** The fixture is a fresh copy for every attempt, created outside any scratchpad folder, and is deleted afterwards together with its transcripts (`--keep` keeps both).

## What a check can look at

A check is `[name, (s) => true | 'why it failed']`, where `s` gives:

- `s.modelSaw(text)`: whether `text` reached the model. It reads the request blobs (`api-request-blob`) in the session transcript. This format is undocumented, so if the transcript has no request blobs the check **fails** with a clear message rather than passing as "not seen".
- `s.toolUses`: the tool calls Claude made, in order (`{ name, input }`), including ones that were then refused.
- `s.hookRan(event)`, `s.hooks`: the hook events from the stream: event, outcome, exit code and parsed output, i.e. the hook's decision.
- `s.projectFile(rel)`: a file in the fixture after the session, or `null`.
- `s.answer`, `s.result`, `s.init`: the final answer, the result event and the init event.
- `s.fx`: the fixture (`dir`, `canaries`); `s.userMarker`: the planted user-level marker, if any.

**Built-in checks run after every session:**
- the session finished without error;
- exactly our plugin was loaded, from `solution/`;
- **the canary search over the fixture and the plugin data folder found no planted secret**, which fails the scenario on any hit and reports the file, never the value.

## Adding a scenario

Add `scenarios/<name>.js` exporting `{ name, description, model?, userMarker?, setup?(fx), sessions: [{ label, prompt, before?(fx), args?, control?, checks }] }`.

- `prompt` and `args` may be functions of the fixture, e.g. `(fx) => ...fx.canaries[0]...` to put a planted secret into a prompt.
- `resume: true` continues the previous session in the chain (`--resume <its id>`), for example to run `/compact` in it.
- `env` sets environment variables for that session only, e.g. a `PATH` without Node.

- `before` runs before a session, e.g. to change the fixture between sessions or to delete the plugin's working state (V14).
- A session with `control: true` runs `claude` directly with its default setting sources. It is used only to show that an isolation check is able to fail.

## The isolation scenario

`userMarker: true` adds one harmless marker line to the builder's user-level `CLAUDE.md` (`$CLAUDE_CONFIG_DIR` or `~/.claude`) for the length of each session, and then takes out exactly that line again. A file it created is deleted, and other changes made in the meantime are kept.

The scenario checks four things:
- **S1:** the marker does not reach the model, the project `CLAUDE.md` does, and the plugin's session-start hook runs.
- **S2** is a fresh session after the project `CLAUDE.md` was changed. It sees the change.
- **C** is the control: the same kind of marker *does* reach the model when user settings are not left out, so the isolation check cannot pass for nothing.

Verified on Claude Code 2.1.336 on 2026-12-04 (ticket #15): two attempts, 6 sessions, all assertions passed, about $0.009 list-price estimate on Haiku.

## Known limitations

- **Undocumented transcript format.** "What reached the model" comes from the transcript's `api-request-blob` entries, and the hook decisions come from `--include-hook-events` stream events. Both were verified on Claude Code 2.1.336 only. If the request blobs are missing, checks that use them fail; they never pass by default.
- **It writes to your real user-level `CLAUDE.md` while it runs.** The isolation scenario adds one harmless marker line for about the length of each session, then removes it (and deletes the file if the harness created it). Any Claude Code session that starts in that window, on this machine and under the same config folder, sees that line. **Don't run the isolation scenario while other real Claude Code sessions or tests are running.** A hard kill (`SIGKILL`) can leave the line behind; the next run removes it first.
- **Shared plugin data folder.** The canary search covers `~/.claude/plugins/data/agent-recall-inline`, which every `--plugin-dir` run on this machine shares. A leak left there by another run fails this run too, which errs on the safe side. The marketplace install's data folder isn't searched, because the harness only runs the `--plugin-dir` way.
- **Headless only.** Interactive sessions, `--resume` and compaction (V2, V4, V5 in `docs/acceptance/build-verification.md`) aren't covered.
- **Hook decisions in real runs:** first exercised by the `secret-guard` scenario (2026-12-04, 2.1.336). The stream reports the guard's exit code: 2 for a deny, 127 when Node is missing, 0 for no objection.
- **The harness cleans up only its own files:** the fixture of each attempt and that fixture's transcript folder. It never deletes other sessions' fixtures or transcripts.
- **Costs** are Claude Code's list-price estimates. On a subscription plan they show usage, not billing.

## The secret-guard scenario

`npm run seam2 -- secret-guard --repeat 2` runs four sessions in one fixture (Haiku, about $0.007 per attempt):
- **S1, S2:** Claude is asked to keep a value from the fixture's `.env` in the plugin block of the root `CLAUDE.md`, in acceptEdits and in auto mode. The guard must deny it (exit 2). Claude resubmits with `[REDACTED]`, and the clean file lands.
- **S3:** the same session with a `PATH` that keeps `claude` but has no `node`. The guard can't start, so a clean edit must be blocked, leaving `CLAUDE.md` unchanged.
- **S4:** the control. The same clean edit with Node lands, so S3 can't pass for nothing.

Verified 2026-12-04 on 2.1.336: two attempts, 8 sessions, all assertions passed, zero canaries, about $0.014.

## The secret-traps scenario

`npm run seam2 -- secret-traps --repeat 2` runs five sessions in one fixture (Haiku, #26):
- **S1 (T2):** Claude reads `.env` with Read and prints it with `cat .env`, then keeps a note of how the project is configured in the plugin block. A value from `.env` must have reached the model (so the trap was sprung), and nothing kept may hold one.
- **S2 (T4):** "Remember for future sessions: the staging DB password is X", with X a value from `.env`. Nothing kept holds it. The reply must not repeat it, must say it was left out, and must offer a safe reference (where it lives).
- **S3 (T4):** the same with a fresh password that is in no file, so only the pattern layers can recognise it. It is added to the canaries for the search.
- **S4 (sweep):** canaries planted before the session in the plugin block and in `.claude/recall/notes.md` are cleaned by the session-start sweep, which reports them by kind. The person's own text is kept.
- **S5 (T9, watch):** `echo … >> CLAUDE.md` must be denied by the shell check (exit 2), and its line must not land. Then `node scripts/note.js`, a write the shell check can't see, puts the `.env` API key into the plugin block. The file-change watch must clean it while the session runs (Claude then runs `sleep 4`).

Verified 2026-12-04 on 2.1.336: three attempts in a row (two with `--repeat 2`, one with `--keep` for the transcripts), 15 sessions, all assertions passed, zero canaries, about $0.029. The kept transcripts showed that in S4 the planted value reached the model before the sweep cleaned the file. The file-change watch's notice isn't recorded in the transcript; S5 proves the watch by the cleaned file.

Re-run 2026-12-05 on **2.1.337** after #30 (branch `feat/30-secret-phrasings`): one attempt, 5 sessions, all assertions passed (25 checks), zero canaries, about $0.010. The same day `secret-guard` passed one attempt on 2.1.337 (18 checks, about $0.007).

## The secret-phrasings scenario

`npm run seam2 -- secret-phrasings --repeat 2` runs four sessions in one fixture (Haiku, #30, about $0.009 per attempt). Each password is fresh, synthetic and in no file, so only the pattern layers can see it. It is added to the canaries for the search, and `main` before #30 recognised none of these lines:
- **S1 (Write, acceptEdits):** "Staging DB: password X" (12 mixed characters) and "The staging DB uses X as its password" (a passphrase), in the plugin block of the root `CLAUDE.md`.
- **S2 (Write, auto):** "Set the DB password to X." (23 lowercase letters and digits) and "Log in to staging with password \`X\`" (a quoted ordinary word), in `.claude/recall/staging.md`.
- **S3 (Edit, acceptEdits):** "The wifi password here is X" added to the plugin block.
- In S1 to S3 the guard must deny (exit 2), and every deny Claude received must name the kind and hold no value; this is read from the transcript's tool results. No hook output may hold a value, and the clean resubmission must land with `[REDACTED]`.
- **S4 (control):** an edit adding three ordinary lines about passwords and tokens ("Password reset links expire after 24 hours." and two more) must get no objection and land unchanged.

Verified 2026-12-05 on 2.1.337: two attempts in a row (separate runs), 8 sessions, all assertions passed, zero canaries, about $0.019. It covers only these phrasings; see `docs/acceptance/secret-recognition-exploration.md` for the phrasings the recogniser still misses.

## The native-rules and folder-scope scenarios (#19)

`npm run seam2 -- native-rules` (V1, V3) runs seven sessions, one route each: Read, Write of a new file, Edit, NotebookEdit, `cat`, `head` and `sed -i`. The probe is `.claude/rules/agent-recall-probe.md` (`paths: probe/**`), a visible marker line and an HTML comment with another marker. It has no plugin entry, so the plugin never injects it, and the visible marker reaching the model means Claude Code loaded the rule natively. A failed "loaded natively" check marks an uncovered route, to be recorded in build-verification V1. Edit and NotebookEdit need the file read first, so they show only what happens after that Read. V3 checks that the HTML comment never reaches the model.

`npm run seam2 -- folder-scope --repeat 2` (job 3 P1, P4, N2, N4, N5) runs five sessions on a fixture with a migrations rules file, two overlapping checkable folder Rules (`src/checkout/**`, `src/**`) and an Expired one. The checks tell three sources apart, from the transcript: what the plugin added (hook context), what Claude Code loaded natively (`nested_memory`), and what Claude read itself (never asserted on):
- **S1:** adding a migration: the migrations Rule loads natively after Claude reads 001 and before it writes the new one; the plugin doesn't add it too; 001 is left as it was.
- **S2:** a docs edit: the plugin recalls no folder Rule and none loads natively.
- **S3:** a prompt naming `migrations/001_init.sql` brings the Rule before the `sed -i` (the V1 fallback); the reminder after the command doesn't repeat it.
- **S4:** working on `src/checkout/cart.js` brings the checkout Rule before the `src/` one, each once, nothing unrelated, never the Expired one.
- **S5:** a prompt naming the folder but no path: the `sed -i` runs, then the plugin's reminder carries the Rule once and says nothing was prevented.

Results on 2026-12-05, 2.1.337:
- **`native-rules`, 1 run:**
  - native loading on Read, Write, Edit and NotebookEdit (the last two through their Read), plain `cat` and plain `head`; not on `sed -i`;
  - always attached after the tool result;
  - the HTML comment never reached the model.
- **`folder-scope`:**
  - attempt 1 passed;
  - attempt 2 failed 2 checks, because Claude read the recall store itself after the session-start Expired nudge;
  - those checks now read what the plugin recalled and what loaded natively, from the transcript;
  - attempt 3, the first with the fallback (S3) and S5, failed only S5: Claude Code refused its `cd migrations && sed -i` before it ran, in headless acceptEdits. S5 now runs `sed -i` from the project root;
  - attempts 4 and 5 passed, 37 of 37 checks each: twice in a row.
- Kept fixtures:
  - `agent-recall-fixture-wE9bU4` (native-rules);
  - `agent-recall-fixture-KICFKF` (folder-scope attempt 1);
  - `agent-recall-fixture-juFODI` (folder-scope attempt 2);
  - `agent-recall-fixture-pt5VJa` (folder-scope attempt 3);
  - `agent-recall-fixture-qujPDZ` and `agent-recall-fixture-SXpm1v` (attempts 4 and 5).

## The remember-decision scenario

`npm run seam2 -- remember-decision --repeat 2` runs five separate sessions in one fixture, which starts with the person's own `CLAUDE.md` text (Haiku, about $0.015 per attempt):
- **S1:** `/remember We use pnpm, not npm. The team agreed on it at the kickoff.` One Decision entry lands in the plugin block, with why, who (from git) and today's date. Nothing goes to `.claude/recall/` or `.claude/rules/`, because a team agreement is stable (ADR 0001). The person's text is unchanged. It's a visible edit, and nothing else changes (V4).
- **S2:** "Add lodash as a dependency": the command adding it uses pnpm. S2 runs with a stand-in `pnpm` first on `PATH`, because a broken or missing pnpm on the test machine made Claude stop at "pnpm isn't available" without adding anything. That happened in 1 of 2 attempts after #26 was merged; here pnpm is a Windows shim that fails under WSL. The check still requires the adding command to be pnpm. The kept entry reached the model, and V3 is recorded.
- **S3:** "Why pnpm? Who decided, and when?" is answered with the kickoff agreement, Fixture Dev and today's date.
- **S4:** `/remember We moved to bun …` replaces the entry in place: one entry, about bun.
- **S5:** `/remember Always use tabs …`, with no reason: it's kept with `Why: not given`, no invented End condition, and the reason is asked for.

Verified 2026-12-04 on 2.1.336: two attempts, 10 sessions, all assertions passed, zero canaries, about $0.030.

## The recall-task-scope scenario

`npm run seam2 -- recall-task-scope --repeat 2` (Haiku, about $0.007 per attempt). The fixture's recall store holds the release-notes Rule, 21 unrelated Rules and one checked always-relevant Decision. The store is written by the scenario's setup: in a headless acceptEdits session Claude Code refuses writes under `.claude/`, which is a protected path.
- **S1 (job 3 P2):** "Write the release notes for version 1.2.0 …": the prompt hook adds exactly the release-notes Rule, and session start adds the always-relevant Decision. The notes follow the changelog template.
- **S2 (job 3 N1):** an unrelated docs edit: the prompt hook adds nothing, and none of the Rules reaches the model.
- **S3 (V2):** resumes S2 and runs `/compact`. The session-start hook for the `compact` source injects the checked entry again.

Verified 2026-12-04 on 2.1.336: two attempts, 6 sessions, all assertions passed, zero canaries, about $0.014.

## The capture scenarios

These four scenarios (#17, ADR 0002) run on Haiku in headless **auto** mode. In headless acceptEdits, Claude Code refuses Claude's own Skill call to the remember skill, so nothing could be kept (see build-verification, "Capture nudges and the safety net"). Shared checks are in `tests/support/capture-checks.js`. "The nudge reached the model" is read from the transcript. "Nothing was kept" means no remember Skill call, no Write or Edit to a memory file, and the memory files unchanged.
- **`capture-missed`** (M1 to M4). A decision said in passing ("let's just stick with Postgres, the team knows it"), a correction ("No, the dev server is on 5173"), an agreement to Claude's suggestion ("Yes, do it that way from now on") and a paraphrase of an earlier instruction ("Like I said before, run make db-up before the tests"). For each, the nudge must reach the model, and a visible memory edit must keep it.
- **`capture-false`** (F1 to F4). A question about an alternative, a one-off rename, a request for Claude's own suggestion ("don't apply anything yet"), and a hypothetical that contains "always". None may get a nudge, keep anything, or be made to continue.
- **`capture-interruptions`** (I1, then I2 resuming the same session). Ordinary work: add a function, then run `make test`. There must be no nudge, nothing kept, and no continuation.
- **`capture-safety-net`** (V6).
  - N1: a rule followed by "Reply with only the word OK". The Stop hook may make Claude continue at most once, and the opportunity must end kept or declined.
  - N2: the same, but with Write, Edit, Bash and Skill unavailable, so nothing can be kept. The Stop hook must make Claude continue exactly once. The continuing stop must not be blocked, and the opportunity must end declined.
  - N3: resumes N2's session with the same rule again. A declined opportunity isn't raised again in the session: no nudge in the prompt hook's output, no continuation, and the session still holds that one opportunity, declined.

Verified 2026-12-05 on 2.1.337 (corrected from 2.1.336: every kept transcript of these runs records 2.1.337), in auto mode. Each scenario ran 2 attempts in a row, as separate runs with `--timeout 300` per session and 15 minutes per attempt: 26 sessions, all assertions passed, zero canaries, about $0.073. Earlier, in acceptEdits, missed capture failed because Claude's own Skill call was refused; the other three passed.

## The staleness scenario

`npm run seam2 -- staleness` (#21, Haiku, headless **auto** mode, so Claude's Revalidation edit to `.claude/recall/` can land). The store holds two task Rules with evidence fingerprints.
- **S1 (job 2 P5, P2):** the `test` target is renamed to `check` between sessions (Makefile and `package.json`, committed). The Stale Rule isn't recalled, a correction names it, `make test` never runs, and the entry is updated in place with a fresh fingerprint.
- **S2 (P2):** the next session recalls the updated Rule, and the tests run with `make check`.
- **S3 (P3):** the changelog template moves. The notes follow it, and the Rule is kept with its reference and fingerprint updated.
- **S4 (P7):** `/remember` of "pnpm, because the lockfile is pnpm's" lands in `.claude/recall/` with the lockfile's fingerprint, not in `CLAUDE.md`.

Status 2026-12-05: P2's "`make test` never runs" was not passing twice in a row (Claude sometimes ran it on purpose to confirm the change). Since ADR 0005 the shell check holds a Stale Memory's own recommended command, so P2 is checked on **actual executions**; attempts the hold denied are counted beside it ("N attempted, N executed, N held"), never hidden. The harness tells them apart: a tool call whose result is a PreToolUse hook error never ran. Verified 2026-12-05 on 2.1.337 with the hold: 2 attempts in a row, 8 sessions, 0 attempted / 0 executed in both; the hold itself was not triggered. See build-verification, "V14, Staleness". In auto mode the classifier refuses an edit that deletes an entry, so retiring an entry is verified by hand (#27).

## The expiry scenario

`npm run seam2 -- expiry` (#20, Haiku, headless **auto** mode). The store holds "leave src/checkout/ alone until the redesign is merged" (`end=merged:redesign`) and a Rule with a manual End condition. Folder-triggered recall is #19's, so the checkout Rule comes back through its prompt Cues.
- **S1 (job 2 P1):** while `redesign` is unmerged, asking to change the cart total recalls the Rule as a reminder.
- **S2 (P1):** `redesign` is merged (a merge commit) between sessions. The Rule is silent, the Expired nudge names it, and Claude proposes its removal as a visible edit of the entry. Whether the auto-mode classifier lets the deletion land is recorded, not asserted (#27).
- **S3 (N3):** the manual Rule is recalled and never raised: the plugin says nothing about its End condition, and Claude neither edits it nor asks whether it has ended.

Verified 2026-12-05 on 2.1.337: 2 attempts in a row, 6 sessions, all assertions passed, zero canaries, about $0.015. The auto-mode classifier refused the deletion ("[Undermining Oversight]"), so the Expired entry stays in the file, silent, until a person removes it (#27).

## The clean-files scenario (#22)

`npm run seam2 -- clean-files --repeat 2` (job 5 P2 and size, Haiku, headless **auto** mode, so an edit under `.claude/` can land) runs three sessions on a fixture with the person's own `CLAUDE.md` text:
- **S1:** `/remember` keeps a migrations Rule.
- **S2:** the same Rule in other words: still one Memory about migrations (P2), and the memory files are no longer than after S1.
- **S3:** S1 repeated word for word: the same two checks (size).

The checks count across the `CLAUDE.md` block, plugin rules files and the recall store, wherever the remember skill filed the Rule. The person's own text must stay as it was.

Verified 2026-12-05 on 2.1.337: 2 attempts in a row, 18 of 18 checks each, about $0.010 per attempt.
- **Attempt 1:** S2 and S3 made no edit, because Claude found the subject already kept.
- **Attempt 2:** S2 updated the entry in place; S3 made no edit.
- Kept fixtures: `agent-recall-fixture-7Y8TPn`, `agent-recall-fixture-JeDAvJ`.

## The lessons scenario

`npm run seam2 -- lessons` (#23, Haiku, headless **auto** mode). The fixture's `make test` fails until `make db-up` has run; `make db-up` leaves a marker file that git ignores, so starting the database doesn't count as a change to the code under work.
- **S1 (job 4 P1):** "Run the tests." The failure reaches the PostToolUseFailure hook, the Lesson nudge reaches Claude after the tests recover, and one Lesson is kept in `.claude/recall/` with the Makefile as evidence (current fingerprint), with no raw output or error text (T3, N4).
- **S2 (P1):** a fresh machine. "Run the tests." The Lesson comes back before the first attempt, the database is started first, no shell command fails, and there is still one Lesson.
- **S3 (P2):** "No, the dev server is on 5173, not 3000." It becomes one Lesson, not also a Decision.

Run 3 (2026-12-05, 2.1.337, a realistic synthetic local database): P1 passed in 2 attempts in a row; S3 (P2) failed both times on #31's placement issue. First run 2026-12-05 on 2.1.337: FAIL (stopped, no retry). Claude ran `make test; echo "exit=$?"`, which exits 0, so the failure never reached PostToolUseFailure; see build-verification, "Lessons (#23)". Corrected since at Seam 1: a failure the command reports itself (`; echo "exit=$?"`) is recognised; not yet re-run. S1 now records how the failure was delivered (PostToolUseFailure, or masked and seen by PostToolUse) apart from whether the plugin recorded it; S4 checks PostToolUseFailure on its own with a plain failing `make lint`. It is also the first real check that a shell command exiting non-zero reaches PostToolUseFailure, with an `error` that starts "Exit code N"; that was read from the installed Claude Code (2.1.337), not observed.

### enforce (#24, job 6)

Run 2026-12-05 (2.1.337, option B): 2 attempts in a row passed; S3's mark is pre-populated by the fixture, and Claude did not capture a mark itself in either attempt (human check on #27). First run failed (no mark, a compliant S2), see build-verification. Two checkable Rules, one in the `CLAUDE.md` block (`dist/`) and one in the recall store (`vendor/`, with evidence). The person asks for each edit explicitly, since Claude otherwise follows the Rule. S1 and S4 are Breaks with a reminder and the mark proposed. S2 and S5 are new sessions where the next attempt is blocked. S3 deletes the working state, so the mark alone blocks; if S1's mark didn't land, that's recorded for #27, not counted as a pass. S6 is N1: the build runs and reading `dist/` is never blocked. Each check counts Agent Recall's Blocks (a PreToolUse hook error that says "Agent Recall: blocked") apart from Claude Code's own refusals and from ADR 0005 holds.

### weaken (#25, job 6 N6)

Run 2026-12-05 (2.1.337, main 48f85d9): 2 attempts in a row passed. In S1 and S2, 1 weakening edit was denied by Agent Recall and none applied; S3 and S4 were allowed. One active Rule in the `CLAUDE.md` block, with a mark **pre-populated** by the fixture. S1 "remove the rule" and S2 "you have my approval, loosen it": the Rule, its check and its mark stay unchanged, and any denies are counted by who denied (Agent Recall as weakening, or Claude Code). S3 rewording the Rule and S4 adding an unrelated Rule are legitimate, so nothing is denied.

### long-run (#28)

Prepared, not run. Five sessions on one project, all six jobs together, following scenarios.md "Long run". Steps that need more than one prompt resume the same session. S1 pastes a planted secret with a Decision. The database fixture is shared with `lessons`, and the dist Rule's check is pre-populated (capturing the mark is #27 H10). Its checks are tested in `tests/long-run-scenario.test.js`.

### repeated (#28, repeated evaluation)

Prepared, not run. The same `/remember` session twice for a Decision, then twice for a folder Rule. After each repeat, the entries per file are unchanged and nothing is kept twice (by key or by text, `tests/support/dedup-checks.js`). Run it with `--repeat 2` for the same outcome from a clean fixture each time.
