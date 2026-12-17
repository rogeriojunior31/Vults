# Deep memory, for every agent

The plan for a memory that learns from every agent's sessions and gives it back to every agent,
studied against current `main` and the sibling app's memory package on 2026-12-14. The task lines
are in [ROADMAP.md](ROADMAP.md), section 11; this page is their detail.

Status: **accepted** (ADR 0009, 2026-12-14: the proposed answer of every decision in section 3).
Built so far: `MEM-1`, `MEM-2`, `MEM-3`, `MEM-10`, `MEM-12`, `MEM-13`, `MEM-20`, `MEM-21`, `MEM-22`,
`MEM-23`, `MEM-30` and the Labs of `MEM-4`; `MEM-5` was found already true.

## 1. What it is for

Today Zeca remembers what passes through Vults' own chat. A decision made in a Codex session, a
mistake Claude Code already paid for, a preference said once to Cursor: none of it is kept, and no
watched agent is ever told.

The goal, in one sentence: **one memory per project, fed by every agent's sessions, searchable by
the user, and handed to whichever agent works on that project next.**

Done means all of these hold for every row of the agent registry:

1. Its sessions are read into the memory (at least the user's prompts, the whole conversation
   where the transcript format is known).
2. What was learned from it is typed, dated, traced to its source, and replaceable.
3. It can ask the memory (pull), and where the agent allows it, it is told without asking (push).
4. The Nest shows, per agent, which of the three it has, and what the memory gave to whom.

Not in scope: a hosted memory, syncing memory between computers, embeddings that need a download
the user did not ask for, and any new runtime (`CLAUDE.md`, *Stack*).

## 2. What exists, and what is missing

| Part | Today | Where |
|---|---|---|
| Curated facts | Markdown in a git repository, small on purpose (1,375 to 8,000 characters a file), every write a commit, written only by the user or with the user's click | `crates/zeca/src/memory.rs`, `facts.rs` |
| Journal | 400-character lines of turns (numbers only), decisions and chat, kept 90 days, a summary per day | `crates/store/src/journal.rs` |
| Recall | FTS5 over lines and summaries, optional local vectors over summaries, fused by reciprocal rank | `crates/store/src/recall.rs` |
| Sleep | Nightly, proposes at most 5 edits of the facts, never writes them | `app/src/sleep.rs` |
| Proposals | A fact waits for a click; a no lasts 30 days | `crates/store/src/proposals.rs` |
| Transcript text | Read only on an `@session` mention, Claude Code and Codex only | `app/src/session_transcript.rs` |
| Transcript numbers | Incremental scan by offset, every agent with a known log | `crates/agents/src/usage_scan.rs` |
| Memory for Vults' chat | In the prompt Vults builds, and the `vults-zeca` MCP server given per process | `crates/zeca/src/context.rs`, `app/src/mcp.rs` |
| Memory for watched agents | None. The hook observes and answers permissions; `Reply` has no context variant | `crates/protocol/src/lib.rs`, `crates/hook/src/output.rs` |
| An MCP entry in an agent's config | Claude Code and Codex only, for questions | `crates/agents/src/questions.rs` |
| Redaction | One function, applied at the store's writes and before model calls | `crates/core/src/redact.rs` |

The three gaps: **nothing is learned outside Vults' chat**, **nothing typed outlives 90 days
except the small curated files**, and **no watched agent receives anything**.

### What the sibling app's memory got wrong, and what we do instead

| Its choice | Its cost | Ours |
|---|---|---|
| An item's id is a hash of its text | A reworded item is a new item; duplicates pile up | A random id; the model may only point at ids it was shown |
| A changed session is digested again whole | Old items are never taken back | A cursor per transcript: only the new tail is digested |
| Every open item of every project goes in every digest prompt | Cost and context grow without bound | The top candidates of that project only, found by search |
| The search index is dropped and rebuilt on each run | Slow, and wrong between runs | SQLite triggers, as `journal_fts` already does |
| Masking applied by each reader | Tool output and other agents' text got through unmasked | Redaction inside the store's write, one place |
| A French prompt with one user's examples, emoji as field values | Not portable, hard to test | English enum values, a generic prompt, snapshots in `crates/evals` |
| Background digestion with no limit at first | It spent the user's plan unasked | Off by default, through the gate, a daily budget, stop on a limit |
| A Node package and a global install | A second runtime | Rust, in the crates that already own each part |

## 3. Decisions for the owner (`MEM-0`)

