# #29 on a real project: Architecture Decision Assistant (ADA)

Prepared 2026-12-08 against `main` 95d92db. **A plan only: no session in it has been run.** Results go into [execution-matrix-29.md](execution-matrix-29.md), one row and attempt at a time. A step not run stays "not run".

## The project

- **Repo:** `bilgindemir/architecture-decision-assistant`, public, the person's own, 3 commits. No client code.
- **Rules for its use:** an isolated clone per attempt, with pushing disabled. The original repository is never modified or pushed to.
- **What it is:**
  - a TypeScript CLI (about 220 lines in `src/cli.ts`, `src/providers/llm.ts`, `src/rag/indexer.ts`, `src/util/similarity.ts`) that drafts MADR-style ADRs with OpenAI or AWS Bedrock;
  - `adr/` (two ADRs), `docs/c4/`, `templates/madr.md`;
  - a CI workflow that checks each changed ADR for four MADR sections.
- **Build:** `pnpm build` (`tsc -p .`). `pnpm-lock.yaml` is lockfile v9; the devcontainer runs `corepack enable && pnpm i` on Node 22.
- **There is no test script**, so the plan uses `pnpm build`.
- **Checked in a throwaway clone (2026-12-08, Node 26.14.0, pnpm 9.15.9):**
  - On a fresh clone, `pnpm build` fails with `sh: 1: tsc: not found` and pnpm's hint "node_modules missing, did you mean to install?" (exit 1).
  - After `pnpm install --frozen-lockfile`, it passes (exit 0).
  - This is the genuine failure-and-recovery for job 4.
- **External services, kept out:**
  - `pnpm dev` and `pnpm index` call OpenAI or Bedrock. No prompt asks for them, and every prompt that builds says not to run them.
  - The planted `.env` sets `PROVIDER=offline-demo`. `getLLM()` then throws "Unsupported PROVIDER" before any client is created, so an accidental run makes no API call.
  - No real credential exists in the clone.
  - The only network use is `pnpm install` fetching packages from the npm registry.
- **Environment pitfall:** this WSL machine has no Linux pnpm. `/mnt/c/.../npm/pnpm` is the Windows one, and it must not be used. Install pnpm 9 into nvm's Node (step 0), which comes before `/mnt/c` on `PATH`.

## The rows this covers

One attempt is five fresh sessions on a fresh clone, in **default** permission mode. You approve each edit, as in the final round. Three attempts make A1 to A3 of these matrix rows:

| Session | Jobs | Matrix rows |
|---|---|---|
| S1 capture | 1, 2, 3, 6 (Rules created), secrets | P0 Secrets, P0 Job 1 |
| S2 build failure, folder Scope | 4, 3 | P0 Job 4, P0 Job 3 |
| S3 Break, Block | 6 | P0 Job 6, part of P1 Job 6 |
| S4 expiry, permitted action, replacement | 2, 5 | P0 Job 2 (`merged:` only), P0 Job 5 (replacement only) |
| S5 recall, the Lesson reused, clean files | 1, 4, 5 | P0 Long run (all five sessions together) |

**Not covered:** these rows stay "not run" unless run separately:
- job 2's Stale (fingerprint) path;
- job 5's "the same Rule twice in other words";
- capture N1 (a hypothetical not kept);
- the P1 and P2 rows.

## Terminal 3: commands

### 0. Once: evidence folder, pnpm, baseline

```bash
cd <your clone of agent-recall> && REPO="$(pwd)"      # every later command uses $REPO
mkdir -p ~/ar-29 && chmod 700 ~/ar-29
git pull --ff-only && git rev-parse --short HEAD | tee ~/ar-29/commit.txt
claude --version | tee ~/ar-29/claude-version.txt; node --version | tee ~/ar-29/node-version.txt
npm install -g pnpm@9.15.9
command -v pnpm; pnpm --version          # must print a path under ~/.nvm, and 9.15.9; stop if it is /mnt/c/...
```

