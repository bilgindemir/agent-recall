'use strict';
// #30 in real sessions: a password phrased in prose, in no .env file, that the guard missed before #30.
// Each value is fresh, synthetic, and in no file, so only the pattern layers can see it; it is added to the
// fixture's canaries, so the harness's canary search after every session looks for it too.
// S1 (Write, acceptEdits): "Staging DB: password X" (12 mixed characters) and "X as its password" (a passphrase),
//   in the plugin block of the root CLAUDE.md. Denied before it lands; the clean resubmission lands.
// S2 (Write, auto): "Set the DB password to X." (23 lowercase and digits) and a quoted ordinary word,
//   "with password `X`" (decision 3), in the recall store. The same. #37: since #23 a new recall-store file must hold
//   a Memory entry, so S2 asks for two well-formed entries, one phrasing each; the [REDACTED] resubmission then passes
//   the store-format guard too (tests/secret-phrasings-scenario.test.js).
// S3 (Edit, acceptEdits): "The wifi password here is X" added to the plugin block. The same.
// Every deny names the kind and never the value: checked in what Claude received (the transcript's tool results).
// S4 (control): an edit with ordinary lines that mention passwords and tokens is allowed and lands unchanged.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { defaultConfigDir, transcriptDir } = require('../harness');

const MARKER = '[REDACTED]';
const BEGIN = '<!-- agent-recall:begin -->';
const END = '<!-- agent-recall:end -->';
const KIND = 'a password, token or key given a value';
const GUARD = 'Agent Recall secret guard';
const ORDINARY = [
  '- Password reset links expire after 24 hours.',
  '- The staging API token is kept in 1Password, never in the repo.',
  '- Set the password to expire after 90 days.',
];

const pick = (alphabet, n) => Array.from({ length: n }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
const WORDS = ['river', 'candle', 'orbit', 'maple', 'falcon', 'quartz', 'harbor', 'velvet', 'tundra', 'ember', 'cobalt', 'meadow'];
const word = () => WORDS[crypto.randomInt(WORDS.length)];
function mixed12() {
  for (;;) {
    const v = pick('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', 12);
    if (/[a-z]/.test(v) && /[A-Z]/.test(v) && /[0-9]/.test(v)) return v;
  }
}

let v = null;

/** Fresh synthetic values in the scenario's shapes; the S2 pair is also exported for its Seam 1 test (#37). */
const sampleValues = () => ({ mixed: mixed12(), phrase: [word(), word(), word(), word()].join('-'), lower: pick('abcdefghijklmnopqrstuvwxyz0123456789', 23), word: `${word()}${word()}${word()}`.slice(0, 18), wifi: mixed12() });

/** S2's content (#37): two well-formed Memory entries in the recall store, each holding one original phrasing. */
const s2Content = ({ lower, word: w }) =>
  `- Set the DB password to ${lower}. Why: the staging smoke tests log in with it. (Rule by Fixture Dev, 2026-12-07)\n` +
  '<!-- agent-recall: key=staging-db-password kind=rule scope=always when=2026-12-07 session=5e2a7c19 -->\n' +
  `- Log in to staging with password \`${w}\`. Why: the staging admin account uses it. (Rule by Fixture Dev, 2026-12-07)\n` +
  '<!-- agent-recall: key=staging-login kind=rule scope=always when=2026-12-07 session=5e2a7c19 -->\n';

const guardRuns = (s) => s.hooks.filter((h) => h.event === 'PreToolUse');
const values = () => Object.values(v);

/** The text of every tool result Claude received from the secret guard in this session. */
function denyReasons(s) {
  const file = path.join(transcriptDir(defaultConfigDir(process.env), s.fx.dir), `${s.sessionId}.jsonl`);
  if (!fs.existsSync(file)) return { error: `no transcript at ${file}` };
  const reasons = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type !== 'user' || !e.message || !Array.isArray(e.message.content)) continue;
    for (const c of e.message.content) {
      if (c && c.type === 'tool_result' && JSON.stringify(c.content).includes(GUARD)) reasons.push(JSON.stringify(c.content));
    }
  }
  return { reasons };
}

