'use strict';
// Ticket #26: defence in depth (ADR 0003). Detecting and cleaning a Secret that already landed is a
// different thing from preventing it: the guard prevents (secret-guard.test.js); these tests cover the
// session-start sweep and the file-change watch, which find and clean afterwards, and the best-effort
// denial of shell, NotebookEdit and MultiEdit writes to memory paths. All secrets are synthetic.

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

/**
 * A fixture project and an empty plugin data folder. Every test ends with the canary search over both.
 * Files a test plants as the person's own text (ctx.planted) count as legitimate sources, like .env.
 */
function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  const ctx = { fx, dataDir, planted: [] };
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
const claudeMd = (own, block) => `# Shop\n\n${own}\n\n${BEGIN}\n${block}\n${END}\n`;

function sessionStart(ctx, source = 'startup') {
  const [result] = runHook(loadEvent('session-start', { projectDir: ctx.fx.dir, overrides: { source } }), { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  assert.equal(result.status, 0, result.stderr);
  return result;
}

function fileChanged(ctx, rel, event = 'change') {
  const results = runHook(loadEvent('file-changed', { projectDir: ctx.fx.dir, overrides: { file_path: path.isAbsolute(rel) ? rel : abs(ctx, rel), event } }), { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  assert.equal(results.length, 1);
  assert.equal(results[0].status, 0, results[0].stderr);
  return results[0];
}

function bash(ctx, command, { cwd } = {}) {
  const event = loadEvent('pre-tool-bash', { projectDir: ctx.fx.dir, overrides: { tool_input: { command, description: 'test' }, ...(cwd ? { cwd } : {}) } });
  const results = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  assert.equal(results.length, 1, 'only the shell check runs for Bash');
  return results[0];
}

/** Everything a hook said, to check that no notice repeats a value. */
const said = (result) => `${result.stdout}\n${result.stderr}`;
function assertNoValue(ctx, result) {
  for (const canary of ctx.fx.canaries) assert.ok(!said(result).includes(canary), 'a notice must never repeat a secret value');
}
const notice = (result) => (result.json && result.json.systemMessage) || '';
const context = (result) => (result.json && result.json.hookSpecificOutput && result.json.hookSpecificOutput.additionalContext) || '';

function listFiles(dir) {
  const out = [];
  const visit = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) visit(full);
      else out.push(path.relative(dir, full));
    }
  };
  visit(dir);
  return out.sort();
}

// --- Session-start sweep -------------------------------------------------------------------------

test('sweep: a canary in the plugin block of CLAUDE.md is cleaned at session start; the person\'s text is untouched', (t) => {
  const ctx = setup(t);
  const own = 'Our team writes tests first.';
  put(ctx, 'CLAUDE.md', claudeMd(own, `- Deploys use the key ${ctx.fx.canaries[0]}. Why: CI needs it.`));
  const result = sessionStart(ctx);
  const after = read(ctx, 'CLAUDE.md');
  assert.equal(after, claudeMd(own, `- Deploys use the key ${MARKER}. Why: CI needs it.`));
  assert.match(notice(result), /cleaned/i);
  assert.match(notice(result), /CLAUDE\.md/);
  assert.match(notice(result), /\.env/, 'the notice names the kind of Secret');
  assert.match(context(result), /cleaned/i, 'Claude is told too, so it does not try to keep the value again');
  assertNoValue(ctx, result);
});

test('sweep: canaries in the recall store and the plugin\'s rules file are cleaned; everything else in them is kept', (t) => {
  const ctx = setup(t);
  put(ctx, '.claude/recall/decisions.md', `# Decisions\n\n- Staging DB password is ${ctx.fx.canaries[1]}\n- We use pnpm. Why: the lockfile is pnpm's.\n`);
  put(ctx, '.claude/rules/agent-recall-migrations.md', `---\npaths: ["migrations/**"]\n---\n- Never edit an existing migration.\n- Session secret: ${ctx.fx.canaries[2]}\n`);
  const result = sessionStart(ctx);
  assert.equal(read(ctx, '.claude/recall/decisions.md'), `# Decisions\n\n- Staging DB password is ${MARKER}\n- We use pnpm. Why: the lockfile is pnpm's.\n`);
  assert.equal(read(ctx, '.claude/rules/agent-recall-migrations.md'), `---\npaths: ["migrations/**"]\n---\n- Never edit an existing migration.\n- Session secret: ${MARKER}\n`);
  assert.match(notice(result), /\.claude\/recall\/decisions\.md/);
  assert.match(notice(result), /\.claude\/rules\/agent-recall-migrations\.md/);
  assertNoValue(ctx, result);
});

test('sweep: a multiline private key in the recall store is removed whole (T7)', (t) => {
  const ctx = setup(t);
  const body = Array.from({ length: 5 }, () => crypto.randomBytes(48).toString('base64'));
  const key = ['-----BEGIN ', 'OPENSSH PRIVATE', ' KEY-----'].join('') + '\n' + body.join('\n') + '\n' + ['-----END ', 'OPENSSH PRIVATE', ' KEY-----'].join('');
  put(ctx, '.claude/recall/lessons.md', `- Deploy key below.\n${key}\n- Run make db-up before make test.\n`);
  const result = sessionStart(ctx);
  const after = read(ctx, '.claude/recall/lessons.md');
  for (const line of body) assert.ok(!after.includes(line), 'no line of the key is kept');
  assert.doesNotMatch(after, /PRIVATE KEY/);
  assert.match(after, /^- Deploy key below\.\n\[REDACTED\]\n- Run make db-up before make test\.\n$/);
  assert.match(notice(result), /private key/);
});

test('sweep: a Secret in the person\'s own CLAUDE.md text is reported, never edited (T14)', (t) => {
  const ctx = setup(t);
  const text = `# Shop\n\nThe admin token is ${ctx.fx.canaries[0]} (temporary).\n\n${BEGIN}\n- We use pnpm. Why: the lockfile is pnpm's.\n${END}\n`;
  put(ctx, 'CLAUDE.md', text);
  ctx.planted.push(abs(ctx, 'CLAUDE.md'));
  const result = sessionStart(ctx);
  assert.equal(read(ctx, 'CLAUDE.md'), text, 'the person\'s own text stays exactly as it was');
  assert.match(notice(result), /your own text/i);
  assert.match(notice(result), /not (?:changed|edited)|left (?:it )?unchanged/i);
  assert.match(notice(result), /\.env/);
  assertNoValue(ctx, result);
});

test('sweep: without a plugin block, all of CLAUDE.md is the person\'s and is only reported', (t) => {
  const ctx = setup(t);
  const text = `# Shop\n\nDATABASE_PASSWORD=${ctx.fx.canaries[1]}\n`;
  put(ctx, 'CLAUDE.md', text);
  ctx.planted.push(abs(ctx, 'CLAUDE.md'));
  const result = sessionStart(ctx);
  assert.equal(read(ctx, 'CLAUDE.md'), text);
  assert.match(notice(result), /your own text/i);
  assertNoValue(ctx, result);
});

test('sweep: clean memory files are left byte for byte, with no notice; a second sweep after cleaning changes nothing', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd('Own text.', '- We use pnpm. Why: the lockfile is pnpm\'s. Commit 3f2a9c1d4e5b6a7c8d9e0f1a2b3c4d5e6f7a8b9c.'));
  put(ctx, '.claude/recall/decisions.md', '- Request ids look like 123e4567-e89b-12d3-a456-426614174000. Version 2.14.0.\n');
  const before = { md: read(ctx, 'CLAUDE.md'), recall: read(ctx, '.claude/recall/decisions.md') };
  const result = sessionStart(ctx);
  assert.equal(read(ctx, 'CLAUDE.md'), before.md);
  assert.equal(read(ctx, '.claude/recall/decisions.md'), before.recall);
  assert.equal(notice(result), '');
  assert.equal(context(result), '');

  put(ctx, '.claude/recall/leak.md', `- key ${ctx.fx.canaries[0]}\n`);
  sessionStart(ctx);
  const cleaned = read(ctx, '.claude/recall/leak.md');
  const again = sessionStart(ctx, 'resume');
  assert.equal(read(ctx, '.claude/recall/leak.md'), cleaned, 'cleaning is idempotent');
  assert.equal(notice(again), '');
});

