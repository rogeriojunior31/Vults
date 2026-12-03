# WSL: agents inside a distro

Vults on Windows must see, monitor and chat with agents that run inside a WSL2 distro. This page is
the map: the decision, the protocol sketch, every feature and what it needs, the phases and the
test plan. The tasks are in the [roadmap](ROADMAP.md#wsl). Built so far: WSL-1, the machine as a
type ([what it built](#what-wsl-1-built)); the bridge and both ends of its stream
([WSL-2's groundwork](#what-wsl-2s-groundwork-built)); and the slice that ends with a distro's
session on the flock: finding the distros, the Lab, Settings → Machines, the copy of the two
programs, the supervisor running real bridges, and the machine in a session's key
([what it built](#what-this-slice-built)); and the hooks of a distro's agents, installed, updated
and removed from Settings → Machines through the bridge
([what WSL-4 built](#what-wsl-4-built)); and git, files and paths of a distro's folder, run in
the distro by the bridge ([what WSL-6 and WSL-7 built](#what-wsl-6-and-wsl-7-built)); and the
chat in a distro's folder, its CLI started there by the bridge, with Zeca's tools relayed to it
([what WSL-8 and WSL-9 built](#what-wsl-8-and-wsl-9-built)); the usage, live metrics, plans
and banked resets of the accounts signed in there, each machine with its own budget at the
network gate ([what WSL-10 built](#what-wsl-10-built)); and the rest of the matrix: the doctor
and Settings per machine, a distro's policies, Connections' `gh`, local servers, roosts and
dictation's words ([what WSL-11 built](#what-wsl-11-built), with what was judged not to build);
and the question tools of the chat's own CLI there, a distro's skills, titles by its Claude
Code, a roost's shared instructions file and Connections' `glab`
([what protocol 12 built](#what-protocol-12-built)). A distro's
hooks reach the app once an agent's configuration in the distro names `vults-hook`: the first
real install is the owner's click.

**Done rule (owner, 2026-11-30):** WSL support ships only when every row of the
[matrix](#3-feature-matrix) is validated on a fresh distro with real accounts. No subset is called
"WSL support"; until then it stays behind its Lab.

Line numbers are from the tree at `d19228c3`. A row that says *not verified* was not checked in the
code or on a distro: check it before building on it.

## 1. Decision and architecture

Settled; map against it, do not reopen it.

```
Windows                                         WSL2 distro
┌───────────────────────────┐   stdio of        ┌──────────────────────────────────────┐
│ app: machine supervisor   │   wsl.exe -d D -- │ vults-wsl (the bridge)               │
│  one per enabled distro   │◀═════════════════▶│  ├ Unix socket ◀── vults-hook ◀ agent│
│  runtime loop, core, UI   │  one multiplexed  │  ├ git, files, agent configs         │
│  chat drivers, store      │  private stream   │  └ child processes: claude, codex…   │
└───────────────────────────┘                   └──────────────────────────────────────┘
```

- **The bridge** (`vults-wsl`, working name) is a small Rust binary inside the distro. No Node, no
  other runtime, no network server, no open port.
- The app starts it **once per enabled distro** with
  `wsl.exe --distribution <distro> --cd ~ --exec <absolute path>/vults-wsl` and talks over that
  process's stdin and stdout: one long-lived, private, multiplexed connection. (`--exec`, not
  `--`: no shell stands between, as the pitfalls below ask; so the path is whole, with no `~`.)
- Agents in the distro run the **Linux `vults-hook`**, which reaches the bridge through a Unix
  socket with the same same-user check Linux has today (`crates/peer/src/unix.rs:58-109`). The
  bridge relays hook lines to the app and the answers back. Ack-then-decide is unchanged.
- **Git, file listing, search, file watching and the chat CLIs run natively in the distro**, through
  the bridge, with the login shell's PATH (mise, nvm).
- The app gains a first-class **machine**: this Windows, or a WSL distro. Every session,
  conversation, folder, worktree, policy and usage row knows its machine. Other machines (SSH,
  [t3-parity section 6](t3-parity.md)) must fit later without a redesign.
- **Rule 1 stays:** with the bridge down the hook finds no socket, exits 0 with empty stdout.
- **Rule 2 stays:** the bridge relays, it never decides. Only `core::reduce` on Windows turns a
  click into an answer.

Rejected:

| Option | Why not |
|---|---|
| The Windows `vults-hook.exe` called from the distro through interop | 100 to 300 ms per event, a `wsl.exe` per git or file call, no file watching, breaks with `[interop] enabled=false` |
| A second full server in the distro | An extra runtime to ship, update and secure; a port or a second protocol |

### Where it lives (layers)

`scripts/check-layers.sh` decides; each new crate needs a line there and in
`docs/contributing/architecture.md`.

| Piece | Crate | Layer | Notes |
|---|---|---|---|
| `MachineId` (built: the `machine` module) and the bridge's frames (a `bridge` module, with WSL-2) | `crates/protocol` | Core | No tokio, as today. `core` and `ipc` already depend on it |
| The machine on sessions, rules, policies, the view | `crates/core` | Core | Pure; the listener assigns the machine, never the hook |
| The bridge binary (built: the hook relay, the agents' installer, `which`, git, files and paths) | `crates/wsl` (`vults-wsl`) | Core | Depends on `protocol`, `peer`, `ipc`, since WSL-4 `agents` without its SQLite feature (and through it `agent-config` and `core`), and since WSL-6 `workspace`. On tokio, not std threads as first planned: it shares `ipc`'s frame reader and writer with the app's end, and it starts once per distro, not once per event as the hook does. No Tauri |
| The app's end of the stream (built) | `crates/ipc`, the `bridge` module | Core | Feeds relayed connections to the handler the socket and the pipe use; `Requests` sends a `req` and awaits its `res` |
| Install status, preview, apply (built, WSL-4) | `crates/agents`, the `install` module | Core | Moved out of `app/src/installer.rs`, by `Place` (the agents' folders, the hook). The app runs it for `local`, the bridge in the distro: one implementation |
| Git and working-tree reads (built, WSL-6) | `crates/workspace` (`vults-workspace`), moved out of `app/src/folder.rs`, `app/src/chat_paths.rs` and the `.git` reader of `app/src/roosts.rs` | Core | The app runs it for `local`, the bridge runs it in the distro: one implementation. Pure Rust, on `core` (the diff types) and `agent-config` (the text diff) |
| Spawning a CLI on a machine (built, WSL-8) | a `Launcher` trait in `crates/chat` (`launch.rs`: `Local` there), a distro's in `app/src/machines/chat.rs` | Connect | Same shape as `Approver` (`crates/chat/src/lib.rs:759`): Connect asks, `app` wires |
| The supervisor (one `wsl.exe` per distro, backoff, states; built: its state machine, driven by nothing yet) | `app/src/machines.rs`, `app/src/machines/` | Experience | Owns the stream; hands it to `ipc`'s `bridge` module |
| Finding WSL and its distros (registry, `wsl.exe --list`) | `crates/platform` (Windows) | Experience | No Tauri |

### What the code contradicts or does not have yet

Found while mapping; each is a matrix row or an open question.

1. **Compile-time OS is used as "the machine's OS".** `cfg!(windows)` picks the hook command form
   (`crates/agents/src/lib.rs:179-297`), CLI lookup with `.exe/.cmd/.bat`
   (`crates/chat/src/process.rs:27-40`), the prompt file (`crates/chat/src/lib.rs:155-189`), Codex's
   isolated environment (`crates/chat/src/codex_isolation.rs:164-194`), Claude's trust keys
   (`crates/agents/src/claude.rs:263`), the terminal launcher (`crates/platform/src/terminal.rs:49-72`)
   and the refusal to continue a Claude Code session (`app/src/continuation.rs:341-346`). A Windows
   build cannot write a POSIX hook entry today. Running `agents` and `agent-config` inside the
   bridge fixes the config side for free; the chat side needs the OS as a runtime value of the
   machine. *Done for the chat in WSL-8* (`Launcher::os`): [each site, changed or
   left](#what-wsl-8-and-wsl-9-built).
2. **The hook and its server must compute the same socket path**
   (`crates/protocol/src/lib.rs:244-250`: `$XDG_RUNTIME_DIR/vults.sock`, else
   `/tmp/vults-<uid>/vults.sock`). A bridge started by `wsl.exe` (no login shell) may not
   see the `XDG_RUNTIME_DIR` the agent's terminal sees. *Not verified.* The bridge as built does
   not depend on it: it listens on every path a hook may compute. See Q1.
3. **`Terminal.pid` is read as a Windows pid** in jump (`app/src/windows_terminals.rs:38-55`),
   presence (`app/src/session_presence.rs:44-73`) and focus
   (`crates/platform/src/windows/focus.rs:126-135`). A Linux pid from a distro would miss or match
   an unrelated Windows process. Must be gated by machine from phase 1.
4. **There is no file watcher anywhere** (no `notify`, no inotify use). Changes are snapshots at
   turn start and end (`app/src/runtime.rs:197-239`, `app/src/folder.rs:178-198`). The architecture
   lists watching in the bridge: it is a new capability, not parity. The frame is reserved; nothing
   in the matrix needs it.
5. **Zeca's MCP server is the Windows app's own executable**, named in a JSON file the CLI reads
   (`app/src/mcp.rs:102-138`), and that child opens the Windows store and data files
   (`app/src/mcp.rs:58-67`, `390-471`). A CLI in the distro cannot spawn it without interop. The
   bridge needs a second entry (a stdio relay to its own socket). Same for the specialists' tools
   (`crates/chat/src/mcp_tools.rs:41-100`) and the question MCP. *Built for Zeca's server in
   WSL-9* (`vults-wsl --mcp-relay`); the question MCP [after WSL-11](#c14-and-b16-b17-after-wsl-11),
   and the specialists' tools [with protocol 13](#what-protocol-13-built).
6. **`agent-config` does its own IO on a path** (`crates/agent-config/src/lib.rs:133-160`): atomic
   rename, hard-link detection and private modes are `cfg(unix)` code. Over `\\wsl.localhost` from
   Windows those guarantees are lost, so it must run in the bridge.
7. **`crates/agents` links bundled SQLite** (`crates/agents/Cargo.toml`), a C dependency. If the
   bridge links `agents`, cross-compiling it from Windows needs a C toolchain for the target. See
   Q4. *Settled in WSL-4 for the installer:* SQLite is the default feature `sqlite` of `agents`
   (`metrics`, `usage_db`), and the bridge depends on `agents` without it, so it stays pure Rust.
   *WSL-10:* `metrics` no longer needs the feature for the agents that keep their numbers in
   files, and the bridge reads those. *Protocol 8:* the bridge links `agents` with SQLite, and
   the database reads (F4, and B10 for OpenCode and Hermes) run there (WSL-10, F4).
8. **The stashed SSH work** (`stash@{0}`, *wip: ssh remote sessions*) folds the host into strings
   (`host:/path`, `host/session-id`) and lets the hook name its host. The owner asked for a
   first-class machine, and the listener must assign it. The stash is a reference, not the base.
9. **Attachments are Windows paths** handed to the CLI (`app/src/chat.rs:4755-4876`,
   `--add-dir <inbox>` at `crates/chat/src/claude.rs:160-162`, Codex `localImage` at
   `crates/chat/src/codex_server.rs:563-566`). They must be copied into the distro. *Built in
   WSL-8*: copied, a piece at a time, into the conversation's own folder there.

### What WSL-1 built

The machine is a type, and everything is `local`: no machine but this computer is ever created, so
nothing answers differently. Where it differs from the rows of section 3, this is what stands.

- **`MachineId`** (`crates/protocol/src/machine.rs`, also `vults_core::MachineId`): `local`, or
  `wsl:<distro name>` (Q7). One string on the wire, in `settings.json` and in the store. A name
  holds no separator and no control character, and is never `.` or `..`. A text that names no
  machine is an error, never `local`.
- **A2.** `ipc::Incoming::Event { machine, event }` and `Request { machine, … }`. The socket and
  the pipe say `local`; the connection handler takes the machine as an argument, which is where the
  bridge's relayed connections enter in WSL-2. `core::AgentUpdate` carries it: a driver in
  `crates/agents` leaves `local` and the runtime sets the listener's (`app/src/runtime.rs`,
  `parse`).
- **A5, in part.** `Session`, `Pending` and `SessionView` hold the machine. `SessionKey` did not
  at first, and a session id heard from another machine was dropped whole in the reducer; the
  key holds it since [this slice](#what-this-slice-built), and that guard is gone. The handoff
  list (`core::handoff`) has no machine yet (B19): a distro's ended session is not put in it.
- **B4.** `Rule.machine`; a match needs the same machine, and *Always* saves the card's. In
  `settings.json` this computer's rules stay under `rules`, written as before, and another
  machine's go under `machine_rules`. Not one list with a machine on each (what K4 proposed): a
  release from before machines ignores the field and would take a distro's rule for its own.
- **B5.** `Policy.machine` (`Policy::on`), and `policies::Call.machine`: a policy holds only on
  its machine, one for everywhere too. The app marks every policy `local`. A consent's subject is
  unchanged (the folder, or `everywhere`): it is the label of the diff the consent was given to, so
  renaming one would void it. How the subject of a distro's policy names its machine is open, for
  WSL-5.
- **B8.** `core::audit::Audit.machine` (`Audit::on`), written to the `audit` table's new column and
  read back in `store::audit::Line`. The reducer's lines name the card's machine; the app's own
  (installs, the chat) are `local`. The Audit page does not show it yet.
- **B20.** `core::ProjectKey { machine, folder }` keys the project choices and the flock's breeds.
  In `settings.json` this computer's stay under `projects` and another machine's go under
  `machine_projects` (by machine, then by folder). Q9's translation of a Windows folder seen from a
  distro to its Windows path comes with path translation (WSL-7); until then such a folder would be
  a project of the distro.
- **K4, in part.** `settings.json` is at version 53. `chat_picks`, `project_instructions`,
  `project_actions` and `chat_worktrees` are still keyed by folder alone: each gains its machine
  with the row that uses it (E16, E10, D7).
- **K5.** Migration 37 adds `machine TEXT NOT NULL DEFAULT 'local'` to `turns`, `audit`,
  `conversations`, `journal`, `memory_proposals` and `dictations`, and builds `usage_hours` and
  `usage_logs` again with the machine in their primary keys (a column alone would have merged two
  machines' hours of one model). Adding the column to `audit` works with its append-only guards in
  place: they stay, and a test checks them after the upgrade. Only the audit line's machine is
  written from a value today; the other columns hold their default until their rows are built (F1
  to F3, E11, H2, I2), and the usage reads and writes name `local`.
- **Not built: Q11.** The gate's budgets are still one per feature. Its features are fixed names
  that also key the switches, the budget table, the trace attributes and the durable admissions
  (`store::requests`), so a machine in the key is not a small change; it belongs with WSL-10, where
  a second machine's usage read first exists. ([Built there](#what-wsl-10-built), for the five
  features that have an account on a machine.)
- **Left as they are:** every `cfg!(windows)` site of point 1 above (the hook command form, CLI
  lookup, the prompt file, Codex's isolated environment, Claude's trust keys, the terminal launcher,
  the refusal to continue a Claude Code session), and the pid readers of point 3 (jump, presence,
  focus). The pid readers check the session's machine since
  [this slice](#what-this-slice-built).

### What WSL-2's groundwork built

The bridge, the frames and both ends of the stream, written before the phase 0 spike ran. So it
is proven by tests over in-memory streams on Windows and by type-checking the Linux code
(`cargo check` and `clippy` for `x86_64-unknown-linux-gnu`); **nothing here has run in a distro,
and no `wsl.exe` was started**. Where the spike's questions are open, the code takes the answer
that holds either way and says so. Section 2 is corrected to match; where it still differs, this
is what stands.

- **The frames** (`crates/protocol/src/bridge.rs`, no tokio). One JSON object per line, in ASCII
  alone: a character above 127 is written as a `\u` escape and bytes travel in base64, so the
  stream needs nothing of the pipe but lines of text (Q2). A line is at most `MAX_LINE`, a whole
  hook message in base64 plus the frame around it; a longer one is dropped whole up to its
  newline, and a line that is no frame is dropped too, never an error.

  | Frame | Way | Holds |
  |---|---|---|
  | `hello` | bridge → app, first | `magic` (`vults-bridge`), `bridge` and `min` (its protocol and the oldest it speaks), `hook` (the hook protocol beside it), `build`, `uid`, `user`, `home`, `distro` (what the distro calls itself: shown, never trusted), `kernel`, `arch`, `sockets` (the paths it listens on), `busy` (paths another server answers on) |
  | `welcome` | app → bridge | `magic`, `speak` (the protocol from here on), `app` (its build). Not a second `hello`: a stream that echoes must not look like a bridge |
  | `ping {n}`, `pong {n}` | app → bridge, and back | The heartbeat: every 5 s. Any frame counts as a sign of life; 15 s of silence and either side takes the other for gone |
  | `hook.open {conn}` | bridge → app | A hook connected. The bridge numbers connections and never reuses a number |
  | `hook.line {conn, data}` | bridge → app | The hook's line, untouched, in base64 |
  | `hook.reply {conn, data}` | app → bridge | A line for that hook, in base64 |
  | `hook.close {conn}` | either way | That connection is over |
  | `req {id, op, v, args}` | app → bridge | A request of kind `op` in its version `v`. Reserved here; the first kinds came with protocol 2 ([WSL-4](#what-wsl-4-built)) |
  | `res {id, ok \| err}` | bridge → app | Its answer; `err` is a code. A bridge of protocol 1 always answers `unsupported` |

- **Versions** (`negotiate`, `accepts`). The frames above are the base and never change shape.
  A later protocol adds frame types, which an older side drops unread, and request kinds, each
  with its own number; a bridge answers `unsupported` to a kind or a number it does not have. So
  WSL-6 and WSL-8 add `git`, `files` and `exec` without breaking a bridge left in a distro. On
  the hello the app compares the bridge's number to its own:

  | The bridge's number | The app | The bridge |
  |---|---|---|
  | The same | Welcomes it; everything runs | Goes on |
  | Another, and both still speak the lower of the two | Welcomes it in the lower one; only the hook relay runs, no request. It replaces the bridge and the hook, then starts it again | Goes on in that protocol |
  | Another, and no protocol in common (the lower is under one side's `min`) | Sends nothing and closes the stream. It replaces them and starts again | Reads the end of its input and exits |
  | The same, with a hook of another protocol | As the second row: each old hook is answered `unsupported` by the handler, as a local one is | Goes on |

  A welcome in a protocol the bridge does not speak makes it exit without a word. No welcome
  within 10 s does too.
- **The bridge** (`crates/wsl`, the binary `vults-wsl`). `run` is the whole relay, generic over two
  streams and a `Listener`, so the tests give it pipes and a channel. It says hello, waits for the
  welcome (no hook is accepted before it), then: a hook's connection gets a number and a
  `hook.open`; its one line goes up as `hook.line`; each `hook.reply` is written to that hook and
  flushed at once, so the acknowledgement never waits for the decision; either side ends it with
  `hook.close`. It enforces the hook server's limits itself: 32 connections (one more is dropped),
  5 s for the line, `MAX_MESSAGE`, and a life of 115 s per connection, past the hook's own
  patience. It decides nothing and reads no hook line. It stops when its input closes (exit 0),
  when the app stops pinging with the pipe still open, without a welcome, or when its output
  fails (Q14: both the closed input and the watchdog, whichever `wsl.exe` delivers).
- **The socket** (`crates/wsl/src/unix.rs`, Linux only). The hook reads `XDG_RUNTIME_DIR` and the
  temporary folder from its own environment, which the bridge cannot see. So the bridge listens on
  every path a hook may compute (Q1): `$XDG_RUNTIME_DIR` as the bridge has it, `/run/user/<uid>`,
  `/mnt/wslg/runtime-dir`, and the fallback `vults-<uid>/` under its `TMPDIR` and under `/tmp`.
  Each under the rules of the app's own socket on Linux: a private folder of this user (a runtime
  folder is never created, only the fallback's), mode `0600`, a file nobody answers on removed as
  a leftover, a path somebody answers on left alone and reported in `busy`, a peer of another
  user dropped (`SO_PEERCRED`), and at the end only its own socket files removed. Two names of
  one folder are one socket. The hook is unchanged.
- **The app's end** (`crates/ipc/src/bridge.rs`). `connect` skips whatever the process prints
  before the hello (a banner, `wsl.exe`'s own UTF-16 messages), up to 64 KiB and the given wait,
  and keeps the start of it to say why a start failed; then it negotiates and welcomes. `serve`
  takes the machine from its caller, never from the stream, and gives each `hook.open` an
  in-memory connection into the handler the socket and the pipe use: ack-then-decide, its
  timeouts and `Reply::Unsupported` are the same code, and a relayed event arrives as an
  `Incoming` of `wsl:<distro>`. When the stream ends, goes silent or the app quits, every waiting
  hook is let go at once, so its card ends as it does when a local hook leaves.
- **The supervisor's states** (`app/src/machines.rs`, pure: an input and the time in, actions out).

  | State (A6's name) | Entered when | What the app does |
  |---|---|---|
  | `NotInstalled` | Turned on, and the two binaries are not in the distro | Nothing starts; WSL-3's first copy, after its click, reports `Installed` |
  | `Starting` | Turned on with the binaries there; a backoff ran out; Retry; a copy finished | Starts `wsl.exe` and waits for the hello: 30 s until this distro has answered once, 10 s after |
  | `Connected` (*Ready*), with the bridge's protocol, the hook's and the build | A hello in the app's protocol, with a matching hook and at least one socket | Relays. Nothing else |
  | `VersionMismatch` (*Needs update*), relaying or not | A hello in another protocol, or with another hook | Copies its own pair over the distro's once, with no click (Q6), then ends the old bridge and starts the new one. Meanwhile the hooks are relayed if a protocol is shared. A second mismatch after the copy: it keeps relaying, or stops as failed when nothing is shared, and never copies in a loop |
  | `BackingOff` (*Reconnecting*) | A start failed, no hello came, no socket was bound, or a working stream ended | Ends the child if one runs; if hooks were heard, retires the machine's sessions and their cards; waits 0.5 s, doubled per failure in a row, 10 s at most; then starts again. A connection that lasted 30 s clears the count |
  | `Stopped`: off, or failed at a step (*Failed*) | The user turned it off or the app is closing; or the fifth failure in a row | Off: ends the child and retires its sessions. Failed: nothing, until Retry |

  The hello can't tell an update of the app that keeps the protocols and the version number (a
  fix in the bridge alone): at each start the app also compares the sums the probe reads in the
  distro with its own pair's, and copies its pair over a different one before the bridge starts.

  With five failures the waits are 0.5, 1, 2 and 4 s: the 10 s ceiling of section 2 is never
  reached before the machine fails.
- **The process** (`app/src/machines/bridge.rs`): the `wsl.exe` arguments, tested, and `run`, which
  starts it by its full path under `System32`, logs its stderr, and reports hello, end and
  failures to the supervisor. Nothing called it then; [this slice](#what-this-slice-built) does.
- **CI.** The `rust` job tests the bridge on Linux, its socket and a test that starts the built
  binary and sends a request through a real socket (`crates/wsl/tests/process.rs`). A new
  `linux-bridge` job builds `vults-hook` and `vults-wsl` static for `x86_64` and `aarch64` musl
  (the second on an ARM runner), checks them (`scripts/check-linux-bridge.sh`: static, the bridge
  says hello and leaves no socket, the hook is silent with no app; and the hook's cold start), and
  keeps them as an artifact.

**Waits for the spike (WSL-0) and the test distro:** the first real run of all of it; whether a
hook's round trip through `wsl.exe` fits the 800 ms acknowledgement (Q2); which of the socket
paths get bound in a distro with and without systemd, read from the hello's `sockets` (Q1);
whether the closed input arrives when the app is killed, or the watchdog is what stops the bridge
(Q14); whether `/mnt/wslg/runtime-dir` is ever the hook's folder (if not, it leaves the list).

**Left for WSL-3:** the Lab `wsl` and Settings → Machines, which drive the supervisor and call
`run`; finding WSL and its distros; the first copy and the updates of the two binaries, with the
home folder the absolute path needs; the core intent behind "retire this machine's sessions"
(with WSL-5); every sentence of the states in four languages. **The installer** (built
2026-12-02): release.yml's own `linux-bridge` job, which the Windows build needs; both arches' pairs
as Tauri resources under `linux/<arch>/` with their `SHA256SUMS`, staged by
`scripts/stage-linux-bridge.mjs` and checked in the payload by `scripts/bundle-windows.mjs`. A
developer's `npm run tauri dev` gets them through `VULTS_LINUX_BINARIES` (Q4). **Not built:** the two write queues with hook frames first
(only hook frames exist; built with the first requests, in [WSL-4](#what-wsl-4-built)), and the
bridge ending its children (it has none yet).

### What this slice built

The rest of WSL-2 but the installer, WSL-3, and the core of WSL-5, on 2026-11-30. Proven by
tests, two of them on the real test distro (Arch, WSL2, systemd); **not yet walked in the running
app**, and no agent's configuration in a distro names the hook yet (WSL-4), so no real session
has perched. Where it differs from sections 2 and 3, this is what stands.

- **Finding WSL** (`crates/platform/src/wsl.rs`). `installed` reads the registered services
  (`WSLService`, `LxssManager`). `distros` runs `wsl.exe --list --verbose` (8 s), decodes UTF-16
  by its mark or its zero bytes, and reads it strictly: a header of three columns, then name,
  state and a version of 1 or 2 per line, split where two or more spaces stand, so a name with a
  space stays whole; anything else is refused whole. **The state's word is in the system's
  language** (this page did not say so): only the English words are read, and
  `wsl.exe --list --running --quiet`, a list of names in no language, settles which run.
- **A9.** The Lab `wsl` (`crates/core/src/labs.rs`), off. With it off nothing is wanted, so no
  `wsl.exe` is started, not even to list.
- **K4.** `settings.json` at version 54: `machines`, the distros turned on, by name. An older
  file loads unchanged with none.
- **A7, the copy** (`app/src/machines/install.rs`). The pair lives in `~/.vults/bin/` (not
  `~/.local/share/vults/bin/`, as section 2 first said), mode 755. Each step is one
  `wsl.exe --distribution <d> --cd ~ --exec /bin/sh -c <script>` with the file on standard
  input. Measured: `--exec` hands an argument with spaces to the distro as one argument, so a
  script goes as an argument as long as it holds no quote and no backslash, which the code
  refuses; every path is named from the home folder `--cd ~` starts in. (Not the script on
  standard input of `sh -s`, as the pitfalls proposed: the file needs that input, and a shell
  that reads its script in blocks would eat the file's start.) The steps: a probe (home,
  `uname -m`, the sums of the two files); each file written to `<name>.new` under `umask 077`
  and its `sha256sum` compared in the distro with the one the app computed before sending; then
  `chmod 755`, the hook and then the bridge renamed into place, and the sums compared again. A
  failure before the rename leaves what was there.
- **Where the app finds its pair.** `<resources>/linux/<arch>/` in a build (the Windows
  installer puts both processors' pairs there, each with its `SHA256SUMS`). In development the variable `VULTS_LINUX_BINARIES` names a
  folder: the one holding the two files, or the one holding CI's artifact folders
  (`linux-bridge-<target>/`). A file must be a 64-bit ELF of the distro's processor, and match a
  `SHA256SUMS` beside it when there is one. The sums compiled into the app are still the
  installer's part.
- **A6, the supervisor running** (`app/src/machines/host.rs`, `page.rs`). One task owns a
  supervisor per machine turned on, executes its actions and keeps the backoffs' times. A start
  first probes the distro (which boots it), reports `Missing` when the pair is not there, else
  runs `bridge::run`; the bridge's `Incoming` enter the runtime's own queue, as the pipe's do.
  New in the state machine: `Input::Missing` (a start found the pair gone: *not installed*, and
  nothing is copied without a click), and the build: **a hello of another build than the app's
  own version is a mismatch too**, copied over once with no click, also when the protocols
  match. After that one copy a matching protocol is accepted whatever its build, so a
  development folder of another version never loops. `wsl.exe` is started with no window at
  below-normal priority, not idle: every hook line crosses that process. `ForgetSessions` is
  `core::Input::MachineGone`: each session of the machine ends as its `SessionEnded` would, its
  cards released. Turning a machine off, the Lab off, and the app's exit all close the bridge's
  input and wait up to 2 s for `wsl.exe` to leave before ending it.
- **K1, Settings → Machines** (`ui/src/surfaces/settings/machines.ts`), shown only with the Lab
  on. This computer, then each distro: its state as a sentence, *Turn on* with what is copied
  and where said beside it, *Turn off*, *Retry* on a failure, WSL1 refused with the command that
  converts it, a distro that no longer exists listed while something is saved for it, and
  *Forget this machine*. The first copy is the click that turns a distro on; a start that later
  finds the pair gone waits for a new click. A pair of another version that is still there after
  its copy reads as failed at *version*, though its sessions may arrive.
- **K10, in part.** *Forget this machine* removes its *Always* rules and project choices from
  `settings.json` and from the running core. No policy could belong to a distro then (B5's
  consent subject was open), so there was none to remove, though the page's sentence named
  policies; both are [settled since](#what-wsl-11-built).
- **A5, whole.** `SessionKey { agent, session_id, machine }`; absent on the wire is this
  computer, and this computer's is written as before. `AgentUpdate` lost its own machine field:
  the key's is the one. `SessionRef`, `ApprovalView` and `EndedView` carry it, and
  `SessionView` and `ApprovalView` a `machine_name` for people. Every command of the UI that
  names a session sends its machine (`ui/src/session-key.ts` is the one place a key is made: a
  local key is still `agent:id`). Metrics and status-line events are matched by the listener's
  machine.
- **B2.** A card's binding names its machine when it is not this computer; this computer's
  bytes are unchanged, so no phone needs a new version. The phone's card does not show the
  machine yet (J1).
- **B9, B16, B17, and what reads a folder.** A distro's session is never a candidate of the
  presence watcher, the Windows terminal routes or the focus match, and `metrics::readable` is
  false for it. Its jump, *Open folder*, *Open file*, repository, folder looks and workspace
  diff do nothing until the bridge carries them (WSL-6, WSL-7, WSL-11); the UI disables them.
  (All but the jump are [built since](#what-wsl-6-and-wsl-7-built).)
  A distro's session whose agent died without a `SessionEnd` is retired by `proc.alive`
  ([built since](#process-liveness-in-a-distro)); before it, only its bridge going away did.
- **F5, F7, held back.** A distro's Claude Code status line feeds its session's card, but not
  the header's plan windows nor the day's spend: its account may be another one (WSL-10).
  ([Since](#what-wsl-10-built): its windows are kept under its machine for the Plans tab, and
  its cost joins the day's spend; the header's meters stay this computer's.)
- **B1.** The island's card, the permission card and the Nest's flock rows name the distro,
  with "Runs in the WSL distro {name}." in four languages. A bird itself carries it in its
  label only.

Measured on the test distro by the ignored test of `app/src/machines/bridge.rs`: the pair
(721 664 and 680 672 bytes) copied and checked in about 0.5 s, both files at mode 755; hello
120 ms after the start; a real `vults-hook --agent claude PermissionRequest` heard as
`wsl:archlinux` and answered with Claude Code's allow; a `SessionStart` heard with the hook
printing nothing; `run` over 7 ms after its stop, no `vults-wsl` process and no socket left; a
hook with no bridge silent.

**Left:** the hook entries in the distro's agent configurations (WSL-4, [built
since](#what-wsl-4-built): they are written by the owner's click), without which no real
session arrives; the pair in the Windows installer with its sums (`app/tauri.bundle.windows.json`
is untouched); the walk in the running app; a distro's policies; an audit line for the copy; the
machine on Settings' rule and project rows (K2) and on the Audit page (B8); the gate's budgets
per machine (Q11).

### What WSL-4 built

The hooks of a distro's agents, from Settings → Machines, on 2026-12-01: rows C0 to C11 and the
detection half of C12, with C13 on the Machines page. Proven by tests, three groups of them on the
real test distro (Arch, WSL2, systemd, the login shell fish); **not yet walked in the running
app, and no real agent configuration was read or written**: every test on the distro ran with a
throwaway home. The first real install is the owner's click. Where it differs from sections 2
and 3, this is what stands.

- **One installer** (`crates/agents/src/install.rs`). Status, preview and apply left
  `app/src/installer.rs` with no change of behaviour and take a `Place`: the agents' folders
  (`Dirs`), the config folder, and the hook the entries run. The app gives this computer's and
  keeps the Tauri commands, the click's check and the audit line. None of the seven
  `cfg!(windows)` sites of point 1 was touched: the bridge is a Linux build, so they already
  answer for Linux there.
- **Q4, settled for the installer.** `agents` has a default feature `sqlite` (`metrics`,
  `usage_db`, the `rusqlite` dependency); the bridge depends on `agents` with
  `default-features = false` and stays pure Rust: `agents`, `core` and `agent-config` build for
  `x86_64-unknown-linux-musl` from Windows with `rust-lld` and no C toolchain (checked by
  building, and `cargo tree` for that target lists no `-sys` crate and no `cc`). Every other
  dependent keeps the default. The bridge grew from 721 664 to 1 685 648 bytes (`core` brings
  `url` and its tables). Where F4's and B10's database reads run is open again: linking SQLite
  into the bridge would undo this. *Protocol 8 did, measured first: see WSL-10, F4.*
- **Protocol 2** (`crates/protocol/src/bridge.rs`, `bridge/ops.rs`). The bridge protocol is 2, the
  oldest spoken still 1. Protocol 1 had no request kind, so the number is how the app tells a
  bridge to replace: with a bridge of protocol 1 the two agree on the hook relay alone, the app
  copies its own pair over once (as before), and asks nothing meanwhile. The kinds, each with its
  own version:

  | Kind | `v` | Takes | Gives |
  |---|---|---|---|
  | `config.status` | 1 | `{agent}` | The install status (`vults_agents::install::Status`, the JSON Settings already reads) |
  | `config.preview` | 1 | `{agent, install}` | `{diff, fingerprint}` |
  | `config.apply` | 1 | `{agent, install, fingerprint}` | `{path, backup}`: the file written and its dated backup, as paths in the distro |
  | `which` | 1 | `{names, fresh}` | `{paths, login}`: each name found and its file; whether the login shell answered |

  A kind or a version a bridge lacks is `err: "unsupported"`, and the page then says the
  distro's copy must be updated. Other codes: `args`, `busy` (eight requests are answered at
  once), `too_large` (the answer fits no frame), `failed`. **What a kind itself refuses is not an
  `err`**: `ok` holds `{"done": …}` or `{"refused": "<sentence>"}`, the installer's own sentence
  (a file changed since its preview, a config that cannot be read), shown after the app's
  sentence exactly as the same refusal is shown for this computer. Section 2 said an `err`
  never carries a sentence: that still holds, and this is why the refusal is not one. `env.login`
  and `version` of section 2 are not built: the login shell's answer is used inside the bridge
  and never sent, and no CLI is run.
- **The bridge answers** (`crates/wsl/src/service.rs`). A request runs on a blocking thread, off
  the relay's task. `config.*` call the installer with the distro's place: the home is `HOME`
  (the account's folder when unset), the agents' folders follow the login shell's variables
  (`CLAUDE_CONFIG_DIR`…), and **the hook is the file beside the bridge itself**
  (`/proc/self/exe`'s folder, so `~/.vults/bin/vults-hook`, absolute), which is true however the
  home is named. One `config.apply` runs at a time. It reads the files again and refuses when
  they are not the ones the fingerprint was computed from; the backup, the atomic rename and the
  `0600` mode are `agent-config`'s own, native there.
- **The login shell** (`crates/wsl/src/login.rs`). `which` looks through the login shell's
  `PATH`, then the usual per-user folders (`~/.local/bin`, mise's shims, `~/.bun/bin`,
  `~/.cargo/bin`, `~/.npm-global/bin`). The shell is asked as the app asks it on Linux
  (`-l -i -c`), printing its environment between **two** markers; only `PATH`, the agents'
  folder variables and three XDG and mise names are kept, in memory, for ten minutes (*Check
  again* asks afresh). Five seconds at most; then the usual folders alone, and the page says the
  shell did not answer. Three things measured on the test distro changed the code:
  - an interactive bash started in a new process group only **stopped itself** (it found a
    terminal it was not in the foreground of): the shell now gets a session of its own
    (`setsid`);
  - the user's fish configuration starts an `ssh-agent`, which kept the shell's output open:
    reading to the end of the stream never returned. The answer is read up to its end marker,
    and the shell is waited for off the request's thread;
  - **WSL appends the Windows `PATH` to the distro's**: 48 of 73 folders were on mounted drives,
    one `which` of eleven names took over ten seconds, and npm's launcher of a Windows CLI
    (a file named as the command, with no extension) would have been taken for the distro's.
    Folders under a mount of the host's file systems (`9p`, `drvfs`, `virtiofs` in
    `/proc/mounts`, wherever the automount root is) are not looked in.

  With the noisy fixture (a banner before, a line at exit) nothing but the environment was read;
  fish answered in 27 ms with the fixture, 417 ms with the owner's own configuration.
- **Two write queues** (`vults_ipc::bridge::write_frames`), on both ends: the hook relay and the
  heartbeat on the first, requests and answers on the second, the first always written first. A
  hook frame waits for the frame in hand at most. Credit per stream is still not built: no frame
  is larger than a line yet.
- **The app asks** (`vults_ipc::bridge::Requests`). `Bridge::requests` gives a handle that
  outlives the stream; `call(op, args, wait)` numbers the request, sends it and awaits its `res`.
  It fails alone: `Gone` (the stream ended, also for a request in flight), `Outdated` (another
  protocol, to which nothing is sent, or `unsupported`), `TimedOut` (a late answer is dropped),
  `Busy`, `Failed(code)`. The app never has more than eight in flight. 10 s for a status, a
  preview or a `which`, 30 s for an apply.
- **C0, the commands** (`app/src/installer.rs`, `app/src/machines/agents.rs`).
  `install_status`, `install_preview` and `install_apply` take `machine`: absent or `local` runs
  here, `wsl:<distro>` goes to that machine's bridge. A distro is asked only with the Lab on and
  its supervisor `Connected`; `VersionMismatch` is *outdated* even while its hooks are relayed.
  Apply is refused outside the Settings window before anything is asked, and writes an audit
  line with the machine (`Audit::on`) and the distro's path. **When the distro's answer to an
  apply is lost** (a timeout, the stream ending) the file may have been written: the audit line
  is written anyway and says the write is not confirmed, and the page says so and reads the
  state again. `machine_agents` is `which` for the registry's commands.
- **C12 and C13, the page** (`ui/src/surfaces/settings/main.ts`, `machines.ts`). Under a
  connected distro's card: *Agents in {name}*, drawn by the functions of Settings → Agents
  (`agentCards`, `agentCard`, the review), now given an `AgentScope` (the machine, its panels,
  what was found). So the groups, the states, **Install hooks…**, **Update hooks…**, **Remove
  hooks…**, the diff, *Write the file* and the backup's path are the same code. What differs: the
  words say *this distro*, there is no engine row (the chat runs on this computer until WSL-8),
  and Antigravity's approvals switch reaches a distro's agy since protocol 11 (B22: `agy.card`
  reads its hooks file and rules there; no answer is no card). An agent with no
  CLI in the distro is under *Not found in this distro* (Q12) and can still be installed, as on
  this computer.

Measured by the ignored test `machines::agents::tests::a_real_distro…`, with `HOME` and
`XDG_CONFIG_HOME` under `/tmp/vults-wsl4-<pid>`: `which` found the fixture's `claude` through
fish and its banner; a fresh fixture read as not installed, its status line *theirs*; the
preview named `'/home/<user>/.vults/bin/vults-hook' --agent claude PermissionRequest`; an apply
whose file was changed behind it answered *changed since the preview. Nothing was written*, and
no backup appeared; the next apply wrote the file at mode 600 with
`settings.json.bak-<date>` beside it holding the old bytes, the other tool's hook in place and
the user's status line saved beside the hook; remove gave back the same JSON and took the saved
status line away. Then, with the distro's own home and only `which`: `claude` and `agy`, both
under mise's installs, in 2.5 s. The Linux unit tests of the installer, of `agent-config`, of the
protocol and of the bridge (129 tests) ran inside the distro as static test programs.

**Left for WSL-4 to close:** the walk in the running app and the first real install, both the
owner's; a CLI's version and the doctor's rows per machine (`version` is not built, and the
doctor still describes this computer only); the Agents page itself does not group by machine
(K2): a distro's agents are on Machines. **Known and open:** the interactive login shell runs
what the user's startup files run for every terminal (on the test distro, one more `ssh-agent`
per ask: the reason the answer is kept ten minutes), and the app's own copy of this probe
(`app/src/paths.rs`, Linux) still reads to the end of the stream; `config.apply` has no
confirmation after a lost answer beyond the state read again; a distro's Codex trust is read
there and was not tried against a real Codex.

### Process liveness in a distro

B9's other half, on 2026-12-01, after the owner saw a second bird stay for one Claude Code in the
distro. Bridge protocol 3 added `proc.alive` (`v` 1): it takes `{pids}` (at most 256) and gives
`{births}`, each pid the bridge could tell about with its start time while it runs and null once
gone; a pid of another user's process or an unreadable entry is left out and proves nothing. The
bridge reads its own `/proc` (`crates/wsl/src/service.rs`, `birth`). On the minute's tick the app
asks each connected distro for its sessions' pids (`app/src/machines/agents.rs`, `births`) and
judges them with the rule this computer uses (`session_presence::Watcher::judge`): a session
leaves only after its process was seen running and then not, or its pid went to another process.
A bridge that is older, not connected or silent for 5 s is left out: nothing is concluded.

Measured on the test distro: a stand-in agent (a Node process that reported a session through
the real hook) ended after 100 s, and its bird left at the next look. A shell is not such an
agent: the hook reports the agent past any shell, and a session with no pid is never watched.

The second bird itself had another cause, fixed in core for every machine: one Claude Code
process that starts a session under another id (a clear, a resume) sends no `SessionEnd` for the
one before. A session start from the same process on the same machine now ends the older one,
unless a card still waits on it.

### What WSL-6 and WSL-7 built

Git, files and paths of a folder that lives inside a distro, on 2026-12-01: rows B12, B13, B18,
D1, D2, D4, D5, D7 to D12 and D16, with the parts of D3, D6 and B20 said below. Proven by tests,
one group of them on the real test distro with throwaway repositories; **not yet walked in the
running app**, a push was only made to a repository beside the fixture (no real credential was
used), and no editor was started. Where it differs from sections 2 and 3, this is what stands.

- **One implementation** (`crates/workspace`, `vults-workspace`, Core). `app/src/folder.rs`,
  `app/src/chat_paths.rs` and the `.git` reader of `app/src/roosts.rs` left the app with no change
  of behaviour: `git` (looks, the working-tree and branch diffs, the count of changes, commit,
  push, worktrees, the project root, a repository's actions file), `repo` (a folder's repository
  from its `.git`, no git process), `paths` (the search behind `@`) and `wire` (whole answers:
  what one call gives, built once here for both sides). Every test moved with its code and runs
  on Windows and, as a static test program, inside the distro. The crate is pure Rust: the
  bridge still cross-builds from Windows with `rust-lld` (1 861 296 bytes, from 1 685 648).
- **Protocol 4** (`crates/protocol/src/bridge.rs`, `bridge/ops.rs`; 3 is `proc.alive`, built the
  same day and joined first). Seventeen new kinds, each at
  version 1. The number went from 2 to 3 though each kind has its own version: the number is
  how the app tells a bridge left in a distro to replace (a bridge of another number is copied
  over once and asked nothing meanwhile), and between two builds of one app version nothing
  else would. Section 2's sketch named these `ws.*`, `fs.*` and `path.to_windows`,
  `path.to_linux`; as built:

  | Kind | Takes | Gives |
  |---|---|---|
  | `repo.of` | `{cwd}` | The repository (root, shared git dir, `origin` as host and path, branch), whether the folder is a linked worktree, commits ahead of its upstream; null outside one, or at the home folder and above |
  | `repo.look` | `{cwd}` | `{look}`: the number of a look the bridge keeps (each file's size and time); null outside a repository or past 100 000 files |
  | `repo.changed` | `{before, after}` | `{files, cut}`: the files that moved between the two looks, as paths of the distro; the looks are then forgotten |
  | `repo.diff` | `{cwd}` | `{diff, mark}`: the working tree against HEAD, and the mark a commit of it must carry; null outside a repository |
  | `repo.branch` | `{cwd}` | `{base, ahead, diff}`; null with no base |
  | `repo.changes` | `{cwd}` | `{count}` |
  | `repo.commit` | `{cwd, message, mark}` | `{done: {id}}`, or `{refused}`: `stale`, `cut`, or git's last lines |
  | `repo.push` | `{cwd, branch}` | `{done: {}}` or `{refused}` |
  | `repo.worktrees` | `{cwd}` | The rows of the branch chip: path, branch, current, changes of the first eight |
  | `repo.worktree.plan` | `{cwd}` | `{done: {path, branch, base}}` or `{refused}` |
  | `repo.worktree.add` | `{cwd, path, branch}` | `{done: {}}` or `{refused}` |
  | `repo.worktree.remove` | `{path}` | `{done: {}}` or `{refused}` |
  | `repo.project` | `{cwd}` | `{root}`: where the folder's project record is kept (a linked worktree's is its main checkout's) |
  | `repo.actions` | `{cwd}` | `{done: text or null}`: `.vults/actions.json`, read and never run |
  | `files.search` | `{folder, query}` | At most twelve relative paths |
  | `files.stat` | `{path}` | `{kind, real}`: `dir`, `file` or `none` |
  | `path.translate` | `{to: windows or distro, paths}` | `{paths}`, one per path asked, null for one with no form on the other side |

  A folder is an absolute path of the distro; anything else is `err: "args"`. `fs.list` and
  `fs.read` of the sketch are not built: nothing in the UI lists a folder or reads a file but
  through the kinds above.
- **Answers and the frame.** Only a diff can outgrow a frame (16 000 lines of up to 5 000
  characters, each character above 127 six bytes on the wire). The existing budgets stand, and
  past one mebibyte of frame the bridge drops whole files from the diff's end and marks it as
  cut (`wire::fit`). The mark is of the diff as sent, and `repo.commit` trims the fresh read the
  same way before comparing, so a commit still takes exactly what was shown; a cut diff is
  never committed, here as on this computer. `repo.changed` names at most 2 000 files. A look
  never crosses the stream: the bridge keeps it (48 at most, 400 000 files together, twelve
  hours) and a look it no longer has only costs that turn its list of files.
- **The bridge answers** (`crates/wsl/src/workspace.rs`). The shared code, with the distro's own
  `git`, named by its file from the bridge's `PATH` without the folders of the Windows host
  (`/usr/sbin/git` on the test distro), its config and its credentials. Nothing is added to the
  safety of the functions and nothing is taken: reads run no hook, filter or fsmonitor; a
  commit takes only what the diff with that mark showed; a push sends only the branch checked
  out, to `origin`, with no prompt; a worktree is removed only while clean. A write happens
  only for the kind the app sent after the user's click, and each is a line of the bridge's
  own log (the folder, never a file's content).
- **Paths** (`crates/wsl/src/paths.rs`, WSL-7). `wslpath` is asked once per mount root (each
  mount of the host's file systems in `/proc/mounts`, and `/`), and the answer kept while the
  mounts read the same; a path under a root is that root's Windows form with the rest appended.
  A name Windows cannot spell (`:`, `*`, `?`…) goes to `wslpath` whole. A Windows path becomes
  a path under the mount whose Windows form is its drive: with no such mount (`[automount]`
  off, a drive not mounted) it has no distro form, and the answer is null, never a guessed
  `/mnt/c`. `\\wsl.localhost\<distro>\…` and `\\wsl$\<distro>\…` become the distro's own path
  when the distro is this one, by what `wslpath` calls its root.
- **A folder names its machine** (`app/src/machines/workspace.rs`). A session of a distro has
  its machine and a path of the distro. A conversation knows only a folder string: when that is
  how Windows names a file inside a distro, the distro is taken from the path (named as it is
  registered: Windows ignores its case there), the path is translated by the distro itself, and
  what comes back (a worktree's folder, the repository's root) is spelled the Windows way
  again. So a conversation in a distro folder needs no machine of its own yet, and its
  worktrees, Recent and *Chat here* keep one spelling. With the Lab `wsl` off no folder is a
  distro's, and everything reads as before. **This is where the page was wrong:** D5 said a
  network path of an enabled distro becomes that machine and its Linux path. The conversation
  keeps the network path until WSL-8 gives it a machine; only the work is done in the distro.
- **Every command that takes a folder routes by it**: `chat_workspace`, `chat_worktrees`,
  `chat_paths`, `chat_folder_diff`, `chat_branch_diff`, `chat_commit`, `chat_push`,
  `chat_worktree_plan`, `chat_worktree_add`, `chat_worktree_remove`, `chat_project_actions_file`,
  `chat_check_folder`, `chat_pick_folder`, `open_in`, the project key of the instructions and
  actions, the shared-checkout check of a send, and Recent's grouping of worktrees. None of
  them runs this computer's `git` against a distro's files with the Lab on, which a conversation
  in a network folder did until now (and still does with the Lab off). A distro that cannot be asked fails with one sentence
  (`workspace::sentence`: off, not connected, older, gone, slow, busy, unreadable), which the
  UI has in its catalogs in four languages (`ui/src/machine-errors.ts`; a test in the app
  checks each sentence is there).
- **The audit lines** of commit and push name the machine (`Audit::on`) and the folder as the
  distro names it. When the distro's answer to a commit or a push is lost (a timeout, the
  stream ending), the write may have happened: the line says *not confirmed*, as an agent's
  config write does.
- **B12, B13, a distro session's card.** The runtime reads its repository through `repo.of`
  (at its start, on a new folder, at most each minute), takes a look at a turn's start and end
  through `repo.look` and compares them through `repo.changed`, and reads the repository's
  changes for the Nest through `repo.diff`. The Nest's detail and the island's menu no longer
  turn these off for a distro.
- **B18, D12, opening** (`app/src/open.rs`). `Effect::OpenFolderOn` and `OpenFileOn` carry the
  machine (this computer's effects are unchanged). The distro says what the path is, then:

  | Editor | A folder or a file inside a distro |
  |---|---|
  | VS Code, VS Code Insiders, Cursor, Windsurf | Its own WSL window: `--remote wsl+<distro>` and the path as the distro names it (`-g path:line` for a file). It needs the editor's WSL extension, which the editor offers to install |
  | VSCodium, Zed, Sublime Text, the JetBrains IDEs | The network path (`\\wsl.localhost\<distro>\…`), as any folder |
  | The file manager | The network path: the folder opened, a file shown in its folder |

  A session's quick actions use VS Code when `code` is installed, else the file manager, as on
  this computer. **Not exercised:** no editor was started on the test computer; the arguments
  are tested, the editors' behaviour with them is taken from their documentation.
- **Q9, the project key.** A distro session whose folder is on a mounted Windows drive is the
  Windows project: the runtime asks the distro for the folder's Windows form and, when that is a
  drive path, tells the core (`Input::Project`), which keys the session's mute, pin, hide and
  bird by `local` and the Windows folder. A conversation's instructions and actions key the same
  way (`workspace::project_key`), and a repository with no remote on a mounted drive gets the
  roost key its Windows side has. Rules and policies are not touched: they keep the machine a
  command runs on. A folder of the distro's own is keyed by its network path for a
  conversation, and by machine and Linux path for a session: **two keys for one folder** until
  WSL-8 gives a conversation its machine.
- **D3, in part.** A distro repository's roost key: its remote's when it has one (one GitHub
  repository cloned on both sides is one roost), else `local:<machine>:<git dir>`. The Nest's
  Roosts page still groups only this computer's sessions (it reads each folder's `.git` here),
  so a distro session has its repository on its card and is in no roost row yet.
- **D6, in part.** A recent folder inside a distro stays listed without being looked at (looking
  would start a stopped distro); it is not marked as unreachable, and says so when chosen.

Measured by the ignored test `machines::workspace_real::a_real_distro…`, with a debug bridge
copied to `/tmp/vults-wsl6-<pid>/bin`, a home and a socket folder of its own there, and
repositories under the same folder (a release bridge, timed once the same way, gave the same
numbers within a few milliseconds): hello in 110 to 140 ms; `repo.of` 12 ms; a look 22 ms and
the comparison of two under 1 ms; the working-tree diff 65 ms, the branch diff 65 ms, the
count 54 ms; a commit with an old mark refused as `stale` in 66 ms with nothing committed, then
the commit of the diff read again in 128 ms (`git log` in the distro: the new id, the tree
clean); a push of another branch refused, the branch checked out pushed to a bare repository
beside it in 62 to 103 ms; a worktree planned (54 ms), added (42 ms), listed (96 ms), kept
while it held a new file, removed clean (85 to 105 ms); the search 1 ms, a stat under 1 ms; a
first translation 6 to 24 ms, the next ones 1 ms. The Linux unit tests of the workspace, the
bridge and the protocol (110 tests) ran inside the distro as static test programs, and so did
the core's (all but the five that read this repository's own files). The workspace's 23 ran
once more with their repositories on a mounted Windows drive: 22 passed, in 8.6 s against
0.7 s in the distro's own file system; the one that did not is its own fixture (a FIFO cannot
be made there).

**A repository on a mounted Windows drive**, checked out there by Git for Windows with
`core.autocrlf` (200 files of two lines, CRLF on disk): the distro translated its folder both
ways (`C:\…\Temp\…` to `/mnt/c/…/Temp/…` and back); the count of changes was 0 (line ends git
converts on checkout are not a change) and 1 after an edit. Two things to know:

- **Speed.** Across the mount each file costs about 5 ms: the count took 1.1 s, a look 0.95 s
  and the working-tree diff 5.9 s for those 200 files, against 20 to 65 ms for a repository in
  the distro's own file system. A large repository on `/mnt/c` will pass the app's 45 s for a
  read, which then fails alone with its sentence; its turn gets no list of files. Reading it
  from Windows instead (it is a Windows folder) would be faster and is not built.
- **Line ends.** The working-tree diff compares each file with its blob as text, so with CRLF
  on disk and LF in the blob it showed all 200 files as changed, while the count said 0. This
  is the shared code and reads the same on Windows for a checkout with `core.autocrlf`; it was
  moved as it is. It should compare as the count does before this is called done.

**Known and open:** the walk in the running app; a push with a real credential (a credential
helper and a key with no passphrase are git's own and should work; an `ssh-agent` started by a
terminal is not in the bridge's environment, so a key behind one fails with git's own words); a
`git` that is only on the login shell's `PATH` is not found (the login shell is not asked for
it: it starts what the user's startup files start); D13 (sharing a roost's instructions file)
and the Roosts page for a distro; the picker does not start at the distro's home; the two keys
for one distro folder said above; the Windows form of a path is asked per call (a few
milliseconds), not kept in the app. **What waits for WSL-8** and says so: a project action in a
distro's folder is refused with its sentence (a terminal of this computer would run it on
Windows); a conversation in a distro folder still starts its CLI on this computer against the
network path, as before; *Open terminal* for a distro's session stays off (WSL-11).

**A trap for the next real-distro test:** `VULTS_WSL_TEST_RUNTIME_DIR` moves the bridge's
sockets only in a debug build. A release bridge started with it goes for the real paths; the
first run of the test above did that, found each one answered on by the owner's own bridge, and
bound none. The test now refuses a bridge that is not a debug build, by looking for the
variable's name in the file, before it starts anything.

### What WSL-8 and WSL-9 built

The chat in a distro's folder, on 2026-12-01: rows E1, E2, E5, E6, E9, E10 and E12, with the
parts of E3, E4, E11 and E13 said below; E7 and E8 hold by construction (words sent mid-turn and
Stop are lines on the CLI's standard input, and the process is the bridge's to keep) and were
not exercised on the distro. Proven by tests, one group of them on the real test distro
through the real bridge, four real turns of Claude Code among them; **not yet walked in the
running app**, and no terminal window was opened. Where it differs from sections 2 and 3, this is
what stands.

- **Protocol 5** (`crates/protocol/src/bridge.rs`). New frame types, which an older peer drops,
  and so a new number: a bridge of protocol 4 is replaced by the app before anything is started.
  Section 2's sketch named these `proc.spawn` and `proc.kill`, with no credit and no relay:

  | Frame | Way | Carries |
  |---|---|---|
  | `proc.start {ch, argv, env, unset, cwd, stdin, stderr}` | app to bridge | A program to start. `argv` is an array, each argument whole: no shell reads it. A bare name is looked for as `which` looks. `env` is added to, `unset` taken from, the bridge's own environment with the login shell's kept variables on top. `cwd` is an absolute path of the distro |
  | `proc.started {ch, pid}` | bridge to app | It runs |
  | `proc.in {ch, data}`, `proc.eof {ch}` | app to bridge | Bytes for its standard input (base64, 32 KiB at most), and its end |
  | `proc.out {ch, fd, data}` | bridge to app | What it wrote, `fd` 1 or 2, in order on each, 32 KiB at most |
  | `proc.ack {ch, n}` | both ways | `n` more bytes were taken: read by the app, or written to the process by the bridge |
  | `proc.stop {ch}` | app to bridge | SIGTERM to its process group, SIGKILL after 3 s |
  | `proc.exit {ch, code or signal or err}` | bridge to app | Last, after all its output. `err` when nothing started: `not_found`, `limit`, `args`, `cwd`, `failed` |
  | `relay.open {ch, token}`, `relay.data {ch, data}`, `relay.close {ch}` | `open` from the bridge, the rest both ways | A process of the distro connected to the bridge's relay socket and named itself |

  The hello gains `relay` (the relay socket's path). Three request kinds, each at version 1:
  `own.put` (a piece of one of the app's own files in the distro, appended at an offset),
  `own.clear` (a conversation's folder of them, removed) and `chat.mcp` (the MCP config of one
  conversation, written by the bridge, which knows its own file and socket). 25 kinds in all.
- **Credit, and what a hook waits behind.** Each direction sends only what the other said it took,
  256 KiB at most per process: with the window used up the bridge stops reading the process's
  pipe, so a process that prints without end waits there and fills nobody's memory. A frame of a
  stream is 44 KiB at most and travels on the queue the requests use, so a hook frame or a
  heartbeat waits behind one such frame at most. Tested with both ends in memory: with sixteen
  windows of output nobody reads, a hook's request was acknowledged in under 500 ms and a ping
  answered in under 500 ms (the tests' bounds, inside the acknowledgement's 800 ms; one frame is
  the real one), and no more than one window had been sent. An app that says it
  took more than was sent opens no more than a window; one that sends more input than it was
  given room for has its process stopped.
- **Processes in the bridge** (`crates/wsl/src/procs.rs`). Sixteen at once; one more is
  `err: "limit"`. Each is a session of its own (`setsid`: a process group, no terminal) and dies
  with the bridge even when the bridge is killed (`PR_SET_PDEATHSIG`). When a process exits, what
  is left of its group is killed, as a CLI's job is on Windows, and what it wrote is still sent
  before its `proc.exit`. When the stream ends (the app quit, was killed, or went silent) every
  process is killed with its group before the bridge exits. Nothing is started but by a
  `proc.start`; the bridge's log says the program's file and the folder, never an argument.
- **The launcher** (`crates/chat/src/launch.rs`). A driver builds the command its CLI takes and
  hands it to a `Launcher`: `Local` spawns it as before (the job on Windows, the parent-death
  signal on Linux); the app's `DistroLauncher` turns it into a `proc.start` by the program's
  bare name, with only the variables the command itself set. Claude Code, Codex's app server,
  Codex's exec fallback, ACP, the text client, the models list and the sign-in read all go
  through it. `Chat` keeps its folder as this computer names it (`\\wsl.localhost\...`: what is
  shown, keyed and read by) and gives its driver the folder as the distro names it; the app says
  which machine before each turn, from where the folder is, so a conversation reopened while its
  distro was off goes on there once it is back. **This page was wrong here twice:** D5 and E11
  give the conversation a machine and a Linux folder of its own; as built it has neither, and
  the two keys for one distro folder said under WSL-6 remain.
- **What followed the build and now follows the machine** (point 1 above), site by site:

  | Site | Now |
  |---|---|
  | `crates/chat/src/process.rs`: the CLI found as `.exe`, `.cmd` or `.bat` on the `PATH` | Changed: `Launcher::command`. `Local` does exactly this; a distro gets the bare name, found there by the login shell's `PATH` |
  | `crates/chat/src/lib.rs`: Claude Code's instructions in a prompt file on Windows | Changed: by `Launcher::os`, and only for a CLI of this computer. A distro gets them on the command line, as Linux does. The type is no longer Windows-only code |
  | `crates/chat/src/summary.rs`: the same prompt file for the text client | Changed the same way (`question_on`); every caller still asks this computer's |
  | `crates/chat/src/codex.rs`: `codex exec` takes its prompt on standard input on Windows | Changed: by `Launcher::os` |
  | `app/src/continuation.rs`: no `/continue` of Claude Code on Windows (no sandbox) | Changed: by the session's machine. A distro's is a Linux Claude Code and is continued in its sandbox |
  | `crates/chat/src/codex_isolation.rs`: the Windows variables of an isolated Codex home | Left then: a clean Codex or a specialist's was refused for a distro launch. [Since protocol 13](#what-protocol-13-built) its home is made in the distro and this computer's sign-in is handed to the distro's Codex in memory |
  | `crates/agents/src/claude.rs`: how a trusted folder is keyed in Claude Code's state file | Left: it reads this computer's `~/.claude.json`. A distro's is never read, so a conversation there loads the user's own settings at most, never a project's |
  | `crates/chat/src/mcp_tools.rs`: the specialists' tools over a socket or a named pipe | Left then: a specialist's CLI ran on this computer only. [Since protocol 13](#what-protocol-13-built) a distro's reaches them through the relay |
  | `crates/chat/src/consult_codex.rs`, `claude_resets.rs`, the usage reads | Left then: they asked this computer's accounts. Since [WSL-10](#what-wsl-10-built) the usage reads and the banked resets take a launcher and are asked per machine; `consult_codex.rs` is still this computer's |
  | `crates/platform/src/terminal.rs` | Left as it is; a distro's terminal is a new entry beside it (`run_in_distro`) |

- **Attachments: copied, not read through the mount** (`app/src/machines/chat.rs`, `attach`).
  What the user attached stays in this computer's inbox; before the turn each file is copied
  into `~/.vults/inbox/c<conversation>/` in the distro (mode 600, in a folder of mode 700) and
  the CLI is given that path. Decided for one behaviour everywhere: it works with `[automount]`
  off or a drive that is not mounted, and what the CLI is allowed to read (`--add-dir`) is a
  folder of that conversation, not this computer's whole inbox seen through a mount. Measured
  against the mount on the test distro: 1 MiB copied in 41 ms and 10 MiB in about 0.4 s, against
  12 ms and 57 ms for the distro to read the same files through `/mnt/c`. So the mount is
  faster, and the copy costs under a second for the 20 MB a turn may carry. A copy that fails
  sends nothing. The folder goes with the conversation (`own.clear` when it is deleted, if its
  distro can be asked then; a distro that is off keeps it).
- **A frame over 64 KiB is slow from the app's side.** The first copy used pieces of 256 KiB
  and took 0.42 s per mebibyte. Measured: any request whose frame was over about 64 KiB took a
  flat 100 ms to be answered, whatever it asked, while ten mebibytes in 44 KiB frames crossed
  in 150 ms each way. Pieces are 32 KiB now. Not separated: which side of `wsl.exe` waits, and
  whether a large answer (a diff) pays it too.
- **Engines, models and sign-in per machine** (`chat_engines`, `chat_models`, `chat_sign_in`
  take the conversation's folder). For a folder in a distro the engine menu lists the CLIs the
  distro's login shell finds (`which`), Claude Code's and Codex's own word on their sign-in
  (`auth status`, run there; no file of theirs is looked for), and each one's models as its own
  CLI lists them there. The notices name the distro. *Sign in* opens a terminal of the distro.
- **Permissions** are unchanged in kind: a distro CLI's request is a line of its standard
  output, read by the same driver and answered through the same `Approver`. What the user chose
  for the chat (their policies, or full access) is asked with the conversation's machine and the
  folder as the distro names it, and each answer's audit line carries the machine. The chat's
  own CLI never shows up on the flock: with a clean environment it reads no hook at all, and
  with the user's own setup the marker `VULTS_ZECA=1` crosses in the start's environment, so the
  distro's hook reports the event as Zeca's (checked with the real hook through the real
  bridge).
- **Zeca's MCP server, relayed** (WSL-9; `crates/wsl/src/relay.rs`, `app/src/machines/relay.rs`).
  The MCP config written in the distro names the bridge itself as `vults-wsl --mcp-relay`, with
  the relay socket and a word in its environment block (never on a command line). That process
  has no logic: it checks the socket is in a private folder, connects, says the word, and
  carries its standard streams. The bridge hands the bytes to the app, and the app answers each
  JSON-RPC line with the code the server itself runs (`mcp::relayed`), for the conversation and
  folder it kept with the word: nothing the relay says is believed about whom it serves, and a
  word the app did not give out for that distro is dropped. The word lives while the app runs,
  so the config is written again before every turn, at the same path. **Only for Claude Code.**
  Codex and the ACP engines are given their MCP servers another way (read from the config file
  on this computer, without its environment): in a distro they get none of Zeca's tools yet.
  The question tools are not offered through the relay (what proves who asks is a process of
  this computer), and the specialists' tools are not relayed ([relayed since protocol
  13](#what-protocol-13-built)).
- **`/continue`** for a conversation in a distro's folder continues a session of that distro:
  the folder is translated, only that machine's sessions are candidates, its process is asked
  of the bridge (`proc.alive`), its CLI starts through the distro launcher, and its cards and
  its end carry the machine.
- **Project actions and sign-in, in a terminal of the distro** (`machines::chat::run_in_terminal`,
  `vults_platform::terminal::run_in_distro`). The line the user was shown is written into a
  small script in the distro (`~/.vults/chat/terminal/`), with the folder and the line as
  quoted values, and a console window runs `wsl.exe --distribution <distro> --cd ~ --exec
  /bin/sh <script>`: the line is never on a command line, which `wsl.exe` and `cmd` both
  rewrite. The script runs the line through the user's login shell, as their own terminal there
  would (so a tool mise or nvm installed is found), then that shell again so the window stays.
  **Not exercised:** no window was opened on the test computer; the script's text and the
  arguments are tested.

Measured by the ignored test `machines::chat_real::a_real_distro...`, with a debug bridge and hook
copied to `/tmp/vults-wsl8-<pid>/bin`, its sockets and the app's own files under the same
folder, and the distro user's own home (so the login shell is the real one and Claude Code
signs in with its own files, which the test never opens). The bridge was built with
optimisation and debug assertions, since only a debug build takes the test's folders: hello in
110 to 145 ms; the first start 2.6 to 3.4 s (it asks the login shell, fish with the owner's own
configuration), every later one 1 to 3 ms; `/bin/cat` fed, read and exited; a shell writing on
both streams and exiting 3; a shell and the `sleep` it started stopped in 1 ms, both gone;
ten mebibytes out of a process in 150 ms and into one in 150 to 170 ms; `which` 2 to 6 ms once
the login shell had answered; a bare `sh` started by the launcher in the folder asked, with
`VULTS_ZECA=1` and nothing of the bridge's test variables; the real hook under `VULTS_ZECA=1`
relayed as the distro's and marked as Zeca's; attachments as said above, each checked by its
SHA-256 and mode; the relay binary started from the config the bridge wrote, `initialize`
answered by the app in 3 ms and `tools/list` in 2 ms; and with the app gone, `wsl.exe` ended in
140 to 155 ms with nothing of the bridge's left. Then Claude Code 2.1.332, through `Chat` and
the launcher, model `haiku`, clean environment, four turns in all: a one-word reply (first word
after 8.4 s, done in 9.2 s); `echo`, which Claude Code runs without asking, so no card crossed
(9.9 s); `mkdir`, asked as a Bash card, allowed, the folder made in the distro (9.4 s); and a
file written after its Write card (8.1 s), read back from the distro. The Linux unit tests of
the bridge, the app's end and the protocol (145 tests) ran inside the distro as static test
programs, four of them with real processes through the built bridge.

**Known and open:** the walk in the running app; a Codex and an ACP turn in a distro (the test
distro has neither CLI: their drivers are tested through a launcher that starts nothing);
Zeca's tools for those engines; a clean Codex and specialists in a distro folder ([built with
protocol 13](#what-protocol-13-built)); the question MCP; skills of a distro (D14); titles and the text client still ask this computer's
Claude Code (E11); the first start after the bridge connects waits for the login shell, which
runs what the user's startup files run (on the test distro, one more `ssh-agent` per bridge);
Claude Code's own transcripts of a distro conversation are in the distro's `~/.claude`, as for
any session there; a conversation started before this slice in a distro folder has a session
only this computer's CLI knows, so its next turn starts a new one there from what was said;
phase 3's exit test.

### What WSL-10 built

Usage, live metrics, Plans and banked resets of the accounts and logs that live inside a distro,
on 2026-12-02: rows F1, F3, F5, F6 and F7, B10 for the agents that keep their numbers in files, and
the owner's Q11. Proven by tests, one group of them on the real test distro through the real
bridge with a throwaway home (made-up transcripts, a made-up sign-in, a shell script standing in
for Claude Code); **not yet walked in the running app, no real account was read, and no request
left this computer.** Where it differs from sections 2 and 3, this is what stands.

- **Protocol 6** (`crates/protocol/src/bridge/ops.rs`). Five request kinds, each at version 1; 30
  in all. Section 2's sketch named these `usage.scan {watermarks}`, `metrics.read` and
  `account.files`; as built:

  | Kind | Takes | Gives |
  |---|---|---|
  | `usage.logs` | `{after}` | `{logs: [{kind, path, size}], more}`: Claude Code's transcripts and Codex's session logs with their sizes, in the order of their paths, 400 a page. Reads no file |
  | `usage.read` | `{kind, path, offset, state}` | `{records, next, state}`: the replies a log gained after the offset, as token counts (at most 1 000 a call), where the next read starts, and what a Codex log carries between reads (its model and last running total) |
  | `metrics.prices` | `{catalog}` | Nothing. The price catalog the bridge estimates a session's cost with, kept in its memory |
  | `metrics.read` | `{sessions: [{agent, id}]}` | `{reports, prices}`: one report per session (context, time, cost, tokens: `vults_agents::metrics::Snapshot` as JSON) or null when its log could not be read, and when the catalog the bridge holds was checked |
  | `account.claude` | `{organization}` | `{token, organization, unreadable}`: Claude Code's own sign-in, for the one call the app is about to make (below) |

- **F3, the scan: one reader, and the watermarks stay in the app.** `vults_agents::usage_scan::step`
  reads a log from an offset (a chunk of 8 MiB and a count of replies at most) for both sides:
  the app's pass for this computer, `usage.read` for a distro. **This is where the page was
  wrong:** no list of watermarks is sent. A history is thousands of files, and that list would
  not fit a frame; the app asks for a page of logs with their sizes, compares each size with the
  offset its store kept for that machine and path, and asks only for a log whose size moved. A
  log that did not grow costs no read and no request. Only a `.jsonl` file inside the agents' own
  folders of logs is read (links resolved: a link out of them is refused), and an answer holds
  numbers and a model's name, never a line of what was said. `usage_logs` and `usage_hours` are
  written with the machine (their keys since migration 37); a reply is still counted once across
  machines, by its own id. Cost adds the machines up: an hour of one model on two machines is two
  rows of the answer, each naming its machine. A pass spends at most 90 s on one distro and
  shares the pass's 256 MiB; a distro that is off or not connected is not started for it.
- **F4, the databases: SQLite in the bridge (protocol 8).** OpenCode's database and
  Antigravity's conversations are SQLite. Of the two ways there were, the bridge now links
  `vults-agents` with its default feature `sqlite` (bundled SQLite, C) and opens them read-only
  where they are, with the readers this computer's pass uses (`vults_agents::usage_db`). The
  other way, the file carried in pieces and opened in the app's memory (`sqlite3_deserialize`),
  was not taken: it would move every conversation, what was said in it included, into the
  app's memory on Windows, and the scan promises only numbers cross. Measured before choosing:
  the release bridge for `x86_64-unknown-linux-musl` grew from 2 273 360 to 3 508 280 bytes
  with SQLite alone (+1.2 MB at `-Os`; 3 546 552 with the two new kinds; the hook is unchanged, it links no `agents`), is still a
  `static-pie` with no interpreter, and `scripts/check-linux-bridge.sh` passes on it in the test
  distro. CI's two `linux-bridge` jobs (`ci.yml`, `release.yml`) install `musl-tools` and set
  `CC_<target>=musl-gcc`: `cc` would otherwise look for `x86_64-linux-musl-gcc` or
  `aarch64-linux-musl-gcc`, and the ARM runner builds natively with `musl-gcc` (not run here:
  the first CI run of this change proves it). A Windows developer builds the bridge with `zig cc`
  for the C (no other toolchain): `CARGO_TARGET_X86_64_UNKNOWN_LINUX_MUSL_LINKER=rust-lld`,
  `CRATE_CC_NO_DEFAULTS=1` (cc's `--target=x86_64-unknown-linux-musl` is a triple zig refuses),
  `CC_x86_64_unknown_linux_musl="zig cc -target x86_64-linux-musl"`,
  `AR_x86_64_unknown_linux_musl="zig ar"` and
  `CFLAGS_x86_64_unknown_linux_musl="-fPIC -Os -ffunction-sections -fdata-sections"`. No feature
  keeps a bridge without SQLite: both targets have a C compiler. Two kinds, each at version 1:

  | Kind | Takes | Gives |
  |---|---|---|
  | `usage.dbs` | `{after}` | `{dbs: [{kind, path, modified}], more}`: OpenCode's database (when there) and each Antigravity conversation, with when each last changed (its write-ahead log counted), 400 a page. Opens none |
  | `usage.db` | `{kind, path, since, skip}` | `{records, next, more}`: the replies since the mark as token counts, at most 1 000 a call. OpenCode's mark is its watermark (the last reply's update time read); a conversation's is its modification time, and one of more than 1 000 replies comes in pages (`skip`), the old mark kept until the last is in |

  Only OpenCode's own file or a `.db` right inside Antigravity's folder of conversations is
  opened (links resolved: one out of the folder is neither listed nor read, nor a database asked
  for under the other agent's name). The app's pass (`usage_scan::scan_distro_dbs`) keeps the
  marks in the store under the distro's machine and the same keys as this computer's
  (`opencode:<path>`, `antigravity:<path>`); a conversation whose time did not move costs no
  read; OpenCode is read on from its watermark until it stops moving. It shares the 90 s a
  pass spends on one distro.
- **B10, live metrics.** A distro's Claude Code, Antigravity, Cursor and Hermes sessions already
  had theirs: they come in the hook's own payloads. The reads of logs moved: the `metrics` module
  of `vults-agents` builds without SQLite, and the bridge runs its `Reader` for Codex, Qwen Code,
  Copilot CLI, Kimi Code and Factory Droid, with its own cache (an unchanged log is only looked
  at). Without Codex's index the log is found by its name (`rollout-<time>-<session>.jsonl`). The
  estimated cost is priced in the bridge with the app's own catalog, sent once per catalog
  (`metrics.prices`). *Protocol 8:* OpenCode and Hermes are read there too, from their
  databases (the bridge links SQLite, F4), with no new kind: `readable_there` now names the
  same agents as `readable`, and `metrics.read` answers them by the same `Reader`: OpenCode's
  cost, model, tokens, response time and context; Hermes's cost, model and tokens (its context
  still comes in its hook's payload). A build with SQLite whose Codex index lacks a session now
  also finds its log by name, so the bridge lost nothing of WSL-10's. On the runtime's tick the distro sessions are asked apart from this computer's, so a slow bridge
  (4 s at most) never holds the local read.
- **F5, Plans.** A plan is its account's, and an account lives where its CLI is signed in.
  `app/src/usage_machines.rs` reads, for each connected distro: Codex's windows, plan and banked
  resets (`codex app-server` there), Claude's windows (Claude Code's own `get_usage` control
  request there) and its plan name, each through the launcher of WSL-8, every 5 minutes, never
  with the screen locked. A distro's Claude Code status line feeds the same figures. They are
  kept by machine: the island's meters and `spend::plan` go on reading this computer's only, and
  the Plans tab shows a distro's two cards under *Plans in the WSL distro {name}*. **Decided
  where the page was silent:** the page said *a card per account, naming its machine when two
  differ*. Built since (protocol 14, `account.marks`, the owner's ask): each side hashes one id
  (Claude Code's `oauthAccount.accountUuid`, Codex's `tokens.account_id`) with
  `vults_agents::accounts::marks`; an agent whose mark matches this computer's is neither read
  in the distro nor shown there, only on this computer's card. A distro that cannot say is read
  as before.
- **F6, banked resets.** Codex: `account/rateLimitResetCredit/consume` through the distro's own
  `codex`; no credential is read. Claude: `vults_agents::resets::claude_sign_in` (the strict
  reader that was in `vults-chat`, one implementation) runs in the bridge for `account.claude`,
  and the request leaves from the app through the gate with the version of the distro's Claude
  Code. The sign-in is read only when asked, only with **Claude usage** on, crosses the stream
  once, and is kept, logged and written nowhere in the distro or here; the bridge's and the
  app's types for it print no value. Reading the count never opens the account file (the
  organisation is asked only to use a reset). The attempt's key, the confirm (it names the
  distro whose account pays) and the audit line are per machine. [ADR 0007](../adr/0007-plan-resets.md)
  says it in full, and `CLAUDE.md` rule 4 now names a distro's Claude Code: **for the owner to
  confirm.**
- **Q11, the gate.** The keys of `codex-usage`, `claude-usage`, `codex-reset`,
  `claude-resets-read` and `claude-reset` gain the machine (`claude-reset@wsl:<distro>`; this
  computer's are unchanged, so its budget and traces from before still count). Each machine has
  the feature's whole budget and its own request spans (`vults.machine`). No other feature takes
  a machine: a made-up key has a budget of zero. The switches stay one per feature, and a
  distro's key opens only while that distro is turned on with its Lab; Settings says, with the
  Lab on, that the two switches also cover the distros. A key first asked after the app started
  is seeded once from its own spans, so a restart gives a distro no fresh budget, and a
  distro's banked resets are not read again within 5 minutes of the last read, restarts included.
- **F1, the history of turns.** A finished turn carries its session's machine
  (`core::turns::Turn`, `recap::Entry`), written to the `turns` column migration 37 made and read
  back; a line of the old history file has none and is this computer's. Activity lists a
  distro's turns under *{project} · WSL distro {name}*, so a project of the same name on this
  computer is another group.
- **F7, spend.** A distro session's cost (its status line, or its log through `metrics.read`)
  joins the day's spend once, under the roost its repository has there (D3) and a name of its
  own in the ledger (`claude@wsl:<distro>:<session>`), so a session with the same id on both
  sides is two totals.

Measured by the ignored test `machines::usage_real::a_real_distro…`, with a debug bridge copied
to `/tmp/vults-wsl10-<pid>/bin` and `HOME` under the same folder: hello in 135 to 140 ms (protocol
6); `usage.logs` 40 to 110 ms the first time (it asks the login shell for the agents' folders),
two logs found; the app's own pass into a store of the test 7 ms, a transcript's reply written
twice counted once and Codex's total as what it grew by, all under `wsl:archlinux`; the pass
again with the store opened anew 1 ms and nothing added; one more reply appended in the distro,
only it added (6 ms); `usage.read` of the sign-in file, of `.claude.json`, of a path climbing out
of the folder and of `/etc/passwd` refused; `metrics.read` 1.2 ms, the Codex session's context
(2 100 tokens, 1.05 %) and model from its log found by name, a session with no log null;
`claude --version` there 4 to 10 ms and the plan's two windows 5 ms, through the distro launcher
(the stand-in script, found on the login `PATH`); `account.claude` 0.7 ms, the made-up sign-in
back, no organisation unless asked, a broken file answered as unreadable and a missing one as
signed out; the bridge's whole log held neither the sign-in nor a word of the transcript; and
`wsl.exe` ended in 8 ms with nothing left. The test stops before the request to Anthropic. The
Linux unit tests of the bridge (75, and 4 that start the built binary), the app's end (33), the
protocol (38), the workspace (23), `agent-config` (52) and the agents as the bridge builds them,
without SQLite (158), ran inside the distro as static test programs; three more of the agents'
cannot run as a copied program (they read this repository's files, or start Node and Python).

Protocol 8 measured by the ignored test `machines::usage_db_real::a_real_distro…`, with a debug
bridge (built on Windows with `zig cc`) copied to `/tmp/vults-db-<pid>/bin` and `HOME` under the
same folder, OpenCode's database, an Antigravity conversation and Hermes's state made up on
Windows and copied in, each holding a sentence that must not come back: hello in 112 ms
(protocol 8); `usage.dbs` 27 ms, the conversation and OpenCode's database listed and a linked
database out of the folder not; `usage.db` 2 ms for OpenCode and 1.5 ms for the conversation,
numbers only; OpenCode's database asked as Antigravity's or Hermes's as OpenCode's, the link,
the file out of the folder, a path climbing out of it and `/etc/passwd` refused; the app's pass
(`scan_distro_dbs`) into a store of the test 34 ms, OpenCode's reply and the conversation's two
counted under `wsl:archlinux`; again 3 ms and nothing added (the conversation not asked);
OpenCode's database grown by one reply, only it added (31 ms); `metrics.read` 4 ms, OpenCode's
session with its cost (0.125), model, tokens, response time and context (11 951), Hermes's with
its cost (0.25), model and tokens; the bridge's log held nothing said. Inside the distro as
static test programs: the bridge 81 and 4 that start it, the app's end 33, the protocol 38, the
workspace 26, `agent-config` 52, and the agents as the bridge now builds them, with SQLite, 174
(the same three as above cannot run copied). The release bridge for `x86_64` passes
`scripts/check-linux-bridge.sh` in the distro.

**Known and open:** the walk in the running app; a real account on either side (the Codex and
Claude reads through a real CLI in a distro, a banked reset read and used: none was tried, the
test distro has no Codex and no real Claude Code turn or account read was made); F4 and the
metrics of OpenCode and Hermes against a real agent's database (only made-up ones were read,
in the shapes the readers' own tests use) and the first CI build of the bridge with `musl-gcc`
on both runners (the `aarch64` one was not built here); two distros signed in to one account
show its plan twice. A conversation of the chat in a distro folder is still counted by the scan
like any session there (the chat's own Claude Code writes its log in the distro).

*Closed on 2026-12-02, proven by tests, no app walked:* **F2**, a journal line is written with
its machine (`vults_store::journal::Entry::machine`, migration 37's column) and read back; a
row from before is this computer's (`journal::tests::a_distro_s_line_keeps_its_machine`). The
turn's, the card's and the chat's lines each carry theirs: a chat line takes the machine its
folder is on that turn. **F8**, *Clear history* leaves no row of a distro in the turns, the
conversations, the journal, the memory's proposals, the dictations or the traces, and the audit
keeps only its own `audit-cleared` line; usage totals stay, as this computer's do
(`tests::clear_history_leaves_no_distro_row_behind`). **The recap and the day's summary** name a
distro's project *{project} · WSL distro {name}* (`core::i18n::project_on`, the UI's sentence
with its three translations), so a namesake here is another project in the week's list, its
headline and the model's reading of a day; Zeca's `journal_day` tool names it the same way. The
"While you were away" digest names no project, so nothing changed there. **Cost** has a filter
(*All machines*, *This computer*, each distro) shown only once a distro has rows, checked by
`scripts/check-usage-format.mjs`. **A chat turn's cost:** the chat adds nothing to the day's
spend ledger; its cost is kept on the turn's trace span, which now carries `vults.machine` (as
the gate's request spans, Q11) when the turn ran in a distro, the machine derived from the
folder each turn (WSL-8), and **Activity → Traces** names the distro.

### What WSL-11 built

The rest of the matrix, and what the earlier entries had left open, on 2026-12-02: rows B15,
C12, C13, D3 (the Roosts page), G1, H1, I2 (the words), J1, K2, K7 and K10, the consent subject
of B5 and the Audit page of B8, with Zeca's tools for every engine of E12. Proven by tests, one
group of them on the real test distro through the real bridge, with fixtures only (no real CLI
was started there and no account was touched); **not walked in the running app**. Four things
were judged not to build, each with its reason below and a sentence in the UI where a control
would have been. Where it differs from sections 2 and 3, this is what stands.

- **Protocol 7** (`crates/protocol/src/bridge/ops.rs`; 6 is WSL-10's). Five request kinds, each
  at version 1, and no new frame type. The reads run off the relay's task, as every request:

  | Kind | Takes | Gives |
  |---|---|---|
  | `cli.versions` | `{names}`, bare command names, 64 at most | `{versions}`: the first line each CLI printed for `--version`. A name that is not there is not on the `PATH`, failed, or took over 3 s |
  | `machine.diag` | `{}` | `{login, path, git, kernel, arch}`: whether the login shell answered, the folders commands are looked for in (no folder of the Windows host, no other variable), `git --version`, the kernel's release |
  | `net.listens` | `{ports}`, 16 at most | `{open}`: the ports of those asked that take a connection on the distro's own loopback (IPv4 or IPv6). Nothing is sent on it |
  | `chat.servers` | `{key, servers: [{name, token}]}`, as `chat.mcp` | `{path, servers: [{name, command, args}]}`: the same file written, and each server as the command that runs its relay from that file |
  | `files.words` | `{cwd}` | `{root, name, words}`: the names a repository suggests for dictation; no root outside one |

  `cli.versions` is the one kind that starts a program the app did not ask for by name as a
  process of a chat: each file found as `which` finds it, run with `--version` alone, nothing
  on its standard input, in a session of its own that is ended whole at the limit. They answer
  side by side, so the slowest sets the wait. `env.login` and `version` of section 2 are these
  two (`machine.diag`, `cli.versions`), under other names and shapes.
- **The relay from a file** (`crates/wsl/src/relay.rs`, `named`). `vults-wsl --mcp-relay <config>
  <server>` reads the relay socket and the word from the MCP config the bridge wrote for that
  conversation, instead of from its environment. It takes the file only when it is a plain file
  nobody else may write, in a folder private to the user, and names that server. So a CLI that
  is given a command and arguments and no variables gets Zeca's server with the word on no
  command line: Codex's `-c mcp_servers.<name>.command` and `.args`, and an ACP agent's
  `mcpServers` entry.
- **E12, Zeca's tools for Codex and the ACP engines.** A driver read the MCP config file on this
  computer (`codex_server::zeca_servers`), which a path of the distro is not. `Spec` gains
  `mcp_servers`: the servers the file names, handed over by the app when the file is on
  another machine (`Chat::replace_mcp_servers`, `machines::chat::mcp_servers`). The app keeps
  only a server of Zeca's own name run by an absolute file of the distro, whatever a bridge
  answers. **Not exercised with a real Codex or ACP agent** (the test distro has neither): the
  bridge's answer, the relay started from it with no variable, and the app answering
  `initialize` and `tools/list` through it were run on the distro; the drivers' arguments are
  tested here.
- **C12, K7, the doctor and the report per machine** (`app/src/machines/doctor.rs`).
  `machine_doctor` gives the rows Settings → Agents shows for this computer, for a distro:
  `which`, `cli.versions`, then `config.status` per agent; a status that could not be read is
  `error`, never a guess. The page shows them under the distro's agents (*What each agent can
  do in {name}*). `diagnostic_report` gains a section per distro turned on: its state, the
  bridge's and the hook's protocol and the build, the kernel, git's version, the folders
  commands are looked for in with the home written as `~`, and each agent's version and hooks.
  A machine that cannot be asked is still named with its state.
- **C13, K2, Settings names the machine.** *Agents* lists this computer's agents, then each
  distro turned on (its agents when connected, a sentence and the way to Machines when not).
  *Approvals* lists every machine's *Always* rules (`rules_list` gives them all, and
  `rule_remove` counts in that list); a distro's says *Answers only in the WSL distro {name}*.
  *Projects* lists the choices kept for a distro's own folders under this computer's
  (`machine_projects_list`; `project_set` takes the machine). The Audit rows name the distro
  (`AuditLine.machine`).
- **B5, a distro's policy.** The consent's subject is the label of the diff the user accepts.
  For this computer it is what it always was (the folder, or `everywhere`), so every consent
  given before machines still stands; for a distro it is `wsl:<distro>:<folder>` or
  `wsl:<distro>:everywhere` (`app/src/policies.rs`, `subject_on`, `machine_of`: a distro's name
  holds no `/` and a folder starts with one, so the two parts cannot be confused). The policy
  editor asks where the policy holds once a distro is on, and the diff shown names the machine.
  `~` is the distro's home, which the app learns when the distro's bridge says hello: a policy
  that needs it does not answer before that, and neither can a session of that distro arrive
  before it. A consent filed under a distro's subject whose text names another folder never
  answers, as on this computer.
- **K10, *Forget this machine*.** It now revokes the machine's policies too, and gives
  Connections back to this computer's `gh` when they used the distro's; the page counts the
  policies with the rules and the project choices. **This page was wrong:** it said Forget
  removed policies while no policy could belong to a distro and nothing removed any.
- **G1, Connections' `gh` per machine** (`crates/connectors/src/elsewhere.rs`,
  `app/src/machines/gh.rs`). Q5 as the owner decided it, placed on Settings → Machines: a
  distro that is on has *GitHub CLI for Connections*, one machine at a time, saved as
  `connector_machine` in `settings.json` (absent: this computer's; no version step, since a
  version that does not know the field falls back to this computer's `gh`). The connectors
  know no machine: every `gh` they would start is offered to a runner the app installs, which
  runs it in the chosen distro through the launcher the chat uses, with the same arguments,
  its input, `GH_PROMPT_DISABLED=1`, 30 s, and the limits each read already had. No token is
  seen on either side, and the network gate is asked exactly as before (the connectors call
  it before they reach the runner). A distro that is chosen and on but not connected is said
  (`NOT_CONNECTED`), never answered by this computer's `gh` in its place: that would be
  another login. A distro that is turned off, or the Lab off, is this computer's `gh` again.
  The connection's card says whose `gh` it uses. **G2 is not built:** GitLab's `glab` keeps
  running on this computer (its one call sets its own environment and timeout; the runner
  declines it), and Gitea is HTTP. ([Built with protocol 12](#what-protocol-12-built).)
- **B15, a distro session's local servers** (`app/src/machines/servers.rs`). `open_local_server`
  takes the session's machine. For a distro the app asks the distro whether the port listens
  (`net.listens`), then tries the port itself, and opens the browser only when this computer
  reached it. Otherwise the card says which it is, in a sentence: the server runs in the distro
  and Windows cannot reach it at `localhost`; nothing listens there any more; or the distro
  could not be asked. **Q8, measured** on the test distro (WSL's default networking): a server
  on the distro's `127.0.0.1` was reached from Windows at `localhost`, the first connection
  taking 0.5 to 1.0 s; and for about 2 s after the server stopped, Windows still took a
  connection on that port though nothing was behind it (WSL's own forwarder). So a connection
  from here alone proves nothing, and the distro's answer wins. An address by the distro's IP
  is not built: only this computer's loopback ever opens, whatever an agent's output names.
- **D3, H1, roosts.** The Nest's Roosts page puts a distro's session in the roost its bridge
  read (`roosts::group` takes the key, the name and the branch from the view), so one GitHub
  repository cloned on both sides is one roost with the sessions of both, its pull requests
  and its one memory (`roosts::memory_file`: the memory's file is named from the key and the
  name, wherever the repository was read). A distro's tree says its distro and has no *Chat
  here* (that takes a folder as this computer names it). The shared instructions file is not
  read for a distro's tree (D13).
- **I2, dictation's words.** The extractor moved to `vults_workspace::words` with its tests;
  the bridge runs it in the distro (`files.words`) when a distro session's repository is read,
  and only names come back, bounded again on this side. They are kept by the root the distro
  names, so a terminal or an editor whose title names the folder gets them. The target of a
  dictation still follows the focused window's session, which a distro's never is (B17).
- **J1, the phone's card.** `Card.machine` is the distro's name, absent for this computer, whose
  card is then the bytes it always was: no link version step, and a phone that does not know
  the field ignores it. What the phone signs already named the machine (B2). **There is no
  Android app in the tree** to show it; the relay's example phone prints it.
- **Q12, an agent with no Linux build.** `machine_agents` gives `unavailable`, the registry's
  agents with no Linux build (`vults_agents::registry::NO_LINUX_BUILD`); the page lists them
  under *Not available on Linux*, with a sentence and no button. **The list is empty:** every
  agent the registry has today ships for Linux, so the group never shows until one does not.

**Not built, and why:**

- **B16, B17, jump and focus.** A distro session's terminal is a window of Windows (Windows
  Terminal, VS Code) whose process tree ends in `wsl.exe`, and the session's pid is a Linux
  one. Telling which window is which needs either the distro named on a `wsl.exe` command
  line (read from another process's memory) or a variable only some terminals pass (Q13,
  still not measured from a real tab). Nothing here can be exercised without bringing windows
  forward on the owner's desktop, and a wrong window raised is worse than none. So the island
  has no *Open terminal* for a distro session: a sentence says its window is the user's to
  find and its folder opens from here. A distro session still counts as not watched. Looked at
  again, read only, [after WSL-11](#c14-and-b16-b17-after-wsl-11): still not built, with what
  was measured.
- **C14, the question MCP.** Judged not to build here, as said in this bullet until then:
  what proves who asks is the asking process's chain on this computer
  (`vults_peer::Requester`), and the bridge's `SO_PEERCRED` was taken to prove a user, not an
  agent. **That was wrong:** it gives the peer's pid too, and the bridge reads `/proc` in its
  distro as the app reads it here. [Built after WSL-11](#c14-and-b16-b17-after-wsl-11).
- **E13, specialists in a distro folder.** A specialist's CLI is isolated and given its tools
  over a socket or a pipe of this computer; for Codex its isolated home is given this
  computer's sign-in in memory. Running it in a distro means either carrying that sign-in
  into the distro or reading the distro's, which rule 4 does not let this entry decide. The
  owner decided on 2026-12-02 (carry it, at the moment of use): [built with protocol
  13](#what-protocol-13-built).
- **E3, a clean Codex in a distro.** The same sign-in: a clean Codex has a home of its own
  that holds no login, and is handed this computer's. Built with protocol 13, as E13.

Measured by the ignored test `machines::rest_real::a_real_distro…`, with a debug bridge copied
to `/tmp/vults-wsl11-<pid>/bin`, a home, a socket folder and the app's own files under the same
folder, and fixtures for `claude` and `gh` in that home (the real ones were never started):
hello in 170 to 200 ms; `cli.versions` 66 to 100 ms the first time (the login shell asked) and
11 to 13 ms after, with the fixture's line and git's, and nothing for a CLI that is not there;
`machine.diag` 9 to 10 ms (17 folders, none of the Windows host); the doctor's row for the
fixture with its path as `~/.local/bin/claude`, its version and hooks *missing*; `net.listens`
7 to 16 ms, a `python3 -m http.server` on `127.0.0.1` seen open, reached from Windows in 0.5
to 1.0 s, and still answered by Windows for about 2.2 s after it stopped; `chat.servers` 5 ms,
the relay started from its file with no variable and the app answering `initialize` and
`tools/list` in 24 ms, a wrong server's name or a missing file refused with exit 2;
`files.words` 2 ms; the fixture `gh` run in 14 ms with each argument whole, its input, its
failure in its own words, an answer cut at the limit, and a CLI that is not there said as
such; and with the app gone, neither the bridge nor the server left running.

**Known and open:** the walk in the running app (every page above, in light and dark, at
480 × 360); a real `gh` signed in inside a distro; a real Codex and ACP turn with Zeca's tools;
the Android app's card; jump and focus (above); the two keys for one distro folder with no
remote (a conversation's network path against a session's Linux path) still give two roosts
and two memories for such a repository; D13; D14 (both [built with protocol 12](#what-protocol-12-built)).

### C14 and B16, B17 after WSL-11

On 2026-12-02, the two items WSL-11 judged not to build, looked at again. C14 is built; B16 and
B17 are not, and what was found is below. Proven by tests, one of them on the real test distro
through the real bridge with a throwaway home and a stand-in agent (no real agent was started
there: **no real Claude Code turn**); **not walked in the running app**, and no window was
opened, raised or focused.

- **Protocol 9** (`crates/protocol/src/bridge.rs`, `ops.rs`; 8 is another slice's). One frame
  type and three request kinds, each at version 1; 38 kinds in all:

  | Frame or kind | Way, takes | Gives |
  |---|---|---|
  | `relay.ask {ch, asker: {relay, client}}` | bridge to app, in place of `relay.open` | A question-only connection opened with the word `questions`; `relay` and `client` are `{pid, started}` as the bridge read them. The rest is `relay.data` and `relay.close` |
  | `questions.status` | `{agent}` | `{path, installed}`, or the refusal |
  | `questions.preview` | `{agent, install}` | `{diff, fingerprint}`, or the refusal |
  | `questions.apply` | `{agent, install, fingerprint}` | `{path, backup}`, or the refusal (the file changed since the diff) |

- **C14, the proof, made in the distro.** An agent there runs `vults-wsl --questions-mcp` as
  its MCP server. That process is the relay of WSL-9 with no word of the app's: it finds the
  relay socket beside the hook sockets the bridge binds (`unix::hook_sockets`, the same list),
  says `questions`, and carries its standard streams. When the bridge accepts a connection on
  the relay socket it reads, at once, `vults_peer::Requester::socket` on it, the very proof the
  app makes on Linux: the kernel's `SO_PEERCRED` for the user and the pid, that pid's file the
  bridge's own (device and inode), and above it, past system shells only, the agent, each with
  its start time. A `questions` connection with no such proof, or one whose chain no longer
  stands, is closed and never reaches the app. While it lasts the bridge reads the chain again
  every 250 ms and closes the connection as soon as a process of it is gone or another (a pid
  given again, a relay reparented when its agent died). The words of the app's own relays
  (32 hexadecimal digits) are never `questions`, and their connections are relayed as before.
- **The app decides, as for a local agent.** `relay::serve` hands a `relay.ask` connection to
  `questions::transport::serve_distro`: the server's own code (`mcp::stdio::serve`,
  question-only) runs in the app on a thread, and each question goes through the same in-memory
  connection a local relay opens (`connection_run`), with a `Proof::Distro` (the machine, the
  two processes, and a flag that turns false for good when the bridge closes the connection) in
  place of the local `Requester`. So everything else is unchanged: the user's *Agents may ask*
  consent (a distro's agent is always an external client, never the chat's own CLI), the lock,
  the surface lease, the deadline, the human's separate Send, the audit before delivery and the
  acknowledgement after it. The audit lines carry the machine; the island's card says *Requested
  by process {pid} in the WSL distro {name}*. Rule 2 is untouched: the reply is text and never
  answers a permission.
- **The install, by the bridge.** The edit of the agent's config moved from the app to
  `vults_agents::questions` (one implementation: strict read, diff, fingerprint, dated backup,
  atomic write, a foreign `vults-questions` entry never replaced). The bridge runs it with its
  own file as the server; the app sends `questions.apply` only with the fingerprint of the diff
  the user saw. Settings → Dictation → Agents lists each connected distro's Claude Code and
  Codex under this computer's (*Claude Code in the WSL distro {name}*), with the same review and
  *Write the file*.
- **Measured** by the ignored test `machines::questions_real::a_real_distro…`, with a debug
  bridge copied to `/tmp/vults-q-<pid>/bin` and a home, a socket folder and the app's own files
  under the same folder: hello in 139 ms; `questions.status` 30 ms the first time (the login
  shell asked) and 1 ms after; `questions.preview` 1 ms; `questions.apply` 4 ms, a dated backup
  beside the `.claude.json` that was there and the agent's own keys kept, none for a Codex
  config that was not; a fingerprint never shown refused. The stand-in agent was `setsid -f -w`
  under a shell under `timeout`: the bridge named `setsid` as the client and the relay as its
  own file, both start times equal to what `proc.alive` reads; `relay.ask` 170 to 190 ms after
  the start; the question reached the app's runtime in 1.4 to 1.7 ms; a reply sent and
  acknowledged by the relay in 24 to 28 ms, each audit line under `wsl:archlinux`; the agent
  killed with its relay left running, and the question unavailable 303 ms later (only the
  bridge's look at the chain could end it); `python3` saying `questions` on the relay socket
  closed and never heard by the app; removal leaving the agent's own keys; with the app gone,
  nothing of the test's left running.
- **Not done for C14:** the question tools of the chat's own CLI in a distro (its Zeca relay
  still offers none: a word of the app's proves the conversation, and the chat's local question
  tools rest on the CLI being this app's child), [built with protocol 12](#what-protocol-12-built) by the
  bridge reading that the CLI is its own child; a real Claude Code or Codex asking through it.

**B16, B17: not built, and what was found (Q13).** Read only, from the process lists of both
sides; no terminal tab was opened, so nothing below was seen from a real Windows Terminal tab.

- **`WSLENV`.** Windows Terminal gives its children `WSLENV=WT_SESSION:WT_PROFILE_ID:`: this
  computer's own agent session, started from a Windows Terminal tab, carries exactly that, and
  `WT_PROFILE_ID` crossed into the distro with it. `WT_SESSION` itself was not in that
  environment (something between the tab and the agent removed it), so it was not seen
  crossing; set by hand with `WSLENV=WT_SESSION`, it did. So a distro session started from a
  Windows Terminal tab very likely has the tab's `WT_SESSION` in its environment, which the
  bridge could read from `/proc/<pid>/environ` (that one variable, none other).
- **Why `WT_SESSION` is not enough.** On Windows the same value is only in the environment
  block of the tab's `wsl.exe` (another process's memory: no process list or command line has
  it), and Windows Terminal runs every window in one process: a `wsl.exe` leads to that process,
  then to its windows by title, as this computer's jump does today, and never to a tab. Built,
  it would raise a window only when Windows Terminal has one window, or one whose title names
  the folder.
- **The distro's side of each `wsl.exe`.** Each console gets one `SessionLeader` process under
  the distro's `/init`, then a `Relay(<pid>)`, then the program: three `wsl.exe` started from
  one console within 340 ms shared one leader; the app's bridge, in its own hidden console, has
  its own; a later `wsl.exe` from the first console, once the others had ended, got a new one.
  So the leader is per console while one of its `wsl.exe` runs (each Windows Terminal tab has a
  console of its own: inferred, not seen), not per `wsl.exe`. A session under `tmux` or a
  service has no leader above it at all.
- **Times.** `/proc/stat`'s `btime` is in whole seconds, so a leader's start time maps to
  Windows' clock only by calibration against a known pair (the bridge's leader and the
  `wsl.exe` the app started): measured twice, 6 minutes apart, the estimate fell 57 and 65 ms
  before the real `wsl.exe`'s creation, so on a warm distro it holds to about 10 ms. It does
  not hold when the two latencies differ: a bridge started while the distro booted carries
  seconds of it, and Windows Terminal restoring several WSL tabs starts their `wsl.exe` within
  a few hundred milliseconds of each other (three started here 223 and 115 ms apart, each
  `wsl.exe` spawning a second one 17 to 22 ms later). A wrong unique match would raise a wrong
  window.

So no mapping was found that is both certain and testable without the owner's windows: the UI
keeps its sentence, and a distro session still counts as not watched. What would settle it:
reading `WT_SESSION` from a real tab's distro session and from its `wsl.exe`'s environment
block, on a test computer whose windows may be raised.

### What protocol 12 built

On 2026-12-02, what C14 and WSL-11 had left open, in this order: the question tools of the chat's
own CLI in a distro, D14, E11, D13 and G2. Proven by unit tests on both sides, and by the ignored
test `machines::protocol12_real::a_real_distro…` on the real test distro through a debug bridge copied
to `/tmp/vults-c-<pid>/bin`, with a home, a socket folder and the app's own files under the same
folder and fixtures for `claude`, `glab` and the chat's CLI (a `python3` script): **no real CLI was
started there and no real Claude Code turn was spent**; **not walked in the running app**.

- **Protocol 12** (`crates/protocol/src/bridge.rs`, `ops.rs`). One frame type and four request
  kinds, each at version 1; 46 kinds in all:

  | Frame or kind | Way, takes | Gives |
  |---|---|---|
  | `relay.chat {ch, token, asker}` | bridge to app, in place of `relay.open` | A connection under one of the app's words whose client, past system shells, is a direct child of the bridge (a process the app started with `proc.start`), with the chain as read. The bridge reads it again every 250 ms and closes the connection when it no longer stands, as for `relay.ask` |
  | `skills.list` | `{cwd}` | `{skills: [{name, about}]}`: the Claude Code skills of the distro's home and of the folder (`vults_agents::skills`), names and descriptions only |
  | `roost.share` | `{cwd}` | `{agents}`: `shared`, `offer` or empty for the repository the folder is in |
  | `roost.share.preview` | `{cwd}` | `{file, diff, fingerprint}` for the import of its `AGENTS.md` into its `CLAUDE.md`, or the refusal |
  | `roost.share.apply` | `{cwd, file, fingerprint}` | `{path, backup}`, or the refusal: another file than the one Claude Code reads there, or bytes that changed since the preview |

- **The chat's own CLI asks, as on this computer.** On Windows the chat's CLI gets the question
  tools because the requester's chain shows it is the app's child (`Requester::launched_by`). In
  a distro the same proof is read by the bridge: on every relayed connection it reads
  `Requester::socket` (already done for `questions`) and whether the client's parent is the
  bridge itself. Only the processes the app starts are the bridge's children, so with the
  conversation's word that client is the conversation's CLI. The app serves such a connection
  with Zeca's server and the question tools (`mcp::relayed_asking`, the server's own loop on a
  thread, `questions::transport::serve_chat_distro`), each question with a `Proof::Distro` whose
  `chat` is true: `Proof::launched_by` is then true while the bridge keeps the connection, so the
  question is the chat's, not behind *Agents may ask*. Everything else is the same code: the
  lock, the lease, the deadline, the human's separate Send, the audit (with the machine) before
  delivery. Rule 2 holds: the reply is the text of a tool result and never answers a permission.
  A client under a shell that stays (`sh -c "…; true"`), or a process that only read the word
  from the config file, is not the bridge's child: its connection goes up as `relay.open`, with
  Zeca's tools and no question tool, and its `ask_user` never reaches the app (measured). The
  same holds as on Windows for the model's own Bash: a relay a CLI's shell tool starts has that
  CLI above it, past the shell. **Codex** in a distro is a Node launcher that starts its native
  binary, so its client's parent is the launcher, not the bridge: it gets Zeca's tools and no
  question tool, as Codex on Linux does today (not measured with a real Codex: the test distro
  has none).
- **D14, skills.** The reader moved to `vults_agents::skills` (one implementation, its tests
  there); `chat_skills` asks the bridge for a folder in a distro (`machines::chat::skills`) and
  keeps only what its own read would (`skills_of`: a name the CLI takes, the first of a name, a
  bounded description, 200 at most). A `SKILL.md` that is not a plain file is skipped before it
  is opened (a FIFO would have hung the read here too).
- **E11, titles.** `titles::name` asks `machines::chat::machine_of` for the conversation's folder
  and, for a distro's, runs `summary::question_on` with the `DistroLauncher` in the folder as the
  distro names it: the same tool-free client, the same gate (`chat-titles`). A distro that cannot
  be asked fails before the gate, so it spends nothing. A Codex conversation there is named by the
  distro's Codex the same way (`summary::codex_question_on`); an API conversation by its provider,
  wherever its folder is.
- **D13, a roost's shared instructions file.** What the Nest calls *sharing `AGENTS.md`*: a
  repository with an `AGENTS.md` its `CLAUDE.md` does not import is offered the import, shown as
  a diff, written on a click (rule 3). The code moved to `vults_workspace::share`; the bridge runs
  it for the repository a distro folder is in, its backup in the distro's `~/.vults/backups`
  (never in the repository). The Roosts page asks `roost.share` for a distro's tree when this
  computer's trees of the roost said nothing; the preview tries this computer's trees, then each
  distro folder of the roost, and names a distro's file `wsl:<distro>:<path>` for the apply to
  name it again (`machines::share::file_of`, `parse`: the first `:/`, since a distro's name holds
  no `/`). The apply sends only the fingerprint the preview gave and only to a folder of that
  roost on that distro; the bridge refuses a file that is not the one Claude Code reads there.
- **G2, `glab` per machine.** `glab` is used as `gh` is: one call, its arguments, its variables
  (one removed), its query on standard input, a limit. `gitlab::poll` offers it to the runner
  first (`elsewhere::run`), and the app's runner takes `glab` with its own choice,
  `gitlab_machine` in `settings.json` (absent: this computer's; a version that does not know it
  drops it), set by *GitLab CLI for Connections* on a distro's card, apart from `gh`'s: one login
  may be on Windows and the other in a distro. Its sentences are GitLab's (`GLAB_NOT_CONNECTED`,
  `GLAB_NOT_INSTALLED`, and *GitLab did not respond in time.*); *Forget this machine* clears it;
  the GitLab connection says whose `glab` it uses.

Measured by `machines::protocol12_real` (protocol 12, debug bridge with optimisation): hello in 150 to
160 ms; `skills.list` 1.1 to 1.3 ms, the home's and the folder's, no body; `roost.share` 0.9 ms,
its preview 1.0 ms, a wrong file and a stale fingerprint refused, the apply 5.3 to 5.5 ms with its
backup under the home's `.vults/backups` and the file `# Kestrel` then `@AGENTS.md`; a title by the
fixture `claude` through the launcher in 170 to 230 ms, run with `--model haiku`, no tools, no
settings, in the repository's own path; `glab` in 5.6 ms with each argument whole, its variable,
its input, and one that is not there said in GitLab's words; the stand-in CLI started by the
bridge listed Zeca's five tools and `ask_user`, `vults_dictate`, its question reached the app's
question runtime 80 to 90 ms after the start with `launched_by` true, the reply `main` came back
as a tool's text and the delivery was acknowledged; the same stand-in under a shell that stays
had no question tool and its `ask_user` was refused without reaching the app; with the app gone,
nothing of the test's left running and its folder removed.

**Not built, and why:** nothing of the five. **Known and open:** the walk in the running app (the
Roosts page's offer for a distro roost, the `/` list, the Machines card's second switch, in light
and dark at 480 × 360); a real Claude Code turn asking through the relay (a real CLI's MCP client
was not exercised, only the stand-in's lines); a real `glab` signed in inside a distro; Codex's
question tools in a distro (above).

### What protocol 13 built

On 2026-12-02, the last open chat items, E3 and E13, after the owner's decision: *carry this
computer's Codex sign-in into the distro only at the moment of use.* Proven by unit tests on both
sides, and by the ignored test `machines::protocol13_real::a_real_distro…` on the real test distro
through a debug bridge copied to `/tmp/vults-k-<pid>/bin`, with a home, a socket folder and the
app's own files under the same folder, a `python3` stand-in for `codex` in that home and a made-up
`auth.json` in a throwaway folder of this computer: **no real CLI was started, no real sign-in was
read**; **not walked in the running app**.

- **Protocol 13** (`crates/protocol/src/bridge.rs`, `ops.rs`). One field and one request kind;
  47 kinds in all:

  | Field or kind | Takes | Gives |
  |---|---|---|
  | `proc.start`'s `clean` | `true` | The process gets the variables the app set and the login shell's `PATH` only: nothing else of the bridge's or the login shell's environment. Sent only when true, so a frame without it reads as before |
  | `codex.home` | `{scope, account, thread?, own}`, each a word | `{root, home}`: `~/.vults/codex/<scope>/accounts/<account>` and its `home`, made private (700, every level the bridge makes), or the refusal `external` (a `config.toml`, `hooks.json` or `rules` there), `lost` (the thread is not one it recorded) or `failed` |

  `scope` is a hash of the folder this computer keeps the same home in (Zeca's clean chat, each
  specialist), so the same place here is the same place there; `account` is the hash of the
  login's account and user (`codex_isolation::identity`), never the login. The home logic is one
  implementation, `vults_agents::codex_runtime` (`prepare`, `own_thread`), run by the app for
  this computer's homes and by the bridge for a distro's.
- **E3, a clean Codex in a distro** (`codex_server::AppServer::start`). As on this computer, at
  each start the app reads this computer's Codex login (`auth.json`, or Codex's keyring entry)
  with the existing `credentials()`, keeps only the access token and the account id, and asks
  the launcher for the home (`Launcher::codex_home`; the `DistroLauncher` sends `codex.home` and
  holds the answer to a path under the app's folder for that scope and account). The distro's
  Codex is started clean (`Pipes::IN_CLEAN`, `codex_isolation::prepare_there`: `HOME`,
  `CODEX_HOME`, `XDG_*` into that home, `--strict-config` and the same `-c` options, among them
  `cli_auth_credentials_store="ephemeral"`), its config read and held to the clean one
  (`qualify`), then handed the login with `account/login/start` on its standard input, and its
  config read again. The new thread is recorded in the home; a thread to resume must be one it
  recorded. A clean Codex in a distro never falls back to `codex exec` (which would read the
  user's own home there), and a sign-in is never handed to a Codex that is not in a home of the
  app's. Renewal stays as on this computer: when Codex asks, this computer's Codex refreshes its
  own login and the new access token is handed over the same way.
- **The sign-in's path.** It is read on Windows, crosses the bridge's stream once per start inside
  a `proc.in` frame, and lives in the distro only in the CLI's memory: it is never in a frame the
  bridge logs, a file, a variable or an argument. The bridge's log names only the program and the
  folder of a start.
- **E13, specialists in a distro folder.** A specialist's conversation now follows its folder's
  machine like Zeca's (`Chat::set_machine`, `resume_on` and `drivers::resumed_on` take it): the
  distro's Claude Code (with no settings and `--strict-mcp-config`) or a clean Codex as above.
  Each turn its tool service is bound on this computer as before and published through the
  launcher (`Launcher::tool_service`): the app gives the turn a word of its own
  (`relay::Words::give_tools`), has the bridge write a config naming the relay as
  `vults-specialist` in a folder of that turn (`chat.servers`, named by the word's hash), and hands Claude
  Code the file and Codex the server's command. The app answers that word's lines with the code
  the CLI's MCP child runs on this computer (`vults_chat::specialist_mcp_answer`, the turn's own
  service), never Zeca's server or a question tool, whoever the client is; each write still asks
  through the turn's `Approver`. When the turn ends the word is forgotten and the folder removed.
  Rule 2 is unchanged.
- **UI.** The empty specialist chat no longer says it runs this computer's CLI on the network
  path; the clean setup's explanation in a distro folder says Codex gets a home of its own in the
  distro and this computer's Codex login only in memory. One new sentence: a specialist's tools
  that could not be prepared in the distro.
- **Found on the way:** a clean Codex on this computer offered Zeca's server and then refused its
  own runtime for holding a server other than the specialist's (`qualify`); it now accepts the
  servers the app itself gave.

Measured by `machines::protocol13_real` (debug bridge): hello in 116 to 137 ms; a clean Codex's
whole turn through the bridge in 75 to 78 ms, the stand-in started with exactly `CODEX_HOME`,
`HOME`, `PATH`, `XDG_CONFIG_HOME` and `XDG_DATA_HOME` (read from `/proc/self/environ`; the bridge
had a made-up `OPENAI_API_KEY` of its own), `--strict-config`, in the repository's own path, one
`account/login/start` whose access token hashed to the made-up one's SHA-256 and whose keys were
`accessToken`, `chatgptAccountId` and `type`; the home `700` at each level with only
`threads/t-1` in it; a specialist's Codex turn in 58 ms, its home apart, its relay answering
`initialize` as `vults-specialist`, listing the one tool and running it after one card, and its
config's folder gone after the turn; then `grep` over the whole test folder found neither the
access token, the refresh token nor the API key, the bridge's log (4 lines) held none of them nor
the account id, and with the app gone nothing of the test's was left running.

**Known and open:** the walk in the running app (a specialist and a clean Codex in a distro
folder, the setup explanation, in light and dark at 480 × 360); a real Codex signed in on Windows
handing its login to a real Codex in a distro (the stand-in proves the frame and the absence of
files, not Codex's own handling of `ephemeral`, which the local ignored test
`installed_cli_ignores_external_and_untrusted_project_configuration` checks on this computer); a
specialist's Claude Code in a distro was run by the unit tests' launcher only.

**X11c, Zeca's hand-off in a distro folder** (2026-12-02, no protocol change). Zeca's Claude Code
or Codex there is offered `specialist_ask` as on this computer: each turn with the Lab on binds the
host tool service here, and `Launcher::tool_service` is given the config his CLI already reads.
The app does not read that file back from the distro: it keeps the word it wrote there
(`relay::Words::wrote`, `written`, by machine and path, none once the conversation has a newer
word) and asks `chat.servers` for one config of the turn naming `vults-specialist` under the
turn's word and `vults-zeca` under his. Each relay connection is routed by its own word as
before, so the hand-off's lines reach the turn's service and its card on this computer, and his
own lines reach `mcp::relayed`. After the turn his own config (and, for Codex, its servers) comes
back. A distro Codex's app server restarts on such turns, as a specialist's does. Proven by unit
tests on both sides (the bridge writing both servers, the app keeping both, a whole Claude Code
turn through the test launcher whose MCP call goes through the turn's service, denied then
allowed); **no real CLI in a distro and no walk in the running app**, so the Lab stays.

## 2. Protocol sketch: app and bridge

### Framing

One JSON object per line over the bridge's stdin and stdout, as the hook protocol does
(`crates/protocol/src/lib.rs:1-2`). A line is at most `MAX_LINE` (about 1.33 MiB: a hook message
of `MAX_MESSAGE`, 1 MiB, in base64, and the frame around it; not `MAX_MESSAGE` itself as this
page first said, which a relayed hook line of that size could not fit). Bytes that are not
text (a hook's line, file contents, images) travel base64; large ones in chunks of 32 KiB (WSL-8: a frame over 64 KiB is slow). JSON
lines survive whatever `wsl.exe` does to line endings; a trailing `\r` is dropped. Whether the
pipe is 8-bit clean is *not verified* (Q2), and the framing does not depend on it: a frame is
written in ASCII alone, anything above 127 as a `\u` escape. What the process prints before the
hello (a banner, a warning of `wsl.exe`) is skipped; after it the bridge writes nothing but
frames to stdout, and its log goes to stderr, which the app keeps in its own log.

Every frame has `t` (type). Requests carry `id`; streams carry `ch`. The first four families are
built ([their fields](#what-wsl-2s-groundwork-built)); the rest is still a sketch.

| Family | Frames | Use |
|---|---|---|
| Handshake | `hello`, then `welcome` | Bridge first: its protocol and the oldest it speaks, the hook protocol beside it, uid, user, home, distro name, kernel, arch, the sockets it bound. Then the app's `welcome`, with the protocol both speak |
| Liveness | `ping`, `pong` | Every 5 s, from the app; three missed mean a dead bridge, and to the bridge a dead app |
| Hook relay | `hook.open {conn}`, `hook.line {conn, data}`, `hook.reply {conn, data}`, `hook.close {conn}` | The hook's own lines, untouched. The app feeds each `conn` to the existing connection handler (`crates/ipc/src/lib.rs:367`), so ack-then-decide, its timeouts and `Reply::Unsupported` are the same code |
| Calls | `req {id, op, v, args}`, `res {id, ok}` or `res {id, err}` | Short request and answer: see the table below. Each kind has its own version `v`. An `err` carries a code, never a sentence: the app writes the sentence in four languages |
| Processes (built, protocol 5, [as these frames](#what-wsl-8-and-wsl-9-built)) | `proc.start {ch, argv, env, unset, cwd, stdin, stderr}`, `proc.started`, `proc.in`, `proc.eof`, `proc.out {ch, fd, data}`, `proc.ack {ch, n}`, `proc.stop {ch}`, `proc.exit {ch, code, signal, err}` | A child in the distro with piped stdio: the chat CLIs (stream-json, the Codex app server, ACP), `gh` if chosen. Each child is its own process group |
| Relay (built, protocol 5) | `relay.open {ch, token}`, `relay.data`, `relay.close` | A process of the distro that talks to the app: Zeca's MCP server for a CLI there |
| Files in | `put.open`, `put.data`, `put.close {sha256}` | Attachments into the distro's inbox; the binaries on update. Not built as frames: attachments are pieces of an `own.put` request, each answered; the binaries are copied by `wsl.exe` before the bridge runs |
| Watching | `watch.start`, `watch.event`, `watch.stop` | Reserved. Not built until a feature needs it |

Calls (`op`). Built: `config.status`, `config.preview`, `config.apply` and `which`
([their arguments and answers](#what-wsl-4-built)), and the Paths and Workspace groups under
other names than this table first gave them (`repo.*`, `files.search`, `files.stat`,
`path.translate`: [the table of what was built](#what-wsl-6-and-wsl-7-built)); the Sessions
and Usage groups as `proc.alive`, `metrics.prices`, `metrics.read`, `usage.logs`, `usage.read` and
`account.claude` ([WSL-10's table](#what-wsl-10-built)), with `usage.dbs` and `usage.db` for the
agents' databases (protocol 8, the same entry); and of the Environment group, `version`
as `cli.versions` and what a report needs of `env.login` as `machine.diag`
([protocol 7](#what-wsl-11-built)). `transcript.tail`, `fs.list` and `fs.read` are still a
sketch.

| Group | Ops | Replaces |
|---|---|---|
| Environment | `env.login` (PATH and agent folders from the login shell), `which` (built), `version` | `app/src/paths.rs:238-323`, `app/src/doctor.rs:52-132`. As built, the login shell's answer stays inside the bridge: `env.login` is not a kind |
| Paths | `path.to_windows`, `path.to_linux`, `fs.stat`, `fs.list`, `fs.read` (bounded) | `app/src/chat_paths.rs:41-102`, `is_dir` checks |
| Agent configs | `config.status`, `config.preview`, `config.apply {fingerprint}` | `app/src/installer.rs:221-407` |
| Workspace | `repo.of`, `ws.look`, `ws.changed`, `ws.diff`, `ws.branch_diff`, `ws.commit`, `ws.push`, `ws.worktrees`, `ws.worktree_plan`, `ws.worktree_add`, `ws.worktree_remove` | `app/src/folder.rs`, `app/src/roosts.rs:86-163` |
| Sessions | `proc.alive {pid, birth}`, `metrics.read`, `transcript.tail` | `app/src/session_presence.rs`, `crates/agents/src/metrics.rs:730-870`, `app/src/session_transcript.rs` |
| Usage | `usage.scan {watermarks}`, `account.files` | `app/src/usage_scan.rs`, `app/src/resets.rs:85-93`. As built: `usage.logs` and `usage.read` (the watermarks stay in the app's store), and `account.claude` (the two values of the sign-in, never a file) |

Rules of the stream:

- **Hook frames go first.** The writer on each side has two queues; `hook.*` always drains before
  anything else, and a stream's data waits for credit (a window per `ch`), so a large diff never
  delays a card's acknowledgement (`ACK_TIMEOUT` 800 ms, the hook's `WAITING_TIMEOUT` 2 s). The
  two queues are built, with the first requests (WSL-4, not WSL-6 as this page first said):
  hook frames and the heartbeat on one, requests and answers on the other. The credit per
  stream came with the processes (WSL-8): a window of 256 KiB per process, each way.
- The bridge enforces the hook server's limits itself: `MAX_CONNECTIONS` 32, `READ_TIMEOUT` 5 s,
  `MAX_MESSAGE`, the private folder and `SO_PEERCRED`.
- **The app never trusts a machine named inside a frame.** The supervisor that owns the stream
  stamps its machine on everything it reads.
- A write to an agent's config is one `config.apply` carrying the fingerprint of the preview the
  user saw; the bridge re-reads, compares, backs up with a date and writes atomically, inside the
  distro. No other op writes an agent's config. (Built. A status line the user had is saved
  beside the hook, in `~/.vults/bin`, by the same apply: the one file it writes outside the
  agent's own folder, as on this computer.)

### Versions

- The app carries the bridge and the Linux hook that match it, and their SHA-256.
- `hello` from the bridge states `bridge` (its protocol number), `min` (the oldest it still
  speaks) and `hook` (`protocol::VERSION`).
- Same `bridge` number: go. Different, older or newer: the app copies its own pair over them
  (below) and restarts the bridge. For requests there is one dialect per app version: with a
  bridge of another number the app sends none. The number was 2 with the first request kinds
  (WSL-4), 3 and 4 with process liveness and the kinds for git, files and paths (WSL-6), and is
  5 since the processes and the relay (WSL-8), 6 with the usage reads (WSL-10), 7 with the
  small reads of the rest of the matrix (WSL-11), 9 with the question-only MCP of a
  distro's agent ([C14](#c14-and-b16-b17-after-wsl-11)), 10 and 11 with a session's name and
  Antigravity's cards, and 12 with `relay.chat`, skills and a roost's shared file
  ([protocol 12](#what-protocol-12-built)): a new set of kinds or frames takes a
  new number, so a bridge that lacks them is replaced by the app itself instead of answering
  `unsupported` until the next release. 1 is still spoken, for the hook relay of a bridge not
  replaced yet.
- Until the copy is done, and if it fails, the machine is *Needs update*: the hook relay goes on
  when the two still share a protocol (the lower number, within both `min`s), since the hello,
  the heartbeat and the `hook.*` frames never change shape; everything else is off and says why.
  This page first said both that an app never speaks an older bridge's dialect and that the hook
  relay continues: the second stands, and `min` is what makes it safe. A hook of another protocol
  is answered `Reply::Unsupported` event by event, as a local one is.
- The hook and the bridge are replaced together, so they always match each other. A hook left from
  another version gets `Reply::Unsupported` as today and stays silent.

### Install and update in the distro

1. Settings lists the distros found. Enabling one shows what will be written
   (`~/.vults/bin/vults-wsl` and `vults-hook`, nothing else) and waits for a click.
2. The copy runs `wsl.exe -d <distro> --cd ~ --exec /bin/sh -c <script>` with the file on stdin
   (works with `[automount] enabled=false`), into a temporary name, checked against the SHA-256,
   `chmod 755`, then renamed into place. A running hook keeps its old inode. The script holds no
   quote ([built](#what-this-slice-built)).
3. Hooks in each agent's config are a separate step per agent, each with its diff, its dated backup
   and its click (rule 3), through `config.preview` and `config.apply`. Third-party hooks are
   preserved; Codex's `trusted_hash` is only read (`crates/agents/src/codex.rs:128-185`).
4. An update of the two binaries after an app update happens at connect, without a new click: the
   Windows hook is already replaced that way at start (`app/src/installer.rs:423-527`). The paths
   in the agents' configs do not change, so no config is rewritten. See Q6.
5. Disabling a distro stops its bridge. *Forget this machine* forgets it on this side only (its
   rules, policies and projects); the hooks and `~/.vults` in the distro stay until removed by
   hand (the guide says how: Remove hooks, then delete `~/.vults`). Hooks left behind exit 0 in
   silence (rule 1).

### Distro stopped, cold start, timeouts

Values to start from; the reference implementation's are in brackets.

| Event | Behaviour |
|---|---|
| WSL not installed | Detected from the registry services `WSLService` or `LxssManager`, not from `wsl.exe` existing (it is also an install stub). The Machines section says so and offers nothing |
| Listing | `wsl.exe --list --verbose`, 8 s. Output is UTF-16LE on most builds: decode by BOM or NUL count, split columns on two or more spaces, a leading `*` is the default. The state's word is translated by Windows: which distros run is read from `--list --running --quiet`. WSL1 distros are listed and cannot be enabled |
| Distro stopped | An enabled distro is started with Vults and held up (Q3, decided); the machine reads *Starting*, then *Stopped* with the reason when the start fails or times out |
| Cold start | Spawn, then wait for `hello`: 30 s the first time (the VM boots), 10 s after |
| No `hello`, or the stream ends | *Reconnecting*: backoff from 500 ms to 10 s. After 5 failures, *Failed* with the step that failed (start, hello, version, copy) and a **Retry** button |
| `wsl --shutdown` or `--terminate` | The stream ends: every session of that machine is marked as its process gone, every waiting card of it ends as *terminal*, running chat turns end with a sentence. Then *Stopped* |
| App exits or crashes | stdin closes: the bridge kills its children by group, removes its sockets and exits. A hook then finds no socket. If the close never arrives (Q14), the missing pings stop the bridge the same way within 15 s |
| A call is late | 10 s for a call, 120 s for a git write (git's own limits, now in `crates/workspace/src/git.rs`); the op fails alone, the stream stays. As built, the app waits 10 s for a stat, a search or a translation, 45 s for a read that runs git several times, and 130 s for a commit or a push |
| Bridge frozen | The kernel still accepts the hook's connection; the hook gives up after its own budget (2 s), as with a frozen app today |

### Building and shipping the Linux binaries

- Targets: `x86_64-unknown-linux-musl` and `aarch64-unknown-linux-musl` (Windows on ARM runs
  arm64 distros). Static musl, so the distro's glibc does not matter. `hello` reports the arch
  before any copy: the first probe is `uname -m` through `wsl.exe --exec`.
- CI: a `linux-bridge` job builds `vults-hook` and `vults-wsl` for both targets and uploads them
  (built, in `ci.yml`, on every PR: `x86_64` on `ubuntu-latest`, `aarch64` on an ARM runner, so no
  cross linker is kept; since protocol 8 each installs `musl-tools` for the bridge's bundled
  SQLite, see WSL-10, F4); the Windows release job downloads them before `npm run bundle:windows`
  (`.github/workflows/release.yml`; it builds its own pair from the tagged commit, built
  2026-12-02). The bridge's tests run on Linux in the `rust` job.
  The pipe pair that stands in for `wsl.exe` is in the tests of `crates/ipc` and `crates/wsl`,
  which run on Windows too; the supervisor needs none, being pure.
- Installer: both files per arch are Tauri resources under `linux/<arch>/` with a `SHA256SUMS`
  the app checks before a copy (`app/tauri.bundle.windows.json`), staged by
  `scripts/stage-linux-bridge.mjs` and found in the payload by `scripts/bundle-windows.mjs`.
- `scripts/check-hook-start.sh` runs on the musl hook in that job (cold start is rule 1's budget).
- A developer's Windows build: how `npm run tauri dev` gets the two Linux binaries is Q4. The
  bridge's C (SQLite) builds there with `zig cc` (WSL-10, F4 names the variables).

### Pitfalls the reference implementation already met

From reading t3code's WSL code (ideas only, no code taken):

- Never pass a script as an argument through `wsl.exe`: it re-escapes quotes. Send it on stdin
  (`sh -s`), or use `--exec` with literal arguments. `--exec` skips the shell, so `$`, `&` and `;`
  in a folder name stay literal.
- `--exec` has no login-shell PATH. Capture it once: run the login shell, print a marker, then
  `env -0`, read only what follows the marker (rc files print noise), keep spaces, drop a trailing
  `\r`, refuse a PATH entry that is not absolute. Vults already does this on Linux
  (`app/src/paths.rs:267-305`, 2 s); it moves into the bridge. *As built (WSL-4):* the bridge
  has its own (`crates/wsl/src/login.rs`), the app's stays for the Linux app. One marker was not
  enough: a shell's exit also prints, so the answer ends at a second marker and is read only up
  to it; the shell needs a session of its own; and folders of the Windows host are left out of
  the search. What `--exec` does give the bridge, measured: `HOME`, `USER`, `SHELL`,
  `XDG_RUNTIME_DIR`, and a `PATH` that ends in the Windows one.
- `--cd ~`, or the child inherits the Windows working folder mapped under `/mnt`.
- Never build `/mnt/c` by hand: the automount root is configurable and may be off. Ask `wslpath`
  inside the distro (it needs no interop). Parse `\\wsl.localhost\<distro>\…` and `\\wsl$\<distro>\…`
  in the app, taking the distro from the path.
- A distro name may hold spaces, dots and hyphens. Validate it before it reaches a UNC path or an
  argument: no control characters, never `.` or `..`.
- Windows environment reaches the distro only through `WSLENV`. Vults sends none: what the bridge
  needs goes in `hello`.
- `wsl.exe` drops file descriptors above 2, and the child cannot reopen `/proc/self/fd/0`: read
  fd 0 directly.
- Windows cannot wait on a Linux pid: a closed stdin stands in for the parent's death.
- Git for Windows over `\\wsl.localhost` is slow and distrusts the index: a distro folder picked
  on the Windows side must become a folder of that distro's machine, not a UNC folder of `local`.
- Decide "am I in WSL" from `/proc/sys/kernel/osrelease` containing `microsoft`; `WSL_DISTRO_NAME`
  is missing under systemd units.
- *Met while building, not in the reference:* a frame over about 64 KiB written to `wsl.exe`'s
  standard input took a flat 100 ms to be answered; frames of 44 KiB cross at about 70 MiB a
  second. Keep what the app sends in pieces under that.
- Localhost forwarding from Windows to the distro is not reliable on every host (NAT mode, a port
  taken on Windows). Matters for row B15 only: the bridge itself opens no port.

## 3. Feature matrix

Columns: **Ph** phase; **Runs** where the work happens (App = the Windows app, Bridge, Both);
**Size** `S` up to a day, `M` a few days, `L` a week or more; **Risk** of breaking a rule or of an
unknown. *Validated by* is what the owner sees on the fresh distro.

### A. Transport and the machine

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| A1 | The hook reaches the app on a socket or pipe of this user | `crates/hook/src/main.rs:304-358`; `crates/protocol/src/lib.rs:244-255` | The Linux hook is unchanged; the bridge binds the socket, on every path the hook may compute (Q1) | Bridge | 1 | S | High (rule 1) | An agent's event reaches the island. With the bridge killed, `vults-hook` returns at once, exit 0, empty stdout |
| A2 | The IPC server hands `Incoming` to the runtime, one endpoint | `crates/ipc/src/lib.rs:21-32`, `196`, `367`; `app/src/runtime.rs:298-300` | `Incoming` carries the machine its listener assigned; relayed connections enter the same handler | Both | 1 | M | High | A card's Allow reaches the hook; with the app frozen the agent asks in its terminal within 2 s |
| A3 | Same-user check on the socket | `crates/peer/src/unix.rs:58-109`; `crates/ipc/src/lib.rs:247`, `284` | The bridge runs the same checks; the app trusts only the stdio of the child it started | Bridge | 1 | S | High | A hook run as another Linux user is refused and stays silent |
| A4 | Hook protocol v9: `Event` has cwd, pid, terminal env, no machine | `crates/protocol/src/lib.rs:11`, `131-164` | No machine field on `Event`. A separate bridge version; `WSL_DISTRO_NAME` is not needed | Both | 1 | S | Low | `docs/reference/protocol.md` matches; an old hook gets silence |
| A5 | A session is `agent + session_id`; rules, policies, project prefs and species are keyed by a folder string | `crates/core/src/lib.rs:210-213`, `445-450`, `840-921`, `1019-1074`; `crates/core/src/view.rs:63`, `105-233` | `MachineId` on `SessionKey`, `Session`, `Rule`, `Policy`, `Pending`, handoff, the folder-keyed maps and the view types; `local` by default | App | 1 | L | High (the reducer) | Two sessions with the same id and folder on Windows and in the distro stay two rows; the reducer's "nothing else answers" test passes |
| A6 | No machine supervisor | — | Find WSL and its distros; one supervised `wsl.exe` per enabled distro; states *Stopped, Starting, Ready, Reconnecting, Needs update, Failed* | App | 1 | L | Medium | Stop the distro, start it, shut WSL down: the state follows each time without restarting Vults |
| A7 | Only the Windows hook is installed, at start | `app/src/installer.rs:423-527`; `app/src/paths.rs:48-70` | Copy and update of `vults-wsl` and `vults-hook` in the distro, on a click the first time | Both | 1 | M | Medium | First enable shows the two paths; after an app update the bridge reports the new version |
| A8 | Windows packages carry `vults-hook.exe` only | `app/tauri.bundle.windows.json:7`; `scripts/bundle-windows.mjs:18` | Linux binaries built in CI, bundled, hashed | App | 1 | M | Medium | The installed app enables a distro with no build tool on the PC |
| A9 | Labs are a table in core | `crates/core/src/labs.rs` | A Lab `wsl`, off; a switch per distro under it | App | 1 | S | Low | Lab off: no `wsl.exe` is ever started |

### B. The flock

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| B1 | Sessions arrive, work, finish and fail on the island, the Nest and the widget; the project is the folder's last name | `crates/core/src/lib.rs:1822-1831`, `2668-2671`; `ui/src/island/render.ts`, `ui/src/surfaces/nest/flock.ts:1100-1103` | A machine label where it is not `local` (row, card, Folder line), four languages | App | 1 | M | Low | A Claude Code session in the distro perches, shows its distro, finishes and fails as a local one does |
| B2 | Permission cards: Allow, Deny, release to the terminal, expiry, the 600 ms arming | `crates/ipc/src/lib.rs` (ack-then-decide); `crates/core/src/ledger.rs:26-65` | Through the relay; the ledger binding includes the machine | Both | 1 | S | High (rule 2) | Each outcome on a real `PermissionRequest` from the distro; the audit shows who answered |
| B3 | Questions (`--ask`), plan cards (accept edits, revise) | `crates/protocol/src/lib.rs:169-210`; `crates/hook/src/output.rs` | None beyond A2 | Both | 1 | S | Medium | An `AskUserQuestion` answered from the island reaches Claude Code in the distro; a plan accepted with edits |
| B4 | *Always* rules: agent, folder, tool, exact target | `crates/core/src/lib.rs:445-450`, `1909-1917`, `2481-2491`; `app/src/settings.rs:65` | The rule holds its machine; a match needs the same machine | App | 1 | S | High | A rule made on `C:\proj` never answers the distro; the same Linux path in two distros does not share a rule |
| B5 | Policies per folder, written by the user, shown as a diff, accepted with a click; `~` from this computer's home | `crates/core/src/policies.rs:89-96`, `156`, `256-268`, `311-381`, `511-606`; `app/src/policies.rs:17-52` | A policy belongs to machine and folder; `~` is the distro's home; the consent's subject names the machine | App | 1 | M | High | A policy for a distro folder allows a read there and nothing on Windows; a deny beats an allow; destructive calls still ask |
| B6 | The command classifier (shell, PowerShell, git tables) | `crates/core/src/policy.rs:110-158`, `542`, `580`, `725` | Pure and OS-free already; add recorded Linux commands from distro sessions to the tests and evals | App | 1 | S | Low | `cargo test -p vults-evals --features evals` with the new cases |
| B7 | Path matching: Windows paths fold case, Unix paths do not | `crates/core/src/fspath.rs:8-97` | No code change. `/mnt/c/…` is case-insensitive on disk but matched exactly: a different spelling asks instead of matching (safe side). Say so in the docs | App | 1 | S | Low | A rule on `/mnt/c/Proj` does not answer `/mnt/c/proj`; the card appears |
| B8 | The audit log, append-only | `crates/store/src/audit.rs:14-37`; `crates/core/src/audit.rs:91-103` | A machine column; the Audit page shows it | App | 1 | S | Medium | Every answer given to a distro session is a row naming the distro |
| B9 | A session whose process is gone is retired | `app/src/session_presence.rs:13-73`; `app/src/runtime.rs:453` | `proc.alive` in the bridge; a distro pid is never probed on Windows | Both | 1 | M | Medium | Kill the agent in the distro: its bird leaves. A Windows process with the same pid changes nothing |
| B10 | Live metrics and the status line (context, cost, plan windows) | `crates/hook/src/chain.rs:23-55`; `crates/agents/src/metrics.rs:154-161`, `730-870`; `app/src/runtime.rs:580-584` | The status-line relay already runs in the hook; file and database reads move to `metrics.read`. [Built](#what-wsl-10-built): the files in protocol 6, OpenCode's and Hermes's databases with SQLite in the bridge (protocol 8) | Bridge | 4 | M | Medium | Context and cost on a distro session's card for each agent that has them locally |
| B11 | Session titles and transcript excerpts | `crates/hook/src/main.rs:206-238`; `app/src/session_transcript.rs:18-107` (hard-codes `~/.claude`, `~/.codex`) | `transcript.tail` in the bridge, honouring `CLAUDE_CONFIG_DIR` and `CODEX_HOME` | Bridge | 3 | S | Low | A `/rename` in the distro renames the row; a handoff quotes the distro session |
| B12 | Repository and branch on a card | `app/src/roosts.rs:86-163`; `app/src/runtime.rs:242-285` | `repo.of` in the bridge | Bridge | 2 | S | Low | The card of a distro session shows its repo and branch, and follows a checkout |
| B13 | Files a turn touched; step and workspace diff on a card | `app/src/runtime.rs:197-239`, `1083-1131`; `app/src/folder.rs:178-243`, `303-499` | `ws.look`, `ws.changed`, `ws.diff` in the bridge | Bridge | 2 | M | Medium | An edit in the distro shows its diff on the card |
| B14 | Subagent rows and *Delegating* | hook payloads only | None | App | 1 | S | Low | A Claude Code subagent in the distro shows its row and holds the session |
| B15 | A session's local servers, *Open* in the system browser | `crates/agents/src/servers.rs:14-114`; `app/src/runtime.rs:2326-2353` | Detection is text, unchanged. Opening relies on WSL's localhost forwarding; if it fails, the sentence says so. An address by the distro's IP is Q8 | App | 4 | S | Medium | `npm run dev` in the distro: *Open* shows the page in the Windows browser |
| B16 | Jump to the session's terminal | `crates/platform/src/windows/jump.rs:21-316`; `app/src/windows_terminals.rs:27-104`; `app/src/runtime.rs:1339-1342` | A distro session has no Windows pid. Find its window from `WT_SESSION`, VS Code's variables and the window title, or say it cannot. [Not built](#c14-and-b16-b17-after-wsl-11): Windows Terminal names `WT_SESSION` in `WSLENV`, but on Windows that value is only in the `wsl.exe`'s memory and leads to a window, never a tab; the start times of a distro's session leader and of `wsl.exe` match only to the latencies' difference | App | 4 | M | High | From a card, the right Windows Terminal tab or VS Code window comes forward; with two candidates, none is guessed |
| B17 | Quiet when watching that terminal; dictation's target | `crates/platform/src/windows/focus.rs:126-135`; `crates/core/src/lib.rs:1077` | Match by B16's anchor; until it exists a distro session counts as not watched ([still so](#c14-and-b16-b17-after-wsl-11)) | App | 4 | S | Medium | A finish while looking at the distro's terminal makes no sound |
| B18 | Open the folder or a file of a session | `app/src/open.rs:42-110`; `app/src/runtime.rs:1371-1397` | `path.to_windows`, then the editor's own WSL form or the UNC path (row D12) | Both | 2 | M | Medium | *Open folder* on a distro session opens it in the editor or Explorer |
| B19 | `/continue` a session that ended | `app/src/continuation.rs:253`, `315-452`; `app/src/handoff.rs:23-63` | Liveness and trust read through the bridge; the Windows-only refusal becomes per machine (Linux has Claude Code's sandbox; its packages in the distro are *not verified*) | Both | 3 | M | High | `/continue` on a Codex and a Claude Code session of the distro; Stop ends it |
| B20 | Project prefs: mute, pin, hide, the bird, the species | `crates/core/src/lib.rs:1048-1102`; `app/src/settings.rs:197` | Keyed by machine and folder | App | 1 | S | Low | Muting a distro project does not mute its Windows namesake |
| B21 | Notifications, sounds, attention, recap, digest, tray, widget | `crates/core/src/notify.rs`; `app/src/notify.rs`, `tray.rs`, `widget.rs` | None in logic; the notification names the distro when a project name repeats | App | 1 | S | Low | A card from the distro notifies and opens the island |
| B22 | Antigravity's own approval rules gate our card | `crates/agents/src/antigravity_rules.rs:99-143`, `333-347`; `app/src/antigravity.rs:17-54` | Read in the bridge | Bridge | 1 | S | Medium | An Antigravity command in the distro asks only when its rules say so |

### C. Agents: hooks, detection, setup

Every row below goes through `config.preview` and `config.apply` in the bridge: strict read, diff,
fingerprint, dated backup, atomic write (`crates/agent-config/src/lib.rs:133-160`, `217-371`).
Each is validated the same way: **install shows the diff, the click writes it, a dated backup sits
beside the file, a real session of that agent appears with a card, remove restores the file, and a
hook of another tool in the same file is still there.**

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| C0 | Install status, preview, apply; the audit row | `app/src/installer.rs:66-126`, `221-418`; `app/src/paths.rs:70`, `92-99`; `crates/agents/src/lib.rs:179-331` | The three commands take a machine; for a distro they are bridge calls with its folders and its hook path. The click and the audit stay in the app | Both | 1 | M | High (rule 3) | As above, once per agent |
| C1 | Claude Code: `settings.json` hooks and status line, the previous status line kept beside the hook | `crates/agents/src/claude.rs:18-31`, `136-158`, `248-268`; `crates/agent-config/src/status_line.rs` | Runs in the bridge | Bridge | 1 | S | Medium | As above; the user's own status line still shows |
| C2 | Codex: `hooks.json`; trust read from `config.toml`, keyed by the hooks file's path | `crates/agents/src/codex.rs:21-32`, `96`, `128-185`; `app/src/installer.rs:194-218` | Runs in the bridge, so the key is the Linux path Codex uses. `trusted_hash` is never written | Bridge | 1 | S | High | As above; *untrusted* shows until Codex trusts it, then *ok* |
| C3 | Antigravity: named-key hooks file and its status line | `crates/agents/src/antigravity.rs:42-47`, `133-246` | Runs in the bridge | Bridge | 1 | S | Medium | As above. Whether `agy` runs in a distro: *not verified* |
| C4 | OpenCode: a plugin file that spawns the hook | `crates/agents/src/opencode.rs:18-21`, `61-140` | Runs in the bridge; the plugin holds the Linux hook path | Bridge | 1 | S | Medium | As above, with a permission answered |
| C5 | Qwen Code | `crates/agents/src/qwen.rs:23-36`, `61-71` | Runs in the bridge | Bridge | 1 | S | Low | As above |
| C6 | Copilot CLI: a file of ours, a `bash` entry (and a `powershell` one on Windows) | `crates/agents/src/copilot.rs:32-43`, `118`, `180-194` | Runs in the bridge: `bash` only | Bridge | 1 | S | Low | As above |
| C7 | Cursor | `crates/agents/src/cursor.rs:27-54`, `99` | Runs in the bridge | Bridge | 1 | S | Low | As above. `cursor-agent` in a distro: *not verified* |
| C8 | Factory Droid | `crates/agents/src/droid.rs:25-34`, `65-77` | Runs in the bridge | Bridge | 1 | S | Low | As above |
| C9 | Kimi Code: TOML with comments kept | `crates/agents/src/kimi.rs:28-59`; `crates/agent-config/src/toml.rs` | Runs in the bridge | Bridge | 1 | S | Low | As above |
| C10 | Hermes Agent: a plugin folder (the tenth listed agent) | `crates/agents/src/hermes.rs:10-41` | Runs in the bridge | Bridge | 1 | S | Low | As above |
| C11 | Gemini CLI, remove-only; any other tool by `--agent <name>` | `crates/agents/src/gemini.rs:41-65`; `crates/agents/src/other.rs:19` | Runs in the bridge | Bridge | 1 | S | Low | Leftover Gemini hooks are offered for removal; a tool sending `--agent my-tool` perches |
| C12 | Finding each CLI and its version; the doctor's rows | `app/src/doctor.rs:52-275`; `app/src/paths.rs:112-214`, `238-323` (login shell only on Unix builds) | `env.login`, `which`, `version` in the bridge; doctor rows per machine | Both | 1 | M | Medium | A `claude` installed with mise or nvm in the distro is found; a slow or noisy shell rc does not break it |
| C13 | Setup and Settings → Agents (*Agents on this computer*) | `ui/src/surfaces/setup/main.ts`; `ui/src/surfaces/settings/main.ts:734-1150` | The same cards per machine | App | 1 | M | Low | The Agents page shows Windows and the distro, each with its own state |
| C14 | The question-only MCP for Claude Code and Codex (Linux and Windows; this row first said Linux only). Judged not to build in WSL-11, then [built](#c14-and-b16-b17-after-wsl-11) | `app/src/questions.rs`, `app/src/questions/transport.rs:35-139`; `crates/peer/src/requester.rs:102-205` | The bridge's MCP relay (row E12) carries it; the requester's proof comes from the bridge's `SO_PEERCRED` and its `/proc`. As built: `vults-wsl --questions-mcp`, `relay.ask` with the chain the bridge read and reads again, `questions.*` for the install; the chat's own CLI asks through `relay.chat` ([protocol 12](#what-protocol-12-built)) | Both | 4 | M | High | An agent in the distro asks a text question, answered from the island after its consent |

### D. Git and files

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| D1 | Every git call | `app/src/folder.rs:116-175`, `247-299` | The code moves to `crates/workspace`; a distro's folder runs it in the bridge, with the distro's git, config and credentials | Both | 2 | L | Medium | `git --version` in the diagnostic report per machine; nothing on Windows touches a distro repo |
| D2 | Working-tree reads beside git (stat, canonicalize, read) | `app/src/folder.rs:178-243`, `303-499`, `843-914` | Whole functions run in the bridge: no per-file round trips | Bridge | 2 | (D1) | Medium | A repository of 20 000 files answers within today's limits |
| D3 | Repository of a folder, read from `.git` | `app/src/roosts.rs:46-52`, `86-163` | `repo.of`; a `local:` roost key gains the machine | Bridge | 2 | S | Low | The same GitHub repo cloned on both sides is one roost; two local-only repos are two |
| D4 | `@` lists the folder's files and folders | `app/src/chat_paths.rs:41-102`; `app/src/chat.rs:4110-4126` | `fs.list` with the same bounds (depth 8, 20 000 entries, no symlinks) | Bridge | 2 | S | Low | `@` in a distro conversation lists its files |
| D5 | Picking and checking a folder | `app/src/chat.rs:4475-4522` | The native picker starts at `\\wsl.localhost\<distro>\<home>`; a UNC path of an enabled distro becomes that machine and its Linux path; of a distro not enabled, a sentence | Both | 2 | M | Medium | Picking a distro folder in the dialog gives a distro conversation, never a UNC folder of Windows |
| D6 | Recent folders and Recent by project | `app/src/chat.rs:2929-2978`, `4594-4606` | Machine on each entry; existence asked of the bridge, kept when the distro is stopped | Both | 2 | S | Low | With the distro stopped its folders stay listed, marked as not reachable |
| D7 | Worktrees: list, plan, add on a click, remove when clean | `app/src/folder.rs:648-835`; `app/src/worktree.rs:27-145`; `app/src/settings.rs:287` | `ws.worktree_*`; the settings entry holds the machine | Both | 2 | M | Medium | *In a new worktree…* in a distro repo shows the Linux path and branch, creates it, removes it clean |
| D8 | Changes: This conversation, Uncommitted, Branch | `app/src/chat.rs:4132-4178`; `app/src/folder.rs:303-553` | `ws.diff`, `ws.branch_diff` | Bridge | 2 | M | Medium | The three views on a distro conversation match `git diff` run in the distro |
| D9 | Commit from Changes | `app/src/chat.rs:4190-4229`; `app/src/folder.rs:45-67` | `ws.commit` after the same fresh read and mark; the author is the distro's git identity | Bridge | 2 | S | Medium | The commit appears in `git log` in the distro, audited |
| D10 | Push from the forge bar, after a confirmation, through the GitHub gate | `app/src/chat.rs:4234-4275`; `app/src/folder.rs:103-113` | `ws.push` with the distro's credentials; no prompt can appear (`GIT_TERMINAL_PROMPT=0`), so a missing credential is a sentence | Bridge | 2 | S | Medium | A push from a distro conversation reaches GitHub; without a credential it says what is missing |
| D11 | The workspace bar: repo, branch chip, worktree list, ahead count | `app/src/roosts.rs:670-783` | Through D3 and D7 | Both | 2 | S | Low | The bar of a distro conversation is complete and names the distro |
| D12 | *Open in* the editors found on this computer | `app/src/open.rs:12-39`, `135-311` | Editors are still Windows programs. Per editor: its WSL form where it has one (VS Code family: *not verified* here), else the UNC path from `path.to_windows`; an editor with neither is not offered | App | 2 | M | Medium | *Open in* VS Code opens the distro folder as a WSL window; Explorer opens the UNC folder |
| D13 | Sharing a roost's instructions file (preview, apply). [Built with protocol 12](#what-protocol-12-built) | `app/src/roosts.rs:413-441`, `533-566` | Read and write through the bridge, same diff and click. As built: `roost.share`, `roost.share.preview`, `roost.share.apply`, the code in `vults_workspace::share` | Both | 2 | S | Medium | The preview shows the distro file's diff; apply writes it there |
| D14 | Skills of the user and of the folder. [Built with protocol 12](#what-protocol-12-built) | `app/src/chat.rs:4535-4590` | `fs.list` in the distro's home and folder. As built: `skills.list`, the reader in `vults_agents::skills` | Bridge | 3 | S | Low | `/` in a distro conversation lists the distro's skills |
| D15 | File watching | none exists | None. The frame is reserved | — | — | — | — | Not applicable |
| D16 | Path translation | none exists | `path.to_windows` and `path.to_linux` (`wslpath` in the distro), UNC parsing in the app; a drive that is not mounted is a sentence | Both | 2 | S | Medium | With `[automount] enabled=false`, nothing breaks: only dropping a Windows folder says it cannot |

### E. The chat

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| E1 | Starting a CLI and owning its process tree | `crates/chat/src/process.rs:7-40`; `crates/chat/src/lib.rs:81-147` | A `Launcher` the drivers spawn through; for a distro, `proc.spawn` with the login PATH, a process group, killed when the stream ends | Both | 3 | L | High | Stop ends the CLI and its children in the distro; quitting Vults leaves none (`ps` in the distro) |
| E2 | Claude Code driver: stream-json, settings, `--add-dir`, `--mcp-config`, the prompt file | `crates/chat/src/claude.rs:78-169`, `551-802`; `crates/chat/src/lib.rs:155-189` | OS-dependent choices read the machine; file arguments are distro paths | Both | 3 | M | High | A full turn with a tool call, a card and a reply in a distro folder |
| E3 | Codex: the app server, the exec fallback, the isolated home for specialists | `crates/chat/src/codex_server.rs:382-536`, `854-872`; `crates/chat/src/codex.rs:108-145`; `crates/chat/src/codex_isolation.rs:9-260` | The state folder lives in the distro; `auth.json` is read there; the Windows environment list does not apply. As built ([protocol 13](#what-protocol-13-built)): the home is made in the distro (`codex.home`), and this computer's sign-in, not the distro's, is handed to the distro's Codex in memory, as the owner decided | Both | 3 | L | High | A Codex turn, a resume, and a specialist's isolated turn in the distro |
| E4 | ACP engines (Antigravity, OpenCode, Qwen, Copilot, Kimi…) | `crates/chat/src/acp.rs:40-82`, `645-716`, `918-950` | Spawned through the launcher; `installed` asks the bridge | Both | 3 | M | Medium | One live turn per ACP engine installed in the distro |
| E5 | Engines, models and sign-in state; *Sign in* opens a terminal | `app/src/chat.rs:1766-1811`, `4050-4105`, `4280-4290`; `crates/chat/src/lib.rs:308-576`; `crates/platform/src/terminal.rs:9-72` | Per machine; the sign-in terminal is a Windows terminal running `wsl.exe -d <distro>` with the command from a script file, never an argument | Both | 3 | M | Medium | The engine menu of a distro conversation lists the distro's CLIs and their models; *Sign in* signs in there |
| E6 | Chat permissions through the Approver; Settings' choice for Zeca's cards (policies or full access) | `crates/chat/src/lib.rs:759-773`; `app/src/chat.rs:374-437` | Logic unchanged; policies and rules by machine; every answer audited with it | App | 3 | S | High (rule 2) | A write in a distro conversation asks; with full access it runs and is audited; a policy's deny still denies |
| E7 | Steering (*Send now*), the queue mid-turn, Stop | `crates/chat/src/claude.rs:612-635`, `698-703`; `crates/chat/src/drivers.rs:54-136` | None: they are lines on the child's stdin | Both | 3 | S | Low | *Send now* lands in a running distro turn; queued messages go after it |
| E8 | A turn's process outliving it (background subagents) | `crates/chat/src/claude.rs:551-802` | The child lives in the bridge; if the stream ends the turn ends with a sentence | Both | 3 | S | Medium | A background subagent finishes after the reply; `wsl --terminate` ends the turn cleanly |
| E9 | Attachments: dropped files and folders, paste, the file dialog, images | `app/src/chat.rs:4455-4468`, `4611-4876`; `app/src/windows_drop.rs:64-88`; `crates/chat/src/lib.rs:1980-2017` | Files are copied into an inbox in the distro (`put.*`), named by their distro path. A dropped folder goes by path: translated when it is a mounted drive or a UNC of that distro, else a sentence | Both | 3 | M | Medium | Drop a Windows file and an image: the agent reads both. Drop a distro folder from Explorer: it goes by its Linux path |
| E10 | Project instructions and actions | `app/src/settings.rs:279-283`, `1930-2154`; `crates/platform/src/terminal.rs:21-72` | Keyed by machine and project; an action opens a Windows terminal in the distro's folder and runs there | Both | 3 | M | Medium | An action of a distro project runs in the distro after its command is shown |
| E11 | Conversations: folder, session, reopen, engine switch and handoff, continue in a new one, fork, search, pin, archive, titles | `crates/store/src/conversations.rs:14-71`; `app/src/chat.rs:1291-1304`, `3404`, `3568`; `app/src/titles.rs` | A machine on the conversation; a folder check asks its machine; the default folder exists per machine; titles are named by the conversation's own engine (titles [built with protocol 12](#what-protocol-12-built): the distro's Claude Code, through the launcher) | Both | 3 | M | Medium | Reopen a distro conversation after a restart and after the distro stopped; switch Claude Code to Codex inside it |
| E12 | Zeca's MCP server for Claude Code (`conversation_read`, the flock, memory) | `app/src/mcp.rs:58-67`, `102-138`, `214-245`, `390-471`; `app/src/mcp/stdio.rs:66-77` | The MCP config names `vults-wsl --mcp zeca`: a stdio relay to the bridge's socket, and the app answers the calls in its own process | Both | 3 | L | High | In a distro conversation Claude Code reads an older part of the conversation and a roost's memory |
| E13 | Specialists: profiles, their tools relay, their GitHub grants | `crates/chat/src/mcp_tools.rs:15-100`, `201-259`; `app/src/profiles.rs`; `app/src/chat.rs:2719-2815` | The same relay with the specialist's name; grants unchanged. [Built with protocol 13](#what-protocol-13-built): a word per turn, `vults-specialist` | Both | 3 | M | High | A specialist's turn in a distro folder uses one of its tools, each act a card |
| E14 | Mentions, the frozen context, memory for a roost | `app/src/mentions.rs:10-76`; `app/src/context.rs:18-51`; `app/src/memory.rs:122` | A mention's project carries its machine; the roost comes from D3 | App | 3 | S | Low | `@project` of a distro session resolves to it |
| E15 | A shared checkout: a send waits when another turn works there | `app/src/chat.rs:672-687`, `1363-1377` | The comparison includes the machine | App | 3 | S | Low | Two conversations in one distro folder: the second offers a new worktree |
| E16 | Engine and model per folder; the engine for new conversations | `app/src/settings.rs:275` | Keyed by machine and folder | App | 3 | S | Low | A pick in a distro folder does not change the Windows one |
| E17 | API engines (Anthropic, OpenAI-compatible, Ollama, LM Studio) | `crates/chat/src/api.rs:388`; `crates/chat/src/openai.rs:432`; `crates/chat/src/tools.rs` | They run in the app and read attachments on Windows: no change. A local model server inside the distro is reached as any `localhost` address (row B15's caveat) | App | 4 | S | Low | An API turn in a distro conversation with an attachment |

### F. Activity

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| F1 | History of turns; By project | `crates/store/src/lib.rs:84-111`; `crates/core/src/turns.rs:53-56`; `app/src/records.rs:50-105` | A machine column on `turns`; By project separates namesakes | App | 4 | S | Low | Turns of a distro session are listed under its project and distro |
| F2 | Week, recap, digest, the journal and its recall | `crates/store/src/journal.rs:22-32`; `crates/store/src/recall.rs:18-51` | A machine column on `journal` | App | 4 | S | Low | The week counts distro work |
| F3 | Cost: the local usage scan of Claude's and Codex's transcripts | `app/src/usage_scan.rs:44-100`, `158-267`; `crates/agents/src/usage_scan.rs:205-235`; `crates/store/src/usage.rs:10-26` | `usage.scan` runs in the bridge from the watermarks the app keeps; `usage_logs` is keyed by machine and path; `usage_hours` gains the machine | Both | 4 | M | Medium | Tokens spent in the distro appear in Cost, once, and not again after a restart |
| F4 | The scan of OpenCode's database and Antigravity's conversations | `app/src/usage_scan.rs:104-155`; `crates/agents/src/usage_db.rs:21`, `109` | Read in the bridge (SQLite there, Q4). [Built](#what-wsl-10-built) as `usage.dbs` and `usage.db` (protocol 8): the bridge links bundled SQLite; only numbers cross | Bridge | 4 | M | Medium | OpenCode turns run in the distro are priced |
| F5 | Plans: Codex's and Claude's windows, resets, pace | `app/src/usage.rs:218-354`; `crates/chat/src/claude_account.rs:11-55`; `crates/chat/src/codex_server.rs:446-451` | The CLI of each machine is asked through the launcher; a card per account, naming its machine when two differ; the gate's switches stay one per feature | Both | 4 | M | Medium | Signed in to different Claude accounts on Windows and in the distro: two cards, each with its own numbers |
| F6 | Banked resets: read and use | `app/src/resets.rs:68-135`; `crates/chat/src/claude_resets.rs:28-192`; `crates/chat/src/lib.rs:220` | The sign-in files are read where Claude Code lives (`account.files`); the request still leaves from the app through the gate. The token crosses the stream in memory and is never stored (ADR 0007 gains this) | Both | 4 | M | High (rule 4) | Each kind of banked reset of the distro's account is read; one is used with its confirmation |
| F7 | Spend and budget by day and roost | `crates/store/src/spend.rs:12-22`; `app/src/spend.rs` | Follows D3's roost key | App | 4 | S | Low | A distro chat turn's cost counts once in today's spend |
| F8 | Prices, retention, *Clear history*, traces | `app/src/pricing.rs:59-126`; `crates/store/src/lib.rs:299-313`; `crates/store/src/traces.rs` | Global: none. *Clear history* also clears the new columns' rows | App | 4 | S | Low | *Clear history* leaves no distro row behind |

### G. Connections

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| G1 | GitHub through `gh` and its login | `crates/connectors/src/github.rs:41-47`, `885`, `1118` | The user chooses which machine's `gh` and login a connector uses (Q5, decided), in its setup. If only the distro has `gh`, the connector runs it there through the launcher | Both | 4 | M | Medium | The GitHub row works with the Windows `gh` chosen, then with the distro's chosen, each showing its own login |
| G2 | GitLab (`glab`), Gitea (token in the keyring). `glab` [built with protocol 12](#what-protocol-12-built), its machine chosen apart from `gh`'s | `crates/connectors/src/gitlab.rs:107`; `crates/connectors/src/gitea.rs` | Same rule as G1; Gitea is HTTP, unchanged | Both | 4 | S | Low | Not regressed |
| G3 | *Work on this*, perched sessions on an item, Create PR, checks | `ui/src/surfaces/nest/connections.ts:135-346`; `app/src/issue_acts.rs`; `ui/src/surfaces/nest/workspace-forge.ts` | A session's folder carries its machine; a pull request from a distro branch uses the connector's account after D10's push | App | 4 | S | Medium | *Work on this* into a distro folder; Create PR from a distro conversation |

### H. Zeca

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| H1 | Memory as a git repository in the app's data folder | `crates/zeca/src/memory.rs:137-143`, `544`, `755`; `crates/zeca/src/facts.rs:16-27`; `app/src/paths.rs:80-82` | Stays on Windows, one memory. Roost files follow D3's key | App | 4 | S | Low | A fact learned in a distro conversation is in the same memory, under its roost |
| H2 | Memory proposals, with their folder | `crates/store/src/proposals.rs:16-35`; `ui/src/surfaces/nest/memory.ts:110` | A machine column | App | 4 | S | Low | A proposal from distro work names where it came from |
| H3 | Sleep, the journal summary, recall | `app/src/sleep.rs`, `journal.rs`, `recall.rs` | None | App | 4 | S | Low | A night runs with distro rows in the journal |
| H4 | Zeca's read-only view of the flock; spoken flock reads | `crates/zeca/src/flock.rs`; `app/src/flock_tools.rs` | The view carries the machine's label | App | 4 | S | Low | "What is running?" names the distro session |
| H5 | Routines (scheduled tasks) | not built (roadmap E) | Their design (S1) takes a machine on a task's folder from the start | — | — | — | — | Not applicable until built |

### I. Voice, dictation, media, meetings

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| I1 | Push-to-talk into the chat; voice conversation; meetings | `crates/voice`, `crates/audio`, `app/src/voice.rs`, `app/src/meetings.rs` | None: the microphone and models are on Windows | App | 4 | S | Low | Voice into a distro conversation's draft |
| I2 | Dictation aimed at a session: its terminal, its project words | `app/src/dictation.rs:150-234`; `crates/store/src/dictations.rs:23-37` | Vocabulary read through the bridge; the target follows B16 (typing into terminals is not on Windows yet, WIN-9) | Both | 4 | S | Medium | Dictating with a distro session in front uses its project's words |
| I3 | Voice commands: flock navigation, project mute, terminal focus | `app/src/voice_commands.rs`; `crates/dictation/src/command.rs` | Names resolve over the view, which has the machine; focus follows B16 | App | 4 | S | Low | "Mute <project>" on a distro project |
| I4 | What is playing; keep awake | `crates/media`; `app/src/awake.rs` | None; a working distro session keeps the PC awake as a local one does | App | 4 | S | Low | Keep awake holds during a distro turn |

### J. The phone

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| J1 | A card sent to the paired phone, with its folder; the signed binding | `crates/link/src/card.rs:57-74`; `crates/core/src/ledger.rs:26-65` | The card and the binding include the machine (a link version step) | App | 4 | M | High (rule 2) | A distro card answered from the phone names the distro; an answer bound to another machine is refused (test) |
| J2 | The relay and push | `crates/relay`; `app/src/phone.rs` | None | App | 4 | S | Low | Not regressed |

### K. Settings, the store, diagnostics

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| K1 | No place for machines | `ui/src/surfaces/settings/pages.ts:15-33` | Settings → **Machines**: this computer and each distro, its state, enable, versions, update, retry, remove | App | 1 | M | Low | Every state of A6 is readable there, in light and dark, at 480 × 360 |
| K2 | Per-folder and per-agent rows: Agents, Approvals (*Always*), Projects | `ui/src/surfaces/settings/main.ts:378-560`, `810-1150` | Rows name their machine; Agents is grouped by it | App | 1 | M | Low | A rule and a project of the distro are listed with it and can be removed |
| K3 | The Settings search index | `ui/src/surfaces/settings/search-index.gen.ts`; `scripts/check-settings-ui.mjs` | Regenerated with the new page | App | 1 | S | Low | Searching "WSL" or a distro's name finds Machines |
| K4 | `settings.json`: rules, projects, picks, instructions, actions, worktrees keyed by folder | `app/src/settings.rs:13`, `65`, `197`, `275-287`, `2444-2600` | A settings version step that gives each a machine; `local` entries keep working untouched | App | 1 | M | Medium | An old file opens with everything in place; a new file read by the older app loses nothing local (test) |
| K5 | The store, at migration 36 | `crates/store/src/lib.rs:81-183`, `264-286` | Migration 37 onward: `machine TEXT NOT NULL DEFAULT 'local'` on `turns`, `audit`, `conversations`, `journal`, `memory_proposals`, `usage_hours`, `dictations`; `usage_logs` rebuilt with machine in its key; a policy consent's `subject` names its machine (open: see *What WSL-1 built*). Built as migration 37, with `usage_hours` rebuilt too; adding a column to `audit` under its append-only triggers works | App | 1 | M | High | A copy of the owner's real database migrates and every page still reads |
| K6 | Generated twins: `view.gen.ts`, `agents.gen.ts`, `labs.gen.ts` | `crates/core/src/view.rs:716-850`; `crates/agents/src/registry.rs:344` | Regenerated | App | 1 | S | Low | Their freshness tests pass |
| K7 | The diagnostic report, logs, space used | `app/src/doctor.rs:277-372` | A section per machine: state, bridge and hook versions, kernel, the login PATH's folders (no values of other variables) | App | 4 | S | Low | The report names the distro and its bridge version |
| K8 | Updates of the app | `app/src/update.rs` | After an update the bridge is updated at connect (A7) | App | 1 | (A7) | Low | Update the app with the distro running: sessions keep arriving |
| K9 | Uninstalling Vults | `app/installer/` | The uninstaller cannot reach a distro. Leftover hooks stay silent (rule 1); the docs give the removal steps | — | 4 | S | Low | After uninstalling, an agent in the distro runs with no delay and no output |
| K10 | The machine's identity | — | A machine's id is its distro name (Q7, decided): a deleted and recreated distro of the same name is the same machine | App | 1 | S | High | Unregister and recreate the test distro with the same name: its rules and policies answer there again, and *Forget this machine* removes them |

### L. Languages and docs

| # | Feature, today | Assumes the local machine | Change | Runs | Ph | Size | Risk | Validated by |
|---|---|---|---|---|---|---|---|---|
| L1 | Four languages, whole sentences | `crates/core/src/i18n.rs`; `ui/src/i18n/{pt-BR,es,zh}.ts` | Every new sentence in English, Brazilian Portuguese, Spanish and Simplified Chinese, in its PR; machine states and bridge error codes become sentences in the app | App | 1-4 | M | Low | `scripts/check-i18n.sh`; each machine state read in the four languages |
| L2 | Docs in English and Brazilian Portuguese | `docs/guide/`, `docs/reference/protocol.md`, `docs/reference/settings.md`, `docs/contributing/architecture.md`, `docs/contributing/windows-development.md`, `docs/safety.md`, `CLAUDE.md` | A guide page for WSL; the bridge in the protocol reference; files written in the distro in Settings and files; the layers table and `check-layers.sh`; safety (what crosses the stream); each with its translation | App | 1-4 | M | Low | `docs.yml` green; the guide followed on the fresh distro by someone who did not write it |

**113 rows** (A 9, B 22, C 15, D 16, E 17, F 8, G 3, H 5, I 4, J 2, K 10, L 2). Two are "not
applicable" by design (D15, H5) and are closed by this page.

## 4. Phases

Each phase ships behind the Lab `wsl` and is testable alone. The order is forced: the machine must
exist before anything can name one; the chat needs phase 2's folder checks and diffs; usage needs
the launcher of phase 3 for the CLIs' own account calls.

### Phase 0: spike on the fresh distro

Answers Q1 to Q4 and the *not verified* notes with throwaway code. It was meant to come before
any crate; WSL-2's groundwork was written first, around the three questions it touches (Q1, Q2,
Q14), so the spike now also runs the real bridge.

**Exit:** each answer written into this page.

### Phase 1: the bridge, the machine, the flock

Rows A1 to A9, B1 to B9, B14, B20 to B22, C0 to C13, K1 to K6, K8, K10.

**Exit test:** with the Lab on and the fresh distro enabled from Settings → Machines, install the
hooks of Claude Code and Codex (diff, click, backup). Start each in the distro: both perch with the
distro's name. A `PermissionRequest` is allowed from the island and the tool runs; another is
denied; a third expires and the agent asks in its terminal. *Always* answers the identical request
next time and no request on Windows. Kill the bridge: the next tool call in the distro is not
delayed. `wsl --shutdown`: the birds leave, Machines says *Stopped*; start the distro: they come
back without restarting Vults. Windows sessions behave as before, with the Lab on and off.

### Phase 2: git and files

Rows B12, B13, B18, D1 to D13, D16.

**Exit test:** a distro session's card shows repo, branch and the diff of an edit. A conversation
pointed at a distro folder (picked in the dialog) has a complete workspace bar; Uncommitted and
Branch match `git diff` in the distro; a commit and a push from Changes land; a worktree is added
and removed; `@` lists files; *Open in* opens the folder. Nothing in this phase runs `git.exe`
against the distro.

### Phase 3: the chat

Rows B11, B19, D14, E1 to E16.

**Exit test:** in a distro folder, a Claude Code turn and a Codex turn each run a command behind a
card, edit a file and reply; *Send now* steers a running Claude Code turn; Stop leaves no process
in the distro; an attachment dropped from Explorer is read; an engine switch hands the conversation
over; a project action runs in the distro; Zeca's `conversation_read` answers; `/continue` resumes
a session that ended; one ACP engine completes a turn.

### Phase 4: usage, plans and the rest

Rows B10, B15 to B17, C14, E17, F1 to F8, G1 to G3, H1 to H4, I1 to I4, J1, J2, K7, K9, and what
is left of L1 and L2.

**Exit test:** Cost shows the distro's tokens once; Plans shows the distro's Claude account with its
resets, and one banked reset is used; a dev server started in the distro opens from its card; jump
brings the distro's terminal forward; a card is answered from the phone; the guide exists in both
languages.

## 5. Definition of done and the owner's test plan

**Done** is every row of section 3 checked on a fresh distro with real accounts, each check
recorded (date, Windows build, WSL version, distro, app revision) in the PR that closes the
section. Then the Lab graduates.

Never use the owner's existing distro for this. Never test with a development build that repoints
the real `~/.claude` hooks on Windows without restoring them.

### Prepare

1. `wsl --install -d <a current Ubuntu> --name vults-test` (or import a clean image under that
   name). Create a normal user: a distro whose default user is root is a second run, later.
2. Inside it: `git`, `gh`, a version manager (mise or nvm) and Node through it, then the agents
   with their real sign-ins: Claude Code, Codex, OpenCode, Qwen Code, Copilot CLI, Cursor's CLI,
   Factory Droid, Kimi Code, Antigravity's CLI, Hermes Agent. An agent with no Linux build is
   written down as such, with its vendor's page, and its rows close as *not available on Linux*.
3. Clone one private GitHub repository twice: in the distro's home and on `C:\`. Add a scratch
   repository with no remote.
4. Install the Vults build under test from its installer, not from `tauri dev`.

### Walk

For each row, do what *Validated by* says and note pass or fail. The order that saves time:

1. **Machines** (A6, A7, K1, K10): enable `vults-test`; read every state by stopping, starting and
   shutting WSL down.
2. **Agents** (C0 to C13): for each agent, install, look at the backup, run it, answer a card,
   remove.
3. **Flock** (B1 to B9, B14, B20 to B22): one long Claude Code session and one Codex session;
   allow, deny, expire, *Always*, a policy, a question, a plan, a subagent, a kill.
4. **Rule 1** (A1): with Vults closed, with the bridge killed, and with the distro freshly booted
   and Vults not yet connected, time a tool call: no delay you can feel, no output.
5. **Git and files** (section D): on the clone in the distro, then on the clone under `/mnt/c`.
6. **Chat** (section E): Claude Code, Codex, then each ACP engine; attachments; a specialist.
7. **Activity** (section F), **Connections** (G), **Zeca** (H), **voice** (I), **phone** (J).
8. **Hard cases:** `[automount] enabled=false`; `[interop] enabled=false`; systemd on and off; a
   second distro enabled at once; a distro name with a space; the distro on WSL1 (must be refused
   with a sentence); Windows in each of the four languages of the app.
9. **Nothing regressed on Windows:** the R3 smoke with the Lab on.

## 6. Open questions

Decided by the owner on 2026-11-30 (each replaces what the map proposed where it differs):

- **Q3. Vults starts an enabled distro and holds it up.** Enabling a distro is the consent: Vults
  starts it with the app and keeps its bridge running. (The map proposed attaching only to a
  running distro.) What follows: the Machines row says the distro stays up and uses memory while
  Vults runs, turning the machine off there stops the bridge so WSL can stop the distro, and a
  start is at low priority with the cold-start timeout of section 2. This PC is also used for
  games, so the row needs a quick off.
- **Q5. `gh` is chosen per machine by the user.** Connections ask which machine's `gh` and login
  they use (this Windows or an enabled distro), in the connector's setup; the choice is saved with
  the connector and shown on its page. Decides G1 to G3.
- **Q6. The two binaries in the distro update without a new click** after the first consent, as
  the Windows hook does today.
- **Q7. A machine is identified by its distro name.** (The map proposed the registry GUID.) A
  distro deleted and recreated under the same name is the same machine: its rules, policies and
  project preferences answer there again. K10's validation changes to match, and Settings says so
  where a machine is removed, with a way to forget its rules.
- **Q9. `C:\proj` and `/mnt/c/proj` are one project.** (The map proposed two places.) The same
  Windows folder seen from a distro shares its project record, instructions, actions and roost
  with the Windows side; the path is translated to one key (the Windows form, through `wslpath`,
  never by building `/mnt/c` by hand). *Always* rules and policies still name the machine they
  answer on, since rule 2's exact rule is exact about where a command runs: this is the one part
  that stays per machine, and the UI says which machine a rule belongs to.
- **Q10. Root as the distro's default user is supported** as any user.
- **Q11. The usage and reset gates have one budget per machine.** (The map proposed one per
  feature.) The gate's feature key gains the machine, so a distro's reads never spend Windows'
  budget, and each machine has its own trace. *Built in WSL-10* for the features whose account
  lives on a machine (a plan's usage read, its banked resets, using one); every other feature
  stays one key, and the switches one per feature.
- **Q12. An agent with no Linux build closes its rows as *not available on Linux*,** with its
  vendor's page noted; the done rule allows exactly that and nothing else.

### Phase 0 results

Measured on 2026-11-30 on the owner's test distro: Arch Linux on WSL2 (kernel 6.18.58.1), systemd
on, a normal user (uid 1000), Claude Code 2.1.332 and Antigravity's CLI installed through mise. The
bridge and the hook were the static x86_64 musl binaries CI built from `main` (`dee86fb7`), copied
to `~/.vults/bin`. A script on Windows stood in for the app: it started the bridge with
`wsl.exe --distribution archlinux --cd ~ --exec /home/<user>/.vults/bin/vults-wsl` and answered its
frames; the hooks were the real `vults-hook`, run and timed inside the distro.

| Question | Answer, as measured |
|---|---|
| **Q1** socket path | The bridge bound `/run/user/1000/vults.sock` and `/tmp/vults-1000/vults.sock`, both `0600`. A hook with `XDG_RUNTIME_DIR` reached the first, a hook with it unset reached the second: both arrived. `wsl.exe --exec` did give the bridge the user's runtime folder here (systemd on). Not tried: a distro without systemd |
| **Q2** stdio and the round trip | The bridge's lines arrived whole, ASCII, LF-ended, with no banner or other noise before the hello (0 non-frame lines in three runs). Hello 70 ms after the spawn, the distro already running. A fire-and-forget hook took 2 ms in the distro (20 of 20), 20 at once took 10 ms in all, and the frame reached Windows within 1 ms of the connection. With a decision the app sent 150 ms after its `waiting`, the hook returned Claude Code's allow in 154 to 164 ms: 4 to 14 ms over the app's own time, against the 800 ms acknowledgement |
| **Q14** the app killed | After a forced kill of the Windows process (no pipe closed by hand) the bridge was gone and both sockets removed at the first look, 1.5 s later: the stream's end reaches it, and the 15 s watchdog is only the fallback. A clean close ended it in 8 ms (`stopped: InputClosed`, exit 0) |
| Rule 1 | With no bridge the hook printed nothing and exited 0 in 2 ms. A reply line the hook does not understand (the stand-in once sent an empty line after `waiting`) made it exit 0 with no output in 4 ms: the agent's own prompt takes over |

Also seen: the hello named the distro `archlinux`, user, home, `x86_64` and both sockets; a relayed
event carried the distro's working folder and its terminal's `DISPLAY` and `WAYLAND_DISPLAY` only
(**Q13**: no `WT_SESSION` reached a hook started through `wsl.exe`; a hook started from a Windows
Terminal tab was not tried). An argument that looks like a POSIX path is rewritten by Git Bash
before `wsl.exe` sees it (`MSYS_NO_PATHCONV=1` stops it): a trap for scripts only, the app spawns
`wsl.exe` directly.

Not measured: a cold start (the distro was not stopped, since the owner works in it), ARM, a distro
without systemd, and `[automount] enabled=false`. **Q8** (localhost forwarding) was measured
later, with WSL-11: Windows reached a distro's server at `localhost`, in 0.5 to 1.0 s for a
first connection ([what WSL-11 built](#what-wsl-11-built)).

Technical, answered by phase 0 (results above):

- **Q1. The socket path.** Do a bridge started by `wsl.exe -- <path>` and an agent's shell agree on
  `XDG_RUNTIME_DIR`, with and without systemd? If not: the bridge binds the fallback path too and
  the hook tries both, or one fixed path under the user's home. *Not measured. Built to hold
  either way:* the bridge binds every path the unchanged hook may compute. The spike reads which
  ones from the hello's `sockets`, and whether an agent's shell ever has a runtime folder that is
  not in the list.
- **Q2. Is `wsl.exe`'s stdio 8-bit clean** and unbuffered enough for a card's 800 ms
  acknowledgement, cold and warm? Measure the hook's round trip. *Not measured. The first half no
  longer matters:* frames are lines of ASCII. The second half is the spike's: if `wsl.exe` holds
  small writes back, no framing saves the acknowledgement.
- **Q4. Does the bridge link `crates/agents`** (and so bundled SQLite)? Yes keeps one
  implementation of installs, metrics and the scan, and needs a C toolchain per target: built in
  Linux CI, and on a developer's Windows with a cross linker or inside a distro. No keeps the
  bridge pure Rust and moves database reads to copies on Windows, which live metrics read too
  often for. Proposed: yes. *As built (WSL-4), neither whole:* the bridge links `agents` for the
  installer and stays pure Rust, SQLite being a feature it builds without. So the installs have
  one implementation and a Windows developer builds the bridge with `rust-lld` alone; the
  database reads (F4, B10) are the part of this question still open. *WSL-10:* the reads of
  files (the usage logs, the metrics of five agents) run in the bridge by the shared code; what
  is in a database (F4, and the metrics of OpenCode and Hermes) is the part left, and a copy on
  Windows is not taken as the answer for a database that holds conversations. *Answered by
  protocol 8: yes, whole.* The bridge links `agents` with SQLite (+1.2 MB, still static), CI's
  `linux-bridge` jobs install `musl-tools`, and a Windows developer builds its C with `zig cc`
  and links with `rust-lld` (WSL-10, F4).
- **Q8. Localhost forwarding:** does *Open* reach a distro's server in NAT and in mirrored mode? If
  not, whether an address by the distro's IP may pass `local_origin` (`app/src/runtime.rs:2326`).
  *Measured (WSL-11) on the test distro's default networking:* it does. Mirrored mode and
  `localhostForwarding=false` were not tried; *Open* finds out at each click and says so, and
  no address but this computer's loopback is opened.
- **Q13. Which terminal variables reach a distro** (`WT_SESSION`, VS Code's), for B16.
  *Partly answered* ([after WSL-11](#c14-and-b16-b17-after-wsl-11)): Windows Terminal puts
  `WT_SESSION:WT_PROFILE_ID:` in its children's `WSLENV`, and `WT_PROFILE_ID` was seen crossing;
  `WT_SESSION` from a real tab and VS Code's variables were not seen.
- **Q14. `wsl.exe` when the app is killed:** does the bridge always see stdin close, or does it
  also need a parent-death signal? *Not measured. Built to hold either way:* the bridge stops on
  the closed input and also after 15 s without the app's pings. The spike says which one fires,
  and whether 15 s of a bridge with no app (a hook waits its own 2 s at most) is short enough.
