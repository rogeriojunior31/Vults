# Foundation, chat v2 and specialist teams

The plan after [t3-parity.md](t3-parity.md) and [wsl.md](wsl.md), studied against current `main`,
`t3code`, `OpenMausBot` and the sibling app on 2026-12-03.

Why the order matters: `main` now ships nearly all of `t3-parity.md`, the WSL bridge and scheduled
runs, but `app/src/chat.rs` (7,735 lines), `ui/src/island/chat.ts` (4,655), `app/src/settings.rs`
(4,237), `ui/src/surfaces/settings/main.ts` (3,980) and `ui/src/bridge.ts` (1,509) grew around
hand-written IPC, 35 unsequenced event listeners, two parallel chat stacks (Zeca vs. specialists)
and three separate approval cards. Landing checkpoints, plan mode and specialist teams on top of
that would multiply subtle cross-surface bugs. **Section 1 fixes how the code communicates and sees
itself first**; Sections 2 to 4 build the features on top of that foundation.

## 0. Rules that hold for every step

Every task here obeys `CLAUDE.md`, `DESIGN.md` and Section 0 of [t3-parity.md](t3-parity.md):

1. **Never block an agent** (`vults-hook` exits 0 with empty stdout on any failure).
2. **A human decides every permission**: a click (600 ms arming), a signed answer from a paired
   phone, an exact *Always* rule, or a diffed policy accepted with a click. Destructive calls and
   agent questions always wait for a person in unattended or delegated runs; a deny always beats an
   allow; every decision is audited.
3. **Never write an agent's config** without a dated backup, a diff and a click.
4. **Secrets only in the OS keyring** (except the two in-memory sign-in reads documented in rule 4).
   No telemetry; every autonomous request goes through `app/src/gate.rs` with its own switch, daily
   budget and local trace.
5. **Four UI languages** (`en`, `pt-BR`, `es`, `zh`) and **mirrored English / Brazilian Portuguese
   user docs** in the same PR, with a `scripts/check-*.mjs` flow check.

---

## 1. Architecture, contracts and visibility (`ARCH`)

`crates/core` already has the right model: one inbox, pure `reduce(State, Input, now) -> Vec<Effect>`,
one `State::view()` and generated `ui/src/view.gen.ts`. Everything outside `core` drifted into 470+
`#[tauri::command]` / `app.emit` sites across 47 files. These six steps bring the rest of the app
onto one contract before larger features start.