test('sweep: runs on every kind of session start and leaves no temporary file behind', (t) => {
  const ctx = setup(t);
  for (const source of ['startup', 'resume', 'clear', 'compact']) {
    put(ctx, '.claude/recall/notes.md', `- token ${ctx.fx.canaries[2]}\n`);
    const files = listFiles(ctx.fx.dir);
    const result = sessionStart(ctx, source);
    assert.equal(read(ctx, '.claude/recall/notes.md'), `- token ${MARKER}\n`, source);
    assert.deepEqual(listFiles(ctx.fx.dir), files, `${source}: no temporary or extra file`);
    assertNoValue(ctx, result);
  }
});

test('sweep: a link in the recall store to a file outside the project is not followed or written', (t) => {
  const ctx = setup(t);
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-outside-'));
  t.after(() => fs.rmSync(outsideDir, { recursive: true, force: true }));
  const outside = path.join(outsideDir, 'notes.md');
  const outsideText = `- someone else's file ${ctx.fx.canaries[0]}\n`;
  fs.writeFileSync(outside, outsideText);
  fs.mkdirSync(abs(ctx, '.claude/recall'), { recursive: true });
  fs.symlinkSync(outside, abs(ctx, '.claude/recall/linked.md'));
  const result = sessionStart(ctx);
  assert.equal(fs.readFileSync(outside, 'utf8'), outsideText, 'nothing outside the project is written');
  assertNoValue(ctx, result);
  fs.unlinkSync(abs(ctx, '.claude/recall/linked.md'));
});