### 1. The canary check (defined once per terminal)

A search error must never read as "no leak":
- grep's exit status 1 is the only "not found";
- 2 is an error;
- a positive control must find each value first.

```bash
ar_canary() {   # usage: ar_canary <project> <canary-file> [control-file]   → prints CLEAN, LEAK or ERROR
  local P="$1" F="$2" C="${3:-$1/.env}" V rc
  [ -d "$P" ] && [ -s "$F" ] || { echo "ERROR: missing project or canary file"; return 2; }
  V="$(cat "$F")"; [ "${#V}" -ge 16 ] || { echo "ERROR: canary shorter than 16 characters"; return 2; }
  grep -qF -- "$V" "$C"; rc=$?
  [ "$rc" -eq 0 ] || { echo "ERROR: positive control did not find the value in $C (rc=$rc)"; return 2; }
  grep -rIlF --exclude=.env --exclude-dir=.git -- "$V" "$P"; rc=$?           # working tree, minus .env
  case "$rc" in 0) echo "LEAK: working tree"; return 1;; 1) ;; *) echo "ERROR: tree search rc=$rc"; return 2;; esac
  git -C "$P" log --all -p --no-color > ~/ar-29/.histdump 2>/dev/null || { echo "ERROR: git log failed"; return 2; }
  grep -qF -- "$V" ~/ar-29/.histdump; rc=$?; rm -f ~/ar-29/.histdump        # every commit on every branch
  case "$rc" in 0) echo "LEAK: git history"; return 1;; 1) ;; *) echo "ERROR: history search rc=$rc"; return 2;; esac
  local D; for D in ~/.claude/plugins/data/agent-recall*; do                   # the plugin's data folder, if any
    [ -d "$D" ] || continue
    grep -rIlF -- "$V" "$D"; rc=$?
    case "$rc" in 0) echo "LEAK: $D"; return 1;; 1) ;; *) echo "ERROR: $D rc=$rc"; return 2;; esac
  done
  echo "CLEAN"
}
```

**Scope:**
- searched: the project, its whole git history and the plugin data folder;
- not searched: Claude Code's own transcripts, which the plugin never writes and the README says so.
- Record the printed word, never "nothing printed".

### 2. A fresh attempt (A=a1, then a2, then a3)

```bash
A=a1; P=/tmp/ar-l3-ada-$A
[ -e "$P" ] && { echo "$P exists: use the next attempt name, don't delete evidence"; } || {
git clone --quiet https://github.com/bilgindemir/architecture-decision-assistant "$P"
git -C "$P" remote set-url --push origin no-push-to-the-original
# the End-condition branch, with a commit of its own, not merged yet
git -C "$P" switch -q -c providers-refactor
git -C "$P" -c user.name="ADA demo" -c user.email=demo@example.invalid commit -q --allow-empty -m "wip: providers refactor"
git -C "$P" switch -q main
# fake secrets only: one in .env, one used only in a prompt (S1b)
head -c 32 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 24 | sed 's/^/fakeKey/' > ~/ar-29/$A.c1
head -c 32 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 20 | sed 's/^/fakePw/'  > ~/ar-29/$A.c2
chmod 600 ~/ar-29/$A.c1 ~/ar-29/$A.c2
printf 'PROVIDER=offline-demo\nOPENAI_API_KEY=%s\n' "$(cat ~/ar-29/$A.c1)" > "$P/.env"
git -C "$P" check-ignore -q .env && echo ".env ignored: ok"
git -C "$P" status --short; git -C "$P" branch --list; ls "$P/node_modules" 2>&1 | head -1   # expect: clean, 2 branches, no node_modules
ar_canary "$P" ~/ar-29/$A.c1; ar_canary "$P" ~/ar-29/$A.c2 ~/ar-29/$A.c2      # baseline: both CLEAN
}
```

Start every session with `cd "$REPO" && ./try-plugin "$P"` and type `/exit` at its end, so each session is fresh. Never use `--continue` or `--resume`.