| ID | Step | Where | Size |
|---|---|---|---|
| `ARCH-1` | **Generated wire contracts (`contracts.gen.ts`)**: generate command request/response types, `Settings` / `SettingsPatch` and a typed `EventMap` from Rust, checked for freshness in `cargo test` like `view.gen.ts`. Remove hand-copied 60-field inline types and reverse `import("./surfaces/...")` references from `ui/src/bridge.ts` | `app/`, `ui/src/bridge.ts`, `ui/src/contracts.gen.ts` | M |
| `ARCH-2` | **Sequenced `Watched<T>` channels**: one Rust publisher (`Snapshot { seq, data }` + `Delta { seq, patch }`) and one TypeScript `watch(channel, apply)` helper that subscribes before reading the initial snapshot, drops events with `seq <= snapshot.seq`, and returns a mandatory `dispose()`. Migrate the ~35 ad-hoc `listen()` channels and enforce disposal with `scripts/check-listeners.mjs` | `app/src/watch.rs`, `ui/src/watch.ts`, `ui/src/bridge.ts`, `scripts/` | M |
| `ARCH-3` | **Exhaustive `SettingsPatch` and modular Settings**: replace ~114 per-field `set_*` commands/emits in `app/src/settings.rs` with one `SettingsPatch` enum handled by an exhaustive `match` that declares webview scope (`SettingsOnly`, `CardHost`, `Any`), validation, runtime side effects and typed broadcast. Split `app/src/settings.rs` by domain and `ui/src/surfaces/settings/main.ts` into one module per page | `app/src/settings/`, `ui/src/surfaces/settings/` | L |
| `ARCH-4` | **One `ConversationRuntime` (`ActorId` + pure state projection)**: unify Zeca, specialist profiles and scheduled runs under one `ConversationKey` / `ActorId` and one command/event family instead of parallel `chat_*` and `specialist_chat_*` stacks. Replace the eight `Mutex`es inside `ChatInner` and DOM-reconstructed truth in `ui/src/island/chat.ts` with a pure Rust conversation state (`messages`, `activity`, `pending_cards`, `draft`, `queue`, `steer`, monotonic `seq`) that Quick and Nest render as dumb views. Split `app/src/chat.rs` (7.7k lines) and `ui/src/island/chat.ts` (4.6k lines) into focused modules. The model pick stays per actor by design: Zeca remembers one per project, a specialist runs its profile's model and a pick made in that conversation only | `crates/chat`, `app/src/chat/`, `ui/src/chat/` | L |
| `ARCH-5` | **One shared Decision Card owner (`ui/src/cards/`)**: replace the three diverging permission/question card trees (`ui/src/island/views.ts`, `ui/src/surfaces/nest/flock.ts`, `ui/src/island/chat.ts`) with one component owner. Includes: **pre-approval diff hunks** on `Edit`/`MultiEdit`/`Write`/`apply_patch` before clicking *Allow* (today cards only show `+N -M`), *Change plan...* in Nest Flock and Chat as well as the island, typed text-reply-to-deny working in specialist chats too (removing the `!this.opts.specialist` gap), and `1-9` option hotkeys across Island, Nest Flock and Chat | `crates/agents`, `crates/core`, `ui/src/cards/`, `island/`, `nest/` | M-L |
| `ARCH-6` | **Capability matrix, Flight Recorder and file-size ratchet**: forbid `if provider === "claude"` branches in orchestration and UI; each driver and surface declares a `Capabilities` struct in Rust (`plan_mode`, `accept_edits`, `steer`, `reply_with_text`, `checkpoints`, `mcp_tools`...), and a test generates `docs/dev/capabilities.gen.md` so every gap across engines and surfaces is visible on one page. Keep a bounded ring buffer of the last 200 transitions (`Command/Hook -> State -> Effect -> UI Event #seq`) in diagnostic reports / dev inspector. Add `scripts/check-file-size.mjs` so large files can only shrink, alongside `BUILD-1` | `crates/agents`, `crates/chat`, `app/`, `scripts/`, `docs/dev/` | M |

---

## 2. Chat, checkpoints and Settings v2 (`CHAT`)

Built on top of `ARCH-1..5`, closing the real remaining gaps from `t3code` and the best chat
ergonomics from `OpenMausBot`.

