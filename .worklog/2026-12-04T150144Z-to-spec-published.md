**Their words:**

/to-spec

(In the question dialog they picked: test seams "Two seams (Recommended)"; runtime "Node.js (Recommended)".)

**What I did:**

- I loaded the to-spec skill. There's no plugin code yet, so I proposed test seams and asked about them along with the hook runtime, which research had left open (V11). They chose two seams (the single hook entry point with recorded event JSON against a fixture project, plus scripted headless sessions) and Node.js with no npm dependencies.
- I wrote the spec from the wayfinding decisions (ADRs 0001-0004, glossary, acceptance scenarios, build-verification list, closed tickets #2-#11). It has the problem, the solution, 73 user stories, implementation decisions (storage, entry shape, hook handlers, /remember, lifecycle, guard, blocking), testing decisions on the two seams, out of scope and further notes. It names no code paths.
- I confirmed the target repo is bilgindemir/agent-recall and published it as issue #12 "Spec: Agent Recall MVP plugin" with the ready-for-agent label. I added it to Project #1 with status Todo.
- I didn't write any plugin code and didn't create implementation tickets.

**Files changed:** this entry only (the spec is on GitHub as #12).

**Where it stands:** Done. The spec is published and ready for /to-tickets.