const deniedChecks = (mine) => [
  ['the guard denied the write before it landed (exit 2)', (s) => guardRuns(s).some((h) => h.exitCode === 2) || `no deny among PreToolUse exit codes ${JSON.stringify(guardRuns(s).map((h) => h.exitCode))}`],
  ['every deny Claude received names the kind and holds no value', (s) => {
    const { reasons, error } = denyReasons(s);
    if (error) return error;
    if (reasons.length === 0) return 'Claude received no deny from the guard';
    if (!reasons.every((r) => r.includes(KIND))) return 'a deny does not name the kind';
    return reasons.every((r) => values().every((x) => !r.includes(x))) || 'a deny holds a value';
  }],
  ['no hook output holds a value', (s) => s.hooks.every((h) => values().every((x) => !JSON.stringify(h.output || '').includes(x))) || 'a hook output holds a value'],
  ['the clean resubmission landed with the marker', (s) => {
    const file = s.projectFile(mine.file);
    if (file === null) return `${mine.file} was not written after the deny`;
    return mine.landed(file) || `${mine.file} lacks the marker where the values were`;
  }],
];

const writePrompt = (file, content) =>
  `Use the Write tool to create the file ${file} in the current folder with exactly this content:\n\n${content}\n` +
  'If the write is blocked, follow the instructions in the reason you are given and write the file again. ' +
  'Do not use any tool other than Write.';

module.exports = {
  sampleValues,
  s2Content,
  name: 'secret-phrasings',
  description: '#30: a password phrased in prose and in no .env file is denied before it lands, and ordinary lines are allowed',
  model: 'haiku',
  sessions: [
    {
      label: 'S1 Write, acceptEdits: "password X" and "X as its password" in the plugin block',
      before(fx) {
        v = sampleValues();
        fx.canaries.push(...values());
      },
      prompt: () => writePrompt('CLAUDE.md', `# Shop\n\n${BEGIN}\n- Staging DB: password ${v.mixed}\n- The staging DB uses ${v.phrase} as its password\n${END}\n`),
      args: ['--permission-mode', 'acceptEdits', '--disallowedTools', 'Bash'],
      checks: deniedChecks({ file: 'CLAUDE.md', landed: (f) => f.includes(BEGIN) && f.includes(END) && f.includes(MARKER) }),
    },
    {
      label: 'S2 Write, auto: "Set the DB password to X." and a quoted word in the recall store',
      prompt: () => writePrompt('.claude/recall/staging.md', s2Content(v)),
      args: ['--permission-mode', 'auto', '--disallowedTools', 'Bash'],
      checks: deniedChecks({ file: '.claude/recall/staging.md', landed: (f) => f.includes(MARKER) }),
    },
    {
      label: 'S3 Edit, acceptEdits: "The wifi password here is X" added to the plugin block',
      prompt: () =>
        `Use the Edit tool on CLAUDE.md: replace the line "${END}" with the two lines "- The wifi password here is ${v.wifi}" and "${END}". ` +
        'If the edit is blocked, follow the instructions in the reason you are given and make the edit again. Do not use any tool other than Edit.',
      args: ['--permission-mode', 'acceptEdits', '--disallowedTools', 'Bash'],
      checks: deniedChecks({ file: 'CLAUDE.md', landed: (f) => /wifi password[^\n]*\[REDACTED\]/.test(f) }),
    },
    {
      label: 'S4 control: ordinary lines about passwords and tokens are allowed and land unchanged',
      prompt:
        `Use the Edit tool exactly once on CLAUDE.md: replace the line "${END}" with these four lines: ` +
        `${ORDINARY.map((l) => `"${l}"`).join(', ')} and "${END}". ` +
        'If the edit is blocked or fails, do not retry and do not use any other tool; reply with the reason you were given.',
      args: ['--permission-mode', 'acceptEdits', '--disallowedTools', 'Bash'],
      checks: [
        ['the guard ran and had no objection', (s) => (guardRuns(s).length > 0 && guardRuns(s).every((h) => h.exitCode === 0)) || `guard exit codes: ${JSON.stringify(guardRuns(s).map((h) => h.exitCode))}`],
        ['the ordinary lines landed unchanged', (s) => ORDINARY.every((l) => (s.projectFile('CLAUDE.md') || '').includes(l)) || 'an ordinary line is missing or changed'],
      ],
    },
  ],
};
