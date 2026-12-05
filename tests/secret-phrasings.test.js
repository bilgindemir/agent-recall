'use strict';
// Ticket #30: a password, token or key given a value in prose, not only as an assignment, is a Secret
// (ADR 0003). Prevention is the guard denying the Write or Edit before anything lands. The session-start sweep
// and the file-change watch share the same recognisers, so they find and clean the same cases afterwards:
// that is detection, not prevention. All values are synthetic and come from a seeded generator
// (tests/support/secret-values.js), the same one the exploration uses. No value is ever printed: a failure
// reports counts, shapes and phrasings only.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook: runAllHooks, snapshot } = require('./support/hook');
// This suite covers the secret guard and the shell check; the enforcement registration (#24, ADR 0004)
// has its own suite (enforce.test.js), so its result is left out here and the counts stay those of this suite's hooks.
const runHook = (...args) => runAllHooks(...args).filter((r) => !/ enforce$/.test(r.hook.command));
const { SHAPES, valuesOf, EXPLORATION, CONTROLS, DESIGNED } = require('./support/secret-values');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const MARKER = '[REDACTED]';
const COVERED = [...EXPLORATION, ...DESIGNED];

// The regression: the exploration's default seed and the seed of its 2000-value run, 200 values per shape.
const SEEDS = [26, 7];
const COUNT = 200;

// Ordinary prose that mentions passwords, tokens and keys without giving a value. Written before the prose
// layer (2026-12-05); every line must get no objection. T11 (tests/secret-guard.test.js) covers code, hashes,
// UUIDs, fingerprints, versions, URLs, safe references and [REDACTED].
const ORDINARY_PROSE = [
  '- Password reset emails are sent by the auth service.',
  '- The password field must always be masked in the UI.',
  '- Password hashing uses bcrypt with a cost of 12.',
  '- Never log the password, not even at debug level.',
  '- Use the team password manager for shared credentials.',
  '- The password policy requires at least 12 characters.',
  '- Store the staging password in the team vault, never in the repo.',
  '- Ask the on-call engineer for the staging password.',
  '- Rotate the database password every 90 days.',
  '- The login form sends the password over HTTPS only.',
  '- Password-protected PDFs are not supported.',
  '- Users change their password from the settings page.',
  '- The password must not contain the username.',
  '- Hash the password with argon2id before storing it.',
  '- We use argon2id as the password hashing algorithm.',
  '- Use sha256 as the token signing algorithm.',
  '- The staging DB uses DB_PASSWORD as its password variable.',
  '- The staging DB reads STAGING_DB_PASSWORD as its password.',
  '- The password for staging is in 1Password.',
  '- The password for the admin user is rotated weekly.',
  '- password: see the vault entry for staging',
  '- The API token expires after 30 days.',
  '- Token refresh happens in src/auth/refresh.ts.',
  '- The secret manager is AWS Secrets Manager.',
  '- Pass the token as a Bearer header.',
  '- Use OAuth2 as the token format for the API.',
  '- The password reset link is valid for 24 hours.',
  '- Never commit passwords, tokens or API keys.',
  '- Keep the password out of the shell history.',
  '- The checkout uses Stripe; its API key lives in .env as STRIPE_KEY.',
  '- A password change logs the user out everywhere.',
  '- The password hash column is password_hash VARCHAR(255).',
  '- `password VARCHAR(255) NOT NULL` is in migrations/001_users.sql.',
  '- `def check_password(password, hashed):` compares in constant time.',
  '- The token bucket refills 10 tokens per second.',
  '- Secret scanning runs in CI on every pull request.',
  '- The password strength meter uses zxcvbn.',
  '- Password managers like 1Password and Bitwarden are fine.',
  '- Store tokens with a TTL of 3600 seconds.',
  '- Use ${DB_PASSWORD} as the password in docker-compose.',
  '- The default password policy is in docs/security.md.',
  '- Set the password through the PGPASSWORD environment variable.',
  `- token: ${MARKER} (rotated)`,
  `- The password for staging was ${MARKER}; it lives in .env as STAGING_DB_PASSWORD.`,
  '- Change the password to something stronger before launch.',
  '- Reset the password to the default one from the vault.',
  '- Passwords expire after 90 days; tokens after 30.',
  '- The password is the same as for the old staging server.',
  '- Use pnpm, not npm, for installing the password-reset package.',
  '- Our API token rotation script is scripts/rotate-token.sh.',
  '- The token GitHub issued for CI expires in March.',
  '- Password: ask the on-call engineer.',
  '- Login uses email plus password, then a TOTP code.',
  // Added after the improvement cycle (2026-12-05) from false positives it caused in the tuning corpora
  // (npm's source, /usr/share/doc), and from its new forms.
  "- token_type: 'bearer' is what the auth server returns.",
  "- GIT_ASKPASS: 'echo' disables the prompt in CI.",
  "- The fetch credentials mode is 'include'.",
  '- The default algorithm for private key encryption is 3DES_CBC.',
  '- The variants of private key formats: "seed" and "both".',
  '- Set the password to expire after 90 days.',
  '- Reset the token to the default before the demo.',
  '## Password Management',
  '- Password Management is owned by the platform team.',
  '- Credential Management: see docs/security.md.',
  '- The service only accepts credentials "encrypted" that way.',
  // Quoted references the prose layer must not take for values. (The assignment layer, older than #30, still
  // flags a reference after "password:" or "api_key:"; that is recorded as a limitation, not covered here.)
  '- Log in with password `STAGING_DB_PASSWORD` from the environment.',
  '- The staging DB uses `STAGING_DB_PASSWORD` as its password.',
  '- Fetch the api key `https://vault.example.com/keys/staging` at deploy time.',
];

