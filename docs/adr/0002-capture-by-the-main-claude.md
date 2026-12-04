# Capture is done by the main Claude, steered by the plugin

The plugin makes no model calls of its own to capture a **Memory**. Cheap, deterministic hooks spot a possible **Capture opportunity** and nudge the main Claude. Claude, which already has the whole conversation, decides whether there is something to keep and proposes it as a visible edit. We chose this because it adds no cost on the organizers' account, adds no latency, needs no network call to explain, and works from full context rather than from whatever a hook passes on. Decided in [How a memory is captured](https://github.com/bilgindemir/agent-recall/issues/5).

## Considered options

- **The plugin's own model calls** (e.g. a hook running `claude -p` to extract Memories). Rejected for the MVP. It costs tokens on the organizers' account, it's slow or unreliable at session end (SessionEnd gets 1.5 s), it must be explained in the README, and it only sees what the hook hands it. Hook-native `prompt`/`agent` hooks only return yes or no, so they can't extract content.
- **Capture only on an explicit `/remember`.** Rejected as the only mechanism, because job 1 asks for decisions "made in passing". `/remember` stays as an extra way in.

## Consequences

- **Keyword detection is only a signal.** It decides when to ask Claude, not what counts. Naturally phrased decisions, corrections, agreements and paraphrases must still be caught, and the acceptance tests check this.
- **A Capture opportunity ends as Kept or Declined.** A Stop-hook safety net may make Claude continue **at most once** per opportunity, and never while it is already continuing because of a stop hook, so it can't loop. Declined opportunities are remembered in working state so they aren't raised again. The working state holds only an identifier, never the conversation text.
- **The approval is the edit itself.** There's no separate proposal queue. Whether the person sees a prompt depends on their permission mode: in some modes edits are approved automatically, and headless runs may differ. So a Proposal, an accepted edit and an automatically permitted edit are different things. Both interactive and headless behaviour must be verified during the build, not assumed.
- **Nothing is invented.** Who comes from `git config user.name` when available, and is recorded as a hint, not as proof of who spoke. A missing reason is recorded as unknown after asking once. A Scope is the narrowest one that's justified. An End condition is kept only when stated.
- **Every plugin-controlled write passes the secret guard** defined in [Keeping secrets out of every memory](https://github.com/bilgindemir/agent-recall/issues/10).