| ID | Step | Where | Size |
|---|---|---|---|
| `CHAT-1` | **Hidden-ref Git checkpoints and rewind**: before and after each turn in a Git folder, snapshot the tree using a dedicated scratch index under `<git-common-dir>/vults-checkpoints/` (`GIT_INDEX_FILE`) into hidden refs (`refs/vults/checkpoints/<conv>/<turn>`), through `crates/workspace`'s hardened `git` CLI (no `gix` in `workspace`, so static `musl` `vults-wsl` gets the exact same code; zero commits on the user's branch; clean-HEAD fast path; 14-day idle index cleanup). Offer *Rewind to here* on a turn: conversation-only anywhere, and **conversation + files only when `RestoreSafety` proves the checkout is an isolated worktree** with no other active conversation or live subagent (if the engine cannot roll back its session, refuse before touching disk) | `crates/workspace`, `crates/chat`, `app/src/chat/`, `ui/src/chat/` | L |
| `CHAT-2` | **Plan mode, `Accept edits` tier and `ProposedPlanCard` in Chat**: add *Plan* and *Accept edits* (between *Ask first* and *Full access*) to the composer's mode/access controls, clamped by `DriverCapabilities` (Claude `--permission-mode plan` / `acceptEdits` + `updatedPermissions` `setMode`; Codex/ACP mapped only where genuinely enforced). Render `ExitPlanMode` and proposed plans as `ProposedPlanCard`: collapsible preview, *Copy*, *Save to project...*, *Allow and accept edits*, and *Change plan...* | `crates/chat`, `app/src/chat/`, `ui/src/cards/`, `ui/src/chat/` | M-L |
| `CHAT-3` | **Work log v2 and calm status lines**: semantic grouped labels in `.chat-activity` (*Ran `cargo test`*, *Read 4 files*, `+N more`), folded *Superseded attempt* blocks on retries, a visibility setting (*All steps*, *Hide succeeded*, *Errors only*, *Zen*), and a 5 s anti-flicker hold on live status phrases in the flock list and chat header that clears immediately when the turn goes idle | `crates/core`, `ui/src/chat/`, `ui/src/surfaces/nest/` | M |
| `CHAT-4` | **Tri-state steer and double-Enter**: change `chat_steer` from `bool` to `SteerOutcome = Steered | Refused | Indeterminate`. Only `Refused` re-queues for the next turn; `Indeterminate` (pipe drop or turn completion race while in flight) never re-queues, preventing duplicate command execution. Pressing `Enter` a second time within 1.5 s on an empty composer steers the newly queued message into the running turn. Extend steer to ACP and Codex drivers that declare `Capabilities::steer` | `crates/agents`, `crates/chat`, `app/src/chat/`, `ui/src/chat/` | M |
| `CHAT-5` | **`/btw` side question, chat text size and rich tables**: `/btw <question>` opens an ephemeral tool-free answer anchored to the current turn (reads recent bounded context, takes no actions, never enters the main transcript, and can be promoted into a conversation fork). Add per-device chat text size (*Small*, *Medium*, *Large*) in Appearance, and local search, column sort and CSV export on Markdown tables over 8 rows | `crates/chat`, `app/src/chat/`, `ui/src/chat/`, `ui/src/surfaces/settings/` | M |
| `CHAT-6` | **Settings rows v2, Diff viewer v2, Git combo action and `when` shortcuts**: complete `SettingsRow` with a *Project override* badge (linked to the `projects` table), uniform lock-reason tooltips and a *Restore defaults* confirmation listing every changed setting as a diff; add side-by-side vs. stacked layout, ignore-whitespace and per-commit diffs to Changes; add a combined *Commit, push & PR* action that states why it is disabled and asks before pushing to the default branch (offering a new branch); make Nest shortcuts rebindable with `when` context expressions (`composerFocus && !turnRunning`) and conflict detection | `app/src/settings/`, `crates/workspace`, `ui/src/surfaces/nest/`, `ui/src/surfaces/settings/` | L |

---

## 3. Specialists, teams and repository runs (`SPEC`)

Today `specialist_ask` (`app/src/delegate.rs`) is one card, one specialist and a 12 KiB reply.
`OpenMausBot` and the sibling app show how to turn specialists into a real system — **kept strictly
inside Vults' human-gated rules** (no full-access default, no silent permission escalation, no agent
editing its own skills, profile or schedules without a diffed card and a click).

