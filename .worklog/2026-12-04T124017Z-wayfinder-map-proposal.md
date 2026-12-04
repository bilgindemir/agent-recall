**Their words:**

[pasted: their answers to round 1 of the destination grilling, about 35 lines. Q1: option (a), a build-ready MVP spec for all six jobs plus the mandatory constraints. Q2: finish wayfinding by end of today (Fri 4 Dec), with Sat midday as the fallback for critical decisions. Q3: accept, with secret protection, try-plugin isolation, install reliability and the evaluation constraints in scope; extensions, README and video out of scope. Q4: accept the vocabulary, with one clarification: a change in code or evidence means the memory must be revalidated, not that it's invalid. Extra guidance: aim for first place through reliable behaviour on all six jobs, put mandatory capabilities first, keep the map proportionate, assume no scoring weights, don't lock architecture early, keep the work-log section and logging. They asked me to record this and present the proposed map, tickets, dependencies, types and order for review before creating anything, and not to start implementing.]

**What I did:**

- I created GLOSSARY.md with Memory, Decision, Rule, Lesson, Stale and Expired. I also added Scope, End condition and Revalidation, because the accepted definitions depend on them. Stale is defined as "needs Revalidation", not as invalid.
- I proposed the wayfinder map in chat. It has the destination, notes and 9 tickets: A research on plugin hook capabilities; B prototype of acceptance scenarios; C to I grillings on storage, capture, recall and scope, expiry and staleness and dedupe, lessons, escalating to a block, and secrets. I included the blocking edges, the order, the fog and what's out of scope. I asked for approval before creating anything.
- I didn't create any issues, labels or tickets, and wrote no code.

**Files changed:** GLOSSARY.md (new), this entry.

**Where it stands:** Waiting for them to approve or change the proposed map.
