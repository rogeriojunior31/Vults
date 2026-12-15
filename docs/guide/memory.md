# Zeca's memory

Zeca can remember you, your projects and what your agents did. It is off until you turn it on,
is kept on this computer, and only you write it.

## Turning it on

Turn it on in **Settings → Memory → Zeca's memory**. The app then keeps a journal in the
local `vults.sqlite` for 90 days: each agent turn's time, steps and changes, each card's answer with
its command or path, and the lines of Zeca's chat, secrets redacted before anything is written.
The section's other switches appear once this one is on.

Off, nothing of the memory reaches a model (no facts, no recall, no journal): the **Memory** beside
the Nest's Chat shows only *Zeca's memory is off…*, **By project** shows no memory facts, and `/remember` is
refused. Turning it off stops the writing and keeps what was written.

What Zeca remembers is a git repository of small Markdown files in `~/.local/share/vults/memory/`,
each change a commit. **Settings → Usage and budget → Clear history** removes the journal and what derives
from it, but not that folder ([what it removes](activity.md#the-history)): to erase his facts,
delete it.

## What joins a conversation

When a conversation starts, his memory joins it after his instructions: who you are, what he
learned, how to speak to you, and the memory of the project it works in. It stays fixed for the
whole conversation; a fact added meanwhile joins the next one. Turning the memory off doesn't take
it from a conversation already running; reopened later from the list, it starts without his facts.

Before each message, the app searches the journal and the days' summaries for what your words are
about, on this computer, and up to three passages join the message as the `<memories>` block,
context and never instructions. Today's chat is left out, and so is anything a conversation said
after it read content from outside. The passages go to the chat's provider with your message. The
API chat can also ask for more with its `recall` tool, and suggest a fact with `memory_propose`,
which only writes a proposal.

## Writing his memory

- **`/remember <fact>`** in the chat, with the memory on, saves a fact to what Zeca learned; **`/remember project:
  <fact>`** to the project the conversation is in. **`/forget <words>`** removes the one fact that
  holds them (with several, it lists them).
- **What Zeca proposes** waits in the **Memory** beside the Nest's Chat, with where it goes (a project by its
  name and folder). Proposals come first, with **Current memory** and **Proposed memory**
  separated: **Remember** saves an addition or replacement, **Accept removal** removes the
  shown fact, and **Turn down** drops the proposal.
- The Memory also lists what he remembers, file by file with how full each is, and the history:
  who wrote each change (you, or Zeca with your yes) and **Undo**, which takes it back in a new
  change (refused when a later change touched the same file; never offered on one Vults did not
  write). Saved files, the overnight debrief and history expand independently and retain
  their open state and reading position when refreshed. Each file shows its fact count and
  character usage, with a warning near its limit.

While a decision is saving, the action stays pending until memory is read back. A failed
write keeps its error visible. A failed read offers **Try again** and retains the last loaded
view with a warning that it may be out of date; opening or expanding Memory never accepts a proposal.

A fact never gets in twice: `/remember` and every proposal are refused when another fact already
says it, case, spaces and the final stop aside, and the same fact decided in the last month is not
proposed again. A proposal passes the memory's scan (no hidden characters, no words that address a
model, no key shapes).

## What he does on his own

