# 0009. Deep memory, for every agent

**Status:** Proposed, 2026-12-14. Waits on the owner for the six decisions below; each has a
proposed answer. The base tasks that do not depend on them (`MEM-1`, `MEM-2`, `MEM-3`) go ahead.
The plan and its tasks are in `docs/dev/memory.md`.

## Context

Zeca remembers what passes through Vults' own chat: a journal of 90 days, a recall over it, and a
small curated memory in git that changes only with the user's click. A decision made in a Codex
session, a mistake Claude Code already paid for, a preference said once to Cursor: none of it is
kept, and no agent Vults watches is ever told.

The goal is one memory per project, fed by every agent's sessions, searchable by the user, and
handed to whichever agent works on that project next. It is built in three levels:

- **L0, raw index:** the messages of every session, redacted, searchable, with no model call.
- **L1, items:** decisions, facts, lessons, pitfalls, tasks and preferences that a model reads in
  those messages, each dated, traced to its source and replaceable.
- **L2, curated facts:** the git memory of today, unchanged, still written only with a click.

The memory is keyed by project, never by agent: the agent is only where an item came from. That is
what lets a lesson learned with one agent reach another.

Three things this touches are guarded by the rules that never bend: reading the agents' own files
(rule 4: no secret leaves the keyring, no request on its own), writing an MCP entry into an agent's
config (rule 3), and answering an agent's hook with more than a decision (rule 1: never block an
agent).

## Decisions

### D1. How an extracted item is saved

- **A (proposed).** On its own, as *observed*, with its source. It is shown to a model only as
  untrusted content, never as an instruction, and the user can drop it. The curated facts keep
  needing a click.
- B. Each item waits for a click, as a proposal does today.

B keeps every word the user's, but a digest yields several items a session, and a queue nobody
clears is a memory nobody has. A keeps the click where it means something: on what Zeca believes.

### D2. How memory reaches a watched agent

- **A (proposed).** By MCP for every agent from the start (the agent asks); by the hook's reply
  (the agent is told) agent by agent, as a recorded session proves its hook takes context, behind
  a Lab.
- B. MCP only.
- C. Both at once for every agent.

C would ship a reply nobody has seen an agent accept. B leaves out what makes a memory useful
without the agent having to think of asking.

### D3. How long raw text is kept

- **A (proposed).** 90 days, as the journal. Items stay until replaced, dropped or cleared.
- B. Everything, until *Clear history*.

### D4. Sessions in a WSL distro

- **A (proposed).** They take part: the bridge reads there, and redacted text crosses under the
  same switch. Today only numbers cross.
- B. Later.

A follows the rule that WSL support is done only when every feature works there.

### D5. The model that digests

- **A (proposed).** The one the day summary already uses (`claude -p`, the small model, no tools),
  so no new sign-in or key. A second engine later, by capability.
- B. The user picks any engine of the chat.

### D6. *Clear history*

- **A (proposed).** It drops the raw index and the items, as it drops the journal. The git memory
  stays, as today.
- B. The items stay.

## Consequences

- No new crate and no new runtime. Readers and capabilities go in `agents`; tables and search in
  `store`; the digest's prompt, its parse and the choice of what to deliver in `zeca`, pure; the
  loops, the gate and the MCP server in `app`.
- Every agent gets a `MemoryCaps` row (read, pull, push) at what the code does today. A capability
  nobody has tried is `No`.
- Redaction moves to the store's write for everything a transcript holds, never to each reader.
- The digest is off by default, goes through the gate as its own feature with a daily budget, and
  stops at a usage limit without marking anything failed.
- The model returns operations on ids it was shown (`add`, `confirm`, `supersede`, `close`), never
  free items. The store applies them and refuses the rest.
- Pushing context needs protocol version 10, with a deadline of its own; on any miss the hook
  prints nothing.
- Evidence never crosses to another agent from a session that read outside content, nor with text
  the memory's scan refuses.