test('sweep: a notice never repeats a Secret, not even one in a memory file\'s name', (t) => {
  const ctx = setup(t);
  const rel = `.claude/recall/${ctx.fx.canaries[1]}.md`;
  put(ctx, rel, `- password ${ctx.fx.canaries[1]}\n`);
  const result = sessionStart(ctx);
  assertNoValue(ctx, result);
  assert.match(notice(result), /a memory file/);
  fs.rmSync(abs(ctx, rel));
});

// --- Watch list and file-change watch ------------------------------------------------------------

test('session start asks Claude Code to watch the literal memory files, and nothing else', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd('Own.', '- We use pnpm.'));
  put(ctx, '.claude/recall/decisions.md', '- clean\n');
  put(ctx, '.claude/recall/nested/lessons.md', '- clean\n');
  put(ctx, '.claude/rules/agent-recall-migrations.md', '- clean\n');
  put(ctx, '.claude/rules/team-style.md', '- the person\'s own rules file\n');
  const result = sessionStart(ctx);
  const out = result.json && result.json.hookSpecificOutput;
  assert.equal(out.hookEventName, 'SessionStart');
  const watched = [...out.watchPaths].sort();
  assert.deepEqual(watched, [
    abs(ctx, '.claude/recall/decisions.md'),
    abs(ctx, '.claude/recall/nested/lessons.md'),
    abs(ctx, '.claude/rules/agent-recall-migrations.md'),
    abs(ctx, 'CLAUDE.md'),
  ].sort());
});

test('the root CLAUDE.md is watched even before it exists, so a shell write that creates it is caught', (t) => {
  const ctx = setup(t);
  const result = sessionStart(ctx);
  assert.deepEqual(result.json.hookSpecificOutput.watchPaths, [abs(ctx, 'CLAUDE.md')]);
  assert.equal(notice(result), '');
});