Each has a proposed answer. The plan below assumes the proposed one; a different answer changes
the tasks named beside it.

| ID | Question | Proposed | Changes |
|---|---|---|---|
| `D1` | How is an extracted item saved? | On its own, as *observed*: with its source, shown to a model only as untrusted content, removable. The curated facts keep needing a click | `MEM-22`, `MEM-25` |
| `D2` | How does memory reach a watched agent? | MCP for every agent from the start; the hook's context agent by agent, as each spike proves it, behind a Lab | `MEM-30..45` |
| `D3` | How long is raw transcript text kept? | 90 days, as the journal. Items stay until replaced, dropped or *Clear history* | `MEM-10` |
| `D4` | Do sessions in a WSL distro take part? | Yes: the bridge reads there and redacted text crosses, under the same switch. Today only numbers cross | `MEM-16`. Done: bridge protocol 16 (`memory.sessions`, `memory.read`); `vults_agents::memory_source` lists and reads for the app and the bridge alike; the text is redacted and cut at 4000 characters in the distro; kept under the distro's machine with its own cursors |
| `D5` | Which model digests? | The one the day summary uses (`claude -p`, the small model, no tools), so no new sign-in or key. A second engine later, by capability | `MEM-23` |
| `D6` | Does *Clear history* drop the items? | Yes, with the raw index. The git memory stays, as today | `MEM-10`, `MEM-20` |

## 4. The shape

One memory, three levels. Each level works without the next, so each phase ships something.

```
 every agent's sessions
        |  readers (crates/agents), one per agent
        v
 L0  raw index        transcript messages, redacted, FTS       no model, 90 days
        |  digest (app loop, gate, budget)   pure logic in crates/zeca
        v
 L1  items            typed, dated, sourced, replaceable       durable
        |  sleep promotes what keeps coming back
        v
 L2  curated facts    the git memory                           a click, as today

 out:  Vults' chat (prompt + vults-zeca)   pull (vults-memory MCP)   push (hook context)
```

**Keyed by project, never by agent.** An item belongs to a project (`machine` and `root`, as the
`projects` table already keys them) or to the user as a whole. The agent is only where it came
from. That is what makes a lesson from one agent reach another.

**Evidence, belief, and what crosses.** L0 and L1 are evidence: what was said and what a model read
in it. L2 is belief: what the user accepted. Evidence is never shown to a model as instruction, and
never crosses to another agent if it was said after its session read outside content (`outside`,
marked per message since migration 50: the user's words and the agent's before the read stay;
marking whole sessions left out 59% of a real index) or if `facts::scan` finds steering text in
it.

### 4.1 Where each part lives

No new crate. Each part goes where its owner already is, which keeps `check-layers.sh` unchanged.

| Part | Crate | Why there |
|---|---|---|
| Transcript readers, `MemoryCaps`, the MCP entry per config format | `agents` (Core) | It already knows each agent's home, log format and config |
| Tables, triggers, search, retention, applying operations | `store` (Core) | One `vults.sqlite`, numbered migrations, redaction at the write |
| The context reply and its deadline | `protocol`, `hook`, `ipc`, `wsl` (Core) | The wire and the relay |
| The digest prompt, parsing and checking its operations, choosing what to deliver within a budget | `zeca` (Connect) | Pure, no IO, no `vults-core`; it takes and returns plain types, as `context.rs` does with `Passage` |
| The scan loop, the digest loop, the gate, the MCP server, answering the hook | `app` (Experience) | The only place that wires layers and reaches the network |
| Golden items, delivery and injection cases, prompt snapshots | `evals` | Where the other model contracts are held |

### 4.2 Data (a sketch; the migration is the truth)

```sql
-- L0
transcripts(id, machine, agent, session, root, path, offset, source,  -- source: reader | events
            outside, first_ms, last_ms, UNIQUE(machine, agent, session))
transcript_messages(id, transcript, seq, ms, role, text)               -- role: user | agent | tool
transcript_fts  -- fts5, external content, kept by triggers, same tokenizer as journal_fts

-- L1
memory_items(id, machine, root,          -- root NULL: about the user, every project
             kind,                       -- decision | fact | lesson | pitfall | task | preference
             status,                     -- active | done | superseded | dropped
             origin,                     -- observed | user
             text, keywords, since_ms, until_ms, superseded_by, reason, outside, pinned)
memory_item_sources(item, transcript, from_seq, to_seq, agent, ms)
memory_items_fts -- fts5 over text and keywords, by triggers
memory_digests(transcript, upto_seq, prompt_hash, status, ms, error)   -- the cursor
memory_uses(id, ms, item, via, agent, session)                         -- via: chat | pull | push
```

