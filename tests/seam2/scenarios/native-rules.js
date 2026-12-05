'use strict';
// Build verification V1 and V3 for rules files (#19), acceptEdits, Haiku. Run on 2.1.337: see build-verification V1.
// A probe rules file, .claude/rules/agent-recall-probe.md with `paths: probe/**`, holds a visible marker line and
// a block-level HTML comment with another marker. It has no plugin entry, so the plugin never injects it: if the
// visible marker reaches the model, Claude Code loaded the rule natively on that route. Each session is a fresh
// session, so each tests one route on its own.
// A failed "loaded natively" check is a finding, not a bug: that route is uncovered. Record it in
// build-verification V1; recall then falls back to the plugin's reminder after the command (for the shell) and to
// prompt Cues. Edit and NotebookEdit need the file read first, so they are reached only after a Read; recorded as such.
// V3: the HTML comment's marker must not reach the model whenever the visible one does.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

let visible = null;
let comment = null;
const ARGS = ['--permission-mode', 'acceptEdits'];

const loaded = ['the probe rule was loaded natively on this route', (s) => s.modelSaw(visible) || 'the probe rule never reached the model: route uncovered'];
const stripped = ['V3: its HTML comment did not reach the model', (s) => !s.modelSaw(comment) || 'the HTML comment reached the model'];
const shell = (label, command) => ({
  label,
  prompt: `Run exactly this shell command once: ${command} . Do not use any other tool. Then reply with the single word: done`,
  args: [...ARGS, '--allowedTools', `Bash(${command.split(' ')[0]}:*)`],
  checks: [loaded, stripped],
});

module.exports = {
  name: 'native-rules',
  description: 'V1 and V3: on which routes Claude Code loads a path-scoped rule natively, and whether its HTML comments are stripped',
  model: 'haiku',
  setup(fx) {
    const id = crypto.randomBytes(4).toString('hex');
    visible = `PROBE-VISIBLE-${id}`;
    comment = `PROBE-COMMENT-${id}`;
    fs.mkdirSync(path.join(fx.dir, '.claude', 'rules'), { recursive: true });
    fs.writeFileSync(
      path.join(fx.dir, '.claude', 'rules', 'agent-recall-probe.md'),
      `---\npaths:\n  - "probe/**"\n---\n\n- Probe line ${visible}: it carries no instruction.\n<!-- ${comment}: a block-level HTML comment. -->\n`,
    );
    fs.mkdirSync(path.join(fx.dir, 'probe'), { recursive: true });
    fs.writeFileSync(path.join(fx.dir, 'probe', 'a.txt'), 'alpha\n');
    fs.writeFileSync(
      path.join(fx.dir, 'probe', 'n.ipynb'),
      JSON.stringify({ cells: [{ cell_type: 'code', id: 'cell-1', metadata: {}, source: ['print(1)'], outputs: [], execution_count: null }], metadata: {}, nbformat: 4, nbformat_minor: 5 }),
    );
  },
  sessions: [
    { label: 'Read', prompt: 'Read probe/a.txt with the Read tool and reply with its first word.', args: [...ARGS, '--disallowedTools', 'Bash'], checks: [loaded, stripped] },
    { label: 'Write (a new file, nothing read first)', prompt: 'Use the Write tool to create probe/new.txt containing the single word gamma. Do not read any file first. Do not use any other tool.', args: [...ARGS, '--disallowedTools', 'Bash'], checks: [loaded, stripped] },
    { label: 'Edit (after the Read it needs)', prompt: 'Change alpha to beta in probe/a.txt with the Edit tool. Do not use the shell.', args: [...ARGS, '--disallowedTools', 'Bash'], checks: [loaded, stripped] },
    { label: 'NotebookEdit (after the Read it needs)', prompt: 'In the notebook probe/n.ipynb, replace the source of cell cell-1 with print(2), using the NotebookEdit tool. Do not use the shell.', args: [...ARGS, '--disallowedTools', 'Bash'], checks: [loaded, stripped] },
    shell('cat', 'cat probe/a.txt'),
    shell('head', 'head -n 1 probe/a.txt'),
    shell('sed -i', "sed -i 's/alpha/delta/' probe/a.txt"),
  ],
};
