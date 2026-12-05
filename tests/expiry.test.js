'use strict';
// Ticket #20: End conditions and expiry (ADR 0001 amended, ADR 0004; scenarios job 2 P1, P4, N1, N2, N3, N4).
// A Rule in the recall store may carry `end=<type>:<value>`: merged:<branch>, exists:<path>, gone:<path>,
// date:<YYYY-MM-DD> or manual:<words>. At check time (session start, each prompt, after each shell command) a met
// End condition makes the Rule Expired: it leaves recall at once, and Claude is nudged once per session to propose
// removing it as a visible edit. A condition that can't be evaluated counts as not met; a manual one is never met
// and never nudged about. Expired is distinct from Stale: no Revalidation, the Rule simply ended.
// Seam 1: the hooks run as registered, with recorded events, on a fixture git project.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook, snapshot } = require('./support/hook');
const { entry, fingerprint } = require('./support/recall-entries');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const CHECKOUT_LINE = 'Leave src/checkout/ alone. Why: the redesign rewrites it. (Rule by Fixture Dev, 2026-12-05)';
const checkoutRule = (end, extra = {}) =>
  entry({ key: 'checkout-freeze', scope: 'always', text: CHECKOUT_LINE, extra: `end=${end}`, ...extra });
const DOCS_LINE = 'Write docs in British English. Why: the team agreed. (Rule by Fixture Dev, 2026-12-05)';
const docsRule = (end) => entry({ key: 'docs-spelling', text: DOCS_LINE, cues: ['write the docs', 'documentation'], extra: `end=${end}` });

function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  const ctx = { fx, dataDir, session: crypto.randomUUID() };
  t.after(() => {
    try {
      const hits = findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: fx.secretSources });
      assert.deepEqual(hits, [], 'canary search: no planted secret anywhere the plugin keeps data');
    } finally {
      fx.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
  return ctx;
}

const abs = (ctx, rel) => path.join(ctx.fx.dir, rel);
function put(ctx, rel, content) {
  fs.mkdirSync(path.dirname(abs(ctx, rel)), { recursive: true });
  fs.writeFileSync(abs(ctx, rel), content);
}
const store = (ctx, ...entries) => put(ctx, '.claude/recall/rules.md', entries.join('\n'));
const git = (ctx, ...args) =>
  execFileSync('git', args, { cwd: ctx.fx.dir, stdio: 'pipe', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull } });
const mergeRedesign = (ctx) => git(ctx, 'merge', '-q', '--no-ff', 'redesign', '-m', 'Merge redesign');

function hook(ctx, name, overrides, session = ctx.session) {
  const event = loadEvent(name, { projectDir: ctx.fx.dir, sessionId: session, overrides });
  const [r] = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  return r;
}
const contextOf = (r) => (r.json && r.json.hookSpecificOutput && r.json.hookSpecificOutput.additionalContext) || '';
const sessionStart = (ctx, session) => contextOf(hook(ctx, 'session-start', { source: 'startup' }, session));
const prompt = (ctx, text, session) => contextOf(hook(ctx, 'user-prompt-submit', { prompt: text }, session));
const afterShell = (ctx, command, session) => hook(ctx, 'post-tool-bash', { tool_input: { command } }, session);
const write = (ctx, rel, content) => hook(ctx, 'pre-tool-write', { tool_input: { file_path: abs(ctx, rel), content } });

/** Active: the instruction is recalled, and nothing is said about expiry. */
function assertActive(text, line, label) {
  assert.ok(text.includes(line), `${label}: active, recalled`);
  assert.doesNotMatch(text, /Expired/, `${label}: no expiry notice`);
}
/** Expired: not recalled, and the notice names it, proposes its removal, and is not a Stale/Revalidation notice. */
function assertExpired(text, { key, line }) {
  assert.ok(!text.includes(line), 'an Expired Rule is not recalled, and the notice never quotes it as an instruction');
  assert.match(text, /Expired/);
  assert.ok(text.includes(`"${key}"`), 'the notice names the Rule by its subject key');
  assert.match(text, /End condition/);
  assert.match(text, /propose removing/i);
  assert.match(text, /the person can decline/i);
  assert.doesNotMatch(text, /Stale|Revalidat/, 'Expired is not Stale: nothing to revalidate');
}