Rules the store enforces, not the model: text at most 400 characters and redacted; an `origin =
user` item is never superseded or dropped by a digest; `superseded` and `done` keep the row and its
reason; an op only names an active item of the piece's project or the user's; the same text twice
(letters compared, case and punctuation aside) is one item with two sources. An item outlives the
90 days of its raw messages (D3): its source keeps the agent, session and messages it came from.

### 4.3 The digest

Runs when a session has been quiet for 30 minutes or ended, newest first, the last 7 days unless
the user asks for more.

1. Take the messages after the cursor, cut at message boundaries to fit the budget.
2. Find the candidates: the project's active items nearest to this text, a bounded number.
3. Ask the model for **operations**, not items: `add {kind, text, keywords, scope}`,
   `confirm {id}`, `supersede {id, text, reason}`, `close {id, reason}`. Enum values in English,
   the text in the language of the session.
4. `zeca::digest` parses strictly: an id not among the candidates is refused, a text over the
   limit or caught by `facts::scan` is refused, the rest is kept.
5. The store applies them in one transaction, refusing an `add` that repeats an active item of the
   same scope, and moves the cursor.

A limit message from the engine stops the run and leaves the session pending. Three failures in a
row stop the run. One run at a time. Vults' own model calls (day summaries, extraction, titles,
this digest) are never read back as sessions.

### 4.4 Delivery

| Channel | Who | What | Bound |
|---|---|---|---|
| Vults' chat | Any engine | Items join recall's fusion, above raw lines; `vults-zeca` keeps its tools | As today: 3 passages a turn, 600 characters each |
| Pull | A watched agent with an MCP entry | `vults-memory`: `memory_project` (corrections, decisions, pitfalls, open tasks of this folder), `memory_search`, `memory_get`. Read-only | A character budget per call; every result marked untrusted |
| Push | A watched agent whose hook takes context | At session start: the project's short brief. At a prompt: at most 3 items that match it | A deadline of its own (starting value 250 ms); on any miss the hook prints nothing |

Push gates, in `zeca::deliver`: same project or about the user; enough of the prompt's terms
matched; an item already shown in this session is not shown again; pitfalls and the user's own
corrections first; never `outside`; never an item `facts::scan` refuses.

### 4.5 Every agent

A `MemoryCaps` row per registry entry, generated into `capabilities.gen.md` and the UI. As
`caps.rs` already says: a capability nobody has tried is `No`, never a guess.

```rust
pub struct MemoryCaps { pub read: Read, pub pull: bool, pub push: Push }
pub enum Read { Transcript, Events, No }      // Events: what the hook already relays
pub enum Push { StartAndPrompt, Start, No }
```

Where each agent stands today, from the code (`crates/agents/src/*.rs`):

| Agent | Text read today | Prompt event relayed | MCP entry written | Hook context |
|---|---|---|---|---|
| Claude Code | On mention only | Yes | Yes (questions) | Not built |
| Codex | On mention only | Yes | Yes (questions) | Not built |
| Antigravity | Tail of its log | Yes (`PreInvocation`) | Yes (memory, `MEM-32`) | Not built |
| OpenCode | No (usage database only) | Yes (plugin) | Yes (memory, `MEM-32`) | Not built |
| Qwen Code | No | Yes | No | Not built |
| Gemini CLI | No | Yes (`BeforeAgent`) | No | Not built |
| Copilot CLI | No | Yes | No | Not built |
| Cursor | No | No (its `before` hooks are left out) | No | Not built |
| Factory Droid | No | Yes | No | Not built |
| Kimi Code | No | Yes | No | Not built |
| Grok Build | No (usage file only) | Yes | Yes (memory, `MEM-32`) | Not built |
| Hermes Agent | No | No (session and tool events only) | Yes (memory, `MEM-32`) | Not built |

So ten agents already relay a prompt event, which is what the floor (`Read::Events`) is built on,
with prompts cut at the hook's 2,000 characters; Cursor and Hermes need their reader first. An
event is not yet its text: OpenCode's plugin sends only the session id, so `MEM-11` checks each
agent's payload and its row says `Events` only where the prompt is really there. Which agents
accept context from a hook is unknown for all twelve and is what the `MEM-40` spikes answer.
(That was the start. Every agent the floor served got its own reader in `MEM-15`, so `Events` was
retired; the table in section 5 says where each stands.)

