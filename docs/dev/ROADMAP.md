# Vults roadmap

**What is left, and nothing else.** One line per task, most urgent first inside each section. A
finished task is deleted from here in the PR that finishes it, and that PR adds its line to
[CHANGELOG.md](../../CHANGELOG.md).

`P0` blocks the next release · `P1` next · `P2` after · `P3` later or only if decided.
Size: `S` up to a day · `M` a few days · `L` a week or more (split before starting).
Detail, discussion and evidence go in the task's issue or PR, never here: if a line needs a
paragraph, it needs an issue (or a spec in `docs/dev/`).

The long specs this file replaced (plan-ui, plan-dictation, plan-every-agent, plan-github-luna,
plan-field-fixes, plan-connector-parity, plan-windows-functional-validation, the development
changelog) are archived at
[`497677d3`](https://github.com/rogeriojunior31/Vults/tree/497677d34a2b2ef75590930452896ba0a7bac4e8/docs/dev).
Completed `t3code` parity waves (`A`–`D`, `E0`, `S1`–`S9`, `F`, `I1`–`I4`, `I7`, `ADR 0007`) and
completed Windows/GitHub stabilization (`WIN-1`, `WIN-4`, `WIN-10`, `GH9-1`) are recorded in
[t3-parity.md](t3-parity.md) and [CHANGELOG.md](../../CHANGELOG.md).

## Where we are (2026-12-03)

- Released: **0.1.9** (tagged 2026-11-27; its draft release waits for the R3 smoke and the owner's Publish). Everything merged since is under *Unreleased* in the changelog.
- Next release: **0.1.10**, from current `main`.
- **Priority order, restructured on 2026-12-03** (planned in [next-foundation.md](next-foundation.md)):
  1. **Finish in-flight work and ship 0.1.10** (release smoke `R3`, native acceptance, remaining Windows `WIN-2..3, 5..8` and WSL `WSL-13`; `S10–S12` Scheduled tasks UI is landed).
  2. **Foundation and Chat v2 (`ARCH-1..6`, `CHAT-1..6` and `POL-2` done; `BUILD-1` crate split left)**: generated Rust-to-TS wire contracts, sequenced `Watched<T>` channels, exhaustive `SettingsPatch`, unified `ConversationRuntime`, shared tactile Decision Cards with pre-approval diffs and `ProposedPlanCard`, hidden-ref Git checkpoints + worktree rewind, Work log v2, tri-state steer, `/btw` + rich tables, Settings/Diff/Git v2, and Flock/Zeca interactivity are landed.
  3. **Specialists, teams and repository runs (`SPEC-1..SPEC-6`)**: typed `Assignment` state machine with `TurnEvidence`, teams with a lead (*one voice*) + cascading *Pause*, isolated zero-network repository specialists, routines v2 and portable Markdown packages.
  4. **Mascot, connectors and distribution**: `FF4.5` *What's new*, `POL-1, 3, 4`, `FB`, `K7`, `GH9-2..5`, SSH environments (`H`), mobile and signed updates.

---

## 1. Finish in-flight work and release 0.1.10

Rules for every release: [Releasing](releasing.md).

- [ ] S1-DOC · Add the unattended scheduled-run rules to `CLAUDE.md` rules 2 and 4 ([t3-parity.md](t3-parity.md) section 5, *Design*; owner's edit) · P1 · S
- [ ] R3 · Release smoke on an installed production package (not `tauri dev`): island Mini and Quick, session arrive/finish/fail, permission and question cards, one CLI and one API Chat turn, voice into the draft, GitHub row, every Nest tab, Settings, `/continue` and its Stop, spend and budget, Zeca off. Record date, desktop (KDE Wayland, X11) and revision in the release PR · P0 · S · Needs: VC6
- [ ] R3-SHOTS · Replace earlier-build README captures with release-candidate screenshots, sample data only · P0 · S
- [ ] REL-2 · Bump the four version files, rename *Unreleased*, tag, review the draft, publish, push the AUR PKGBUILD · P0 · S · Needs: R3, ACC-UX6

---

## 2. Native acceptance, Windows and WSL

### Acceptance waiting for a person

Implemented and tested; each closes only with a check in the running app, recorded in its PR.

- [ ] ACC-UX6 · Final desktop matrix: pending card ownership, Zeca off, 480 × 360, wide and short Nest, two displays and scales, minimize/restore, Wayland click-through · P0 · S
- [ ] FF1 · Moving the island between a 1× and 2× output on KDE keeps the birds whole and sharp · P0 · S
- [ ] VC4 · Command, clarification and failure states readable in light/dark, minimum and wide layouts · P0 · S
- [ ] VC6 · Three phrasings per voice command in PT and EN (media, volume, open app, flock navigation, project mute); off/failure/ambiguity/cancel; no Claude login needed; KDE Wayland and X11 · P0 · S · Needs: VC4
- [ ] DG-1 · Natural PT and EN dictation with drafts and cancellation · P0 · S
- [ ] DG-2 · Physical shortcuts, portal grants, focus change, editor and terminal insertion, question card filled by voice and sent by a click · P0 · S
- [ ] DG-3 · Release-to-delivery p95 under 2 s with Small on Vulkan · P0 · S
- [ ] DG-4 · Voice commands spoken for real: target, effect, undo (includes VC6) · P0 · S · Needs: VC6
- [ ] ACC-UX7 · Mini/Quick widths (Default, 560, 680, 760), Mini at 38 px, overflow to Nest Flock, keyboard, on KDE Wayland and X11 · P1 · S · Needs: ACC-UX6
- [ ] ACC-UX8 · Agent profiles: copy, edit, reload; a profile Chat with a live Claude Code turn and a card; transcripts stay apart from Zeca; light theme and 480 × 360 · P1 · S
- [ ] ACC-CODEX · One live Codex profile turn, resume, a changed login refused for an old thread · P1 · S · Needs: ACC-UX8
- [ ] ACC-MEET · Record, save, reopen, search, export (MD, SRT, VTT) and delete a consented meeting; no audio left behind · P1 · S
- [ ] ACC-DICTUI · Dictation workspace visual pass (Room, 480 × 360, Black and Light), keyboard and screen reader, destructive clicks on test data · P1 · S
- [ ] FF3 · A finish while looking at that terminal makes no sound or reveal on KDE Wayland and X11; a card still sounds · P1 · S
- [ ] FF5 · With Klipper running, a *Copied* dictation stays out of its history and still pastes · P1 · S
- [ ] DG-5 · Paid providers, after separate consent: cleanup, summary, realtime, spoken flock reads · P1 · S
- [ ] MF · Live metrics for Claude, OpenCode, Qwen, Hermes, Copilot, Kimi, Droid, Cursor compact and Antigravity status line · P1 · S each
- [ ] W2 · A Codex, Qwen and OpenCode shell card shows its working folder; then widen policy allows per agent with a test · P1 · M
- [ ] LC · Live checks: Codex card in its TUI; `/continue` Codex with both hooks; Antigravity with the real app; OpenCode plugin vs its own prompt · P1 · S each
- [ ] GHA · GitHub on a controlled repo: Connections controls, issue write, PR draft and review, Actions rerun, merge, each through its card · P1 · S · Needs: GH9-2
- [ ] ACC-ROUTINES · Walk S6–S9 in the running app with a real engine (done pose and notification on KDE Wayland and X11), and wire a notification's click to open the specialist's chat instead of only bringing the island up · P1 · S
- [ ] ACC-SPEECH · Walk K1–K3 in the running app: Zeca's unasked speech budget, return debrief in Quick's news slot, risk line, out-of-scope warning and *Answer several* read batching · P2 · S
- [ ] ACC-HANDOFF · One live turn each for Codex and an ACP engine to confirm `conversation_read` through Zeca's MCP server with real accounts · P2 · S
- [ ] ACC-PREVIEW · Walk B1 (*Open links in*) and B3 (Preview window behind Lab `preview`: two-webview layout on KWin, screenshot into chat on WebKitGTK and WebView2; macOS screenshot later) in the running app · P2 · M
- [ ] ACC-LIMITS · Walk T7 with one live usage limit per engine to confirm the words it fails with and the reset it reports (Claude Code's `|<epoch>`, Codex's `usageLimitExceeded`) · P3 · S
- [ ] X11c · Validate `specialist_ask` for Zeca in a WSL distro's folder with a real Claude Code and Codex turn (including a hand-off longer than 30 minutes), then graduate Lab `specialist-ask` · P2 · S

### Windows

- [ ] WIN-2 · Room and Settings native WebView pass: navigation, close/reopen, drafts, no stray click interception · P0 · M
- [ ] WIN-3 · Scale and placement at 100–200 %, short windows, monitor changes, physical input · P0 · M
- [ ] WIN-5 · Shortcuts: existing chords respected, conflicts visible, custom and disabled chords persist · P1 · S
- [ ] WIN-6 · Dictation and commands: readiness, latency, delivery, cancel, focus loss, clipboard restore, live speech · P1 · M
- [ ] WIN-7 · Platform capabilities audit: playback, app launch, files/URLs, notifications; unsupported paths named · P1 · M
- [ ] WIN-8 · Installer with source identity, update/restart, settings and models kept, Unicode paths · P1 · M
- [ ] WIN-9 · Still Linux-only: meeting recording, voice conversation, MCP agent questions, specialist GitHub tools, typing into terminals, terminal tabs/panes for *Open terminal* · P2 · L

### WSL

Agents inside a WSL2 distro, through a bridge in the distro: [wsl.md](wsl.md). **Done rule, set by
the owner on 2026-11-30: WSL support ships only when every row of its matrix is validated on a fresh
distro with real accounts; no subset is called WSL support.** Until WSL-13 everything stays behind
the Lab `wsl`.

- [ ] WSL-2 · `vults-wsl` bridge and bundled binaries: built and staged in `release.yml`; open: walk an installed Windows build enabling a distro with no environment variable set · P1 · S · Needs: WSL-1
- [ ] WSL-3 · Settings → Machines: built and tested; open: walk every state in light and dark at 480 × 360 in the running app · P1 · S · Needs: WSL-2
- [ ] WSL-4 · Hooks and CLI detection per distro: built and tested; open: walk in the running app and perform the first real install click · P1 · S · Needs: WSL-2
- [ ] WSL-5 · Flock, rules, policies and audit by machine: built and tested; open: phase 1 exit test · P1 · S · Needs: WSL-3, WSL-4
- [ ] WSL-6 · `crates/workspace` over the bridge: built and tested; open: walk in the running app, push with a real credential, CRLF checkout working-tree diff, large repo on a mounted Windows drive (~5 ms/file), Roosts page and shared instructions file for a distro · P1 · M · Needs: WSL-5
- [ ] WSL-7 · Path translation and *Open in* for a distro folder: built and tested; open: launch real editors, test a distro with `[automount]` off, phase 2 exit test · P1 · M · Needs: WSL-6
- [ ] WSL-8 · Chat CLIs through the bridge: built and tested with real Claude Code turns; open: walk in the running app, real Codex and ACP turns in a distro, terminal window launch, distro skills (D14) and titles by the conversation's own engine (E11) · P1 · M · Needs: WSL-7
- [ ] WSL-9 · Zeca's MCP server, specialist tools and `/continue` for a distro: built and tested; open: real `/continue` and real Codex/ACP MCP calls in a distro, phase 3 exit test · P1 · M · Needs: WSL-8
- [ ] WSL-10 · Usage scan, live metrics, Plans and banked resets per distro: built and tested with fixtures; open: walk in the running app, real accounts/resets/agent DBs in a distro, first CI `musl-gcc` build on both runners, owner check on rule 4 wording · P1 · M · Needs: WSL-9
- [ ] WSL-11 · Local servers, phone card binding, `gh`, roosts, dictation words, question MCP and diagnostics per distro: built and tested; open: walk in the running app, real signed-in `gh`, Android card, real agent through `--questions-mcp` · P1 · M · Needs: WSL-9
- [ ] WSL-12 · Bilingual WSL docs: written; open: walk the guide on a fresh distro by someone who did not write it (L2), sync limits with WSL-13 findings, green `docs.yml` · P1 · S · Needs: WSL-11
- [ ] WSL-13 · Acceptance: every matrix row walked on a fresh distro with real accounts ([wsl.md](wsl.md) section 5), recorded; then graduate Lab `wsl` · P1 · M · Needs: WSL-10, WSL-11, WSL-12

---

## 3. Foundation: build timings and crate split

`ARCH-1..6` and the debuginfo/linker/optional-`whisper` parts of `BUILD-1` are landed ([next-foundation.md](next-foundation.md) §1).

- [ ] BUILD-1 · Measure full build time and `target/` size with `cargo build --timings` (before vs. after the `line-tables-only`, `rust-lld` and optional `voice-whisper` changes), configure a shared compile cache across worktrees, and split `app` into smaller crates · P2 · M

---

## 4. Chat, checkpoints and Settings v2

`CHAT-1..6` are landed ([next-foundation.md](next-foundation.md) §2).

- [ ] M7f · The broader `vults-zeca` MCP for Codex through the installer · P2 · M
- [ ] I5, I6 · Tray icons per state and the app icon sharp at 16–512 px (needs the owner's look first: today both are Zeca in pixel art); refresh doc screenshots where icons changed ([t3-parity.md](t3-parity.md) §13) · P2 · M
- [ ] Z6f · OpenAI Responses API with native compaction, once testable with a key · P3 · M
- [ ] B4 · Agent access to the preview window through `vults-zeca` MCP (navigate, snapshot, click, type; each act a card unless covered by policy; Lab first), once decided by ADR ([t3-parity.md](t3-parity.md) §8) · P3 · L · Needs: ACC-PREVIEW

---

## 5. Specialists, teams and repository runs

Specified in [next-foundation.md](next-foundation.md) §3. Strictly human-gated under Rules 1–4.

- [x] SPEC-1 · Typed `Assignment` state machine in `crates/core` + `crates/store`: modes (`work`, read-only `consult`, `notify`), `done_when`, app-observed `TurnEvidence` (preventing post-restart replay of `outward` actions), depth-4 / 5-failure / loop-guard caps, `[From …]` provenance headers, automatic caller resume, and flock wire chips · P1 · L · Needs: ARCH-4, ARCH-5
- [ ] SPEC-3 · Specialist teams with a lead (*one voice*: proposed mission plan card, sequential/fan-out run on click, lead-only reporting, folded team view, cross-team credential/folder/access isolation) and cascading *Pause* (specialist, team or all) · P2 · L · Needs: SPEC-1
- [ ] SPEC-4 · Ready-made repository specialists (*Night Shift*, *CI Fixer*, *PR Reviewer*, *PR Triage*, *Deps & Security*, *Issue Triage*, *Ship Log*, *Release Prep*, zero-AI *Prod Watch*): isolated git worktree, network off, results waiting as prepared-write cards for one click · P2 · L · Needs: S10–S12, SPEC-1
- [ ] SPEC-5 · Per-specialist `ToolScope` (`native:` / `mcp:`) and `ConnectorScopes` (`read | write`), plus Routines v2 (`skip | queue` overlap with folded `missed` rows, XML-fenced `<previous-run>` continuity, zero-AI pre-checks, `after` chaining, 1 h / 4 h failure spacing, 1-line auditable `learns` notebook) · P2 · L · Needs: SPEC-1
- [ ] SPEC-6 · Portable specialist and team Markdown folders (`specialist.md` / `team.md` + `skills/`): secret/history stripping, *Ask first* reset, schedules imported paused, private *Save as template* first · P2 · M · Needs: SPEC-3
- [x] SPEC-7 · Skills library: full templates with pinned skills and a *Try it* sample (a), your own skills in a local library used on demand, Claude Code through a per-session plugin folder (b), community packs pinned to a commit and hash through the network gate, text only, no scripts or hooks (c) · P1 · L · Needs: SPEC-2
- [ ] LATER · Design pass first before scheduling: proposals from repeated denials (K5), Zeca as an ACP agent (K10), Studio library (UX9), scoped investigations (UX10) · P3

---

## 6. Island, Flock and mascot

- [ ] FF4.5 · What's new after an update: 1 to 4 items per version, four languages, a CI check · P2 · M
- [x] POL-1 · Hide Codex requests resolved by Codex's own automatic reviewer before opening a card ([next-foundation.md](next-foundation.md) §4) · P2 · S
- [ ] FF2 · Measure a minimized Nest's idle CPU on KDE Wayland; fix only if not near idle · P2 · S
- [ ] FB · Flock board animations, one PR each, matching the approved art: take-off/landing, turning, wire sag, per-species take-off, sex, age, bands, temperament, work animation, following, failure drop, visitors · P2 · L
- [ ] K7 · Zeca's mood (calm, alert, worried, celebrating) from attention, with reduced-motion stills · P2 · M
- [ ] POL-3 · Drop a file onto a specific live session from the island's drop card (4-column live status board *Asleep / At work / Waiting for your OK / Done today* in Specialists is landed) · P2 · M
- [ ] POL-4 · Desktop perch companion (flies back to the island on alerts) and, if `FF11` is approved, local machine mood via `crates/platform` (Linux + Windows, zero network) with hover tooltip · P3 · L
- [ ] Z5 · Find who holds ~110 MiB after the Nest closes; fix only if ours · P3 · S
- [ ] X9 · Open terminal on Hyprland, Sway, GNOME Wayland (needs a decision on a Shell extension), Ghostty and Alacritty tabs · P3 · M each
- [ ] FF9a · Island options: middle clock, custom sounds, keyboard chords in the open island, alerts from any session · P3 · S each
- [ ] FF9e · Shareable weekly recap image (`1080 × 1920`) and parity check with the sibling app · P3 · S

---

## 7. Agents

Every agent: a spike with `scripts/spike.sh`, a fixture, the installer, docs in both languages and a
CHANGELOG line. Every config write follows rule 3.

- [ ] FF9b · Verify against real sessions: Claude plan-ready card, session name from `/rename`, Antigravity questions, wrapper-started sessions · P2 · S each
- [ ] NEW-P2 · Cline CLI, Kiro CLI, a recorded real Cursor session, Amp, Pi, Hermes live turn · P2 · M each
- [ ] NEW-P3 · Lossless YAML writer then Goose; Crush, Grok Build, Muse Code; ACP rows for Goose, Auggie, Cline, Hermes · P3 · M each
- [ ] G1/G2 · An open reply for any tool (`--reply vults`, fixed allow/deny JSON, rules keyed by tool name, protocol VERSION 9). Decide first · P3 · L
- [ ] QW · Qwen `write_file` diff into hunks · P3 · S
- [ ] F4 · Public issues per agent from *Adding an agent*, on the maintainer's go · P3 · S

---

## 8. Dictation

- [ ] V5q · Speaker-disjoint annotated PT and EN material; labels stay a preview until the score passes · P1 · L
- [ ] FF6 · A second local engine (Parakeet TDT 0.6B v3): decide size, license and consent first, then engine choice, checked download, evals on both · P2 · L
- [ ] FF7 · Compare the CAM++ export; manual speaker merge and line move in Saved meetings · P3 · M
- [ ] FF9c · Names learned across meetings, behind the summary consent · P3 · M

---

## 9. Connections and remote environments

- [ ] GH9-2 · A controlled test repository and an end-to-end run of every flow · P1 · M
- [ ] GH9-3 · Docs in both languages: `gh` setup, host and account, tools, budgets, permissions, recovery, limits · P1 · M
- [ ] GH9-4 · Review rate and byte budgets before any new background request · P1 · S
- [ ] GH9-5 · A reviewer walks every external write path; CI green on Linux and Windows · P1 · S
- [ ] CP3–CP8 · GitLab and Gitea parity with GitHub: live reads, issue writes, PR writes, CI controls, merge, real-service acceptance (Gitea needs a test instance). Paused for Windows · P2 · L
- [ ] H · Environments ([t3-parity.md](t3-parity.md) §6): sessions and chat on other machines over SSH (`crates/remote`, `ssh -R` / `ssh -T`, reusing `MachineId`) · P3 · L · Needs: ARCH-4, WSL-13
- [ ] NOTION · Notion connector, after CP · P3 · L
- [ ] CZ · The Connections face for Zeca with a real source of state · P3 · M

---

## 10. Activity, distribution and mobile

- [ ] W9b · Cost of watched sessions: reconsider after U4 (the local usage scan covers most of it); what is left maps tokens to live sessions · P3 · M
- [ ] UPD · Signed updater with channels, after a signing key exists · P2 · L
- [ ] LANG · More UI languages; Arabic needs a right-to-left pass first · P3 · M each
- [ ] PKG · AppImage, Flatpak, macOS CI, Windows code signing · P3
- [ ] X7-MAC · macOS beta · P3 · L
- [ ] X6-BROWSER · A headless browser for Zeca with its own profile · P3 · L
- [ ] L2f-1 · Audit rows for pairing and revoke · P2 · S
- [ ] L2f-2 · Two phones racing on one card: the first wins, the second gets `Used`, with a test · P2 · S
- [ ] L3 · Android MVP (Kotlin/Compose over the Rust core): pair, flock, answer with a biometric Keystore key, UnifiedPush · P3 · L
- [ ] L4 · Handoff and Zeca's proposals from the phone · P3 · L · Needs: L3
- [ ] L5 · Service actions through connectors, refused after 5 minutes · P3 · L · Needs: L3

---

## 11. Deep memory, for every agent

One memory per project, fed by every agent's sessions and handed back to every agent. The plan,
the data, the per-agent table and each task's *done when* are in [memory.md](memory.md). Nothing
starts before `MEM-0`. The per-agent tasks (`MEM-15`, `MEM-32`, `MEM-40`) run beside the phases.

### Base

- [ ] MEM-0 · ADR 0009: how an item is saved, how memory reaches a watched agent, retention, WSL, the digest's model, *Clear history* (`D1`..`D6`), in both languages · P1 · S
- [ ] MEM-1 · `MemoryCaps` (read, pull, push) on every registry entry at today's truth, generated into `capabilities.gen.md` · P1 · S · Needs: MEM-0
- [ ] MEM-2 · One transcript model and a reader per agent in `crates/agents`; Claude Code and Codex move out of `app/src/session_transcript.rs` · P1 · M
- [ ] MEM-3 · Redaction covers what transcripts hold (tool output, bearer and JWT shapes, database URLs, `.env` lines), each with an eval case · P1 · S
- [ ] MEM-4 · Lab `deep-memory`, the three switches, gate feature `DIGEST` with a daily budget, the rows in Settings > Zeca · P1 · M · Needs: MEM-0
- [ ] MEM-5 · Vults' own model calls carry one folder and marker, and no reader reads them back · P1 · S · Needs: MEM-2

### Raw index (no model)

- [ ] MEM-10 · Migration: transcripts, their messages and a trigger-kept FTS index; 90-day prune; in *Clear history* · P1 · M · Needs: MEM-0
- [ ] MEM-11 · The floor: the hook's prompt and tool events become messages for an agent with no reader, where its payload carries the text · P1 · M · Needs: MEM-10
- [ ] MEM-12 · The scan loop: incremental by offset, idle, low priority, `outside` carried over · P1 · M · Needs: MEM-2, MEM-5, MEM-10
- [ ] MEM-13 · Recall fuses the index as one more list; hit@3 stays at 0.8 or more · P1 · M · Needs: MEM-10
- [ ] MEM-14 · Transcript hits in the Nest's records search and in `vults-zeca`'s `recall` · P1 · M · Needs: MEM-13
- [ ] MEM-15 · A reader per remaining agent (Antigravity, OpenCode, Qwen Code, Gemini CLI, Copilot CLI, Cursor, Factory Droid, Kimi Code, Grok Build, Hermes Agent): spike, fixture, reader, row · P2 · S to M each · Needs: MEM-2
- [ ] MEM-16 · A WSL distro's sessions: the bridge reads there and redacted text crosses · P2 · M · Needs: MEM-12

### Items

- [ ] MEM-20 · Migration: items, their sources, their FTS index and the digest cursor; in *Clear history* · P2 · M · Needs: MEM-10
- [ ] MEM-21 · `zeca::digest`: the prompt, the candidates, the operations (`add`, `confirm`, `supersede`, `close`) and their strict parse, in the prompt snapshots · P2 · M · Needs: MEM-0
- [ ] MEM-22 · Applying operations in one transaction: repeat guard, supersede with history, the user's own items untouchable · P2 · M · Needs: MEM-20, MEM-21
- [ ] MEM-23 · The digest loop: quiet sessions, the tail after the cursor, gate and budget, stop on a limit or three failures, one run · P2 · M · Needs: MEM-4, MEM-12, MEM-22
- [ ] MEM-24 · Evals: a golden set of expected items, injection through a transcript, redaction before the call · P2 · M · Needs: MEM-21
- [ ] MEM-25 · Nest > Memory > Items: by project and kind, source, edit, pin, drop, undo, corrections; `check-memory-items.mjs` · P2 · L · Needs: MEM-22
- [ ] MEM-26 · Recall ranks items above raw lines; vectors for items with local embeddings on · P2 · S · Needs: MEM-13, MEM-22

### Pull: every agent can ask

- [ ] MEM-30 · The read-only `vults-memory` MCP server (`memory_project`, `memory_search`, `memory_get`), budgets, untrusted marking · P2 · M · Needs: MEM-22
- [ ] MEM-31 · One writer for an MCP entry per config format, grown out of the questions entry (rule 3); Claude Code and Codex first · P2 · M · Needs: MEM-30
- [ ] MEM-32 · The entry for each remaining agent, with a spike of the tool called in a real session · P2 · S each · Needs: MEM-31
- [ ] MEM-33 · What was given to which agent, what helps, what is never used; unused items rank lower · P2 · M · Needs: MEM-30

### Push: agents are told

- [ ] MEM-40 · A spike per agent: does its hook take context at session start and at a prompt; the answer in its row · P2 · S each · Needs: MEM-1
- [ ] MEM-41 · Protocol 10: `Reply::Context` with a deadline of its own; nothing printed on any miss (rule 1); reference in both languages · P2 · M · Needs: MEM-40
- [ ] MEM-42 · The reply's path: formatter per agent, the server's handle, the WSL relay · P2 · M · Needs: MEM-41
- [ ] MEM-43 · `zeca::deliver`: gates, budgets, the per-session shown set; p95 under 50 ms · P2 · M · Needs: MEM-22, MEM-42
- [ ] MEM-44 · Lab `memory-context` and a switch per agent; `check-memory-context.mjs` · P2 · S · Needs: MEM-43
- [ ] MEM-45 · Evals: nothing for an unrelated prompt, no steering text delivered, no tainted item crosses · P2 · M · Needs: MEM-43

### Consolidation

- [ ] MEM-50 · Sleep promotes recurring items to proposals for the curated facts; never a write without the click · P3 · M · Needs: MEM-33
- [ ] MEM-51 · What the user keeps asking for becomes a skill proposal. Decide first · P3 · M · Needs: MEM-22
- [ ] MEM-52 · Guide and safety pages in both languages: what is read, kept and given, and how to turn off and clear each · P2 · M · Needs: MEM-30
- [ ] ACC-MEM · One live turn per agent: a fact said to one agent is found by another, by pull and by push where it has it · P2 · S each · Needs: MEM-32, MEM-44

---

## To decide

- B4 · Agent access to the preview browser (`vults-zeca` MCP): ADR before any step
- FF10 · Screen capture for agents (Screenshot portal to the clipboard): yes or no
- FF11 · Zeca reacts to the machine (CPU, temperature, battery): yes or no on tone
- X9-GNOME · Ship a GNOME Shell extension or not
- MEM-0 · Deep memory's six decisions ([memory.md](memory.md) section 3): each has a proposed answer waiting for the owner
- Wake word stays declined

## How to work a task

1. Read `CLAUDE.md`, `docs/contributing/architecture.md` and the rules that never bend.
2. One branch, one PR per task; tests first; docs, UI strings in four languages and pt-BR docs in
   the same PR.
3. Run *Before every commit* from `CLAUDE.md`, then a review pass.
4. In the same PR: delete the task's line here and add its line to `CHANGELOG.md`.
