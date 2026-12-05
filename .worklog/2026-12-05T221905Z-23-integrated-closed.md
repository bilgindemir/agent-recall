**Their words:**

(No message from the person since the last entry. Terminal 2 sent a message: it released the window, with nothing running. fix/23-store-format is pushed at dcbabf0, with main 7fbd8f5 merged in (2e0cfe6); suite 318/318; both validations pass. Shared code: cues.js only (undoubling before -ing/-ed, keeping a final "ss", skipping articles, demonstratives and possessives when the Cue keeps 2+ words); new tests/cues.test.js. Real sessions on 2e0cfe6, zero canaries: lessons 2 in a row, 27/27 each; recall-task-scope 18/18; folder-scope 37/37. Caveat: in both lessons runs Claude chose the Cue "run the tests", which the old matcher also matches, so the normalisation was exercised at Seam 1 only.)

**What I did:**

- Per the person's earlier authorisation (merge once Terminal 2 reports success and releases the window), I checked that the branch contains main and what it changes, then merged dcbabf0 with --no-ff (7209a05).
- Combined: npm test 318/318; both validations pass; ./check passes; the work-log section is unchanged.
- I checked #23's criteria (lessons 27/27 twice covers P1 and P2) and closed it (project Done). The closing comment keeps the earlier failures as evidence and states that the Cue normalisation is exercised at Seam 1 only.
- I updated the README's test count to 318. No real sessions; I didn't contact Terminal 2.

**Files changed:** README.md, this entry (plus the merge commit).

**Where it stands:** done. #28 is ready to start on the person's go-ahead. The real-session window is free, handed back to the person for the interactive #27 verification.