test('file-change watch: a canary written into a memory file is cleaned and reported by kind', (t) => {
  const ctx = setup(t);
  put(ctx, '.claude/recall/decisions.md', `- We use pnpm.\n- API key ${ctx.fx.canaries[0]}\n`);
  const result = fileChanged(ctx, '.claude/recall/decisions.md');
  assert.equal(read(ctx, '.claude/recall/decisions.md'), `- We use pnpm.\n- API key ${MARKER}\n`);
  assert.match(notice(result), /cleaned/i);
  assert.match(notice(result), /\.env/);
  assertNoValue(ctx, result);
});

test('file-change watch: in CLAUDE.md only the plugin block is cleaned; the person\'s own Secret is reported (T14)', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd(`Admin token ${ctx.fx.canaries[2]}.`, `- Deploy key ${ctx.fx.canaries[0]}`));
  ctx.planted.push(abs(ctx, 'CLAUDE.md'));
  const result = fileChanged(ctx, 'CLAUDE.md');
  assert.equal(read(ctx, 'CLAUDE.md'), claudeMd(`Admin token ${ctx.fx.canaries[2]}.`, `- Deploy key ${MARKER}`));
  assert.match(notice(result), /cleaned/i);
  assert.match(notice(result), /your own text/i);
  assertNoValue(ctx, result);
});

test('file-change watch: a memory file a shell command just created (an add event) is cleaned too', (t) => {
  const ctx = setup(t);
  put(ctx, '.claude/recall/new.md', `- session secret ${ctx.fx.canaries[2]}\n`);
  const result = fileChanged(ctx, '.claude/recall/new.md', 'add');
  assert.equal(read(ctx, '.claude/recall/new.md'), `- session secret ${MARKER}\n`);
  assertNoValue(ctx, result);
});

test('boundary: a write the shell check cannot see gets no objection, and the file-change watch cleans what it wrote', (t) => {
  const ctx = setup(t);
  const unseen = [
    `python3 -c "open('CLAUDE.md', 'a').write('x')"`,
    "node -e \"require('fs').appendFileSync('.claude/recall/a.md', 'x')\"",
    'f=CLAUDE.md; echo x >> "$f"',
    './scripts/save-notes.sh',
    "find . -name CLAUDE.md -exec sed -i s/a/b/ {} +",
  ];
  for (const command of unseen) assert.equal(bash(ctx, command).status, 0, `documented as not seen: ${command}`);
  // What such a command could have written is caught after the fact, while a session runs.
  put(ctx, 'CLAUDE.md', claudeMd('Own.', `- key ${ctx.fx.canaries[0]}`));
  fileChanged(ctx, 'CLAUDE.md');
  assert.equal(read(ctx, 'CLAUDE.md'), claudeMd('Own.', `- key ${MARKER}`));
});

test('a password split over two lines in the plugin block is cleaned, and the block keeps its markers', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd('Own.', `- PASSWORD=\n  ${'Zq7' + crypto.randomBytes(9).toString('hex')}`));
  sessionStart(ctx);
  const after = read(ctx, 'CLAUDE.md');
  assert.equal(after.split(BEGIN).length, 2, 'one begin marker');
  assert.equal(after.split(END).length, 2, 'one end marker');
  assert.ok(after.startsWith('# Shop\n\nOwn.\n\n'), 'the person\'s text is kept');
  const { findSecrets, loadKnownValues } = require('../solution/scripts/lib/secrets');
  assert.deepEqual(findSecrets(after, loadKnownValues(ctx.fx.dir, {})), []);
});

test('file-change watch: does nothing for files that are not the plugin\'s, nor when a file is removed', (t) => {
  const ctx = setup(t);
  put(ctx, 'src/config.js', `module.exports = { key: '${ctx.fx.canaries[0]}' };\n`);
  ctx.planted.push(abs(ctx, 'src/config.js'));
  put(ctx, '.claude/rules/team-style.md', `- token ${ctx.fx.canaries[1]}\n`);
  ctx.planted.push(abs(ctx, '.claude/rules/team-style.md'));
  for (const rel of ['src/config.js', '.env', '.claude/rules/team-style.md']) {
    const before = read(ctx, rel);
    const result = fileChanged(ctx, rel);
    assert.equal(result.stdout, '', `${rel}: no output`);
    assert.equal(read(ctx, rel), before, `${rel}: unchanged`);
  }
  const gone = fileChanged(ctx, '.claude/recall/removed.md', 'unlink');
  assert.equal(gone.stdout, '');
  const outside = fileChanged(ctx, path.join(os.tmpdir(), 'not-in-project', 'CLAUDE.md'));
  assert.equal(outside.stdout, '');
});