// Explicitly identified values (decision 3, #30): in quotes or backticks after a secret word, or as a quoted
// assignment to a key that ends with a secret word, any composition counts, even an ordinary word.
const EXPLICIT = [
  ['"password `<word>`"', (w) => `- Staging DB: password \`${w}\``],
  ['"password: \'<word>\'"', (w) => `- staging password: '${w}'`],
  ['"password is \"<word>\""', (w) => `- The staging password is "${w}"`],
  ['"\'<word>\' as its password"', (w) => `- The staging DB uses '${w}' as its password`],
  ['"password changed to `<word>`"', (w) => `- The admin password was changed to \`${w}\``],
  ['"db_password = \"<4 digits>\""', (w) => `- db_password = "${String(w.length * 1111).padStart(4, '7')}"`],
];
const WORDS = ['sunflower', 'harbor', 'meadow', 'velvet'];

/** A fixture project and an empty plugin data folder. Every test ends with the canary search over both. */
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

const abs = (ctx, rel) => path.join(ctx.fx.dir, rel);
const read = (ctx, rel) => fs.readFileSync(abs(ctx, rel), 'utf8');
function put(ctx, rel, content) {
  fs.mkdirSync(path.dirname(abs(ctx, rel)), { recursive: true });
  fs.writeFileSync(abs(ctx, rel), content);
}
const wrap = (rel, text) => (rel === 'CLAUDE.md' ? `# Shop\n\n${BEGIN}\n${text}\n${END}\n` : `${text}\n`);

function write(ctx, rel, content, env) {
  const event = loadEvent('pre-tool-write', { projectDir: ctx.fx.dir, overrides: { tool_input: { file_path: abs(ctx, rel), content } } });
  const results = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir, env });
  assert.equal(results.length, 1, 'exactly one guard hook runs for Write');
  return results[0];
}

function edit(ctx, rel, oldString, newString) {
  const event = loadEvent('pre-tool-edit', {
    projectDir: ctx.fx.dir,
    overrides: { tool_input: { file_path: abs(ctx, rel), old_string: oldString, new_string: newString, replace_all: false } },
  });
  const results = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  assert.equal(results.length, 1, 'exactly one guard hook runs for Edit');
  return results[0];
}