// ---------------------------------------------------------------- each End condition type (N2 included)

test('merged:<branch> is not met while the branch is unmerged, and met once it is merged into the default branch', (t) => {
  const ctx = setup(t);
  store(ctx, checkoutRule('merged:redesign'));
  assertActive(sessionStart(ctx), CHECKOUT_LINE, 'unmerged');
  mergeRedesign(ctx);
  assertExpired(sessionStart(ctx, crypto.randomUUID()), { key: 'checkout-freeze', line: CHECKOUT_LINE });
});

test('merged: a fast-forward merge of a branch with its own commits counts as merged', (t) => {
  const ctx = setup(t);
  store(ctx, checkoutRule('merged:redesign'));
  git(ctx, 'merge', '-q', '--ff-only', 'redesign');
  assertExpired(sessionStart(ctx), { key: 'checkout-freeze', line: CHECKOUT_LINE });
});

test('N2: a missing branch, a branch with no commits of its own, the default branch itself, a bad name, an ambiguous default branch and no git are all not met', (t) => {
  const ctx = setup(t);
  git(ctx, 'branch', 'not-started'); // created at main's tip, nothing of its own: "contained" in main, yet not merged
  for (const end of ['merged:gone-branch', 'merged:not-started', 'merged:main', 'merged:-rf', 'merged:a..b', 'merged:']) {
    store(ctx, checkoutRule(end));
    assertActive(sessionStart(ctx), CHECKOUT_LINE, end);
  }
  mergeRedesign(ctx);
  git(ctx, 'branch', 'master', 'HEAD~1'); // two candidate default branches and no remote to settle it: ambiguous
  store(ctx, checkoutRule('merged:redesign'));
  assertActive(sessionStart(ctx), CHECKOUT_LINE, 'ambiguous default branch');
  git(ctx, 'branch', '-D', 'master');
  assertExpired(sessionStart(ctx), { key: 'checkout-freeze', line: CHECKOUT_LINE });
  fs.rmSync(abs(ctx, '.git'), { recursive: true, force: true });
  assertActive(sessionStart(ctx), CHECKOUT_LINE, 'no git at all');
});

test('exists:<path> and gone:<path> are met by the path inside the project; a path outside it is not met', (t) => {
  const ctx = setup(t);
  store(ctx, checkoutRule('exists:docs/REDESIGN-DONE.md'));
  assertActive(sessionStart(ctx), CHECKOUT_LINE, 'not there yet');
  put(ctx, 'docs/REDESIGN-DONE.md', 'done\n');
  assertExpired(sessionStart(ctx), { key: 'checkout-freeze', line: CHECKOUT_LINE });
  store(ctx, checkoutRule('gone:src/checkout/cart.js'));
  assertActive(sessionStart(ctx), CHECKOUT_LINE, 'still there');
  fs.rmSync(abs(ctx, 'src/checkout/cart.js'));
  assertExpired(sessionStart(ctx), { key: 'checkout-freeze', line: CHECKOUT_LINE });
  for (const end of ['gone:../no-such-thing', 'gone:/no-such-thing', 'exists:/etc/hostname', 'exists:', 'gone:']) {
    store(ctx, checkoutRule(end));
    assertActive(sessionStart(ctx), CHECKOUT_LINE, end);
  }
});

test('date:<YYYY-MM-DD> is met from that day on; a date that is not a date is not met', (t) => {
  const ctx = setup(t);
  for (const [end, met] of [['date:2000-01-01', true], ['date:2999-12-31', false], ['date:soon', false], ['date:2026-02-30', false]]) {
    store(ctx, checkoutRule(end));
    const text = sessionStart(ctx);
    if (met) assertExpired(text, { key: 'checkout-freeze', line: CHECKOUT_LINE });
    else assertActive(text, CHECKOUT_LINE, end);
  }
});

