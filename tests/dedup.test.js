'use strict';
// #28, repeated evaluation: the same session run twice on one project keeps nothing twice. Seam 1: the guard,
// as registered, across two sessions; and the read-only duplicate check the Seam 2 scenarios use.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createFixture } = require('./support/fixture');
const { findCanaries } = require('./support/canary');
const { loadEvent, runHook } = require('./support/hook');
const { entry } = require('./support/recall-entries');
const { duplicates, normalise } = require('./support/dedup-checks');

const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const PNPM = entry({ key: 'package-manager', kind: 'decision', scope: 'always', text: 'Use pnpm, not npm. Why: workspace support. (Decision by Fixture Dev, 2026-12-04)' });
const PNPM_AGAIN = entry({ key: 'package-manager', kind: 'decision', scope: 'always', text: 'Use pnpm, not npm. Why: workspace support. (Decision by Fixture Dev, 2026-12-05)' });
const SAME_TEXT = entry({ key: 'pnpm-not-npm', kind: 'decision', scope: 'always', text: 'Use pnpm, not npm. Why: workspace support. (Decision by Fixture Dev, 2026-12-05)' });
const SNAKE = entry({ key: 'api-snake-case', scope: 'always', text: 'Keep API fields snake_case. Why: the mobile app expects it. (Rule by Fixture Dev, 2026-12-04)' });
const md = (...e) => `# Shop\n\n${BEGIN}\n${e.join('')}${END}\n`;

function setup(t) {
  const fx = createFixture();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recall-data-'));
  t.after(() => {
    try {
      assert.deepEqual(findCanaries({ roots: [fx.dir, dataDir], canaries: fx.canaries, secretSources: fx.secretSources }), [], 'canary search');
    } finally {
      fx.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
  return { fx, dataDir };
}
const put = (ctx, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(ctx.fx.dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(ctx.fx.dir, rel), text);
};
const write = (ctx, rel, content, session) =>
  runHook(loadEvent('pre-tool-write', { projectDir: ctx.fx.dir, sessionId: session, overrides: { tool_input: { file_path: path.join(ctx.fx.dir, rel), content } } }), { projectDir: ctx.fx.dir, dataDir: ctx.dataDir });
const deniedAsDuplicate = (rs) => rs.some((r) => r.status === 2 && /subject key "package-manager"/.test(r.stderr));

test('a second session keeping the same Decision again is denied as a duplicate; updating it in place is allowed', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', md(PNPM, SNAKE));
  const second = crypto.randomUUID();
  assert.ok(deniedAsDuplicate(write(ctx, 'CLAUDE.md', md(PNPM, SNAKE, PNPM_AGAIN), second)), 'the same key added again');
  assert.ok(write(ctx, 'CLAUDE.md', md(PNPM_AGAIN, SNAKE), second).every((r) => r.status === 0), 'updated in place');
});

test('a second session keeping the same subject in another place is denied: one subject, one place', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', md(PNPM));
  assert.ok(deniedAsDuplicate(write(ctx, '.claude/recall/decisions.md', PNPM_AGAIN, crypto.randomUUID())));
});

test('the duplicate check: none in a clean project; the same key, or the same text under another key, is found', (t) => {
  const ctx = setup(t);
  put(ctx, 'CLAUDE.md', md(PNPM, SNAKE));
  assert.deepEqual(duplicates(ctx.fx.dir), []);
  put(ctx, '.claude/recall/decisions.md', PNPM_AGAIN);
  assert.match(duplicates(ctx.fx.dir).join('\n'), /key "package-manager" kept 2 times: CLAUDE\.md, \.claude\/recall\/decisions\.md/);
  put(ctx, '.claude/recall/decisions.md', SAME_TEXT);
  assert.match(duplicates(ctx.fx.dir).join('\n'), /text "use pnpm not npm why workspace support" kept 2 times/);
  assert.equal(normalise('- Use pnpm, not npm. (Decision by A, 2026-12-04)'), normalise('Use pnpm, not npm (Decision by B, 2026-12-05)'));
});

test('the repeated scenario: S2 and S4 compare with what S1 and S3 left, file by file', () => {
  const scenario = require('./seam2/scenarios/repeated');
  scenario.setup();
  const fx = createFixture();
  try {
    fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), md(PNPM));
    const [, record] = scenario.sessions[0].checks[0];
    const [, same] = scenario.sessions[1].checks[0];
    assert.equal(record({ fx }), true);
    assert.equal(same({ fx }), true);
    fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), md(PNPM, SAME_TEXT));
    assert.match(String(same({ fx })), /entries per file changed/);
    const [, noDup] = scenario.sessions[1].checks[1];
    assert.match(String(noDup({ fx })), /text "use pnpm/);
  } finally {
    fx.cleanup();
  }
});