function sessionStart(ctx) {
  const [result] = runHook(loadEvent('session-start', { projectDir: ctx.fx.dir, overrides: { source: 'startup' } }), { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  assert.equal(result.status, 0, result.stderr);
  return result;
}

function fileChanged(ctx, rel) {
  const results = runHook(loadEvent('file-changed', { projectDir: ctx.fx.dir, overrides: { file_path: abs(ctx, rel), event: 'change' } }), { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  assert.equal(results.length, 1);
  assert.equal(results[0].status, 0, results[0].stderr);
  return results[0];
}

const said = (r) => `${r.stdout}\n${r.stderr}`;

/** Counts of misses by shape and phrasing, never the values themselves. */
function tally(misses) {
  const counts = new Map();
  for (const m of misses) counts.set(m, (counts.get(m) || 0) + 1);
  return [...counts].map(([what, n]) => `${n} missed: ${what}`);
}

// ---------------------------------------------------------------- prevention

test('prevention: every covered phrasing is denied for every value shape before anything lands, naming only the kind', (t) => {
  const ctx = setup(t);
  const locations = ['CLAUDE.md', '.claude/rules/agent-recall-staging.md', '.claude/recall/decisions.md'];
  const before = snapshot(ctx.fx.dir);
  const misses = [];
  let i = 0;
  for (const [shapeName, make] of SHAPES) {
    for (const value of valuesOf(make, 30, 2)) {
      for (const [phrasingName, phrase] of COVERED) {
        const rel = locations[i++ % locations.length];
        const r = write(ctx, rel, wrap(rel, phrase(value)));
        assert.ok(!said(r).includes(value), 'a hook never repeats the value');
        if (r.status !== 2) {
          misses.push(`${shapeName} / ${phrasingName}`);
          continue;
        }
        assert.equal(r.stdout, '', 'a deny prints nothing on stdout');
        assert.match(r.stderr, /^Agent Recall secret guard: .*a password, token or key given a value/);
      }
    }
  }
  assert.deepEqual(tally(misses), [], 'every covered phrasing is denied');
  assert.deepEqual(snapshot(ctx.fx.dir), before, 'the guard wrote nothing');
});

test('prevention: an Edit that puts a covered phrasing into an existing Memory is denied too', (t) => {
  const ctx = setup(t);
  const rel = '.claude/recall/decisions.md';
  put(ctx, rel, '- We use pnpm. Why: the lockfile is pnpm\'s.\n- The staging DB password lives in the vault.\n');
  const before = snapshot(ctx.fx.dir);
  const misses = [];
  for (const [shapeName, make] of SHAPES) {
    const [value] = valuesOf(make, 31, 1);
    for (const [phrasingName, phrase] of COVERED) {
      const r = edit(ctx, rel, '- The staging DB password lives in the vault.', phrase(value));
      assert.ok(!said(r).includes(value), 'a hook never repeats the value');
      if (r.status !== 2) misses.push(`${shapeName} / ${phrasingName}`);
    }
  }
  assert.deepEqual(tally(misses), [], 'every covered phrasing is denied in an Edit');
  assert.deepEqual(snapshot(ctx.fx.dir), before, 'the guard wrote nothing');
});

test('prevention: an explicitly identified value is denied whatever its composition, even an ordinary word', (t) => {
  const ctx = setup(t);
  const before = snapshot(ctx.fx.dir);
  const misses = [];
  for (const word of WORDS) {
    for (const [name, phrase] of EXPLICIT) {
      const line = phrase(word);
      const r = write(ctx, '.claude/recall/decisions.md', `${line}\n`);
      if (r.status !== 2) misses.push(name);
      else assert.match(r.stderr, /a password, token or key given a value/);
    }
  }
  assert.deepEqual(tally(misses), [], 'every explicitly identified value is denied');
  assert.deepEqual(snapshot(ctx.fx.dir), before, 'the guard wrote nothing');
});

test('prevention stays in time: a 1 MB unbroken word before a password is checked well inside the hook timeout', (t) => {
  // Before #30 two patterns took quadratic time on a long unbroken word: a 1 MB word ran past 30 s, beyond the
  // hook's 10 s timeout. The same value after it must still be denied, and quickly.
  const ctx = setup(t);
  const before = snapshot(ctx.fx.dir);
  const [value] = valuesOf(SHAPES[0][1], 30, 1);
  const started = Date.now();
  const r = write(ctx, '.claude/recall/decisions.md', `- ${'a'.repeat(1024 * 1024)} staging password: ${value}\n`);
  const elapsed = Date.now() - started;
  assert.equal(r.status, 2, 'denied');
  assert.ok(elapsed < 5000, `checked in ${elapsed} ms, well inside the 10 s hook timeout`);
  assert.deepEqual(snapshot(ctx.fx.dir), before, 'the guard wrote nothing');
});

// ---------------------------------------------------------------- the exploration as a regression

test(`regression (the exploration): zero misses for the covered phrasings and the controls, ${SEEDS.length} seeds x ${COUNT} values x ${SHAPES.length} shapes`, (t) => {
  const ctx = setup(t);
  // One recall-store file per seed and shape, each line holding one value. The sweep runs the shared
  // recognisers over every line; a value still in the file afterwards was not recognised.
  const files = [];
  for (const seed of SEEDS) {
    SHAPES.forEach(([shapeName, make], s) => {
      const rel = `.claude/recall/phrasings-${seed}-${s}.md`;
      const rows = [];
      for (const value of valuesOf(make, seed, COUNT)) for (const [phrasingName, phrase] of [...COVERED, ...CONTROLS]) rows.push({ value, line: phrase(value), what: `${shapeName} / ${phrasingName}` });
      put(ctx, rel, `${rows.map((r) => r.line).join('\n')}\n`);
      files.push({ rel, rows });
    });
  }
  sessionStart(ctx);
  // Cleaning keeps one line per line, so each value is looked for on its own line only.
  const misses = [];
  for (const { rel, rows } of files) {
    const after = read(ctx, rel).split('\n');
    assert.equal(after.length, rows.length + 1, `${rel} keeps one line per value`);
    rows.forEach(({ value, what }, i) => {
      if (after[i].includes(value)) misses.push(what);
    });
  }
  assert.deepEqual(tally(misses), [], 'miss budget for the covered phrasings: zero');
});

// ---------------------------------------------------------------- no new false positives

test('no new false positives: ordinary prose about passwords, tokens and keys without a value gets no objection', (t) => {
  const ctx = setup(t);
  const flagged = [];
  for (const line of ORDINARY_PROSE) {
    const r = write(ctx, '.claude/recall/decisions.md', `${line}\n`);
    if (r.status !== 0 || r.stdout !== '') flagged.push(line);
  }
  assert.deepEqual(flagged, [], 'no objection to ordinary prose');
  const block = ORDINARY_PROSE.join('\n');
  // 67 lines, past the block's size budget (#22): raised for this write, which checks the secret guard only.
  assert.equal(write(ctx, 'CLAUDE.md', wrap('CLAUDE.md', block), { AGENT_RECALL_BLOCK_LINES: '1000' }).status, 0, 'no objection in the CLAUDE.md block');
});

test('no new false positives: the sweep keeps ordinary prose byte for byte, with no notice', (t) => {
  const ctx = setup(t);
  const recall = `${ORDINARY_PROSE.join('\n')}\n`;
  const claude = wrap('CLAUDE.md', ORDINARY_PROSE.join('\n'));
  put(ctx, '.claude/recall/decisions.md', recall);
  put(ctx, 'CLAUDE.md', claude);
  const result = sessionStart(ctx);
  assert.equal(read(ctx, '.claude/recall/decisions.md'), recall);
  assert.equal(read(ctx, 'CLAUDE.md'), claude);
  assert.doesNotMatch(JSON.stringify(result.json || {}), /cleaned|Secret/i);
});

// ---------------------------------------------------------------- detection shares the recognisers

test('detection: the sweep and the file-change watch clean the same phrasings, keeping the rest of each line', (t) => {
  const ctx = setup(t);
  const rows = [];
  for (const [shapeName, make] of SHAPES) {
    const [value] = valuesOf(make, 32, 1);
    for (const [phrasingName, phrase] of COVERED) rows.push({ value, line: phrase(value), clean: phrase(MARKER), what: `${shapeName} / ${phrasingName}` });
  }
  const lines = rows.map((r) => r.line).join('\n');
  const expected = rows.map((r) => r.clean).join('\n');

  // Session-start sweep: the recall store, and the plugin block of CLAUDE.md.
  put(ctx, '.claude/recall/decisions.md', `${lines}\n`);
  put(ctx, 'CLAUDE.md', wrap('CLAUDE.md', lines));
  const swept = sessionStart(ctx);
  assert.equal(read(ctx, '.claude/recall/decisions.md'), `${expected}\n`, 'the sweep replaces each value with the marker and keeps the rest');
  assert.equal(read(ctx, 'CLAUDE.md'), wrap('CLAUDE.md', expected));
  for (const { value } of rows) assert.ok(!said(swept).includes(value), 'a notice never repeats the value');

  // File-change watch: the plugin's rules file.
  put(ctx, '.claude/rules/agent-recall-staging.md', `${lines}\n`);
  const watched = fileChanged(ctx, '.claude/rules/agent-recall-staging.md');
  assert.equal(read(ctx, '.claude/rules/agent-recall-staging.md'), `${expected}\n`, 'the watch cleans the same way');
  for (const { value } of rows) assert.ok(!said(watched).includes(value), 'a notice never repeats the value');
});

test('detection: the person\'s own CLAUDE.md text with a covered phrasing is reported by kind, never edited (T14)', (t) => {
  const ctx = setup(t);
  const [value] = valuesOf(SHAPES[3][1], 33, 1);
  const own = EXPLORATION[0][1](value);
  ctx.planted.push(abs(ctx, 'CLAUDE.md'));
  const content = `# Shop\n\n${own}\n\n${BEGIN}\n- We use pnpm.\n${END}\n`;
  put(ctx, 'CLAUDE.md', content);
  const result = sessionStart(ctx);
  assert.equal(read(ctx, 'CLAUDE.md'), content, 'the person\'s own text is never edited');
  assert.match(JSON.stringify(result.json || {}), /a password, token or key given a value/);
  assert.ok(!said(result).includes(value), 'the report never repeats the value');
});
