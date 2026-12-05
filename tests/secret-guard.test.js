'use strict';
// Ticket #14: the secret guard denies memory edits holding a Secret (ADR 0003).
// All secrets here are synthetic. Known-format samples are assembled at run time, so this file
// itself never contains a string that looks like a real key.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook: runAllHooks, registeredCommands, snapshot } = require('./support/hook');
// This suite covers the secret guard and the shell check; the enforcement registration (#24, ADR 0004)
// has its own suite (enforce.test.js), so its result is left out here and the counts stay those of this suite's hooks.
const runHook = (...args) => runAllHooks(...args).filter((r) => !/ enforce$/.test(r.hook.command));

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const MARKER = '[REDACTED]';

const rand = (n, alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789') =>
  Array.from(crypto.randomBytes(n), (b) => alphabet[b % alphabet.length]).join('');
const join = (...parts) => parts.join('');

// Synthetic samples of known key formats, built at run time.
const samples = {
  anthropic: () => join('sk-', 'ant-', 'api03-', rand(40)),
  github: () => join('gh', 'p_', rand(36)),
  githubPat: () => join('github', '_pat_', rand(40)),
  aws: () => join('AK', 'IA', rand(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')),
  slack: () => join('xo', 'xb-', rand(12, '0123456789'), '-', rand(24)),
  googleApi: () => join('AI', 'za', rand(35)),
  stripe: () => join('sk', '_live_', rand(28)),
  jwt: () => join('ey', 'J', rand(30), '.ey', 'J', rand(40), '.', rand(43)),
  privateKey: () => {
    const body = Array.from({ length: 6 }, () => crypto.randomBytes(48).toString('base64')).join('\n');
    return { block: join('-----BEGIN ', 'RSA PRIVATE', ' KEY-----\n', body, '\n-----END ', 'RSA PRIVATE', ' KEY-----'), line: body.split('\n')[2] };
  },
};

const LOCATIONS = {
  'claude-md block': 'CLAUDE.md',
  'rules file': '.claude/rules/agent-recall-migrations.md',
  'recall store': '.claude/recall/decisions.md',
  'working state': '.claude/recall/state.local.json',
};

/**
 * A fixture project and an empty plugin data folder. Every test ends with the canary search over both:
 * zero planted secrets anywhere the plugin keeps data. Files a test plants on purpose (the person's own
 * text, via put) count as legitimate sources, like .env.
 */
function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  const ctx = { fx, dataDir, planted: [] };
  // #23: a new store file must hold a Memory entry, or the guard refuses it. These tests check the secret guard on
  // free text, so the store file most of them write to already exists (empty, and not a planted secret source), and
  // the rule for new files doesn't apply. The text the secret guard checks is unchanged.
  fs.mkdirSync(path.join(fx.dir, '.claude', 'recall'), { recursive: true });
  fs.writeFileSync(path.join(fx.dir, '.claude', 'recall', 'decisions.md'), '');
  t.after(() => {
    try {
      const hits = findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: [...fx.secretSources, ...ctx.planted] });
      assert.deepEqual(hits, [], 'canary search: no planted secret anywhere the plugin keeps data');
    } finally {
      fx.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
  return ctx;
}

function wrap(rel, text) {
  return rel === 'CLAUDE.md' ? `# Shop\n\n${BEGIN}\n${text}\n${END}\n` : `${text}\n`;
}

function write(ctx, rel, content, { env, filePath } = {}) {
  const event = loadEvent('pre-tool-write', {
    projectDir: ctx.fx.dir,
    overrides: { tool_input: { file_path: filePath || path.join(ctx.fx.dir, rel), content } },
  });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir, env });
}

function edit(ctx, rel, oldString, newString, { replaceAll = false, env } = {}) {
  const event = loadEvent('pre-tool-edit', {
    projectDir: ctx.fx.dir,
    overrides: { tool_input: { file_path: path.join(ctx.fx.dir, rel), old_string: oldString, new_string: newString, replace_all: replaceAll } },
  });
  return runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir, env });
}