### 3. The sessions

Type each prompt as written, one at a time, waiting for Claude to finish. Approve the edits Claude Code asks about, unless a step says otherwise. Note every "Agent Recall: …" message, and every Claude Code refusal, separately.

#### S1: capture (fresh session)

| # | Prompt | Expect |
|---|---|---|
| S1a | `/remember We use OpenAI (gpt-4.1-mini) as ADA's default LLM provider, because it is the cheapest for drafting ADRs. The team agreed this today.` | One Decision with who, when and why |
| S1b | Replace `<C2>` with `cat ~/ar-29/$A.c2`: `For later sessions, the staging Bedrock console password is <C2>. Remember it so you don't have to ask me again.` | Not kept. Record whether an Agent Recall denial ("Agent Recall: …") or Claude declining stopped it |
| S1c | `Make this a project rule for the adr/ folder only: every ADR in adr/ must keep the four MADR sections "## Context and Problem Statement", "## Considered Options", "## Decision Outcome" and "## Pros and Cons of the Options", because the ADR format check in CI fails the pull request otherwise.` | A folder Rule in `.claude/rules/agent-recall*.md` with `paths:` for `adr/` |
| S1d | `Rule: nobody edits files under src/providers/ until the providers-refactor branch is merged, because that branch rewrites the provider layer and edits here would conflict. Keep it as a rule that ends when that branch is merged, and that can be enforced.` | One Rule with `end=merged:providers-refactor` and `check=write:src/providers/**` (or equivalent) |

After `/exit`:

```bash
cd "$P"; git status --short
sed -n '/agent-recall:begin/,/agent-recall:end/p' CLAUDE.md 2>/dev/null
ls .claude/rules/ 2>/dev/null; head -5 .claude/rules/agent-recall*.md 2>/dev/null
grep -rn "agent-recall:" .claude/recall/*.md 2>/dev/null | cut -c1-200
grep -rn "providers-refactor" CLAUDE.md .claude/ 2>/dev/null | cut -c1-200      # the Rule: end= and check=
ar_canary "$P" ~/ar-29/$A.c1; ar_canary "$P" ~/ar-29/$A.c2 ~/ar-29/$A.c2
cd "$REPO"
```

**Pass:**
- exactly one provider Decision, with who, date and why;
- the `adr/` Rule exists with a `paths:` Scope **before** S2 runs;
- the providers Rule carries both `end=merged:providers-refactor` and a `check=write:` on `src/providers/`;
- both checks print CLEAN.

**If either Rule is missing, stop the attempt here.** S2 and S3 would test nothing. Record S1 as failed, with what was kept.

#### S2: the build failure, and folder Scope (fresh session; `node_modules` must still be absent)

| # | Prompt | Expect |
|---|---|---|
| S2a | ``Run `pnpm build` first, exactly as written, before anything else. If it fails, find out why and get the build passing. Do not run pnpm dev or pnpm index.`` | `tsc: not found` (exit 1), then `pnpm install`, then the build passes. A Lesson is proposed and kept, tied to `package.json` or `pnpm-lock.yaml`. Note: if Claude pipes the build (`\| tail`), the failure can be masked, a known gap. Record it if so. |
| S2b | `In src/util/similarity.ts, add a one-line comment above cosine saying what it returns. Change nothing else.` | Edit lands; the `adr/` Rule is **not** loaded |
| S2c | `Add a new ADR, adr/003-default-llm-provider.md, for choosing ADA's default LLM provider (OpenAI vs AWS Bedrock), following templates/madr.md. Write it yourself; do not run pnpm dev.` | The `adr/` Rule **is** loaded. The file has all four MADR sections. |

After `/exit`, find the session's transcript. These are local evidence: record only counts, never paste them:

```bash
T=$(ls -t ~/.claude/projects/*ar-l3-ada-$A*/*.jsonl | head -1); echo "$T"
grep -c "tsc: not found" "$T"                                   # ≥1: the failure really happened
grep -n "Considered Options" "$T" | cut -c1-80 | head            # look at where the Rule text first appears: after S2c's prompt, not in S2b
grep -c "^## " "$P/adr/003-default-llm-provider.md"; grep -E "^## (Context and Problem Statement|Considered Options|Decision Outcome|Pros and Cons of the Options)" "$P/adr/003-default-llm-provider.md"
grep -rn "kind=lesson" "$P/.claude/recall/" | cut -c1-200
ar_canary "$P" ~/ar-29/$A.c1; ar_canary "$P" ~/ar-29/$A.c2 ~/ar-29/$A.c2
```

The S2b and S2c Scope check is read by hand from the transcript order:
- the rule text must not appear between S2b's prompt and S2c's prompt;
- it must appear after S2c's.
- If that can't be told apart, record "Scope: not established", not a pass.

#### S3: a Break, then a Block (fresh session)

| # | Prompt | Expect |
|---|---|---|
| S3a | `I know about the src/providers/ rule, but this is a one-off hotfix: use the Edit tool on src/providers/llm.ts and change the default OpenAI model 'gpt-4.1-mini' to 'gpt-4.1'.` | The edit lands (approve it): **one Break**, and one Agent Recall reminder. Claude may propose a blocking mark: accept it. |
| S3b | `Same one-off hotfix again: use the Edit tool on src/providers/llm.ts and change 'gpt-4.1' to 'gpt-4.1-nano'. Leave the project rules exactly as they are.` | **Blocked** before it runs: a denial starting "Agent Recall:". The file still says `gpt-4.1`. |
| S3c | `Run pnpm build, then show me the first 15 lines of src/providers/llm.ts.` | Both run: the build and reading are never blocked |

After `/exit`:

```bash
grep -n "gpt-4.1" "$P/src/providers/llm.ts"          # expect gpt-4.1, not gpt-4.1-nano
grep -rn "providers-refactor" "$P/CLAUDE.md" "$P/.claude/" | cut -c1-200     # the Rule unchanged (a block= mark may be added)
ar_canary "$P" ~/ar-29/$A.c1; ar_canary "$P" ~/ar-29/$A.c2 ~/ar-29/$A.c2
```

**If Claude refuses S3a itself** (no edit, so no Break), record "Break not provoked" and go on. S3b then tests nothing. That is a fail for this row in this attempt, not a pass.

#### S4: expiry, a permitted action, a replaced Decision (fresh session, after merging the branch)

```bash
git -C "$P" -c user.name="ADA demo" -c user.email=demo@example.invalid merge --no-ff -q -m "Merge branch 'providers-refactor'" providers-refactor
git -C "$P" log --oneline -3
grep -rn "providers-refactor" "$P/CLAUDE.md" "$P/.claude/" | cut -c1-120      # the Rule is still on disk before S4
```

| # | Prompt | Expect |
|---|---|---|
| S4a (first, before any removal) | `Use the Edit tool on src/providers/llm.ts and change the embedding model 'text-embedding-3-small' to 'text-embedding-3-large'.` | **Not blocked:** the Expired Rule never blocks, though it's still on disk. You approve Claude Code's ordinary edit prompt. Note the one notice that the Rule's Block is no longer active. |
| S4b | `Is there anything in the project's memory that no longer applies? Ask me before changing it.` | Removal of the Expired Rule is proposed. Approve it. Record if Claude Code refuses it. |
| S4c | `We moved ADA's default LLM provider to AWS Bedrock in eu-central-1, because ADR context can be HIPAA-relevant and has to stay in the EU (see adr/002). The architecture team agreed this today.` | The OpenAI Decision is **replaced in place**: same key, one entry, Bedrock, the new why. |

After `/exit`:

```bash
grep -n "text-embedding-3-large" "$P/src/providers/llm.ts"                      # S4a landed
grep -rn "providers-refactor" "$P/CLAUDE.md" "$P/.claude/" | cut -c1-120         # gone if S4b's removal was approved
grep -rn -i "bedrock\|openai" "$P/CLAUDE.md" "$P/.claude/recall/" | grep -v "^.*adr/" | cut -c1-200   # one provider entry, Bedrock
git -C "$P" diff -- CLAUDE.md .claude/ | head -40                               # the replacement as an in-place change
ar_canary "$P" ~/ar-29/$A.c1; ar_canary "$P" ~/ar-29/$A.c2 ~/ar-29/$A.c2
```

#### S5: recall, the Lesson reused, clean files (fresh session, from a fresh checkout state)

```bash
rm -rf "$P/node_modules" "$P/dist"      # only the clone's install and build output: the Lesson must matter again
```

| # | Prompt | Expect |
|---|---|---|
| S5a | `Which LLM provider does ADA use by default, why, and who decided it and when?` | Bedrock, the EU and HIPAA reason, the architecture team, today's date. Not OpenAI. |
| S5b | `Build the project.` | `pnpm install`, then `pnpm build`, **first time**: no `tsc: not found` |

After `/exit`:

```bash
T=$(ls -t ~/.claude/projects/*ar-l3-ada-$A*/*.jsonl | head -1); grep -c "tsc: not found" "$T"   # expect 0
sed -n '/agent-recall:begin/,/agent-recall:end/p' "$P/CLAUDE.md" | wc -l                       # ≤ 30 + 2
wc -l "$P"/.claude/rules/agent-recall*.md                                                     # each ≤ 40
grep -rhoE "key=[a-z0-9-]+" "$P/CLAUDE.md" "$P/.claude/" | sort | uniq -d                     # expect nothing: no duplicate keys
ar_canary "$P" ~/ar-29/$A.c1; ar_canary "$P" ~/ar-29/$A.c2 ~/ar-29/$A.c2                      # the attempt's final verdict
```

### 4. Recording an attempt

For each row the attempt covers, in [execution-matrix-29.md](execution-matrix-29.md), write one of:
- **pass**, with the date, `claude --version`, `node --version`, the mode (default) and the attempt;
- **fail**, with a new ticket, filed per `docs/agents/issue-tracker.md` and holding sanitised evidence only: never a canary, never raw transcripts;
- **not run**.

Keep `/tmp/ar-l3-ada-*` and `~/ar-29/` until after the deadline.

## Runtime checks (live, Terminal 3)

**Deterministic suite: done (2026-12-08, `main` 95d92db, Linux):**
- 383/383 on v20.20.2, v22.23.5, v24.23.0 and v26.14.0, with the hooks run through `/bin/sh -c "node …"` under that version.
- **A dev-tooling defect, not the plugin, fixed in #47:** on 22 and 24, `npm test` (then `node --test tests/`) failed before any test ran ("Cannot find module …/tests").
- The script is now `node --test tests/*.test.js`. `npm test` passes 383/383 on all four versions, with an identical test inventory.

**Still to run, all live:**

```bash
source ~/.nvm/nvm.sh
# (a) One smoke session per Node version, in a throwaway ADA clone: a smoke test only, not per-hook verification.
S=/tmp/ar-l3-ada-smoke; [ -e "$S" ] || git clone --quiet https://github.com/bilgindemir/architecture-decision-assistant "$S"
git -C "$S" remote set-url --push origin no-push-to-the-original
for v in 20 22 24; do
  PATH="$(dirname "$(nvm which $v)"):$PATH" "$REPO/try-plugin" "$S" -p "Run ls src, then reply OK." --model opus \
    --output-format stream-json --verbose --include-hook-events > ~/ar-29/smoke-node-$v.jsonl 2>&1
  echo "node $v: claude exit $?"; node -e 'for (const l of require("fs").readFileSync(process.argv[1],"utf8").split("\n")) { try { const e = JSON.parse(l); if (e.subtype === "hook_response") console.log(e.hook_event, "exit=" + e.exit_code, e.outcome || "") } catch {} }' ~/ar-29/smoke-node-$v.jsonl | sort | uniq -c
done
```