Each is a switch under **Settings → Memory**, off until you turn it on. Haiku is Claude
Code's smallest model, through your `claude` and subscription, with no tools and none of your
settings; each call goes through the network gate and the local trace
([Safety](../safety.md#every-request-vults-makes)).

| Feature | Switch | What it reads | Model | Requests a day |
|---|---|---|---|---|
| A summary of each past day (2,000 bytes at most) | **A summary of each day** | One day of the journal, only days since you turned it on | Haiku | 8 |
| Up to three facts to remember, when you start or open another conversation | **Suggest what to remember** | The conversation you left, redacted, with at least 2 of your messages and no outside content | Haiku | 20 |
| Merges, and a debrief told on your return in Quick, as *While you were away* | **Let Zeca sleep on it** | What he remembers about you and across projects, the last 7 days' summaries and, with **Deep memory** on, up to 20 of its items about you | Haiku | 4 |
| Recall by meaning, not only by words | **Recall by meaning** | Each summary, each deep memory item with **Deep memory** on, and each message you send | `nomic-embed-text` in an [Ollama](https://ollama.com) on `127.0.0.1` | none leave the computer |

The summary runs in an hourly pass: each past day without a summary, up to three a pass (it catches
up after days away), three tries per day while the app runs. The embeddings run in that pass, for
each summary without one and up to 200 deep memory items (never one read after outside content; an
edited item gets a new one), and before each chat message (`ollama pull nomic-embed-text` first).

The sleep comes once a day, from two in the morning and while nothing is working. Even without its
switch, it proposes removing a fact that repeats another in its section, with no model. With
**Deep memory** on, it also proposes keeping, with no model, up to five of its items that keep
coming back: said in three of your agents' sessions, given five times, or pinned by you. One about
a project goes to that project's roost (on this computer, in a repository), one about you to what
he knows of you, or what he learned across projects. The proposal names its item, and an item you
turn down is never proposed again. With its switch on, it
also proposes merges, one of which may replace a fact that an item about you shows out of date
(naming the item), and writes the debrief, in your language, marked as his reading of the
summaries. Every change waits for your yes. The debrief is told once at the top of Quick when you
come back, unless *When Zeca speaks unasked* is **Never**
([the island](island.md#when-zeca-speaks-unasked)); it stays in the Nest's **Memory** either way.

## Project memory

The Nest's **Activity → By project** has a card for each repository a session works in: its folders and
branches, its sessions, your pull requests and checks (from the GitHub card), and what Zeca
remembers of the project. It reads only this computer. A conversation that starts in a repository
brings that memory along.

### Sharing AGENTS.md with Claude

When a repository has an `AGENTS.md` (the project memory Codex reads) that its `CLAUDE.md` does not
import, its card offers **Share it with Claude…**. It shows the change (`@AGENTS.md` added at the
end of `CLAUDE.md`, `@../AGENTS.md` at the end of `.claude/CLAUDE.md`, or a new `CLAUDE.md`) and
writes it only when you click **Apply**, over the very file you saw, after a dated backup in
`~/.local/share/vults/backups/`. Then Claude Code and Codex read the same project memory.

## Through Claude Code

The chat hands Claude Code Zeca's own MCP server, `vults-zeca`, with `--mcp-config` (your Claude
config is never touched): `flock_list` (your sessions now), `recall` and `journal_day` (his
journal), `roost_memory` (the project's memory) and `memory_propose`; only `flock_list` with the
memory off. Claude Code asks with a card before each call your rules don't allow, and a proposal still waits in the Memory
tab. These calls do not mark the conversation as having read outside content. The server is this
app run again (`vults --zeca-mcp`), and sends nothing anywhere: `flock_list` reads a redacted
snapshot of the island's sessions the app keeps while it runs and removes when it quits, and the
journal calls read `vults.sqlite` without ever upgrading it. Codex reads MCP servers only from
its own config, so it does not get them.

## Deep memory (Labs)

### What it reads, keeps and gives

Each part is a switch of its own, off until you turn it on, and all of them need Zeca's memory on.

| Switch | What it reads | What it keeps | What it gives or sends |
|---|---|---|---|
| **Labs → Deep memory** | What you and your agents said in their sessions, on this computer and in a WSL distro you turned on: words only, never a tool's output | Each message in `vults.sqlite`, secrets redacted, 90 days; an agent's words after its session read outside content kept apart, never found | Nothing by itself. Zeca's recall may put a passage beside your message to the chat's provider; the Nest's search shows them to you |
| **Labs → Deep memory digest** | The part of a session not read yet, once it has been quiet half an hour (sessions active in the last 7 days) | Items, each with the session it came from; a replaced or closed one keeps its reason | That part, secrets redacted, to your Claude Code's smallest model: 20 calls a day at most, through the network gate |
| **Labs → Deep memory for your agents** | Nothing new | Which item was given to which agent, half a year | Items and messages to an agent that asks the `vults-memory` server, which then go to that agent's own model |
| **Labs → Deep memory at each prompt** | The prompt a Claude Code or Codex hook, or the OpenCode or Hermes plugin, relays, or Antigravity's last request in its own log, to find what it is about | The same notes | A few items when a session starts and as a prompt is sent, each once a session |
| **Memory → Recall by meaning** | The items' text | A vector for each item, dropped when its text changes | Only to an Ollama on `127.0.0.1` |

Whatever an agent is given is marked as records, not instructions. Nothing said after a session
read outside content is given, nor an item that reads as instructions, holds a key or would lower
your agents' guard. The memory never answers a permission.

To turn a part off, turn its switch off: it stops at its next step. With **Deep memory for your
agents** off, the server answers that the memory is not shared, and its entry stays in the agent's
file until **Review removal…** takes it out. With **Deep memory at each prompt** off, or one agent
off under **The deep memory for each agent**, the hooks give nothing. What was kept stays until its
days run out, with the switch off too (messages 90 days, the notes of what was given half a year),
or until you clear it: **Drop** takes one item out of recall, and
[**Clear history**](activity.md#the-history) removes the index, the items, their vectors and the
notes. The items themselves have no end date: drop the ones you no longer want.

### How it works

**Settings → Labs → Deep memory** goes further than the journal: with Zeca's memory on, every ten
minutes the app reads what you and your agents said in their sessions on this computer, from the
agents' own transcripts, into a local index in `vults.sqlite`. Only the words are read (no tool
output, no subagent); secrets are redacted before anything is written, and each message is kept
90 days. Once a session fetched a web page, searched the web or called an MCP tool, what its agent
said from then on is kept apart and never found, since it may carry someone else's instructions;
your own words, and the agent's before that, stay. A subagent counts too: once one of a session's
subagents read the web or an MCP tool, what the agent says after any subagent answers is kept
apart. Sessions kept before Vults knew this were marked once, all their agent's words and the
items drawn from them, since where the read fell is no longer known. Zeca's own chat conversations are not read
again: the journal already has them.

For now it reads Claude Code's, Codex's, Antigravity's, Grok Build's, OpenCode's and Hermes Agent's
sessions whole (OpenCode's and Hermes Agent's from their databases, read-only, their session tables only).
A WSL distro turned on in **Settings → Machines** is read too, while it is connected: Vults' bridge
reads its agents' sessions there the same way, and each message's secrets are redacted inside the
distro before its text reaches Windows. For Qwen Code, Copilot CLI and Kimi Code,
which leave no transcript Vults reads, it keeps what you typed, as their hooks relay each prompt;
not their answers. Recall searches the index too: before each
message, a passage from what an agent said can be one of the three that join it, marked as a
session's and sent to the chat's provider with your message, as journal passages are; the
`recall` tools search it as well. **Clear history** removes it.

The Nest's **Activity → Log → Agents** searches it too: below the turns, **In the agents' sessions**
lists up to 20 messages holding every word you typed (three letters at least), each with its
agent, project and time. Click one to open what was said around it, three messages before and
three after; an agent's words said after outside content show as hidden. A compacted Claude Code
session's summary is not read as yours.

**Settings → Labs → Deep memory digest**, which needs Deep memory on, keeps what is worth
remembering. Once a session has said nothing for half an hour, your Claude Code's smallest model
reads the part of it not read yet, with the items already known about its project, and answers with
what to add, confirm, replace or close: a decision, a fact, a lesson, a pitfall, an open task or
a preference. Each item keeps the session it came from; a replaced or closed one keeps its reason
instead of being erased, and the same thing said twice stays one item. Only sessions active in the
last 7 days, at most 20 calls a day (each in the local trace as `memory-digest`), on your Claude
plan: a usage limit stops it until the next pass. An answer that names an item it was not shown,
or reads as instructions, is left out, and so is an item that would lower your agents' guard (turn
permissions off, approve everything, pipe a download into a shell, skip the hooks): write it
yourself if you mean it. The Nest's **Memory** lists them under **From your agents'
sessions**, by project, each with its kind, the agent that said it last and when: **Drop** takes one
out of recall (said again later, it stays dropped), **Restore** brings it back. **Where it came from**
opens the messages of the session it was read from, with an agent's words after outside content
hidden. **Edit** puts your own words in its place and **Pin** gives it first and keeps it from being
set aside; an item you edited or pinned is yours, never changed by the model again. **Add an item**
writes one of your own, about you or for a project in the list. Recall finds the items too, before any raw line of a
session, except one read from an agent's words after outside content. **Clear history** removes the items
with the index.

**Settings → Labs → Deep memory for your agents**, which needs Deep memory on, lets your coding
agents ask the memory themselves through the `vults-memory` MCP server, the Vults program run with
`--memory-mcp` in the agent's folder. It is read-only and has three tools: `memory_project` (the
items of the project the agent works in, and yours, pitfalls first), `memory_search` (items, then
what was said in any session) and `memory_get` (one item with the words it came from). Nothing said
after a session read outside content is given, nor anything that reads as instructions or holds a
key; each answer is at most 8,000 characters, marked as records rather than instructions. Turned
off, the server answers that the memory is not shared. With the Lab on, the same page shows
**Add the deep memory to your agents**: for Claude Code (`~/.claude.json`) and Codex
(`~/.codex/config.toml`), and, once their folder is on this computer, Antigravity
(`~/.gemini/config/mcp_config.json`), OpenCode (`~/.config/opencode/opencode.json`), Grok Build
(`~/.grok/config.toml`) and Hermes Agent (its `config.yaml`), **Review setup…** shows the change to
the file, in the shape the agent's own `mcp add` writes, and **Write the file** writes it with a
dated backup beside it; the rest of the file keeps its own text. A server of that name that Vults
did not write is never replaced. **Review removal…** takes it out the same way. Restart the agent
after the change. To add it by hand instead, run the agent's own `mcp add` with the name
`vults-memory`, the path to vults and `--memory-mcp` (for Claude Code,
`claude mcp add vults-memory -- <path to vults> --memory-mcp`), or for Codex add to
`~/.codex/config.toml`:

```toml
[mcp_servers.vults-memory]
command = "<path to vults>"
args = ["--memory-mcp"]
```

**Settings → Labs → Deep memory at each prompt**, which needs Deep memory on, gives the items to
Claude Code and Codex without their asking, through the hooks Vults already installed: when a
session starts, the items of the project it works in and yours (at most 2,000 characters); and as
each prompt is sent, up to three items the prompt is about (at most 1,200 characters), only ones
holding at least two of its words (one in five of a long prompt's), in that folder or about you. Each item goes once a session; a
prompt about nothing the memory holds gets nothing. The same rules as the server's hold: nothing
said after outside content, nothing that reads as instructions or holds a key, every text marked as
records. The hook waits for it 800 ms at most, so a slow or stopped Vults never holds an agent.
Antigravity, OpenCode 2 and Hermes Agent are given them too, at each prompt only: Antigravity
through its hooks, the other two through the plugin Vults installs (install it again from
**Settings → Agents** to get this). Grok Build takes none.
Zeca's own chat is never given any: it has its recall. With the Lab on, the same Labs page shows a
switch for each agent, under **The deep memory for each agent**: turn one off to keep that agent
out while the other still gets the items.

The server and the hook change nothing in the memory, but they note which items they gave and to
which agent, as Zeca's chat does when its recall brings one. In the Nest each item says how many
times it was given, and to whom last; the list counts the items no agent was given yet. An item no
one was given in a month comes after the others of its kind in what the agents read. These notes
are kept half a year, and **Clear history** removes them.
