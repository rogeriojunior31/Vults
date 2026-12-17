# Hook protocol

`vults-hook` and the app exchange one JSON object per line over a local socket.

## Transport

| Platform | Endpoint | Access control |
|---|---|---|
| Linux | `$XDG_RUNTIME_DIR/vults.sock` (fallback `/tmp/vults-<uid>/`, folder `0700`) | socket `0600`, `SO_PEERCRED` |
| Windows | `\\.\pipe\vults-<SID>` | both ends check the other process's SID |
| macOS | planned | `getpeereid` |

## Messages

Hook to app, version 10:

```json
{ "kind": "event", "v": 10, "id": "18f…-1a2b", "agent": "claude", "event": "PermissionRequest",
  "wants_reply": true,
  "terminal": { "cwd": "/home/me/project", "pid": 4242, "env": { "TERM_PROGRAM": "kitty" } },
  "payload": { "tool_name": "Bash", "tool_input": { "command": "cargo test" } } }
```

- `agent`: `claude`, `codex`, `opencode` (our plugin), `qwen`, `copilot`, or `other` for any other tool (see [Other agents](../guide/other-agents.md)). Antigravity, Hermes Agent, Cursor, Factory Droid, Kimi Code and Grok Build are
  built in but sent as `other`, with `agent_name` `antigravity`, `hermes`, `cursor`, `droid`, `kimi` and `grok`.
- `agent_name`: only with `other`, the tool's name: 1 to 24 of `a-z`, `0-9` and `-`. Refused: the names
  the wire has a kind for (`claude`, `codex`, `copilot`, `opencode`, `qwen` and `other`) and
  `gemini`, which has no kind since version 7 but stays taken because Gemini CLI's old hooks may
  still be installed. Any other name, those six built-ins' included, is a named
  `other`, and an `other` never gets a card. Absent otherwise.
- `id`: unique per message, opaque.
- `zeca`: `true` only on an event from the chat's own `claude` or `codex` (the hook sees
  `VULTS_ZECA=1` in its environment), absent otherwise. Such an event is Zeca's work: the app never
  makes it a session, a card or a bird, and it never has `wants_reply`, since the chat asks its own
  cards. Setting the variable elsewhere only hides that agent from the island; its own terminal
  still asks. Every process the chat's CLI starts inherits it: a `claude` the chat launches through
  a command is hidden too.
- `terminal`: every field is optional. `env` only lists the variables that were set among those identifying the terminal, without execution metadata.
  WezTerm navigation needs the pair `WEZTERM_PANE` and `WEZTERM_UNIX_SOCKET`; a pane id alone
  never selects a default server. The socket is local context, not permission or typing authority.
  `cwd` is the payload's `cwd`, else the first entry of `workspacePaths` (Antigravity) or `workspace_roots` (Cursor), else the
  hook's own working folder.
- `payload`: the agent's hook JSON without `tool_response`, `transcript_path` (and Antigravity's
  `transcriptPath` and `artifactDirectoryPath`); strings are capped
  at 2000 bytes. Two things survive in `tool_response`: a tool's `error`, and on a `PostToolUse` Claude
  Code's `structuredPatch`, cut to its first 400 lines (with `"cut": true` when lines were left out).
  On a `PostToolUse` of Codex's `apply_patch`, `tool_input.command` (the patch) keeps up to 64 KiB.
  The fields are optional and the envelope did not change, so this needed no new version.
  An event that would still pass the 1 MiB message size has its strings cut shorter, then keeps
  only the fields that say what happened (`hook_event_name`, `session_id`, `cwd`, `tool_name`…):
  the app drops a longer line unread. Such an event never waits for an answer (`wants_reply` is
  false): its card could not show the whole of what Allow would authorize, so the agent's own
  terminal asks.