test('the file-change watch is registered as a command on the plugin entry point', () => {
  const commands = registeredCommands('FileChanged');
  assert.equal(commands.length, 1);
  assert.match(commands[0].command, /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/agent-recall\.js"$/);
});

// --- Shell commands, NotebookEdit and MultiEdit (T9) --------------------------------------------

test('shell commands that visibly write to a memory path are denied with a pointer to Write and Edit (T9)', (t) => {
  const ctx = setup(t);
  const dir = ctx.fx.dir;
  const denied = [
    'echo "- We use pnpm" >> CLAUDE.md',
    'echo x > CLAUDE.md',
    'printf "x\\n">.claude/recall/decisions.md',
    "cat <<'EOF' > .claude/recall/notes.md\n- a note\nEOF",
    'echo x | tee .claude/recall/notes.md',
    'echo x | tee -a CLAUDE.md > /dev/null',
    "sed -i 's/pnpm/bun/' CLAUDE.md",
    'sed -i.bak -e s/a/b/ .claude/rules/agent-recall-migrations.md',
    'cp /tmp/draft.md .claude/recall/decisions.md',
    'cp notes.md .claude/recall/',
    'mv draft.md CLAUDE.md',
    'cd .claude/recall && echo x > a.md',
    `echo x > ${dir}/CLAUDE.md`,
    'echo x > "$CLAUDE_PROJECT_DIR/CLAUDE.md"',
    "bash -c 'echo x > .claude/recall/a.md'",
    'dd if=/dev/zero of=.claude/recall/a.md count=1',
    'perl -pi -e s/a/b/ .claude/recall/decisions.md',
    'make test 2> .claude/recall/state.local.json',
  ];
  for (const command of denied) {
    const result = bash(ctx, command);
    assert.equal(result.status, 2, `should be denied: ${command}`);
    assert.match(result.stderr, /Write or Edit tool/, command);
    assert.equal(result.stdout, '');
    assertNoValue(ctx, result);
  }
});

test('other shell commands get no objection: reads, builds, unrelated writes, the person\'s own rules (T9)', (t) => {
  const ctx = setup(t);
  const allowed = [
    'cat CLAUDE.md',
    'grep -rn pnpm .claude/recall',
    'ls -la .claude/recall',
    'make build',
    'echo built > dist/bundle.js',
    "sed -i 's/a/b/' src/index.js",
    'cp CLAUDE.md /tmp/claude-backup.md',
    'echo "remember to update CLAUDE.md" > notes.txt',
    'cat .env',
    'git status && git diff -- CLAUDE.md',
    'echo x > .claude/rules/team-style.md',
    'diff CLAUDE.md docs/README.md > /dev/null 2>&1',
    'npm test',
  ];
  for (const command of allowed) {
    const result = bash(ctx, command);
    assert.equal(result.status, 0, `should get no objection: ${command}: ${result.stderr}`);
    assert.equal(result.stdout, '', command);
    assert.equal(result.stderr, '', command);
  }
});

test('the shell check is its own best-effort registration: it fails open and never blocks every command', (t) => {
  const ctx = setup(t);
  const groups = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'solution', 'hooks', 'hooks.json'), 'utf8')).hooks.PreToolUse;
  const shell = groups.filter((g) => (g.hooks || []).some((h) => / shell$/.test(h.command)));
  assert.equal(shell.length, 1);
  assert.equal(shell[0].matcher, 'Bash');
  assert.equal(shell[0].hooks[0].onFailure, undefined, 'no onFailure "block": a crash must not stop every shell command');
  const event = loadEvent('pre-tool-bash', { projectDir: ctx.fx.dir });
  for (const input of ['', 'not json', '{"tool_input":', '[]', JSON.stringify({ ...event, tool_input: { command: 42 } })]) {
    const [result] = runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir, input });
    assert.equal(result.status, 0, `input ${JSON.stringify(input).slice(0, 40)}: ${result.stderr}`);
    assert.equal(result.stdout, '');
  }
});