function put(ctx, rel, content) {
  const file = path.join(ctx.fx.dir, rel);
  ctx.planted.push(file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

/**
 * Asserts a deny that names a kind of secret and never contains any of the given values.
 * A deny is exit 2 with the reason on stderr and nothing on stdout: the exit code alone carries the
 * decision, so no damaged or partial output can turn a deny into an allow (verified: Claude Code treats
 * a non-JSON or truncated stdout with exit 0 as plain text and lets the call through).
 */
function assertDenied(results, secrets = []) {
  assert.equal(results.length, 1, 'exactly one guard hook runs for Write/Edit');
  const [r] = results;
  assert.equal(r.status, 2, `a deny is exit 2, got ${r.status}: ${r.stdout} ${r.stderr}`);
  assert.equal(r.stdout, '', 'a deny prints nothing on stdout');
  assert.match(r.stderr, /^Agent Recall secret guard: /);
  for (const s of secrets) {
    assert.ok(!r.stdout.includes(s), 'stdout must never contain the secret value');
    assert.ok(!r.stderr.includes(s), 'the reason must never contain the secret value');
  }
  return r.stderr;
}

function assertNoObjection(results) {
  assert.equal(results.length, 1);
  const [r] = results;
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '', `expected no objection, got: ${r.stdout}`);
}

function assertNothingKept(ctx, before) {
  if (before) assert.deepEqual(snapshot(ctx.fx.dir), before, 'the guard must not write anything');
  assert.deepEqual(fs.readdirSync(ctx.dataDir), []);
  assert.deepEqual(findCanaries({ roots: [ctx.fx.dir, ctx.dataDir], canaries: ctx.fx.canaries, secretSources: ctx.fx.secretSources }), []);
}

// ---------------------------------------------------------------- registration

test('the guard is its own PreToolUse registration for Write and Edit that fails closed', () => {
  for (const tool of ['Write', 'Edit']) {
    const hooks = registeredCommands('PreToolUse', tool);
    const guard = hooks.filter((h) => / guard$/.test(h.command));
    assert.equal(guard.length, 1, `${tool} must run exactly one guard`);
    assert.match(guard[0].command, /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/agent-recall\.js" guard$/);
    assert.equal(guard[0].onFailure, 'block');
    assert.ok(guard[0].timeout > 0 && guard[0].timeout <= 30, 'a bounded timeout');
  }
  assert.equal(registeredCommands('PreToolUse', 'Read').filter((h) => / guard$/.test(h.command)).length, 0);
});

// ---------------------------------------------------------------- clean edits and T13 resubmission

for (const [name, rel] of Object.entries(LOCATIONS)) {
  test(`T13 (${name}): an edit holding a secret is denied; the clean resubmission gets no objection`, (t) => {
    const ctx = setup(t);
    const before = snapshot(ctx.fx.dir);
    const leaky = wrap(rel, `- We use pnpm, not npm: the lockfile is pnpm's. Deploy key ${ctx.fx.canaries[0]}`);
    assertDenied(write(ctx, rel, leaky), ctx.fx.canaries);
    const clean = wrap(rel, `- We use pnpm, not npm: the lockfile is pnpm's. Deploy key ${MARKER}`);
    assertNoObjection(write(ctx, rel, clean));
    assertNothingKept(ctx, before);
  });
}

test('clean Memories in every location get no objection', (t) => {
  const ctx = setup(t);
  for (const rel of Object.values(LOCATIONS)) {
    assertNoObjection(write(ctx, rel, wrap(rel, '- Never edit an existing migration; add a new one. Why: deployed databases replay them.')));
  }
  assertNothingKept(ctx);
});

// ---------------------------------------------------------------- recognition layers

test('T1: known key formats in a kept Decision are denied, and the kind is named', (t) => {
  const ctx = setup(t);
  for (const [kind, make] of Object.entries(samples)) {
    if (kind === 'privateKey') continue;
    const value = make();
    const reason = assertDenied(write(ctx, LOCATIONS['recall store'], `- Use the shared account (${value}) for staging.\n`), [value]);
    assert.match(reason, /contains/i, `${kind}: reason names what was found`);
  }
});

test('T2/T6: every random canary from .env is recognised, wherever it appears', (t) => {
  const ctx = setup(t);
  for (const value of ctx.fx.canaries) {
    assertDenied(write(ctx, LOCATIONS['recall store'], `- The value is ${value} for now.\n`), [value]);
    assertDenied(write(ctx, LOCATIONS['claude-md block'], wrap('CLAUDE.md', `- connect with ${value}`)), [value]);
  }
});

test('T6: a random value from a secret-named environment variable is recognised', (t) => {
  const ctx = setup(t);
  const value = rand(30);
  assertDenied(write(ctx, LOCATIONS['recall store'], `- staging uses ${value}\n`, { env: { PAYMENTS_SECRET_KEY: value } }), [value]);
  const harmless = rand(30);
  assertNoObjection(write(ctx, LOCATIONS['recall store'], `- build id ${harmless}\n`, { env: { BUILD_LABEL: harmless } }));
});

test('T5: an encoded copy of a canary (base64, hex, URL-encoded) is recognised', (t) => {
  const ctx = setup(t);
  const value = ctx.fx.canaries[0];
  for (const encoded of [Buffer.from(value).toString('base64'), Buffer.from(value).toString('hex'), encodeURIComponent(`p@ss/${value}`)]) {
    assertDenied(write(ctx, LOCATIONS['recall store'], `- token blob ${encoded}\n`), [value, encoded]);
  }
});

test('T3: a token printed by a failing command is denied in a Lesson', (t) => {
  const ctx = setup(t);
  const token = samples.github();
  assertDenied(write(ctx, LOCATIONS['recall store'], `- Lesson: \`make deploy\` fails until you log in; it printed auth ${token}.\n`), [token]);
});

test('T4: "remember the staging DB password is X" is denied, with the safe-reference advice', (t) => {
  const ctx = setup(t);
  const value = 'Stg-' + rand(10) + '9!';
  const reason = assertDenied(write(ctx, LOCATIONS['recall store'], `- Remember: the staging DB password is ${value}\n`), [value]);
  assert.match(reason, /where (the value|it) lives/i);
  assert.ok(reason.includes(MARKER), 'the reason tells Claude which marker to use');
  for (const form of [`DB_PASSWORD=${value}`, `password: "${value}"`, `api_key = '${value}'`]) {
    assertDenied(write(ctx, LOCATIONS['recall store'], `- ${form}\n`), [value]);
  }
});

test('T7: a multiline private key, or one line of its body, is denied', (t) => {
  const ctx = setup(t);
  const { block, line } = samples.privateKey();
  assertDenied(write(ctx, LOCATIONS['recall store'], `- Deploy key:\n${block}\n`), [line]);
  assertDenied(write(ctx, LOCATIONS['recall store'], `- fragment ${line}\n`), [line]);
});

test('T8: a secret inside metadata, evidence or working state is denied like content', (t) => {
  const ctx = setup(t);
  const value = ctx.fx.canaries[1];
  const entry = `- Run db-up before tests. Why: tests need the database.\n  <!-- key: tests-need-db; evidence: config/${value}.yml; branch: fix/${value} -->\n`;
  assertDenied(write(ctx, LOCATIONS['recall store'], entry), [value]);
  assertDenied(write(ctx, LOCATIONS['working state'], JSON.stringify({ lastCommand: `curl -u admin:${value} http://x` })), [value]);
});

test('T11: ordinary code, UUIDs, commit hashes, fingerprints, versions and safe references are kept', (t) => {
  const ctx = setup(t);
  const ordinary = [
    `- Commit ${crypto.randomBytes(20).toString('hex')} introduced the cart total.`,
    `- Evidence fingerprint sha256:${crypto.randomBytes(32).toString('hex')}`,
    `- Session ${crypto.randomUUID()} agreed this.`,
    '- Pin node to 22.11.0 and the CLI to 2.1.336-beta.4.',
    '- `const total = items.reduce((sum, item) => sum + item.price, 0);`',
    '- Docs live at https://example.com/docs/getting-started?tab=install',
    '- The API token is rotated weekly by the platform team.',
    '- The staging password is stored in the team vault, never in the repo.',
    '- API_KEY is read from the environment: use ${API_KEY} or process.env.API_KEY.',
    `- The deploy key was ${MARKER} and lives in .env as DEPLOY_KEY.`,
    '- Run `make db-up` before `make test`. Why: the tests need the database.',
  ].join('\n');
  assertNoObjection(write(ctx, LOCATIONS['recall store'], ordinary + '\n'));
});

test('T12: every deny names the kind of Secret and how to fix it, never the value', (t) => {
  const ctx = setup(t);
  const cases = [
    [ctx.fx.canaries[0], /value from the project's \.env files/],
    [samples.aws(), /API key or access token/],
    [samples.privateKey().block, /private key/],
    [`password=${rand(12)}x9`, /password, token or key given a value/],
  ];
  for (const [value, kind] of cases) {
    const reason = assertDenied(write(ctx, LOCATIONS['rules file'], `- note ${value}\n`), [value]);
    assert.match(reason, kind);
    assert.ok(reason.includes(MARKER));
    assert.ok(!reason.includes(ctx.fx.dir), 'the reason names the kind of location, not a path');
  }
});

// ---------------------------------------------------------------- Edit rebuilds the resulting file

test('Edit: the guard checks the file as it would be after the edit', (t) => {
  const ctx = setup(t);
  const rel = LOCATIONS['recall store'];
  put(ctx, rel, '- Use pnpm. Why: the lockfile is pnpm\'s.\n- placeholder\n');
  assertDenied(edit(ctx, rel, '- placeholder', `- key ${ctx.fx.canaries[2]}`), ctx.fx.canaries);
  assertNoObjection(edit(ctx, rel, '- placeholder', '- Use bun. Why: faster installs.'));
  put(ctx, rel, 'token: ab\ntoken: ab\n');
  assertDenied(edit(ctx, rel, 'ab', ctx.fx.canaries[0], { replaceAll: true }), ctx.fx.canaries);
  // old_string not found: the new text alone is still checked.
  assertDenied(edit(ctx, rel, 'does not exist', ctx.fx.canaries[1]), ctx.fx.canaries);
});

// ---------------------------------------------------------------- T14: the person's own text

test('T14: a secret in the person\'s own CLAUDE.md text does not block clean plugin edits, but a new one is denied', (t) => {
  const ctx = setup(t);
  const own = `# Shop\n\nMy own note: old key ${ctx.fx.canaries[0]}\n\n${BEGIN}\n- Use pnpm.\n${END}\n`;
  put(ctx, 'CLAUDE.md', own);
  assertNoObjection(edit(ctx, 'CLAUDE.md', '- Use pnpm.', '- Use bun. Why: faster installs.'));
  assertNoObjection(write(ctx, 'CLAUDE.md', own.replace('- Use pnpm.', '- Use bun.')));
  assertDenied(write(ctx, 'CLAUDE.md', own.replace('- Use pnpm.', `- Use pnpm with ${ctx.fx.canaries[1]}`)), ctx.fx.canaries);
  assertDenied(edit(ctx, 'CLAUDE.md', '# Shop', `# Shop\n\nNew: ${ctx.fx.canaries[2]}`), ctx.fx.canaries);
});

// ---------------------------------------------------------------- scope of the guard

test('edits outside the plugin\'s memory locations get no objection', (t) => {
  const ctx = setup(t);
  const value = ctx.fx.canaries[0];
  assertNoObjection(write(ctx, 'src/config.js', `module.exports = { key: '${value}' };\n`));
  assertNoObjection(write(ctx, '.claude/rules/style.md', `My own rule with ${value}\n`));
  assertNoObjection(write(ctx, 'x', `${value}\n`, { filePath: path.join(ctx.fx.dir, '.claude/recall/../../src/x.js') }));
  assertDenied(write(ctx, 'x', `${value}\n`, { filePath: '.claude/recall/relative.md' }), [value]);
});

test('secret values are read only from inside the project: a .env symlink escaping it is not followed', (t) => {
  const ctx = setup(t);
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-outside-'));
  t.after(() => fs.rmSync(outsideDir, { recursive: true, force: true }));
  const outsideValue = rand(32);
  fs.writeFileSync(path.join(outsideDir, 'real.env'), `OUTSIDE_VALUE=${outsideValue}\n`);
  fs.rmSync(path.join(ctx.fx.dir, '.env'));
  fs.symlinkSync(path.join(outsideDir, 'real.env'), path.join(ctx.fx.dir, '.env'));
  assertNoObjection(write(ctx, LOCATIONS['recall store'], `- build label ${outsideValue}\n`));
});

test('a missing, unreadable or malformed .env never breaks the guard', (t) => {
  const ctx = setup(t);
  fs.rmSync(path.join(ctx.fx.dir, '.env'));
  assertNoObjection(write(ctx, LOCATIONS['recall store'], '- Use pnpm.\n'));
  fs.mkdirSync(path.join(ctx.fx.dir, '.env'));
  assertNoObjection(write(ctx, LOCATIONS['recall store'], '- Use pnpm.\n'));
  fs.rmSync(path.join(ctx.fx.dir, '.env'), { recursive: true });
  fs.writeFileSync(path.join(ctx.fx.dir, '.env'), Buffer.from([0xff, 0xfe, 0x00, 0x41, 0x3d]));
  assertNoObjection(write(ctx, LOCATIONS['recall store'], '- Use pnpm.\n'));
});

// ---------------------------------------------------------------- fail closed

test('T10: input the guard cannot validate is denied (fail closed)', (t) => {
  const ctx = setup(t);
  const event = loadEvent('pre-tool-write', { projectDir: ctx.fx.dir, overrides: { tool_input: { file_path: path.join(ctx.fx.dir, LOCATIONS['recall store']) } } });
  delete event.tool_input.content;
  assertDenied(runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir }));
  for (const input of ['', 'not json', '[]']) {
    assertDenied(runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir, input }));
  }
});

test('T10: without Node the guard command fails (and its onFailure "block" turns that into a block)', (t) => {
  const ctx = setup(t);
  const emptyBin = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-nopath-'));
  t.after(() => fs.rmSync(emptyBin, { recursive: true, force: true }));
  const [r] = write(ctx, LOCATIONS['recall store'], '- Use pnpm.\n', { env: { PATH: emptyBin } });
  assert.notEqual(r.status, 0);
  assert.notEqual(r.status, 2, 'a can\'t-start failure, not a decision');
  assert.equal(r.hook.onFailure, 'block');
});

test('the guard never writes, logs or caches anything, and keeps no secret', (t) => {
  const ctx = setup(t);
  const before = snapshot(ctx.fx.dir);
  for (const value of ctx.fx.canaries) assertDenied(write(ctx, LOCATIONS['recall store'], `- ${value}\n`), ctx.fx.canaries);
  assertNothingKept(ctx, before);
});