An event waits for a reply (`wants_reply`) when it is a `PermissionRequest` from Claude Code,
Codex, OpenCode, Qwen Code or Copilot CLI, or a `PreToolUse` for `AskUserQuestion` from Claude Code or OpenCode sent by an entry installed
with `--ask` (`vults-hook --agent claude --ask PreToolUse`, with a 120-second timeout; OpenCode's
plugin runs the relay the same way for its `question` tool, in Claude Code's words). An entry without the
flag has the short timeout of every other event, so it never waits.

An event asks for context (`wants_context`, absent when false) when it is a `SessionStart` or a
`UserPromptSubmit` from Claude Code, Codex, Qwen Code, Copilot CLI, Kimi Code or Factory Droid, a
`UserPromptSubmit` carrying its prompt from the OpenCode or Hermes Agent plugin, or the first
`PreInvocation` of an Antigravity turn; never Zeca's and never one that `wants_reply`. The hook
prints it in the shape each agent reads. The app may answer it, within 400 ms, with text the agent reads before it goes on:

```json
{ "kind": "context", "v": 10, "id": "18f…-1a2b", "text": "Vults memory: records from …" }
```

The text is at most 4,000 characters. No context is no reply: the app closes the connection, and
the hook prints nothing. The hook waits 800 ms in all, so an app that is slow, stopped or has
nothing to give costs the agent that much at most and never holds it. Today only the deep memory
answers, with Lab `memory-context` on (see [memory](../guide/memory.md)).

App to hook, only when `wants_reply` is true:

```json
{ "kind": "waiting", "v": 10, "id": "18f…-1a2b" }
{ "kind": "decision", "v": 10, "id": "18f…-1a2b", "decision": "allow" }
{ "kind": "answer", "v": 10, "id": "18f…-1a2b", "answers": ["Blue", ["S", "M"]] }
{ "kind": "unsupported", "v": 10, "id": "18f…-1a2b" }
```

`waiting` comes first, once the card is on screen: a human is being asked, and the decision may
take a while. A hook that hears neither `waiting` nor the reply within 2 s gives up, so an app
that is stopped or frozen (whose socket the kernel still accepts) holds an agent for 2 s, not for
the whole decision budget. A decision that beats the card (an *Always* rule) comes without it.

`answers` has one entry per question, in the order of `tool_input.questions`: a string (a choice's
label, or the user's own words) or, for a multi-select, a list of them. It goes by position because
the app only saw the questions with their strings capped; the hook keys the answers with the
questions it read.

An event from `other` never has `wants_reply`: nothing in the app answers another tool's permission.

`StatusLine` is Claude Code's statusLine input, sent by `vults-hook --agent claude --statusline`.
Its payload keeps `rate_limits` (the plan's windows), `session_id`, `cost.total_cost_usd`
(the API-price estimate), `cost.total_duration_ms` (reported running time) and
`context_window.used_percentage` (current context occupancy). Session paths, model data, token
contents and other cost fields never leave the hook. Numeric metrics are validated; absent or
null context stays unknown. With no valid metric or plan window nothing is sent. Existing hooks
that send only cost or plan usage still work; optional payload fields do not change the envelope.
The hook prints only what the user's own status line prints
(saved on install, see [settings](settings.md)), or nothing when there is none, so Claude Code's
status line looks as it did before.

Version 2 added `other` and `agent_name`, then `gemini`. Version 3 added `answer`. Version 4 added
`opencode`, which an older hook sent as `other`. Version 5 added `waiting`, then `qwen`, which an older hook sends as
`other` (the app reads it as any other tool's, without a card). Version 6 added `zeca`. Version 7 removed `gemini`: hooks left from Gemini CLI send nothing. Version 8 added `copilot`. Version 9 removes the retired `VULTS_TASK` metadata. Version 10 added `wants_context` and `context`.
`VULTS_ZECA` still marks Chat; `VULTS_RUN` still keeps `/continue` permissions on the
driver's own channel, so its hooks never ask the same permission twice. The app installs its own hook when it starts, so the two
always speak the same version; an event from another version gets `unsupported`.

A connection that gets no reply, a reply for another `id`, or `unsupported` makes the hook print
nothing.

## Limits

| Limit | Value |
|---|---|
| Message size | 1 MiB |
| Hook: connect | 300 ms |
| Hook: event with no reply | 2 s in total |
| Hook: hearing `waiting` | 2 s |
| Hook: waiting for a decision | 110 s |
| Hook: event that asks for context | 800 ms in total |
| App: finding the context | 400 ms |
| App: UI acknowledgement of a card | 800 ms |
| App: decision | 108 s |
| App: a card's answer accepted | 107 s from when the hook's line was read (1 s left for the answer to travel back) |
| App: reading a message | 5 s |
| App: simultaneous connections | 32 |

## Agent output

Context goes to Claude Code and Codex in the same output, under the event it answers (each
showed reading it, Claude Code 2.1.346 and Codex 0.177.4):

```json
{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"Vults memory: …"}}
```

Antigravity takes it only at a turn's first `PreInvocation` (`invocationNum` 0), in its strict
shape, as a system message the model reads (it showed reading it, Antigravity 1.5.31):

```json
{"injectSteps":[{"systemMessage":{"systemMessage":"Vults memory: …"}}]}
```

Its event carries no prompt: the app reads the turn's request from the conversation's own log,
found by its `conversationId`. OpenCode 2 and Hermes Agent take it through the plugin Vults
installs: it sends the prompt as `prompt` in a `UserPromptSubmit` and reads back the same
`additionalContext`, which OpenCode puts in the system prompt of the turn's model calls (its
`context` hook, never stored in the conversation) and Hermes in the turn's message (its
`pre_llm_call` hook). Only an event that carries `prompt` waits for it. Grok Build takes none: it drops what an allowing
`UserPromptSubmit` hook prints, and reads only a `systemMessage` for the user at `SessionStart`.

The hook turns a decision into the format each agent expects. Claude Code and Codex read the same
`PermissionRequest` output:

```json
{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}
{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"deny","message":"Denied from Vults"}}}
```

Copilot CLI reads the bare decision:

```json
{"behavior":"allow"}
{"behavior":"deny","message":"Denied from Vults"}
```

OpenCode's plugin reads the reply it hands to OpenCode's permission endpoint, `once` or `reject`
(never OpenCode's `always`: an *Always allow* is the app's own rule):

```json
{"reply":"once"}
{"reply":"reject"}
```

and, for answers, one list of labels (or the user's own words) per question, in order, which it
hands to OpenCode's question endpoint:

```json
{"answers":[["Blue"],["S","M"]]}
```

An answer becomes Claude Code's `PreToolUse` output: the tool runs with the answers added to its
own input, keyed by each question's text (checked against Claude Code 2.1.286):

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow",
  "updatedInput":{"questions":[…],"answers":{"Which color?":"Blue","Which sizes?":["S","M"]}}}}
```

When the number of answers does not match the questions, the hook prints nothing and Claude Code
asks in its terminal.

## The WSL bridge

On Windows, with the Lab *Agents in WSL* on, an agent inside a WSL distro runs the Linux
`vults-hook`, unchanged. It reaches `vults-wsl`, a bridge the app starts in that distro, on the
Linux socket above. The bridge relays each connection to the app over its own standard input and
output: the app starts it with `wsl.exe --distribution <distro> --cd ~ --exec <home>/.vults/bin/vults-wsl`
and keeps one stream per distro. The hook protocol inside the relay is the one above; this section
is the stream around it. See [Agents in WSL](../guide/wsl.md).

The bridge listens on every path the hook may compute in the distro: `$XDG_RUNTIME_DIR/vults.sock`,
`/run/user/<uid>/vults.sock`, `/mnt/wslg/runtime-dir/vults.sock` and the fallback
`vults-<uid>/vults.sock` under `$TMPDIR` and under `/tmp`, each with the Linux rules above
(private folder, socket `0600`, `SO_PEERCRED`). A path another server already answers on is left
alone. With no bridge running the hook finds no socket and prints nothing.

### Framing

- One JSON object per line, in ASCII alone: a character above 127 is written as a `\u` escape, and
  bytes (a hook's line, a process's output, a file) travel in base64. A trailing `\r` is dropped.
- Every frame has `t`, its type. Requests carry `id`; processes and relayed connections carry `ch`.
- A line is at most about 1.33 MiB: a 1 MiB hook message in base64 and the frame around it. A
  longer line, or a line that is not a frame, is dropped whole, never an error.
- What `wsl.exe` prints before the hello (a banner, a warning) is skipped, up to 64 KiB. After
  it, the bridge writes only frames to its standard output; its log goes to standard error, which
  the app keeps in its own log.
- The app never takes a machine from a frame: everything read from a stream is stamped with the
  distro that stream was started for.

### Hello and versions

The bridge speaks first:

```json
{ "t": "hello", "magic": "vults-bridge", "bridge": 13, "min": 1, "hook": 9, "build": "0.1.0",
  "uid": 1000, "user": "me", "home": "/home/me", "distro": "Ubuntu", "kernel": "6.6.87.2-microsoft-standard-WSL2",
  "arch": "x86_64", "sockets": ["/run/user/1000/vults.sock", "/tmp/vults-1000/vults.sock"],
  "busy": [], "relay": "/run/user/1000/vults-relay.sock" }
```

`bridge` is its protocol and `min` the oldest it still speaks; `hook` is the hook protocol of the
`vults-hook` beside it; `sockets` the paths it listens on, `busy` those another server answers on,
and `relay` the socket of the [relay](#the-relay). `distro` is what the distro calls itself: shown,
never trusted. The app answers:

```json
{ "t": "welcome", "magic": "vults-bridge", "speak": 13, "app": "0.1.0" }
```

`speak` is the protocol both use from then on. No hook connection is accepted before the welcome,
and a bridge with no welcome within 10 s exits. The bridge protocol is **13**, and the oldest still
spoken is **1**:

| The bridge's hello | The app |
|---|---|
| The app's protocol, a matching hook and build, at least one socket | Welcomes it: everything runs |
| Another protocol both still speak | Welcomes it in the lower one, relays hooks and sends no request; copies its own pair of programs over the distro's once, with no click, then starts the bridge again |
| No protocol in common | Closes the stream, copies its pair over, starts again |
| Another build, or another hook protocol | Copies its pair over once. A hook of another protocol is answered `unsupported`, as a local one is |

The hello, the welcome, the heartbeat and the hook relay never change shape. A newer protocol adds
frame types, which an older side drops unread, and request kinds, each with its own version.

### Frames

| Family | Frames | Way | Use |
|---|---|---|---|
| Handshake | `hello`, then `welcome` | bridge first | Above |
| Heartbeat | `ping {n}`, `pong {n}` | app, and back | Every 5 s. Any frame counts as a sign of life; after 15 s of silence each side takes the other for gone, and the bridge stops with its processes |
| Hook relay | `hook.open {conn}`, `hook.line {conn, data}`, `hook.reply {conn, data}`, `hook.close {conn}` | `open` and `line` from the bridge, `reply` from the app, `close` either way | A hook connected (numbered, never reused), its one line, each line back to it, the end. The lines are the hook's own, untouched, in base64. The app feeds each connection to the same handler as a local hook, so the acknowledgement, the timeouts and `unsupported` are the same |
| Requests | `req {id, op, v, args}`, `res {id, ok}` or `res {id, err}` | app, and back | A short call of kind `op` in its version `v` (below) |
| Processes (since 5) | `proc.start {ch, argv, env, unset, cwd, stdin, stderr}`, `proc.in {ch, data}`, `proc.eof {ch}`, `proc.stop {ch}` | app to bridge | A program to run in the distro: `argv` whole, never read by a shell; `env` and `unset` change the bridge's environment with the login shell's kept variables; `cwd` an absolute path of the distro. `proc.stop` sends `SIGTERM` to its process group, `SIGKILL` 3 s later. With `clean: true` (since 13) it gets `env` and the login shell's `PATH` only, nothing else of either environment (a clean Codex) |
| | `proc.started {ch, pid}`, `proc.out {ch, fd, data}`, `proc.exit {ch, code \| signal \| err}` | bridge to app | It runs; what it wrote on `fd` 1 or 2; its end, after all its output. `err` when nothing started: `not_found`, `limit`, `args`, `cwd`, `failed` |
| | `proc.ack {ch, n}` | both ways | `n` more bytes were taken. Each side sends only what the other acknowledged, 256 KiB at most per process; a piece of data is 32 KiB at most |
| Relay (since 5) | `relay.open {ch, token}`, `relay.data {ch, data}`, `relay.close {ch}` | `open` from the bridge, the rest both ways | A process of the distro that talks to the app ([below](#the-relay)) |
| | `relay.ask {ch, asker}` (since 9), `relay.chat {ch, token, asker}` (since 12) | bridge to app, in place of `relay.open` | A question-only connection of an agent, and a connection under the app's word whose client is a process the bridge started (the chat's own CLI). `asker` is the relay process and the client above it, as the bridge read them; the bridge reads them again while it lasts and closes it when they no longer stand |

Each side writes on two queues: the hook relay and the heartbeat first, requests, processes and
relays after. A hook frame waits behind one other frame at most, so a large diff or a chatty
process never delays a card's acknowledgement.

### Requests

`res` carries `ok` with the answer, or `err` with a code: `unsupported` (a kind or a version this
bridge lacks; a bridge of protocol 1 answers it to everything), `args`, `busy` (eight requests are
answered at once), `too_large` (the answer fits no frame) or `failed`. An `err` never carries a
sentence: the app writes it in its four languages. What a kind refuses by its own rules is not an
`err`: `ok` holds `{"done": …}` or `{"refused": "…"}`. A folder or a path in the arguments is an
absolute path of the distro. Every kind is at version 1:

| Group | Kinds | Since |
|---|---|---|
| Agents | `config.status`, `config.preview`, `config.apply` (the installer, with the fingerprint of the preview the user saw), `which` (each command found on the login shell's `PATH`), `cli.versions`, `machine.diag` | 2; the last two 7 |
| Processes | `proc.alive` (which pids still run, with their start times) | 3 |
| Git and files | `repo.of`, `repo.look`, `repo.changed`, `repo.diff`, `repo.branch`, `repo.changes`, `repo.commit`, `repo.push`, `repo.worktrees`, `repo.worktree.plan`, `repo.worktree.add`, `repo.worktree.remove`, `repo.project`, `repo.actions`, `files.search`, `files.stat`, `path.translate` (by the distro's own `wslpath`), `files.words` | 4; `files.words` 7 |
| The chat | `own.put`, `own.clear` (the app's own files in `~/.vults/`: attachments, a piece at a time), `chat.mcp`, `chat.servers` (a conversation's MCP config) | 5; `chat.servers` 7 |
| Usage | `usage.logs`, `usage.read` (token counts from Claude Code's and Codex's logs, never their text), `metrics.prices`, `metrics.read`, `account.claude` (Claude Code's sign-in, only with **Claude usage** on, for one call) | 6 |
| Local servers | `net.listens` (which ports take a connection on the distro's loopback; nothing is sent) | 7 |
| Agents' databases | `usage.dbs`, `usage.db` (token counts from OpenCode's and Antigravity's SQLite databases) | 8 |
| Questions | `questions.status`, `questions.preview`, `questions.apply` (the question-only MCP entry in an agent's config, with the fingerprint of the preview the user saw) | 9 |
| Sessions | `session.name` (a session's name written to its agent), `agy.card` (whether an Antigravity command goes on a card) | 10; `agy.card` 11 |
| The chat and roosts | `skills.list` (the Claude Code skills of the distro's home and of a folder: names and descriptions), `roost.share`, `roost.share.preview`, `roost.share.apply` (a repository's `CLAUDE.md` importing its `AGENTS.md`, written with the fingerprint of the preview the user saw, its backup in `~/.vults/backups`) | 12 |
| Clean Codex | `codex.home` (a clean Codex's own home in `~/.vults/codex/<scope>/accounts/<account>`, private, refused when it holds a config, hooks or rules; with a thread checked or recorded as its own). It holds no sign-in: the app hands that to the CLI on its standard input, in memory | 13 |
| Deep memory | `memory.sessions`, `memory.read` (what was said in the distro's agent sessions, read by the app's own readers there, each text redacted before it crosses and cut at 4000 characters; asked only with Zeca's memory and **Deep memory** on) | 16 |

Only `config.apply` and `questions.apply` write an agent's configuration, and only `repo.commit`,
`repo.push`, the worktree kinds and `roost.share.apply` write in a repository: each is sent after
the user's click.

### The relay

`vults-wsl --mcp-relay <config> <server>` is the command a CLI in the distro is given for Zeca's MCP
server. It reads the relay socket and a word from the MCP config the bridge wrote (a file nobody
else may write, in a private folder), connects, says the word and carries its standard streams as
`relay.*` frames. The app answers the JSON-RPC lines itself, for the conversation it gave that word
to; a word it did not give out for that distro is dropped. When the bridge reads that the process
above the relay is one it started (the chat's own CLI) it opens the connection as `relay.chat`, and
the app offers that CLI the chat's question tools too, as it does for its own child on Windows; a
reply is text and never answers a permission. A specialist's turn gets a word of its own, named
`vults-specialist` in a config of that turn: the app answers its lines with the specialist's tools
of that turn, each write behind a card, and forgets the word when the turn ends.

### Bridge limits

| Limit | Value |
|---|---|
| Hook connections at once | 32 |
| Reading a hook's line | 5 s |
| A hook connection's life | 115 s |
| Requests answered at once | 8 |
| Processes at once | 16 |
| Waiting for the welcome | 10 s |
| Heartbeat | every 5 s; gone after 15 s of silence |