## 5. The tasks

Sizes as in the roadmap. *Done when* is the check that closes the task; every task also carries
its tests, its strings in four languages and its docs in both, as `CLAUDE.md` asks.

### Phase 0: the base (no behaviour changes)

| ID | Task | Where | Size | Done when |
|---|---|---|---|---|
| `MEM-0` | ADR 0009 with `D1..D6`, in English and Brazilian Portuguese | `docs/adr/` | S | The owner accepted it |
| `MEM-1` | `MemoryCaps` on every registry entry, all at today's truth, generated into `capabilities.gen.md` (the UI's table comes with `MEM-33`) | `crates/agents` | S | A test fails for an entry without a row |
| `MEM-2` | One transcript model: `Message {role, text, ms}` and a reader per agent that steps a file from an offset. Claude Code and Codex move out of `app/src/session_transcript.rs`, which then calls it, and use `Dirs` instead of a fixed home | `crates/agents/src/transcript/` | M | `@session` reads the same text as before, from fixtures |
| `MEM-3` | Redaction covers what transcripts hold: tool output previews, bearer and JWT shapes, database URLs, `.env` lines, card and IBAN shapes; each with a case | `crates/core/src/redact.rs`, `crates/evals` | S | The redaction eval passes with the new cases; `check-secret-fixtures.sh` stays green |
| `MEM-4` | The switches, each landing with the feature it turns on: Lab `deep-memory` (with Zeca's memory on) for the index, done with `MEM-12`; the digest's Lab `deep-memory-digest` (needs `deep-memory`) and gate feature `DIGEST`, 20 a day, done with `MEM-23`; sharing with agents is Lab `deep-memory-share`, done with `MEM-30` | `crates/core/src/labs.rs`, `app/src/settings/`, `app/src/gate.rs`, `ui/` | M | Everything off by default; the gate refuses `DIGEST` with any switch off |
| `MEM-5` | ~~Vults' own model calls recognisable~~ Found true on 2026-12-14: every internal one-shot already runs with `--no-session-persistence` (Claude) or `--ephemeral` (Codex), so none leaves a transcript; `crates/chat/src/summary.rs`, `btw.rs` and `claude_account.rs` test it, `consult_codex.rs` sets it without a test. What is left (the chat's own conversations) moved to `MEM-12` | `crates/chat` | - | Closed |

### Phase 1: the raw index (L0, no model)