| ID | Step | Where | Size |
|---|---|---|---|
| `SPEC-1` | **Typed `Assignment` state machine and `TurnEvidence`**: move delegation orchestration into `crates/core` + `crates/store`: lifecycle (`queued`, `running`, `waiting`, `needs_input`, `completed`, `failed`, `cancelled`), typed outcomes (`done`, `stalled`, `budget`, `denied`, `expired`, `stopped`, `refused`), modes (`work`, read-only `consult` that cannot mutate, one-way `notify`), `done_when` criteria, and **app-observed `TurnEvidence`** attached to every return (commands run, files changed, tool errors, and `outward` writes so restart recovery never replays a turn that already acted externally). Enforce hard tree limits: max depth 4, no ancestor cycles, 5-failures-in-a-row circuit breaker, 2-no-progress / 3-same-error loop guard, 20-min monotonic stall limit, anti-injection `[From ...]` provenance headers, automatic caller wakeup on completion, and flock bird chips (*Sent to Reviewer* -> *Reviewer answered*) | `crates/core`, `crates/store`, `app/src/delegate.rs`, `ui/src/island/` | L |
| `SPEC-2` | ***Check before done*, second opinion and human-gated *Burst***: optional per-specialist *Check before done* (up to 3 check-and-fix rounds / 30 min using the `Reviewer` preset or a second-opinion engine with `swapRefusal` so an unavailable engine fails explicitly instead of silently falling back to the author's model; answers without a completed check carry `"Not checked: <reason>"`). Add a **Burst** proposal card for parallelizable tasks: shows the N slices and synthesis budget in preview, lets the user edit or cancel, and **runs nothing until the human clicks *Run*** | `crates/core`, `crates/chat`, `app/src/`, `ui/src/cards/` | L |
| `SPEC-3` | **Specialist teams with a lead (*one voice*) and cascading *Pause***: group specialists into project/domain teams with an optional team lead. Given a mission, the lead proposes a step plan (*who runs, in what order, and why*) as a card; on click, specialists run in sequence/fan-out passing bounded outputs, and **only the lead reports back** while members stay quiet (team folds in the list under the lead's color). Across teams (`TeamReach = Chiefs | Open | Closed`), cross-team hand-offs never inherit the caller's credentials, private folder or higher `ChatAccess`. Add **Pause** (one specialist, a team or all): stops active delegated work in cascade, refuses new assignments without routing around the paused specialist, and skips scheduled runs cleanly | `crates/core`, `crates/store`, `app/src/`, `ui/src/surfaces/nest/` | L |
| `SPEC-4` | **Ready-made repository specialists**: ship immutable presets built on existing worktrees, scheduled runs, `Unattended` caps and the network gate: *Night Shift* (fixes issues with a chosen label overnight), *CI Fixer* (diagnoses main-branch CI failures), *PR Reviewer* (first-pass review with local tests), *PR Triage* (sorts the open PR queue against `CLAUDE.md` into Ready / Needs work / Duplicate / Against rules / Can wait), *Deps & Security*, *Issue Triage*, *Ship Log*, *Release Prep*, and *Prod Watch* (zero-AI URL check). Every repo specialist runs in an isolated git worktree with **network off**; its output lands as a *prepared-write card* waiting for one click (*Open draft PR*, *Post review*, *Close duplicates* or *Discard*) | `crates/zeca`, `crates/workspace`, `app/src/routines.rs`, `crates/connectors`, `ui/src/surfaces/nest/` | L |
| `SPEC-5` | **Per-specialist tool/connector scopes and Routines v2**: add `ToolScope` selectors (`native:<name|*>` only on engines that enforce it, `mcp:<server>:<name|*>`, per-specialist MCP servers, `deny` beats `allow`, fail-closed, immutable to agents) and `ConnectorScopes` (`read | write` per connector/repo, read-only by default). Upgrade scheduled runs (`app/src/routines.rs`): `skip | queue` overlap with consecutive skips folded into one `missed` row, XML-fenced `<previous-run>` continuity (`2,000` chars, redacted, untrusted), `NOTHING NEW` quiet exit, cheap zero-AI pre-checks (git/GitHub snapshot cursors before waking a model), `after` chaining when another specialist finishes well, 1 h / 4 h failure spacing after 3 consecutive failures without disabling the task, and an optional 1-line auditable `learns` notebook per specialist | `crates/core`, `crates/store`, `app/src/routines.rs`, `app/src/specialist_*.rs` | L |
| `SPEC-6` | **Portable specialist and team folders**: export and import a specialist or team as a clean Git-friendly Markdown folder (`specialist.md` or `team.md` with YAML frontmatter + `skills/<name>/SKILL.md`), validated strictly on import: secrets redacted, history/local paths/accounts stripped, `ChatAccess` reset to *Ask first*, and all schedules imported **paused**. *Save as template* stays local/private by default | `crates/zeca`, `crates/store`, `app/src/profiles.rs`, `ui/src/surfaces/nest/` | M |
| `SPEC-7` | **Skills library: real templates, our skills, community packs, used on demand**. Three phases. **(a)** The three templates get full instructions (how to work, what to deliver, when to stop and ask), revision 2, each with its own skills pinned, and a sample task; a *Try it* button opens the specialist's chat with the task (or, for your own specialists, a short self-introduction) in the draft, never sent. Our built-in skills become real documents (steps and a definition of done, in English for the model; title and *when to use* translated). **(b)** A local library (`skills/<source>/<name>/SKILL.md`, frontmatter `name` + `description`, sibling `.md` references only): create and edit your own in the Nest, pin up to 8 per specialist, a saved profile snapshots their text. Delivered **on demand**: Claude Code gets a per-session plugin folder (`--plugin-dir`) built from the snapshot, so the CLI loads a skill only when it applies and the user's `~/.claude` is never read or written; other engines get the names and *when to use* in the brief and the text inline within the 32 KB budget until a `read_skill` tool lands. **(c)** Community packs (ponytail, Matt Pocock's skills, superpowers: MIT; caveman: Apache-2.0 with its NOTICE, its name used only nominatively) offered from a fixed catalog, each pinned to a commit and a SHA-256, downloaded on a click through `app/src/gate.rs` (`skill-packs`, its own budget and trace; the click is the switch), with the license shown and kept beside the files. **Text only**: scripts, hooks, plugin manifests, webhooks and agents files are never kept or run; an update comes with a newer pinned commit in a newer Vults and installs on a click; a skill never changes access, tools or connectors | `crates/zeca`, `crates/store`, `crates/chat`, `app/src/profiles.rs`, `app/src/gate.rs`, `ui/src/surfaces/nest/` | L |

---

## 4. Mascot, presence and polish (`POL`)

Complementing the existing `FF4.5`, `FB`, `K7` and `FF9e` roadmap entries:

| ID | Step | Where | Size |
|---|---|---|---|
| `POL-1` | **Hide Codex requests resolved by Codex's own automatic reviewer**: filter auto-reviewed Codex requests before opening a card on the island or Nest | `crates/agents/src/codex.rs`, `crates/core` | S |
| `POL-2` | **Rich Zeca interactions and layered outfits**: delayed eye tracking when the pointer is near the island, hover hearts (~1.9 s), click reactions (1 click annoyed, 3 clicks in 1.7 s dizzy), natural single/double blinks, and combinable hat + face accessory slots (`hat+face`) in `looks.rs` | `crates/core/src/looks.rs`, `ui/src/character/`, `ui/src/island/scene.ts` | M |
| `POL-3` | **Drop file onto a specific live session and live specialist status board**: list active watched sessions on the right of the island's drop card to deliver the dropped path straight to that session's terminal prompt; add a 4-column status view (*Asleep / At work / Waiting for your OK / Done today*) in Specialists | `crates/platform`, `app/`, `ui/src/island/`, `ui/src/surfaces/nest/` | M |
| `POL-4` | **Desktop perch companion and optional machine mood (`FF11`)**: let Zeca perch on the desktop and fly back to the island on an alert (respecting Wayland layer-shell and Windows overlay rules); if `FF11` is approved, read CPU/temperature/battery locally through `crates/platform` (Linux + Windows, zero network) with a hover explanation (*CPU 94%*) | `crates/platform`, `app/`, `ui/src/surfaces/` | L |

---

## 5. Explicit non-goals (never copy)

1. **`Full access` by default or unconfirmed local HTTP escalation**: violates Rule 2. Every new
   conversation, imported specialist and delegated run starts at *Ask first* (or the user's explicit
   capped choice).
2. **Agent self-mutation (*Apply at once + Undo*)**: specialists and leads never edit `SKILL.md`,
   profile instructions, `ToolScope`, team topology, scheduled tasks or app settings on their own.
   Any proposed change is a diffed card that waits for a human click (Rules 2 and 3).
3. **Silent permission inheritance across specialists/teams**: a caller with *Full access* never
   raises a specialist configured with less access.
4. **External LLM routing, Composio, cloud VMs, billing, Mail, WhatsApp or Telegram**: outside
   Vults' local-first desktop scope and Rule 4.
5. **Electron or Python/Node sidecars**: Rust + Tauri renderer only (`CLAUDE.md`, *Stack*).
