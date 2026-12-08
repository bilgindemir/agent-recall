## Their words

[pasted: acceptance of the #29 readiness plan with decisions, about 45 lines:
1. use their public project bilgindemir/architecture-decision-assistant, in an isolated clone only, never modifying or pushing the original;
2. defer LICENSE and icon until after the hackathon;
3. approve documentation-only README corrections (the 383 count; Haiku versus Opus 5.5 run 4; the accepted exceptions; Expired removal wording; no absolute secret guarantees; verified Node results; keep the marketplace install);
4. prepare an exact ADA-specific demo and real-project plan using pnpm build, covering a genuine build failure, explicit folder-rule creation, branch expiry with a permitted action afterwards, Decision replacement, a repeated Break and Block, and fake secrets, with no OpenAI or AWS calls; correct the canary checks so errors can't read as zero leaks; don't call one no-Node smoke session per-hook verification; give exact Terminal 3 commands and prompts; update the execution matrix from #27 and #28 without claiming unexecuted L3 attempts; keep #29 and #12 open; no production changes, features or live sessions; Opus 5.5.]

## What I did

- **ADA:** I cloned it into my scratchpad with pushing disabled, then read its structure, `package.json`, lockfile (v9), `.env.example` (keys only), CI workflow and provider code.
  - In a second throwaway clone, `pnpm build` on a fresh clone failed with "tsc: not found" (exit 1). After `pnpm install --frozen-lockfile`, it passed.
  - I used pnpm 9.15.9 through `npx`, because only the Windows pnpm is on this machine.
  - I found that `PROVIDER=offline-demo` in `.env` makes ADA throw before creating any OpenAI or Bedrock client.
- **Node:** I installed Node 20, 22 and 24 through nvm and ran the deterministic suite on each, plus 26. All four passed 383/383 with `node --test tests/*.test.js`, with the hooks running under each version.
  - On 22 and 24, `npm test` (`node --test tests/`) fails before running any test: a defect in the dev script, which I didn't change.
- **README:** I made the approved doc-only corrections:
  - the intro's secret wording;
  - Expired removal is proposed;
  - the 383 count;
  - the Node 20, 22 and 24 deterministic results;
  - not per-hook without Node;
  - Haiku while building versus Opus 5.5 in run 4, with the four exceptions.
  - The install instructions are unchanged.
- **Plan:** I wrote `docs/acceptance/l3-ada-plan.md`, with the sessions S1 to S5, prompts, checks, runtime commands and the demo. I tested its canary function on a dummy project: CLEAN, LEAK in the tree and in history, and ERROR for an empty canary, a failed control and an unreadable folder.
- **Matrix:** I rewrote `execution-matrix-29.md` with a fixture-evidence column from #27 and #28. Every L3 cell is still "not run".
- **Checks and limits:** `./check` showed no FAIL (1 WARN: an uncommitted work-log entry). I ran no live Claude session, changed nothing in `solution/`, committed nothing, and closed nothing.

## Files changed

- `README.md`
- `docs/acceptance/execution-matrix-29.md`
- `docs/acceptance/l3-ada-plan.md` (new)
- `.worklog/2026-12-08T091638Z-29-ada-plan-readme-node.md` (this entry)
- All uncommitted.

## Where it stands

Waiting for the person:
- to review and approve committing the doc changes and the two work-log entries;
- to approve or decline a ticket for the `npm test` script;
- then for Terminal 3 to run the plan.

#29 and #12 stay open.