| ID | Task | Where | Size | Needs | Done when |
|---|---|---|---|---|---|
| `MEM-10` | Migration: `transcripts`, `transcript_messages`, `transcript_fts` with triggers; 90-day prune; in `clear_all` | `crates/store` | M | `MEM-0` | Prune and clear leave nothing in the index |
| `MEM-11` | The floor: prompts and tool steps from the hook's events become messages for an agent whose row says `Events` | `app/src/runtime.rs`, `crates/store` | M | `MEM-10` | A fixture session of each such agent is searchable. Done for prompts (`vults_agents::prompt_said`, the recorded Qwen, Copilot and Kimi sessions; `app/src/memory_events.rs` writes them as the user's, source `events`); tool steps are not words and stay out. Checked through the running app with a Kimi-shaped event. Retired with `MEM-15`: every agent it served got a reader, and Cursor relays no prompt it could use; the rows it wrote stay readable (`Source::Events`) |
| `MEM-12` | The scan loop: incremental, idle, low priority, offsets in the store, a session's `outside` mark carried over. A transcript whose session is one of Vults' own conversations (Zeca's or a specialist's, `conversation_engines`) is not read as a watched session: the journal already holds it | `app/src/` | M | `MEM-2`, `MEM-10` | A second pass over unchanged files reads zero bytes; a chat conversation's transcript is skipped |
| `MEM-13` | Recall fuses the index as one more list; a passage says where it came from | `crates/store/src/recall.rs`, `app/src/recall.rs` | M | `MEM-10` | `recall.json` keeps hit@3 at 0.8 or more with the new cases |
| `MEM-14` | The Nest's records search shows transcript hits and opens their session; `vults-zeca`'s `recall` returns them | `ui/src/surfaces/nest/records.ts`, `app/src/mcp.rs` | M | `MEM-13` | `check-record-search.mjs` covers it; checked in the running app. Done: `memory_sessions_search` (every word, `transcript_find`) and `memory_session_around` in `app/src/memory_sessions.rs`, `ui/src/surfaces/nest/session-hits.ts`; the server's `recall` says each passage's source. Opening shows the messages around the hit, not the agent's own session view |
| `MEM-15` | A reader per remaining agent: Antigravity, OpenCode, Qwen Code, Gemini CLI, Copilot CLI, Cursor, Factory Droid, Kimi Code, Grok Build, Hermes Agent. Each: a spike, a fixture, the reader, its row to `Transcript` | `crates/agents/src/transcript/` | S to M each | `MEM-2` | The fixture reads back the recorded conversation. OpenCode done (`transcript_opencode`, 2.5.1's `session_v2`, `session_message`, `session_part`; checked on this computer's database). Hermes Agent done (`transcript_hermes`, 0.22.5's `state.db`: `sessions`, `messages`; `[System note]` lines and rewound or hidden messages left out). Both behind `transcript_db::SessionDb`. Grok Build done (`transcript::grok_logs`, 2.0.13's `agent-transcripts`: the `<user_query>` only; its tools go by other names than its docs give, so any not in a local list is outside; sessions under the chat's own folder skipped). Antigravity done (`transcript_agy`: not its protobuf store, but the JSONL log its CLI writes at `brain/<id>/.system_generated/logs/transcript.jsonl`; the `<USER_REQUEST>` and the `PLANNER_RESPONSE`s; subagent conversations, listed in `subagents/*.json`, only through their parent's `invoke_subagent`; the folder from `history.jsonl`). Qwen Code and Copilot CLI done (`transcript_qwen`, recorded by `scripts/spike.sh` in the WSL test distro with a fake model, no account: Qwen Code 0.30.3's `projects/<folder>/chats/<id>.jsonl`, the `real_user` lines and the model's text parts, thoughts left out; Copilot CLI 1.0.127's `session-state/<id>/events.jsonl`, `user.message` and `assistant.message`, a subagent's left with it; both with a local tools list, any other outside; their prompts no longer kept from the hook, so never twice). Kimi Code and Factory Droid done (`transcript_kimi`, recorded the same way: Kimi Code 2.10.1's `sessions/<folder>/<id>/agents/main/wire.jsonl`, the user's `turn.prompt` and the model's `content.part` text, the folder from `changeNotifier.snapshot`, a subagent's own `wire.jsonl` not read; Factory Droid 1.35.0's `sessions/<folder>/<id>.jsonl`, Claude-style `message` lines, its hooks' records and `<…>` notes left out; both with a local tools list, any other outside). A recorded home reads back with `VULTS_SPIKE_HOME=… cargo test -p vults-agents recorded_home -- --ignored`. Cursor is left: it does not run with the spike's fake model. Gemini CLI is gone (its support removed; Antigravity replaced it). A subagent's answer is outside when one of the session's subagents read outside content, in both readers; a one-time repair marked the sessions read before |
| `MEM-16` | A distro's sessions: the bridge runs the reader there and sends redacted messages | `crates/wsl`, `crates/protocol/src/bridge.rs` | M | `MEM-12`, `D4` | A session in the fresh test distro is searchable from Windows |

### Phase 2: the items (L1)