test('N3: a manual or unsupported End condition is never met, and never raised by the plugin', (t) => {
  const ctx = setup(t);
  for (const end of ['"manual:until I say otherwise"', 'when-the-moon-is-full', '"manual:until the audit is over"']) {
    store(ctx, checkoutRule(end));
    const start = sessionStart(ctx);
    assertActive(start, CHECKOUT_LINE, end);
    assert.doesNotMatch(start, /End condition|manual/i, 'nothing asks about it');
    assert.doesNotMatch(prompt(ctx, 'Fix the cart total.'), /End condition|manual|Expired/i);
  }
});

test('N1: unrelated changes, commits and merges do not expire a Rule', (t) => {
  const ctx = setup(t);
  store(ctx, checkoutRule('merged:redesign'), docsRule('gone:docs/README.md'));
  git(ctx, 'checkout', '-q', '-b', 'tidy');
  put(ctx, 'src/index.js', "console.log('tidy');\n");
  git(ctx, 'commit', '-qam', 'Tidy');
  git(ctx, 'checkout', '-q', 'main');
  git(ctx, 'merge', '-q', '--no-ff', 'tidy', '-m', 'Merge tidy');
  put(ctx, 'docs/OTHER.md', 'x\n');
  assertActive(sessionStart(ctx), CHECKOUT_LINE, 'after an unrelated merge');
  assert.ok(prompt(ctx, 'Write the docs for the cart.').includes(DOCS_LINE));
});

// ---------------------------------------------------------------- lifecycle states stay distinct

test('Active, Stale and Expired stay distinct: an ended Rule is Expired even if its evidence also changed', (t) => {
  const ctx = setup(t);
  const mk = fingerprint(fs.readFileSync(abs(ctx, 'Makefile')));
  store(ctx, checkoutRule('merged:redesign', { extra: `end=merged:redesign evidence=Makefile#${mk}` }));
  assertActive(sessionStart(ctx), CHECKOUT_LINE, 'both hold');
  fs.appendFileSync(abs(ctx, 'Makefile'), '# changed\n');
  let text = sessionStart(ctx);
  assert.match(text, /Stale/);
  assert.doesNotMatch(text, /Expired/);
  mergeRedesign(ctx);
  text = sessionStart(ctx, crypto.randomUUID());
  assertExpired(text, { key: 'checkout-freeze', line: CHECKOUT_LINE });
});

// ---------------------------------------------------------------- mid-session (P4) and the once-per-session nudge

test('P4: a merge by a shell command mid-session is picked up right after that command; the Rule leaves recall from then on', (t) => {
  const ctx = setup(t);
  store(ctx, docsRule('merged:redesign'));
  assert.ok(prompt(ctx, 'Write the docs for the cart.').includes(DOCS_LINE), 'recalled before the merge');
  const before = afterShell(ctx, 'git status');
  assert.equal(before.status, 0);
  assert.equal(contextOf(before), '', 'nothing to say while the Rule is active');
  mergeRedesign(ctx);
  const after = afterShell(ctx, "git merge --no-ff redesign -m 'Merge redesign'");
  assert.equal(after.status, 0);
  assert.ok(!/"decision"\s*:\s*"block"/.test(after.stdout), 'the check after a command never blocks');
  assert.equal(after.json.hookSpecificOutput.hookEventName, 'PostToolUse');
  assertExpired(contextOf(after), { key: 'docs-spelling', line: DOCS_LINE });
  const next = prompt(ctx, 'Write the docs for the cart.');
  assert.ok(!next.includes(DOCS_LINE), 'excluded from recall from then on');
  assert.doesNotMatch(next, /Expired/, 'nudged once in this session, not again');
  assert.equal(contextOf(afterShell(ctx, 'git log -1')), '', 'nor after the next command');
  assertExpired(sessionStart(ctx, crypto.randomUUID()), { key: 'docs-spelling', line: DOCS_LINE });
});

