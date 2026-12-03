# Vults roadmap

**What is left, and nothing else.** One line per task, most urgent first inside each section. A
finished task is deleted from here in the PR that finishes it, and that PR adds its line to
[CHANGELOG.md](../../CHANGELOG.md).

`P0` blocks the next release · `P1` next · `P2` after · `P3` later or only if decided.
Size: `S` up to a day · `M` a few days · `L` a week or more (split before starting).
Detail, discussion and evidence go in the task's issue or PR, never here: if a line needs a
paragraph, it needs an issue.

The long specs this file replaced (plan-ui, plan-dictation, plan-every-agent, plan-github-luna,
plan-field-fixes, plan-connector-parity, plan-windows-functional-validation, the development
changelog) are archived at
[`497677d3`](https://github.com/rogeriojunior31/Vults/tree/497677d34a2b2ef75590930452896ba0a7bac4e8/docs/dev).
Read them there when a task below names a step from them.

## Where we are (2026-11-27)

- Released: **0.1.9** (tagged 2026-11-27; its draft release waits for the R3 smoke and the owner's Publish). Everything merged since is under *Unreleased* in the changelog.
- Next release: **0.1.10**, from current `main`.
- Current focus, set by the owner on 2026-11-28: **what t3code does well, first** (the section below,
  planned in [t3-parity.md](t3-parity.md)); E0 (work that outlives the turn) comes next; then Windows
  functional validation and the rest. Further
  connector work (GitLab/Gitea CP3 onwards, Notion) waits.

## t3code first

Every id is a step in [t3-parity.md](t3-parity.md): what it does, where it goes, its size and its
rules. Its section 0 is the contract for all of them: the shared pieces built once, and the
checklist each step meets in its PR (layers, rules, states, four languages, look, tests, docs, the
running app). Done before this list: Labs (1), Chat folders (2), Settings pages, provider marks, the
Agents page and shorter copy (3).

**A. Quick wins** (no dependency outside their section)
- [x] T1 · New-conversation engine and model in Settings · P1 · S
- [x] X8b · One *Space used* line: models, meeting assets, the database, logs · P3 · S
- [x] Section 3, Providers 4-5 and Voice 4 · Models detail; version advisory; *Test model* · P2 · S-M

**A2. Settings over the work, not instead of it**
- [x] Settings as a modal over the main tabs (Flock, Chat, Dictation, Connections, Activity), as t3code opens its settings: the page under it stays where it was (draft, scroll, selection), Esc or the close button returns to it, and a deep link (`dictationvoice`, `about`…) opens the modal on that section. The Settings window and the Nest's Settings route become this modal; search, sidebar and pages are reused · P1 · M

**B. Connections: read, review and approve** (section 12)
- [x] C1, C2 · UI reads for an item; the detail pane (header, labels, body, timeline, linked PRs); moves the pane to `ui/src/pane.ts` · P1 · M
- [x] C3 · The Issues tab: involves me, state, sort, search, labels, grouped by repository · P1 · M
- [x] C4, C5 · Comment, close or reopen, labels, assignees, each a prepared-write card (built here) · P1 · S-M
- [x] C6, C7 · PR Summary and Timeline; review with Comment, Approve or Request changes · P1 · M
- [x] C8, C9, C10, C11 · Code tab with threads; inline comments and Resolve; viewed files; merge method and rerun · P2 · L
- [x] C12 · Docs and checks for each slice, in the slice's PR · P1 · M

**C. The chat as a workspace** (sections 9, 7, 10)
- [x] W1, W2 · The workspace bar: repo, branch chip, worktree list with *Chat here* · P1 · S-M
- [x] W3 + X2 · *Open in* the editors found on this computer (the editors table) · P1 · M
- [x] W4, W5 · Create PR from the chat (prepared-write card); Open PR, checks dot (*Open issue* waits for an issue linked to the conversation) · P1 · M · Needs: C4
- [x] T2 · Pin, archive (list and Unarchive), confirm delete (always asks; no setting to turn it off) · P1 · M · Needs: C2
- [x] X5, X6 · Ask about lines in Changes, quote a reply; *Work on this* from an issue or PR · P2 · M · Needs: C2
- [x] T3, T4, T5 · Titles by a model (Claude Code, Codex and API-provider conversations, each by the engine it talks to; live naming not yet run against a model); fork from a reply; search every conversation · P2 · M
- [x] X3, X13, X15 · The palette's themes and every Settings row (opened at that row); the pace word beside the % in the chat's model picker; Ctrl+B for the Chat's conversations panel and the Nest's keys in Keyboard shortcuts · P2 · S
- [x] X4, X9, X10, X12, X14 · Fallback when a plan is at its limit; *Open logs folder* and *Copy a report*; Quit asks while a turn runs; skills in the `/` menu; favorite models · P2 · S
- [x] W6 · Docs and checks for the bar · P1 · S

**D. Usage like t3code's** (section 11)
- [x] U4 · Local usage scan of Claude's and Codex's transcripts, per hour, model and token kind (replaces most of W9b) · P1 · L
- [x] U5 · Cost math: 1-hour cache writes, split by kind, savings, each figure's source (context tiers are not guessed from an hour's total: base rate) · P1 · M
- [x] U6 · The Usage page: Cost, Tokens, Limits; 24 h to 90 days; the SVG chart; tiles; table; limits with resets and pace · P1 · L · Needs: U4, U5, C2
- [x] U7, U8 · Retention, price overrides and aliases; docs and checks · P2 · M
- [x] U11 · Activity → Plans: a card per plan (mark, name, windows, exact resets, pace, projection, freshness, stale figures without pace, a minute's tick, unknown said), Codex's banked resets and the provider's own page; the usage chart stacked with a real scale, hover and keyboard readouts, not-kept days, share bars and a table for screen readers · P1 · L · Needs: U6
- [x] U10 · The scan reads OpenCode's database (a `time_updated` watermark) and Antigravity's conversations (protobuf metadata, re-read when changed); each priced by its vendor · P2 · M · Needs: U4

**E0. Work that outlives the turn** (section 14; next, set by the owner on 2026-11-29: subagents
end as *finished* on the island and die in the chat)
- [x] R1, R2 + R8 (hooks) · Held, not finished: a Stop with subagents running keeps the session *Delegating*; every agent's subagents counted (Copilot, Hermes `agent_id`; OpenCode child sessions; start from the subagent tool where there is no start event) · P0 · M
- [x] R4 · Claude's chat process outlives the turn: background subagents keep running (one activity row each, *Waiting on a subagent…*); Claude's own turn after them continues the reply; Stop ends all · P0 · L
- [x] R6 · A subagent's own steps folded under its row (Claude's `parent_tool_use_id`) · P1 · M
- [x] R5 · Codex and ACP: a subagent's thread or session no longer ends the turn or speaks in the reply; Codex's spawned agents show as *Agent* rows · P1 · M
- [x] R3 · The island and the Nest show each subagent and what it does · P1 · M
- [x] R7 · Conversations run side by side: opening another leaves the running one going (Zeca's chat; a specialist's still waits) · P1 · L
- [x] R8 · Engine fixtures (Claude background subagent after the root result, Codex child thread, OpenCode child session) and the guide · P1 · M

**E. Scheduled tasks** (section 5: the vultures that fly in, work and leave)
- [x] S1-S4 · Design (t3-parity section 5, *Design*), the Lab `scheduled-tasks`, the store (migration 40), the gate feature `ROUTINES` (48 runs a day). Open: CLAUDE.md rule 2 and 4's sentences, the owner's edit · P1 · M
- [x] S5 · A specialist's run on the wire with its own bird (closes UX8-PROJ) · P1 · M
- [x] S6-S7 · A run with no window (the hand-off's runtime, `Unattended`: access capped, destructive calls and questions wait, a card past its deadline fails the run), the scheduler (`app/src/routines.rs`: local time, DST, one missed run after a sleep, a busy specialist waited for), a minimal list in Settings → Chat & voice. Open: the walk in the running app with a real engine · P1 · L
- [x] S8-S9 · The flight in and out on the island (a run's bird stays done a few seconds, failed until seen; a click opens its chat); notifications, quiet while its chat is in view. Quick's Chat tab stays for specialists with Zeca off; island drops go to the specialist shown (folders refused). Built 2026-12-02, tested without a desktop (core tests, `scripts/check-quick-specialist.mjs`). Open: the walk in the running app (the done pose and the notification on KDE Wayland and X11), and a notification's click opening the specialist's chat (it brings the island up today) · P1 · M
- [ ] S10-S12 · Specialists, Scheduled tasks (editor with the vulture), the *Scheduled* mark, docs · P1 · L · Needs: C2

**F. Deeper work**
- [x] Section 4 steps 1 and 3 · The project record (store migration 38, by machine and root) with pin and archive on a project's heading in Recent's *By project* · P2 · M
- [x] Section 4 step 7 · Project actions: a name, a command and an icon per folder in the Project tab, quick buttons in the Chat's bar (a menu past three); each runs only on a click, after its command is shown, in a terminal opened in the folder · P2 · M
- [x] Section 4 step 8 · A worktree per conversation: *In a new worktree…* (and *New worktree…* in the branch chip) shows the folder and `vults/` branch, then `git worktree add` on a click; a send into a checkout another turn works in waits with *Continue in a new worktree*; delete offers removing a worktree Vults made, only when clean · P2 · L
- [x] Section 4 step 6 · git-backed Changes: *Uncommitted* and *Branch* (against its base) beside *This conversation* · P2 · S
- [x] Section 4 step 7 · Project actions proposed by a repository's `.vults/actions.json`: a diff in the Project tab, kept only on Accept, proposed again when a command changes · P2 · S
- [x] Section 4 step 9 · Push from the forge bar, after a confirmation, through the GitHub gate; commit and push audited (commit from Changes and Create pull request were already there) · P2 · S
- [x] Section 4 step 5 · The handoff on reopening: a conversation whose engine is no longer here (CLI removed, Labs engine off) goes on with the engine for new conversations, or Claude or Codex, through the same handover as a switch; *Continue in a new conversation* in the Conversations menu, linking back by title, its first turn carrying the old one's handoff · P2 · S
- [x] Section 4 step 4 · Handoff v2: each engine keeps its session in a conversation it leaves and hears only what was said since on its return; tool outcomes in short; the budget from the target model's context; Claude Code reads the lines left out with Zeca's read-only `conversation_read` (its MCP server is told the conversation's id by the app, a page of 50 lines, redacted) · P2 · M
- [x] Section 4 step 2 · Project instructions: the side panel's Project tab, joined to Zeca's fixed context as the user's words (the project record of step 1 stays per folder in Settings) · P2 · S
- [x] Section 4 step 7 · Commit from Changes: message, confirmation over a fresh read, mark-checked (push and PR stay with the forge bar) · P2 · S
- [x] Section 4 step 3 · Recent by project: a group per folder, *+* for a new conversation there (by folder; the project record of step 1 later) · P2 · S
- [x] Section 4 review fixes · Commit from Changes refuses a diff that left files out; the handoff quotes text so it cannot close itself or speak as the user; continued and forked conversations keep the outside taint; a reopened conversation keeps its project instructions with the memory off; a worktree is not removed with ignored files or another conversation in it; worktrees share their repository's instructions and actions, and Recent groups them under it; Push offered for commits ahead, beside an open pull request; *Continue in a new conversation* in the Nest's Recent; the Project tab cannot erase unread instructions; a compact workspace bar under 600 px; quick actions named for screen readers · P2 · M
- [x] Section 4 · Code: the project record's remaining fields (store migration 39: title, default engine, model and effort, instructions, actions and the per-folder picks, folded in once from `settings.json`); the Project tab edits the defaults and a new conversation in the project starts with them · P2 · L
- [ ] Section 4 · One live turn each for Codex and an ACP engine to confirm `conversation_read` through Zeca's MCP server (every CLI engine gets it now; Codex's approval form is from its schema, not yet from a real call; needs real accounts) · P2 · S
- [x] X7 · Steer a running turn: *Send now* on a queued message, Claude only (stream-json `priority: next`, read back by `--replay-user-messages`) · P2 · M
- [x] X11 · Zeca hands a task to a specialist (Labs): `specialist_ask` · P2 · M
- [x] X11b · `specialist_ask` for Zeca on Claude Code and Codex (the host tool relay beside `vults-zeca`) · P2 · M
- [ ] X11c · `specialist_ask` for Zeca in a WSL distro's folder (the relay published there), then out of Labs. Built 2026-12-02: his turn's config in the distro names `vults-zeca` and `vults-specialist`, each under its own relay word (no protocol change), and Claude Code's idle limit on a silent MCP call is raised for his turns to the card plus the run. Open, and why the Lab stays: the walk in the running app, a real Claude Code and Codex turn through the relay in a distro (only fakes and the stand-in were run), and a hand-off longer than 30 minutes on a real Claude Code · P3 · S · Needs: X11b
- [x] B2 · A session's local servers on its card, *Open* where links open (B1) · P2 · M
- [x] B1 · *Open links in* (Settings → General): the system browser or the preview window, Ctrl+click always the system one; cards' and alerts' links, an issue's *Open in GitHub* and B2's *Open* follow it. Built 2026-12-02, tested without a desktop (`scripts/check-preview.mjs`, the settings' Rust tests). Open: the walk in the running app · P2 · S
- [ ] B3 · Preview window behind the Lab `preview`: address bar, back and forward, reload, *Open in browser*, *Screenshot into the chat*; http(s) only, never the app's own origin, the page in no capability (no IPC), incognito, no downloads, no agent. Built 2026-12-02, its URL filter and bar tested without a desktop; back and forward greyed out without history, from WebKitGTK's and WebView2's own history (`check-preview.mjs`). A Ctrl+click on the island reads as a plain click on Wayland while the island has no keyboard (documented in the guide). Open: the walk in the running app (the two webviews' layout on KWin, the screenshot on WebKitGTK and WebView2), macOS's screenshot · P3 · L
- [x] T7 · Resume after a usage limit (Lab `resume-after-limit`): *Resume when it resets* at the engine's own reset, one wait per conversation, cancelled by Stop, quitting or Zeca off; settling idle conversations after the days chosen · P3 · L
- [ ] T7 · One live limit with each engine to confirm the words it fails with and the reset it reports (Claude Code's `|<epoch>` form, Codex's `usageLimitExceeded`); a reset only in words ("resets 3pm") is not read · P3 · S

**G. Icons across the whole app** (section 13, after A to F so each surface is redrawn once)
- [x] I1 · Inventory and a check against new hand-drawn icons and glyphs (`scripts/check-icons.mjs`, its floor in `icons-baseline.json`) · P1 · S
- [x] I2, I3, I4 · The island, the Nest, the widget, the dictation overlay and Settings leftovers in Lucide and marks (no glyph icon left; the drop border and the usage chart stay drawn) · P1 · M
- [x] I7 · DESIGN.md's icon rule with its sizes and the check · P2 · S
- [ ] I5, I6 · Tray icons per state, the app icon at every size (needs the owner's look first: today both are Zeca in pixel art); doc screenshots where icons changed · P2 · M

**H. Environments** (section 6): other machines over SSH, after F · P3 · L

**To decide first (ADR):** U9, using a plan's banked resets from inside Vults: proposed in
[ADR 0007](../adr/0007-plan-resets.md) (Codex through its CLI next; Claude's would need the CLI's
token sent to Anthropic, so it waits); B4, agent access to a preview browser.

## Now (after t3code first)

1. WIN · Windows functional validation (below)
2. Native acceptance of merged work: FF1, FF3, FF5, VC4, VC6
3. ACC-* and DG-* acceptance passes
4. R3 release smoke, then REL-2

## Release 0.1.9

Rules for every release: [Releasing](releasing.md).

- [ ] R3 · Release smoke on an installed production package (not `tauri dev`): island Mini and Quick, session arrive/finish/fail, permission and question cards, one CLI and one API Chat turn, voice into the draft, GitHub row, every Nest tab, Settings, `/continue` and its Stop, spend and budget, Zeca off. Record date, desktop (KDE Wayland, X11) and revision in the release PR · P0 · S · Needs: VC6
- [ ] R3-SHOTS · Replace earlier-build README captures with release-candidate screenshots, sample data only · P0 · S
- [ ] REL-2 · Bump the four version files, rename *Unreleased*, tag, review the draft, publish, push the AUR PKGBUILD · P0 · S · Needs: R3, ACC-UX6

## Acceptance waiting for a person

Implemented and tested; each closes only with a check in the running app, recorded in its PR.

- [ ] ACC-UX6 · Final desktop matrix: pending card ownership, Zeca off, 480 × 360, wide and short Nest, two displays and scales, minimize/restore, Wayland click-through · P0 · S
- [ ] ACC-UX7 · Mini/Quick widths (Default, 560, 680, 760), Mini at 38 px, overflow to Nest Flock, keyboard, on KDE Wayland and X11 · P1 · S · Needs: ACC-UX6
- [ ] ACC-UX8 · Agent profiles: copy, edit, reload; a profile Chat with a live Claude Code turn and a card; transcripts stay apart from Zeca; light theme and 480 × 360 · P1 · S
- [ ] ACC-CODEX · One live Codex profile turn, resume, a changed login refused for an old thread · P1 · S · Needs: ACC-UX8
- [ ] ACC-MEET · Record, save, reopen, search, export (MD, SRT, VTT) and delete a consented meeting; no audio left behind · P1 · S
- [ ] ACC-DICTUI · Dictation workspace visual pass (Room, 480 × 360, Black and Light), keyboard and screen reader, destructive clicks on test data · P1 · S
- [ ] FF1 · Moving the island between a 1× and 2× output on KDE keeps the birds whole and sharp · P0 · S
- [ ] FF3 · A finish while looking at that terminal makes no sound or reveal on KDE Wayland and X11; a card still sounds · P1 · S
- [ ] FF5 · With Klipper running, a *Copied* dictation stays out of its history and still pastes · P1 · S
- [ ] VC4 · Command, clarification and failure states readable in light/dark, minimum and wide layouts · P0 · S
- [ ] VC6 · Three phrasings per voice command in PT and EN (media, volume, open app, flock navigation, project mute); off/failure/ambiguity/cancel; no Claude login needed; KDE Wayland and X11 · P0 · S · Needs: VC4
- [ ] DG-1 · Natural PT and EN dictation with drafts and cancellation · P0 · S
- [ ] DG-2 · Physical shortcuts, portal grants, focus change, editor and terminal insertion, question card filled by voice and sent by a click · P0 · S
- [ ] DG-3 · Release-to-delivery p95 under 2 s with Small on Vulkan · P0 · S
- [ ] DG-4 · Voice commands spoken for real: target, effect, undo (includes VC6) · P0 · S · Needs: VC6
- [ ] DG-5 · Paid providers, after separate consent: cleanup, summary, realtime, spoken flock reads · P1 · S
- [ ] MF · Live metrics for Claude, OpenCode, Qwen, Hermes, Copilot, Kimi, Droid, Cursor compact and Antigravity status line · P1 · S each
- [ ] W2 · A Codex, Qwen and OpenCode shell card shows its working folder; then widen policy allows per agent with a test · P1 · M
- [ ] LC · Live checks: Codex card in its TUI; `/continue` Codex with both hooks; Antigravity with the real app; OpenCode plugin vs its own prompt · P1 · S each
- [ ] GHA · GitHub on a controlled repo: Connections controls, issue write, PR draft and review, Actions rerun, merge, each through its card · P1 · S · Needs: GH9-2

## Windows

- [x] WIN-1 · Startup and lifecycle: single instance, owned child processes stop, closed sessions retire · P0 · M
- [ ] WIN-2 · Room and Settings native WebView pass: navigation, close/reopen, drafts, no stray click interception · P0 · M
- [ ] WIN-3 · Scale and placement at 100–200 %, short windows, monitor changes, physical input · P0 · M
- [x] WIN-4 · Agents and hooks: CLI discovery, launchers with spaces, install/status, pipe events, stale sessions · P0 · M
- [x] WIN-10 · The island on the taskbar, top or bottom: centered or beside the status icons, above it but under a full-screen app · P1 · M
- [ ] WIN-5 · Shortcuts: existing chords respected, conflicts visible, custom and disabled chords persist · P1 · S
- [ ] WIN-6 · Dictation and commands: readiness, latency, delivery, cancel, focus loss, clipboard restore, live speech · P1 · M
- [ ] WIN-7 · Platform capabilities audit: playback, app launch, files/URLs, notifications; unsupported paths named · P1 · M
- [ ] WIN-8 · Installer with source identity, update/restart, settings and models kept, Unicode paths · P1 · M
- [ ] WIN-9 · Still Linux-only: meeting recording, voice conversation, MCP agent questions, specialist GitHub tools, typing into terminals, terminal tabs/panes for *Open terminal* · P2 · L

## WSL

Agents inside a WSL2 distro, through a bridge in the distro: the map is [wsl.md](wsl.md) (decision,
protocol, the feature matrix, phases, test plan, open questions). **Done rule, set by the owner on
2026-11-30: WSL support ships only when every row of its matrix is validated on a fresh distro with
real accounts; no subset is called WSL support.** Until WSL-13 everything stays behind the Lab `wsl`.

- [x] WSL-0 · Spike on a fresh distro (Arch, systemd): the socket paths, `wsl.exe` stdio and a hook's round trip (2 ms, 4 to 14 ms over a decision), the bridge gone 1.5 s after a killed app; results in wsl.md, *Phase 0 results*. Left to later entries: a cold start, a distro without systemd, ARM · P1 · S
- [x] WSL-1 · The machine, first-class: `MachineId` on sessions, rules, policies, project prefs, the view, `Incoming`, the store (migration 37) and `settings.json`; everything is `local`, nothing behaves differently (phase 1) · P1 · L · Needs: WSL-0
- [ ] WSL-2 · The bridge `vults-wsl`: hook relay with ack-then-decide unchanged, hello and versions, same-user socket; the supervisor per distro with its states; Linux binaries built in CI and bundled in the Windows installer (phase 1). Built and run on the test distro through the real supervisor's `run` ([groundwork](wsl.md#what-wsl-2s-groundwork-built), [the rest](wsl.md#what-this-slice-built)). The Windows installer carries both pairs with their sums since 2026-12-02 (release.yml's `linux-bridge` job, `scripts/stage-linux-bridge.mjs`, `app/tauri.bundle.windows.json`, checked in the payload by `scripts/bundle-windows.mjs`). Open: an installed build enabling a distro with no variable set, walked on a real install · P1 · L · Needs: WSL-1
- [ ] WSL-3 · Settings → Machines: distros found, enable on a click, copy and update of the two binaries, every state readable, the Lab `wsl` (phase 1). Built 2026-11-30 and tested ([what it built](wsl.md#what-this-slice-built)); open: the walk in the running app (every state read in light and dark, at 480 × 360). Built since, with WSL-11 ([what it built](wsl.md#what-wsl-11-built)): the machine on the Approvals and Projects rows, *Forget this machine* revoking its policies too · P1 · M · Needs: WSL-2
- [ ] WSL-4 · Hooks installed in the distro for every agent (diff, dated backup, click, Codex trust read only), CLI detection with the login shell's PATH, doctor and Agents rows per machine (phase 1). Built 2026-12-01 and tested, on the real distro with a throwaway home ([what it built](wsl.md#what-wsl-4-built)): one installer for every machine (`vults_agents::install`), the bridge's `config.status`, `config.preview`, `config.apply` and `which` at bridge protocol 2, the app's requests behind the hook frames, the commands by machine with their audit line, and a connected distro's agents on Settings → Machines with Install, Update and Remove. Open: the walk in the running app and the first real install (the owner's click). Built since, with WSL-11: a CLI's version and the doctor's rows per machine (`cli.versions`, on the real distro with a fixture CLI), the Agents page grouped by machine, an agent with no Linux build listed as *Not available on Linux* (none is today) · P1 · M · Needs: WSL-2
- [ ] WSL-5 · The flock for distro sessions: the machine in the session key and the UI's commands, cards, questions, plans, *Always* rules and policies by machine (a distro policy's consent subject), the audit, presence and jump by machine, machine labels in four languages; phase 1's exit test. Built 2026-11-30 ([what it built](wsl.md#what-this-slice-built)): the key, the commands, the card's binding, the pid readers, the labels, a machine gone retiring its sessions. Open: phase 1's exit test. Built since: presence of a distro's process (`proc.alive`), and with WSL-11 a distro policy's consent subject (`wsl:<distro>:<folder>`, the machine chosen in the policy editor and named in the diff accepted) and the machine on the Audit rows · P1 · M · Needs: WSL-3, WSL-4
- [ ] WSL-6 · `crates/workspace` out of `app/src/folder.rs`, run by the bridge: repo and diff on a card, Changes, commit, push, worktrees, the workspace bar, `@`, the folder picker (phase 2). Built 2026-12-01 and tested, on the real distro with throwaway repositories ([what it built](wsl.md#what-wsl-6-and-wsl-7-built)): one implementation for every machine (`vults-workspace`), the bridge's `repo.*`, `files.search` and `files.stat` at bridge protocol 4, every command that takes a folder routed by it (a distro session's machine, or a conversation's `\\wsl.localhost\…` folder), the audit lines by machine, and one sentence when a distro cannot be asked. Open: the walk in the running app; a push with a real credential; the working-tree diff on a CRLF checkout (it lists every file, here and on Windows); a large repository on a mounted Windows drive (about 5 ms a file); the Roosts page and the shared instructions file for a distro · P1 · L · Needs: WSL-5
- [ ] WSL-7 · Path translation both ways, *Open in* and *Open folder* for a distro folder; phase 2's exit test. Built 2026-12-01 and tested ([what it built](wsl.md#what-wsl-6-and-wsl-7-built)): `path.translate` by the distro's own `wslpath`, kept per mount root, null for a drive that is not mounted; *Open in* per editor (a WSL window for VS Code, Insiders, Cursor and Windsurf, the network path for the others and the file manager); *Open folder* and a changed file for a distro session; a mounted Windows folder keyed as its Windows project (Q9). Open: no editor was started (the arguments are tested, not the editors); a distro with `[automount]` off; phase 2's exit test · P1 · M · Needs: WSL-6
- [ ] WSL-8 · The chat CLIs through the bridge: the `Launcher`, Claude Code, Codex and ACP drivers, engines, models and sign-in per machine, attachments copied into the distro, project actions (phase 3). Built 2026-12-01 and tested, on the real distro with four real turns of Claude Code ([what it built](wsl.md#what-wsl-8-and-wsl-9-built)): bridge protocol 5 (`proc.*` with credit both ways, `own.put`, `own.clear`), the `Launcher` under every driver with the choices by operating system following the machine, a conversation in a distro folder run by the distro's CLI, its attachments copied into `~/.vults/inbox/` there, the engines, models and sign-in of the distro, policies and audit lines by machine, project actions and sign-in in a terminal of the distro. Open: the walk in the running app; a real Codex and ACP turn in a distro (the test distro has neither); a clean Codex and specialists in a distro folder (built with protocol 13, after the owner's decision to carry this computer's Codex sign-in into the distro in memory at the moment of use: [what it built](wsl.md#what-protocol-13-built)); the terminal window itself (the script and arguments are tested, no window was opened); skills of a distro (D14); titles by the conversation's own engine (E11) · P1 · L · Needs: WSL-7
- [ ] WSL-9 · Zeca's MCP server, the specialists' tools and `/continue` for a distro; phase 3's exit test. Built 2026-12-01 and tested ([what it built](wsl.md#what-wsl-8-and-wsl-9-built)): `vults-wsl --mcp-relay` and the `relay.*` frames, the app answering as Zeca's server for the conversation it gave the word for (on the real distro: the relay binary started from the config the bridge wrote, answered by the app), `/continue` of a distro's session through the launcher. Open: a real `/continue` in a distro, phase 3's exit test. Built since, with WSL-11: Zeca's tools for Codex and the ACP engines in a distro (`chat.servers`, the relay named from its file with the word on no command line; run on the real distro up to the app's answers, not with a real Codex or ACP agent). Judged not to build there, with the reason in wsl.md: the specialists' tools (built since, with protocol 13), and the question MCP (built since for an agent in a distro, through its own relay: see WSL-11) · P1 · L · Needs: WSL-8
- [ ] WSL-10 · Usage scan, live metrics, Plans and banked resets read where each account lives (phase 4). Built 2026-12-02 and tested, on the real distro with a throwaway home and made-up accounts ([what it built](wsl.md#what-wsl-10-built)): bridge protocol 6 (`usage.logs`, `usage.read`, `metrics.prices`, `metrics.read`, `account.claude`), the scan of a distro's Claude Code and Codex logs counted under its machine, the live metrics of the agents that keep them in files, a distro's plans on their own cards with Use a reset, Claude's banked resets with the sign-in read there for the call (ADR 0007), a distro session's cost in the day's spend, a turn kept with its machine and listed under its distro, and the gate's budgets and traces per machine (Q11); then bridge protocol 8 (`usage.dbs`, `usage.db`): the bridge links SQLite and reads OpenCode's and Antigravity's databases and the live metrics of OpenCode and Hermes where they are, only numbers crossing (F4, B10), proven on the real distro with made-up databases. Then, by tests: a journal line kept with its machine (F2), *Clear history* leaving no distro row (F8), the recap and the day's summary naming a distro's project apart, Cost filtered by machine once a distro has usage, and a chat turn's trace and cost under the distro its folder is in. Open: the walk in the running app; a real account on either side (a real Codex or Claude read in a distro, a reset read or used); a real agent's database in a distro; the first CI build of the bridge with `musl-gcc` on both runners; the owner's word on rule 4 naming a distro's Claude Code · P1 · L · Needs: WSL-9
- [ ] WSL-11 · The rest of the matrix: local servers, jump and focus, the phone's card binding, Connections' `gh`, memory roosts, dictation words, the question MCP, diagnostics (phase 4). Built 2026-12-02 and tested, on the real distro with fixtures only ([what it built](wsl.md#what-wsl-11-built)): bridge protocol 7 (`cli.versions`, `machine.diag`, `net.listens`, `chat.servers`, `files.words`), a distro session's local server tried from both sides before it opens (localhost forwarding measured: reached), the distro named on the phone's card, Connections' `gh` chosen per machine on Settings → Machines, a distro session in its roost with the roost's one memory, the project's words for dictation read in the distro, the doctor and the diagnostic report per machine. Not built, each with its reason and a sentence in the UI: jump and focus for a distro's terminal (it cannot be told from another window with certainty, nor exercised without the owner's desktop; looked at again read only, [still not built](wsl.md#c14-and-b16-b17-after-wsl-11), with what was measured), GitLab's `glab` in a distro. Built since ([C14](wsl.md#c14-and-b16-b17-after-wsl-11)), on the real distro with a throwaway home and a stand-in agent: the question MCP for an agent in a distro at bridge protocol 9 (`vults-wsl --questions-mcp`, `relay.ask` carrying the process chain the bridge read from the kernel and `/proc` and reads again, `questions.status`, `questions.preview`, `questions.apply`), answered by the app's own question code behind the same consent, with its rows in Settings → Dictation → Agents. Open: the walk in the running app; a real `gh` signed in inside a distro; the Android app's card; a real agent asking through the distro's question server · P1 · L · Needs: WSL-9
- [ ] WSL-12 · Docs in both languages: a WSL guide, the bridge in the protocol reference, Settings and files, safety, the layers table and `check-layers.sh`, `CLAUDE.md`. Written 2026-12-02, from wsl.md as it stood: [the guide](../guide/wsl.md) (the Lab, Settings → Machines, hooks, the flock, rules and policies by machine, the chat, git, usage and resets, Connections' `gh`, local servers, one section of what does not work in a distro yet, troubleshooting by the states Machines shows, removal), *The WSL bridge* in the [hook protocol](../reference/protocol.md#the-wsl-bridge) (framing, hello and versions at bridge protocol 7, the frame families, the 35 request kinds by group, the relay, limits), *In a WSL distro* and the `machines`, `machine_rules`, `machine_projects` and `connector_machine` keys in [Settings and files](../reference/settings.md#in-a-wsl-distro), a bullet and three request rows in [Safety](../safety.md), the `wsl` row of the architecture's crate table (the layers table and `check-layers.sh` already placed `wsl` and `workspace`), `crates/wsl/` in `CLAUDE.md`'s tree, and the guide linked from the docs index, Getting started and both READMEs; each with its Portuguese translation. Open: the guide followed on the fresh distro by someone who did not write it (L2), the limits section kept in step with what WSL-13 finds, and `docs.yml` green on the PR (its checks live in the site repository) · P1 · M · Needs: WSL-11
- [ ] WSL-13 · Acceptance: every matrix row walked on a fresh distro with real accounts (wsl.md section 5), recorded; then the Lab graduates · P1 · M · Needs: WSL-10, WSL-11, WSL-12

## Island and Flock

- [ ] FF2 · Measure a minimized Nest's idle CPU on KDE Wayland; fix only if not near idle · P2 · S
- [ ] FB · Flock board animations, one PR each, matching the approved art: take-off/landing, turning, wire sag, per-species take-off, sex, age, bands, temperament, work animation, following, failure drop, visitors · P2 · L
- [ ] K7 · Zeca's mood (calm, alert, worried, celebrating) from attention, with reduced-motion stills · P2 · M · Needs: K1
- [ ] Z5 · Find who holds ~110 MiB after the Nest closes; fix only if ours · P3 · S
- [ ] X9 · Open terminal on Hyprland, Sway, GNOME Wayland (needs a decision on a Shell extension), Ghostty and Alacritty tabs · P3 · M each
- [ ] FF9a · Island options: middle clock, custom sounds, keyboard chords in the open island, alerts from any session · P3 · S each

## Agents

Every agent: a spike with `scripts/spike.sh`, a fixture, the installer, docs in both languages and a
CHANGELOG line. Every config write follows rule 3.

- [ ] FF9b · Verify against real sessions: Claude plan-ready card, session name from `/rename`, Antigravity questions, wrapper-started sessions · P2 · S each
- [ ] NEW-P2 · Cline CLI, Kiro CLI, a recorded real Cursor session, Amp, Pi, Hermes live turn · P2 · M each
- [ ] NEW-P3 · Lossless YAML writer then Goose; Crush, Grok Build, Muse Code; ACP rows for Goose, Auggie, Cline, Hermes · P3 · M each
- [ ] G1/G2 · An open reply for any tool (`--reply vults`, fixed allow/deny JSON, rules keyed by tool name, protocol VERSION 9). Decide first · P3 · L
- [ ] QW · Qwen `write_file` diff into hunks · P3 · S
- [ ] F4 · Public issues per agent from *Adding an agent*, on the maintainer's go · P3 · S

## Chat and Zeca

- [x] UX8-QS · Agent profiles in Quick, reusing the Nest's owner; cards keep priority · P1 · M · Needs: ACC-UX8
- [x] UX8-PROJ · Specialist runs on the wire with their profile identity, never two birds · P1 · M · Needs: UX8-QS
- [x] K1 · When Zeca speaks unasked: now, debrief or never; at most 4 lines an hour; silent in full screen; a card still opens the island with the budget spent · P1 · M. Built 2026-12-02 (`crates/core/src/speech.rs`): the lines are the away digest, the Monday recap and a connector's alert (the start-up hello is not one: the user just started the app); over the budget, in full screen or under *never* a line waits in the island without opening it. Full screen is read on Windows only (`SHQueryUserNotificationState`); Linux compositors don't tell, so there nothing is full screen. Open: the walk in the running app
- [x] K2 · Debrief on return in Quick's reserved slot · P2 · M · Needs: K1. Built 2026-12-02: away is the existing locked screen or *Paused* (Windows has no lock signal yet, so only *Paused* there); the held lines and the night's debrief (`debrief_told` keeps it from coming back) show once in Quick's news, until × or Quick folds after showing them. Open: the walk in the running app
- [x] K3 · A risk line and out-of-scope warning per card; obvious reads batched, still one click · P2 · M · Needs: W2. Built 2026-12-02 (`crates/core/src/risk.rs`): the risk from `policy::classify`; the warning compares the session's start folder with the tool's folder (W2's `workdir`, parsed for Codex, Qwen and OpenCode) and a file tool's path, and says nothing when either is unknown; paths inside a shell command are not read. Obvious reads start ticked in the Nest's *Answer several* (the existing batch), still one click on *Allow selected*. Open: the walk in the running app
- [x] Z8 · Warn on a fetch's own card before the call · P2 · S
- [ ] M7f · The broader `vults-zeca` MCP for Codex through the installer · P2 · M
- [ ] Z6f · OpenAI Responses API with native compaction, once testable with a key · P3 · M
- [ ] T1-T6 · Conversations like t3code's Threads: new-conversation defaults in Settings, pin and archive, titles by a model, fork from a reply, search every conversation, copy as Markdown (docs/dev/t3-parity.md §7) · P2 · M
- [x] T7 · Resume after a usage limit resets; settle idle conversations (Lab first) · P3 · L
- [x] B1-B2 · Open links in the system browser or a Vults window; a session's local server on its card with Open (t3-parity §8) · P2 · S-M
- [ ] B3-B4 · A preview window (built behind its Lab, see above), then agent access to it through the `vults-zeca` MCP, each act a card (Lab first) · P3 · L
- [ ] LATER · Each needs a design pass first: routines (K4), proposals from repeated denials (K5), skills (K6), Zeca as an ACP agent (K10), Studio library (UX9), scoped investigations (UX10) · P3

## Dictation

- [ ] V5q · Speaker-disjoint annotated PT and EN material; labels stay a preview until the score passes · P1 · L
- [ ] FF6 · A second local engine (Parakeet TDT 0.6B v3): decide size, license and consent first, then engine choice, checked download, evals on both · P2 · L
- [ ] FF7 · Compare the CAM++ export; manual speaker merge and line move in Saved meetings · P3 · M
- [ ] FF9c · Names learned across meetings, behind the summary consent · P3 · M

## Connections

- [x] GH9-1 · Recovery tests: restart mid-write, network loss, account switch, GitHub errors · P1 · M
- [ ] GH9-2 · A controlled test repository and an end-to-end run of every flow · P1 · M
- [ ] GH9-3 · Docs in both languages: `gh` setup, host and account, tools, budgets, permissions, recovery, limits · P1 · M
- [ ] GH9-4 · Review rate and byte budgets before any new background request · P1 · S
- [ ] GH9-5 · A reviewer walks every external write path; CI green on Linux and Windows · P1 · S
- [ ] CP3–CP8 · GitLab and Gitea parity with GitHub: live reads, issue writes, PR writes, CI controls, merge, real-service acceptance (Gitea needs a test instance). Paused for Windows · P2 · L
- [ ] NOTION · Notion connector, after CP · P3 · L
- [ ] CZ · The Connections face for Zeca with a real source of state · P3 · M

## Activity

- [ ] W9b · Cost of watched sessions: reconsider after U4 (the local usage scan covers most of it); what is left maps tokens to live sessions · P3 · M · Needs: U4
- [ ] FF9e · Compare the weekly recap with the sibling app; real gaps become tasks · P3 · S

## Settings and distribution

- [ ] BUILD-1 · Build time and the size of `target/` (112 GiB when cleaned on 2026-11-30): measure with `cargo build --timings`, then line-tables-only debug info for dependencies, `rust-lld` on Windows, voice (whisper.cpp) optional in a dev build, a shared compile cache for worktrees, and `app` split into smaller crates; report before and after · P2 · M
- [ ] FF4.5 · What's new after an update, 1 to 4 items per version, four languages, a CI check · P2 · M
- [ ] UPD · Signed updater with channels, after a signing key exists · P2 · L
- [ ] LANG · More UI languages; Arabic needs a right-to-left pass first · P3 · M each
- [ ] PKG · AppImage, Flatpak, macOS CI, Windows code signing · P3
- [ ] X7 · macOS beta · P3 · L
- [ ] X6 · A headless browser for Zeca with its own profile · P3 · L

## Mobile

- [ ] L2f-1 · Audit rows for pairing and revoke · P2 · S
- [ ] L2f-2 · Two phones racing on one card: the first wins, the second gets `Used`, with a test · P2 · S
- [ ] L3 · Android MVP (Kotlin/Compose over the Rust core): pair, flock, answer with a biometric Keystore key, UnifiedPush · P3 · L
- [ ] L4 · Handoff and Zeca's proposals from the phone · P3 · L · Needs: L3
- [ ] L5 · Service actions through connectors, refused after 5 minutes · P3 · L · Needs: L3

## To decide

- FF10 · Screen capture for agents (Screenshot portal to the clipboard): yes or no
- FF11 · Zeca reacts to the machine: yes or no on tone
- X9-GNOME · Ship a GNOME Shell extension or not
- Wake word stays declined

## How to work a task

1. Read `CLAUDE.md`, `docs/contributing/architecture.md` and the rules that never bend.
2. One branch, one PR per task; tests first; docs, UI strings in four languages and pt-BR docs in
   the same PR.
3. Run *Before every commit* from `CLAUDE.md`, then a review pass.
4. In the same PR: delete the task's line here and add its line to `CHANGELOG.md`.