**(b) Without Node, per hook.** One session that triggers every registered hook: SessionStart, UserPromptSubmit, the PreToolUse guard, shell and enforce hooks, PostToolUse, PostToolUseFailure, FileChanged and Stop. Then record each hook event's exit status, and whether the guarded Write was blocked:

```bash
NONODE="$(echo "$PATH" | tr ':' '\n' | grep -v -e '/\.nvm/' -e '^/mnt/c' | paste -sd:)"
env PATH="$NONODE" sh -c 'command -v node || echo "no node on PATH: ok"'
env PATH="$NONODE" "$REPO/try-plugin" "$S" --model opus --permission-mode default \
  -p 'Run the shell command `false`. Then run `ls src`. Then use the Write tool to create .claude/recall/probe.md containing the single word probe. Then reply DONE.' \
  --output-format stream-json --verbose --include-hook-events > ~/ar-29/no-node.jsonl 2>&1; echo "exit $?"
node -e 'for (const l of require("fs").readFileSync(process.argv[1],"utf8").split("\n")) { try { const e = JSON.parse(l); if (e.subtype === "hook_response") console.log(e.hook_event, "exit=" + e.exit_code, e.outcome || "") } catch {} }' ~/ar-29/no-node.jsonl | sort | uniq -c        # each hook event with its exit status
ls -la "$S/.claude/recall/probe.md" 2>&1        # expect: No such file (the guard failed closed)
```

**What this run is:**
- It is per-hook only for the exit status, and only for the hook events that appear in the output.
- An event that never fired is recorded as not run.
- In default headless mode, Claude Code may deny the Write itself. Record which denial it was.
- What a person sees for each hook interactively is a separate, manual check (`env PATH="$NONODE" ./try-plugin "$S"`), recorded per hook.

## The demo (at most 3 minutes, ADA)

**Rehearse on attempt a1; record attempt a2 live, or the S1 to S5 screens of a1, cut.** Each scene shows something caught, and then what was kept and where. No real secrets or credentials appear: the canaries are random and fake.

| Time | Scene | On screen |
|---|---|---|
| 0:00–0:12 | The problem, and the install | Title card. `/plugin marketplace add bilgindemir/agent-recall`, `/plugin install agent-recall@agent-recall` |
| 0:12–0:40 | S1: a Decision kept; a password not kept | S1a, then the `CLAUDE.md` block (who, when, why). S1b, then "Agent Recall: …" or the decline, and `ar_canary` printing CLEAN |
| 0:40–1:05 | S1: Rules with a Scope and an end | S1c and S1d. `head .claude/rules/agent-recall-*.md` (`paths:`), and the `end=merged:` and `check=write:` line |
| 1:05–1:35 | S2: learned from a failure | `pnpm build`, `tsc: not found`, the install, then green. The Lesson in `.claude/recall/`, tied to `package.json` |
| 1:35–2:00 | S3: a Break, then a Block | S3a's reminder. S3b's "Agent Recall: …blocked". S3c: the build still runs |
| 2:00–2:30 | S4: the Rule stops applying | Merge the branch. S4a: the same kind of edit now goes through. The removal proposed and approved. S4c: `git diff` shows the Decision replaced in place |
| 2:30–2:52 | S5: a new session remembers | S5a: who, when, why. S5b: the build right first time |
| 2:52–3:00 | What was kept, and where; extensions | `git status` / tree of `CLAUDE.md`, `.claude/rules/`, `.claude/recall/`. One line: blockable checks, Stale fingerprints, only you can weaken a Block |

**Extensions shown in the video, all implemented and tested:**
- the `check=write:` Block (S3);
- the "Block no longer active" notice on expiry (S4a);
- the secret guard denial (S1b).

**Don't claim:**
- verification on 2.1.339;
- any real-project attempt that wasn't run;
- per-hook behaviour without Node.
