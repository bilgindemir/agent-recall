# Agent Recall

A Claude Code plugin that gives Claude a project memory: it keeps what was agreed and learned while working, and brings it back where and when it matters.

## Language

**Memory**:
Anything the plugin keeps about a project between sessions. Every **Decision**, **Rule** and **Lesson** is a Memory.
_Avoid_: note, fact, knowledge item

**Decision**:
A **Memory** of something agreed, with who agreed it, when, and why.
_Avoid_: agreement, choice

**Rule**:
A **Memory** that instructs, with a **Scope** where it applies and, optionally, an **End condition** after which it no longer does.
_Avoid_: instruction, guideline, policy

**Lesson**:
A **Memory** of how the project really works, learned from a failure: a command that failed and then succeeded once how it was run changed, or a wrong belief about the project that the person corrected. A Lesson states a fact of the project; a choice for the future is a **Decision** or **Rule**.
_Avoid_: learning, gotcha, mistake

**Scope**:
The folders, tasks or moments a **Rule** is meant for; outside its Scope the Rule stays silent.
_Avoid_: context, area

**Subject key**:
The name of what a **Memory** is about, such as the package manager. The project keeps one Memory per subject key; a new Memory on a kept subject updates that one.
_Avoid_: id, slug

**Authoritative entry**:
For a **Subject key** kept more than once (for example after an interrupted move), the one Memory whose recorded who-and-when is complete and which passes its checks. Only it applies. If there isn't exactly one, none of them applies and the person is asked which is right; the file's age never decides.
_Avoid_: latest, newest copy

**End condition**:
The event or state after which a **Rule** stops applying, such as a branch being merged.
_Avoid_: expiry date, TTL

**Expired**:
A **Rule** whose **End condition** has been met. An Expired Rule no longer applies.
_Avoid_: obsolete, outdated

**Stale**:
A **Memory** whose underlying code or evidence has changed since it was kept. A Stale Memory is not necessarily wrong: it must be **Revalidated** before it is trusted again.
_Avoid_: outdated, invalid

**Cue**:
A word or phrase, path pattern or command pattern attached to a **Memory**, which brings the Memory back when a prompt or an action matches it.
_Avoid_: trigger, keyword, tag

**Capture opportunity**:
A moment in the conversation that may hold a **Memory** worth keeping. It ends as kept (a **Proposal** was made) or declined (considered and intentionally not kept).
_Avoid_: trigger, hit, candidate

**Proposal**:
A visible edit that would keep, change or retire a **Memory** in its one place. Once applied, it is accepted, whether the person approved it in a prompt or their permission mode allowed it automatically, except a Proposal that weakens a **Block**, which needs the person's own approval.
_Avoid_: suggestion, pending change

**Revalidation**:
Checking a **Stale** **Memory** against the project as it is now, which confirms it, updates it, or retires it.
_Avoid_: refresh, re-check

**Secret**:
A value that grants access, such as a key, token, password, credential or any `.env` value. A Secret is never part of a **Memory**: a Memory may say where a Secret lives, never what it is.
_Avoid_: credential, sensitive data

**Break**:
An action that goes against an active **Rule** inside its **Scope** and was actually carried out. An attempt that was refused, or that failed, is not a Break.
_Avoid_: violation, infraction

**Block**:
Refusing an action before it runs, because its **Rule** has already been broken despite a reminder. Only a Rule whose forbidden action can be recognised exactly can Block; an **Expired** or **Stale** Rule never does.
_Avoid_: enforcement, hard rule, ban