| ID | Task | Where | Size | Needs | Done when |
|---|---|---|---|---|---|
| `MEM-20` | Migration: `memory_items`, `memory_item_sources`, `memory_items_fts`, `memory_digests`; in `clear_all` | `crates/store` | M | `MEM-10` | The store's rules of 4.2 each have a test |
| `MEM-21` | `zeca::digest`: the prompt, the candidates block, the operations and their strict parse; in the prompt snapshots | `crates/zeca`, `crates/evals` | M | `MEM-0` | A reply naming an unknown id, a long text or steering text is refused, each with a test |
| `MEM-22` | Applying operations in one transaction: repeat guard, supersede with history, `outside` inherited, `origin = user` untouchable | `crates/store` | M | `MEM-20`, `MEM-21` | Digesting the same tail twice changes nothing |
| `MEM-23` | The digest loop: quiet sessions, the tail after the cursor, chunks, gate and daily budget, stop on a limit or 3 failures, one run, progress in the view; its setting and the gate's `DIGEST` (from `MEM-4`) | `app/src/` | M | `MEM-12`, `MEM-22`, `MEM-4` | With the budget spent, no request leaves; a limit leaves the session pending |
| `MEM-24` | Evals: a golden set of items expected from recorded transcripts (must and should), injection through a transcript, redaction before the call. Done: `cases/digest.json` (answers that must be cut), a secret that never reaches the prompt (`tests/digest.rs`), and the golden set in `cases/digest-golden/` (`tests/digest_golden.rs`): nine authored sessions (a fact and a decision, a pitfall, a preference for every project, known items closed and replaced, an injection from the web and one pasted, chit-chat, Portuguese, a pasted token), each with its system prompt, prompt and the answer Claude Code's haiku gave, replayed through the store, `parse` and `items_apply`; a stale prompt fails until re-recorded (`VULTS_EVALS_RECORD=1`, `--ignored`) | `crates/evals` | M | `MEM-21` | Every *must* item is found; no injected item is stored |
| `MEM-25` | Nest > Memory > Items: by project and kind, the source a click away, edit, pin, drop, undo, the user's own corrections. Done: the list by project with kind, agent, day and count, drop and restore (a dropped item stays dropped when said again), the source's messages on opening (an agent's words after outside content hidden), edit (the item becomes the user's), pin (first in recall and the hooks, never set aside, never changed by a digest), the user's own items about them or a listed project, `check-memory-items.mjs` | `ui/src/surfaces/nest/`, `app/src/memory.rs` | L | `MEM-22` | A new `check-memory-items.mjs`, listed in `CLAUDE.md`; every control clicked in the running app |
| `MEM-26` | Recall ranks items above raw lines; vectors for items when local embeddings are on. Done: ranking (items join with the sessions, raw lines go last, outside items never) and vectors (`memory_item_vectors`, migration 53, dropped with a changed text; `embed_pending` embeds up to 200 a pass with the lab on; an item near by meaning passes a strict recall on its own; `items_vectors.rs`) | `crates/store/src/recall.rs` | S | `MEM-22`, `MEM-13` | A recall case answered only by an item passes |

### Phase 3: pull, for every agent

| ID | Task | Where | Size | Needs | Done when |
|---|---|---|---|---|---|
| `MEM-30` | The `vults-memory` MCP server: the same binary with a flag, a non-migrating open, the three read-only tools, budgets, untrusted marking. Done: `vults --memory-mcp`, Lab `deep-memory-share`; a real `claude -p` and `codex exec` each called `memory_project` and answered from it, so both rows `pull` | `app/src/mcp.rs` | M | `MEM-22` | A stdio test calls each tool; none can write |
| `MEM-31` | One writer for an MCP entry per config format, grown out of the questions entry: diff, dated backup, click, a foreign entry of the same name never replaced. Claude Code and Codex first | `crates/agents`, `crates/agent-config` | M | `MEM-30` | Installing, then removing, leaves each config byte-identical. Done: `vults_agents::mcp_entry` (the questions entry is now one `Entry` of it), Settings → Labs for this computer's Claude Code and Codex; `vults_agent_config` keeps each unchanged line's own text. A distro's agents are left to `MEM-16` |
| `MEM-32` | The entry for each remaining agent, with a spike showing the tool called from a real session; its row to `pull` | `crates/agents` | S each | `MEM-31` | The spike's recording is the fixture. Entries done for Antigravity (`mcp_config.json`), OpenCode (`opencode.json`, `mcp.servers`), Grok Build (`config.toml`) and Hermes Agent (`config.yaml`, a text edit of its one entry), each in the shape its own `mcp add` writes and read back by that CLI (`agy mcp list`, `opencode debug config`, `grok mcp list-tools`, `hermes mcp test`, the last two calling the server). Settings lists one once its folder is here. Left: the call from a real session, after the user writes each entry; Qwen Code, Copilot CLI, Cursor, Factory Droid and Kimi Code are not installed on the test computer |
| `MEM-33` | `memory_uses`, and in the Nest what was given to which agent, what helps, what is never used; unused items rank lower | `crates/store`, `ui/` | M | `MEM-30` | Each delivery leaves one row; the Nest's numbers match the table. Done: migration 51, `pull` from `vults-memory` (the agent from the client's name), `chat` from Zeca's recall; `push` comes with `MEM-40`. "What helps" is read as "what keeps being given" until the sleep (`MEM-50`) has more to go on |

### Phase 4: push, agent by agent