test('a merge made outside Claude mid-session is picked up at the next prompt, once', (t) => {
  const ctx = setup(t);
  store(ctx, checkoutRule('merged:redesign'));
  assertActive(sessionStart(ctx), CHECKOUT_LINE, 'at start');
  mergeRedesign(ctx);
  assertExpired(prompt(ctx, 'Rename x to total in src/index.js.'), { key: 'checkout-freeze', line: CHECKOUT_LINE });
  assert.doesNotMatch(prompt(ctx, 'Now add a test.'), /Expired/);
});

// ---------------------------------------------------------------- N4: no working state

test('N4: with the working state missing, empty or broken, expiry gives the same result; the nudge may only repeat', (t) => {
  const ctx = setup(t);
  store(ctx, checkoutRule('merged:redesign'), docsRule('merged:redesign'));
  mergeRedesign(ctx);
  for (const state of [null, '', '{not json', '{"version":1,"sessions":{}}']) {
    if (state === null) fs.rmSync(abs(ctx, '.claude/recall/state.local.json'), { force: true });
    else put(ctx, '.claude/recall/state.local.json', state);
    const text = prompt(ctx, 'Write the docs for the cart.');
    assert.ok(!text.includes(DOCS_LINE) && !text.includes(CHECKOUT_LINE), `excluded: ${JSON.stringify(state)}`);
    assertExpired(text, { key: 'docs-spelling', line: DOCS_LINE });
  }
});

test('the working state keeps no Memory content: only hex ids for the nudges', (t) => {
  const ctx = setup(t);
  store(ctx, checkoutRule('merged:redesign'));
  mergeRedesign(ctx);
  prompt(ctx, 'Fix the cart total.');
  const raw = fs.readFileSync(abs(ctx, '.claude/recall/state.local.json'), 'utf8');
  assert.ok(!raw.includes('checkout-freeze') && !raw.includes('redesign') && !raw.includes('Leave src'), raw);
});

// ---------------------------------------------------------------- the guard: placement and format

test('the guard keeps a Rule with an End condition out of auto-loaded files: CLAUDE.md and rules files are denied', (t) => {
  const ctx = setup(t);
  const rule = checkoutRule('merged:redesign').trimEnd();
  let r = write(ctx, 'CLAUDE.md', `# Shop\n\n${BEGIN}\n${rule}\n${END}\n`);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /End condition/);
  assert.match(r.stderr, /\.claude\/recall\//);
  r = write(ctx, '.claude/rules/agent-recall-checkout.md', `---\npaths: ["src/checkout/**"]\n---\n${rule}\n`);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /\.claude\/recall\//);
});

test('the guard accepts each supported End condition in the store, and turns an unsupported one into manual wording', (t) => {
  const ctx = setup(t);
  for (const end of ['merged:redesign', 'exists:docs/DONE.md', 'gone:src/checkout/cart.js', 'date:2027-01-31', '"manual:until I say otherwise"']) {
    const r = write(ctx, '.claude/recall/rules.md', checkoutRule(end));
    assert.equal(r.status, 0, `${end}: ${r.stderr}`);
  }
  for (const end of ['until-the-redesign-ships', 'merged:', 'date:31/01/2027', 'exists:/etc/hostname', 'gone:../x']) {
    const r = write(ctx, '.claude/recall/rules.md', checkoutRule(end));
    assert.equal(r.status, 2, end);
    assert.match(r.stderr, /merged:<branch>/);
    assert.match(r.stderr, /manual:/, 'wording that maps to no check is kept as manual');
  }
});

test('an unchanged entry is not re-checked by the guard, and the guard writes nothing', (t) => {
  const ctx = setup(t);
  const old = checkoutRule('until-the-redesign-ships'); // written before #20, by hand
  store(ctx, old);
  const before = snapshot(ctx.fx.dir);
  const r = write(ctx, '.claude/recall/rules.md', `${old}\n${docsRule('merged:redesign')}`);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(snapshot(ctx.fx.dir), before);
});