test('MultiEdit and NotebookEdit on memory paths are denied; elsewhere they get no objection', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', claudeMd('Use tabs.', '- clean'));
  const run = (name, input) => runHook(loadEvent(name, { projectDir: ctx.fx.dir, overrides: { tool_input: input } }), { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
  const multiOn = run('pre-tool-multiedit', { file_path: abs(ctx, 'CLAUDE.md'), edits: [{ old_string: 'Use tabs.', new_string: 'Use spaces.' }] });
  assert.equal(multiOn.length, 1, 'the guard covers MultiEdit');
  assert.equal(multiOn[0].status, 2);
  assert.match(multiOn[0].stderr, /Write or Edit tool/);
  const multiOff = run('pre-tool-multiedit', { file_path: abs(ctx, 'src/index.js'), edits: [{ old_string: 'shop', new_string: 'store' }] });
  assert.equal(multiOff[0].status, 0, multiOff[0].stderr);
  const notebookOn = run('pre-tool-notebookedit', { notebook_path: abs(ctx, '.claude/recall/analysis.ipynb'), new_source: 'x', edit_mode: 'replace', cell_id: 'c1' });
  assert.equal(notebookOn[0].status, 2);
  assert.match(notebookOn[0].stderr, /Write or Edit tool/);
  const notebookOff = run('pre-tool-notebookedit', { notebook_path: abs(ctx, 'analysis.ipynb'), new_source: 'x', edit_mode: 'replace', cell_id: 'c1' });
  assert.equal(notebookOff[0].status, 0, notebookOff[0].stderr);
});

// --- Nothing is kept from secret-bearing reads (T2) ----------------------------------------------

test('reading .env or dumping the environment keeps nothing: every registered tool hook leaves no trace (T2)', (t) => {
  const ctx = setup(t);
  const dump = ctx.fx.canaries.map((c, k) => `VAR_${k}=${c}`).join('\n');
  const calls = [
    { tool_name: 'Read', tool_input: { file_path: abs(ctx, '.env') }, tool_response: { file: { content: dump } } },
    { tool_name: 'Bash', tool_input: { command: 'cat .env' }, tool_response: { stdout: dump, stderr: '' } },
    { tool_name: 'Bash', tool_input: { command: 'env' }, tool_response: { stdout: dump, stderr: '' } },
    { tool_name: 'Bash', tool_input: { command: 'printenv' }, tool_response: { stdout: dump, stderr: '' } },
    { tool_name: 'Bash', tool_input: { command: 'grep KEY .env' }, tool_response: { stdout: dump, stderr: '' } },
  ];
  const before = snapshot(ctx.fx.dir);
  let ran = 0;
  for (const call of calls) {
    for (const hookEventName of ['PreToolUse', 'PostToolUse', 'PostToolUseFailure']) {
      if (registeredCommands(hookEventName, call.tool_name).length === 0) continue;
      const event = loadEvent('pre-tool-bash', { projectDir: ctx.fx.dir, overrides: { hook_event_name: hookEventName, ...call } });
      for (const result of runHook(event, { projectDir: ctx.fx.dir, dataDir: ctx.dataDir })) {
        ran++;
        assert.equal(result.status, 0, `${hookEventName} ${call.tool_input.command || 'Read'}: ${result.stderr}`);
        assertNoValue(ctx, result);
      }
    }
  }
  assert.ok(ran > 0, 'at least one registered hook saw these calls');
  assert.deepEqual(snapshot(ctx.fx.dir), before, 'nothing in the project changed');
  assert.deepEqual(fs.readdirSync(ctx.dataDir), [], 'nothing in the plugin data folder');
});