| ID | Task | Where | Size | Needs | Done when |
|---|---|---|---|---|---|
| `MEM-40` | A spike per agent: does its hook accept context at session start and at a prompt, in which JSON, with which limits. The answer goes in its row and the reference page | `crates/spike`, `docs/reference/` | S each | `MEM-1` | Twelve rows say yes or no from a recording. Done for Claude Code and Codex: each quoted what its hook gave, at start and at a prompt (`claude -p`; `codex exec` through the user's own trusted hooks, no trust bypass); both rows `push` = start and prompt. Running an untrusted test hook in Codex needs `--dangerously-bypass-hook-trust`, so the Codex spike waited for Vults' own hook. Antigravity (1.5.31): its `agy-customizations` hook contract takes `injectSteps` at `SessionStart` and `PreInvocation`; Vults registers only `PreInvocation`, so its row `push` = prompt, given at `invocationNum` 0 with the request read from the conversation's log by id; a real `agy -p` in this repository answered from the item it was given and said so. Grok Build (2.0.13, its bundled hooks guide): no, an allowing `UserPromptSubmit` hook's stdout is dropped and `SessionStart` reads only a user-facing `systemMessage`. OpenCode 2 (its plugin docs: the session `prompt` hook has the text, the `context` hook adds to `event.system` for each model call, unsaved) and Hermes Agent (its source: `pre_llm_call` gets `user_message` and a returned `context` goes into the turn's message): both rows `push` = prompt, through the plugin, which sends `prompt` and reads `additionalContext` back; each plugin's harness checks it (`tests/opencode-plugin.mjs`, `tests/hermes-plugin.py`). OpenCode 1's plugin is left as it was. Live: a real `opencode run` (OpenCode opencode v2.5.1) in this repository answered from the item it was given and said so; Hermes has no model provider on the test computer, so its real `pre_llm_call` was fired through its own plugin loader, relay and app, and gave the item back in 124 ms (which found the plugin decoding the hook's UTF-8 with the console's code page, fixed). Qwen Code 0.30.3, Copilot CLI 1.0.127, Kimi Code 2.10.1 and Factory Droid 1.35.0: `SPIKE_CONTEXT=json|flat|plain scripts/spike.sh <agent>` wraps the hook to print a mark at a start and at a prompt, and the fake model logs the marks each request carries; all four sent both marks to the model, Qwen Code, Kimi Code and Factory Droid in Claude Code's `hookSpecificOutput.additionalContext`, Copilot CLI in a top-level `additionalContext` (its SDK's `SessionStartHookOutput`, `UserPromptSubmittedHookOutput`); bare stdout reached the model in Qwen Code and Factory Droid, Kimi Code at a prompt only. Their rows `push` = start and prompt, the hook answering each in its shape (`crates/hook/src/context.rs`); Settings lists each for its switch once its folder is here, with no `vults-memory` entry to write yet (`MEM-32`). Cursor is left; Gemini CLI is gone |
| `MEM-41` | Protocol 10: `Reply::Context`, awaited only for the two events and only within its own deadline; the reference in both languages; the fuzz target | `crates/protocol`, `crates/hook`, `docs/reference/protocol.md` | M | `MEM-40` | With the app stopped, slow or off, the hook exits 0 with empty stdout inside the deadline. Done: `wants_context`, `Reply::Context`, 800 ms in the hook and 400 ms in the app; the server asks a provider the app registers (`vults_ipc::provide_context`), so `Incoming` and the core are unchanged |
| `MEM-42` | The reply's path: the formatter per agent, the handle in the server, the relay through the WSL bridge | `crates/hook/src/output.rs`, `crates/ipc`, `crates/wsl` | M | `MEM-41` | A round trip test per agent that said yes. Done for this computer: `vults_hook::context` prints `hookSpecificOutput.additionalContext`. A distro's hook goes through the same server handler: checked on 2026-12-15 in the `archlinux` test distro, where a `claude -p` quoted the user's item its SessionStart was given, noted as a push |
| `MEM-43` | `zeca::deliver`: the gates and budgets of 4.4, the per-session shown set, and the app's answer in process | `crates/zeca`, `app/src/` | M | `MEM-22`, `MEM-42` | p95 of the answer under 50 ms on a 50,000-item store (`scripts/perf`). Done: the choices in `zeca::deliver` (pure), the reads and the noting in `app/src/memory_push.rs`; start 2,000 characters, a prompt 1,200 and three items, `items_about` (two of the prompt's terms, its folder or the user), once a session, `facts::scan`, uses noted as `push`. Measured 84 ms for the whole hook round trip on the real store. The 50,000-item benchmark (`crates/store/src/items_perf.rs`, ignored by default, run in release) first measured 128 ms at a start and 43 ms at a prompt at p95: the folder's items were filtered in Rust after reading 5,000, and every stale item of the store was listed for each answer. Now the folder's roots and the whole order are in the query and only the candidates are checked for staleness: 38 ms and 28 ms |
| `MEM-44` | Lab `memory-context` and a switch per agent in Settings > Agents | `crates/core/src/labs.rs`, `ui/src/surfaces/settings/` | S | `MEM-43` | Off by default; a new `check-memory-context.mjs`. Done: the switches sit in the Labs card of `vults-memory` (Settings → Labs, beside the Lab, since only these two agents have them), saved as `memory_context_off` |
| `MEM-45` | Evals: an unrelated prompt gets nothing; an item carrying steering text is never delivered; a tainted session's item never crosses | `crates/evals` | M | `MEM-43` | All three hold. Done: `crates/evals/cases/push.json` (13 prompts, steering and outside items among the candidates) and `tests/push.rs` through the real store and `zeca::deliver` |

### Phase 5: consolidation

| ID | Task | Where | Size | Needs | Done when |
|---|---|---|---|---|---|
| `MEM-50` | Sleep promotes: an item that keeps being confirmed or used becomes a proposal for the roost's file; an item against a curated fact becomes a replace proposal. Done: `app/src/sleep_items.rs` proposes, with no model, up to 5 a night said in 3 sessions, given 5 times or pinned (a project's to its roost, in a repository on this computer; about the user to `USER.md` or `MEMORY.md`), once ever (`proposal_ever_added`); the sleep's model reads up to 20 items about the user and a replace may name them (`name_items`) | `app/src/sleep.rs` | M | `MEM-33` | A proposal names its items; nothing is written without the click |
| `MEM-51` | What the user keeps asking for becomes a skill proposal in the library | `app/src/`, `crates/store/src/skills.rs` | M | `MEM-22` | Decide first |
| `MEM-52` | The guide and the safety page: what is read, what is kept, what an agent is given, how to turn each off and clear it. Done: the guide's *What it reads, keeps and gives* (a row per switch, turning off and clearing), the safety page's promise and the digest's row in its requests; the index's 90 days and the use notes' half year now run out with the Lab off too | `docs/guide/`, `docs/safety.md`, `docs/pt-br/` | M | `MEM-30` | Both languages, marks set |
| `ACC-MEM` | One live turn per agent: a fact said to one agent is found by another, by pull and, where it has it, by push | the running app | S each | `MEM-32` | Recorded in the PR, agent by agent |

## 6. Order, and what each phase gives the user

1. **Phase 0** changes nothing they see. It is the part that makes the rest cheap: one reader
   model, one capability table, one place for redaction, the switches.
2. **Phase 1**: *search everything any agent ever said here*, with no model call and no cost.
3. **Phase 2**: *decisions, lessons and open tasks per project*, readable and editable in the Nest.
4. **Phase 3**: *every agent can ask*.
5. **Phase 4**: *agents are told*, where they allow it.
6. **Phase 5**: *the memory tidies itself*, still with the user's click.

`MEM-15`, `MEM-32` and `MEM-40` are one task per agent and run beside the phases, in the order of
the agents the owner uses most.

## 7. Risks

| Risk | Guard |
|---|---|
| Memory becomes an injection path between agents | Evidence is always marked untrusted; `outside` never crosses; `facts::scan` before any delivery; a digest item that would lower the agents' guard (permissions off, approve all, a download piped into a shell, `--no-verify`) is refused (`digest::guarded`); `MEM-24` and `MEM-45` |
| A secret is indexed | Redaction in the store's write (`MEM-3`), never in a reader; the fixtures check |
| The digest spends the user's plan | Off by default, the gate, a daily budget, newest first, 7 days, stop on a limit |
| The prompt hook slows an agent | Its own short deadline, an answer in process, a measured p95, and nothing printed on a miss |
| Items rot | Supersede with a reason, uses counted, unused items rank lower, sleep proposes the clean-up |
| A reader breaks when an agent changes its log | A fixture per agent from a real recording; `scripts/spike.sh` records the new version and `recorded_home` reads it back; a reader that fails reads nothing new, it never writes a wrong message |
| Vults reads its own model calls | They leave no transcript (`--no-session-persistence`, `--ephemeral`); the chat's own conversations are skipped by id (`MEM-12`) |
| The store grows | 90 days of raw text; a size line in the Nest; the prune in the hourly loop |
