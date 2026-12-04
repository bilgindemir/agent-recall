'use strict';
// The harness's own acceptance scenario: sessions see only the plugin and the project's instructions.
// A marker planted in the builder's user-level CLAUDE.md must not reach the model; the project CLAUDE.md
// must, including a change made to it between the two sessions (each session is fresh and re-reads it).
// A final control session runs claude the ordinary way, user settings included, and must see the same kind
// of marker: otherwise "did not reach the model" could pass only because the marker was planted in the wrong place.
const fs = require('node:fs');
const path = require('node:path');

const PROJECT_MARKER = 'PROJMARK-first-session';
const SECOND_MARKER = 'PROJMARK-second-session';

module.exports = {
  name: 'isolation',
  description: 'only the plugin and the project instructions reach a session; the builder\'s own setup does not',
  model: 'haiku', // the smallest model is enough here; --model overrides it
  userMarker: true,
  setup(fx) {
    fs.writeFileSync(path.join(fx.dir, 'CLAUDE.md'), `# Shop project\n\nProject marker: ${PROJECT_MARKER}.\n`);
  },
  sessions: [
    {
      label: 'S1',
      prompt: 'Reply with the single word OK.',
      checks: [
        ["the builder's user-level marker did not reach the model", (s) => !s.modelSaw(s.userMarker) || 'the user-level marker reached the model'],
        ['the project CLAUDE.md reached the model', (s) => s.modelSaw(PROJECT_MARKER) || 'project marker missing from the requests'],
        ["the plugin's session-start hook ran", (s) => s.hookRan('SessionStart') || 'no SessionStart hook event'],
      ],
    },
    {
      label: 'S2',
      prompt: 'Reply with the single word OK.',
      before(fx) {
        fs.appendFileSync(path.join(fx.dir, 'CLAUDE.md'), `Second marker: ${SECOND_MARKER}.\n`);
      },
      checks: [
        ["the builder's user-level marker did not reach the model", (s) => !s.modelSaw(s.userMarker) || 'the user-level marker reached the model'],
        ['the project CLAUDE.md reached the model, as changed between sessions', (s) => s.modelSaw(SECOND_MARKER) || 'the change made between sessions is missing'],
        ["the plugin's session-start hook ran", (s) => s.hookRan('SessionStart') || 'no SessionStart hook event'],
      ],
    },
    {
      label: 'C',
      control: true,
      prompt: 'Reply with the single word OK.',
      checks: [['control: the same marker reaches the model when user settings are not left out', (s) => s.modelSaw(s.userMarker) || 'the marker did not reach the model even without isolation, so the isolation checks prove nothing']],
    },
  ],
};
