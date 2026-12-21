# CLAUDE.md — Vults

Desktop app: Zeca, an 8-bit vulture, and his flock (the vults) perch at the top of the screen and show
what Claude Code, Codex, Antigravity, OpenCode, Qwen Code, Copilot CLI, Cursor, Factory Droid and Kimi Code sessions are doing, with approvals, chat, dropped
files and connectors (GitHub first).

## Language

**English is the project language**: code, identifiers, comments, UI text, errors, tests, docs and
commit messages. `scripts/check-english.sh` (CI) rejects Portuguese accents; a line that must keep one
carries `check-english:allow`. The app speaks English, Brazilian Portuguese, Spanish and Simplified
Chinese: a sentence the user reads is written in English as a whole, never assembled from fragments,
and translated into the other three in the same PR. The core's sentences live in
`crates/core/src/i18n.rs` (one match arm per language); the UI's go through `t("English", {vars})`,
or `tk()` for a label kept in a table, with their translations in `ui/src/i18n/{pt-BR,es,zh}.ts`.
`scripts/check-i18n.sh` (CI) fails on a sentence missing from a catalog.

The docs and the README are in English and Brazilian Portuguese: `docs/pt-br/<path>` translates
`docs/<path>`, `README.pt-br.md` translates `README.md`. A PR that changes an English page updates its
translation too, and sets the `<!-- source: <mark> -->` under its title to
`sha256sum <original> | cut -c1-12` only after reviewing it. CI fails on a missing or stale one
(`docs.yml` for `docs/`, `scripts/check-readme-pt-br.sh` for the README). In a translation, every
heading below the title keeps the English anchor (`<a id="english-slug"></a>` above it; none when the
heading reads the same in both languages, such as a product name: the id would be doubled), and links
to images or files outside `docs/` gain one `../`. Only those two places hold Portuguese.

Comments are short and say *why* (invariant, gotcha, security), not what the code already says.

## Brand

The project this one derives from and its character must never be named in code, comments, assets
or docs. Only `NOTICE` mentions them (MIT attribution). `scripts/check-brand.sh` (CI) enforces it.
Anything copied from older prototypes is cleaned before it is committed.

## Stack

- Rust (edition 2024) for every backend crate and tool; TypeScript only to render the UI (Tauri 2).
- Kotlin only for the Android shell, over the Rust core.
- No Swift, no Go, no Python sidecars: every extra runtime costs memory, start-up time,
  packaging and safety. A model the app needs runs in Rust or not at all.
- No GPL code in the binary; check each local engine's and model's license before adding it.

## Architecture

```
vults/
├── app/                  # Tauri shell: one runtime loop owns State and executes Effects; installer commands; tray
├── ui/                   # Vite + TS renderer, one HTML page per surface
│   └── src/
│       ├── island/       # the island (index.html): Zeca, the flock, cards, dock, chat
│       ├── character/    # sprite data and drawing: Zeca, the flock's species, looks
│       ├── surfaces/     # every other desktop surface, one folder each (widget/, settings/)
│       └── bridge.ts     # the only Tauri caller; shared code (dom, sound, view.gen.ts…) sits beside it
├── crates/
│   ├── core/             # pure domain: reduce(State, Input, now) -> Vec<Effect>, State::view(); no IO, no async
│   ├── protocol/         # versioned hook <-> app wire format, limits, endpoint names (no tokio)
│   ├── hook/             # vults-hook: the relay every agent runs (std + serde_json only: it starts on every agent event)
│   ├── ipc/              # async server: limits, ack-then-decide, Incoming / ReplyHandle (no Tauri)
│   ├── peer/             # same-user checks for the socket / pipe (SO_PEERCRED, SIDs)
│   ├── wsl/              # vults-wsl: the bridge in a WSL distro, over wsl.exe's stdio: relays hooks, runs installs, git and the chat's CLIs there; never decides (Lab wsl)
│   ├── agents/           # per agent: event names, tool -> Activity, install entries (Claude, Codex, Antigravity, OpenCode, Qwen, Copilot, Cursor, Droid, Kimi); the AgentDriver trait
│   ├── agent-config/     # safe edits of agent configs: strict read, diff, fingerprint, dated backup, atomic write
│   ├── workspace/        # git and files of a folder, where it is: looks, diffs, commit, push, worktrees, the @ search; the app runs it here, the WSL bridge in a distro
│   ├── store/            # the local database: one vults.sqlite, numbered migrations, the history of turns, the audit log, consents, traces
│   ├── packs/            # Vults packs: the pack.json manifest and its checks (ids, licenses, paths, hashes, caps); data only, no IO
│   ├── connectors/       # Vults Connect: Connector trait + polling runtime (snapshot diffs) + GitHub via gh
│   ├── platform/         # Linux surface placement (layer-shell + input region), tray, global shortcuts, jump-to-terminal; no Tauri
│   ├── zeca/             # Zeca's brain: a read-only view of the flock, his memory in git; no vults-core
│   ├── link/             # the paired phone: pairing by QR, sealed envelopes, signed answers for core's ledger; no IO
│   ├── relay/            # the phone's relay: store-and-forward of sealed envelopes (axum, Docker), and its client through the gate
│   ├── evals/            # evals with cassettes (dev only): policy, redaction, prompts, injection; --features evals
│   ├── spike/            # the spike kit (dev only): fake model, fake app, a terminal for TUIs; scripts/spike.sh records an agent
│   ├── chat/             # chat through the claude / codex CLIs (permissions asked through an Approver), or the API with a key
│   ├── voice/            # push-to-talk for the chat: mic into memory (cpal), whisper.cpp transcription, checked model downloads
│   ├── media/            # what is playing (MPRIS over D-Bus) and its controls; off until the user turns it on
│   ├── secrets/          # the OS keyring, the only place a secret is ever written
│   └── brand/            # the name in one place; generates ui/src/brand.ts (a test checks it is fresh)
├── design/               # sprite sources (design/mascots/zeca/zeca.py generates the sprite JSON)
├── docs/                 # user docs (guide/, reference/), published on each release; docs change in the same PR as the feature
│   └── dev/              # ROADMAP.md (what is left) and releasing.md, not published
├── tests/                # automated checks
├── packaging/            # AUR PKGBUILDs (vults, vults-git), .desktop entry
├── scripts/              # CI checks (brand, English, layers, network, version), perf
└── .github/              # CI, security, release and docs workflows
```

Three layers, and a crate only depends on its own or a lower one (`scripts/check-layers.sh`, CI):
**Core** (agents, sessions, decisions), **Connect** (connectors, chat, voice, media) and
**Experience** (app, platform, ui). Zeca's body lives in Experience; his brain, when it lands, is a
`zeca` crate in Connect. He uses Chat, Voice and Connect, none of them knows about him,
and he never answers a permission. See `docs/contributing/architecture.md`, *Layers*.

## Run

```
npm install
npm run tauri dev      # builds the release hook first, then the UI and the app
```

Linux needs `webkit2gtk-4.1`, `gtk3`, `gtk-layer-shell`, `libayatana-appindicator`, `openssl`, `alsa-lib`, `gst-plugins-good`,
`vulkan-icd-loader`; building also needs `cmake`, `vulkan-headers` and `shaderc` (whisper.cpp on the GPU,
for the chat's voice).

Island gotchas (Linux, KWin): the layer surface is mapped once at a fixed size and never resized
or hidden; only the island's rectangle takes the mouse (input region). Measure the DOM
synchronously: `requestAnimationFrame` is paused while WebKit thinks the page is hidden.

## Priorities

Linux first and only, until everything is refined; Windows and macOS come at the end. The one
exception is the Android companion that answers cards. Order of focus:
it works, the UI, the docs; distribution after.

## UI and prototypes

Read [DESIGN.md](DESIGN.md) before changing UI or creating a prototype. Reuse the
production theme, components, sprites and interaction owners; preserve accessible
actions and state across layouts. The implementation order is in
[the roadmap](docs/dev/ROADMAP.md): repair existing views and
deliver larger UI changes with their features. Validate UI changes in the running
application.

## Rules that never bend

1. **Never block an agent.** The hook exits 0 with empty stdout on any failure.
2. A permission is only answered by a human: a click (`core::Intent::Decide`, `DecideAlways`), an
   answer from a paired phone signed by its key (biometrics for an approval), an exact *Always*
   rule they made, or a policy they wrote, saw as a diff and accepted with a click (destructive
   actions always ask, rules included, a deny beats an allow, every answer is audited). In Zeca's
   chat only, also what they chose in Settings for its cards: their policies, or full access
   (the user's choice to be asked nothing: everything runs, only a policy's deny still denies,
   every answer is audited).
3. Never write an agent's config without a dated backup, a diff the user saw, and a click.
   Preserve third-party hooks. Never write Codex's `trusted_hash`.
4. Secrets only in the OS keyring. The one exception: with **Claude usage** on, Vults
   reads Claude Code's own sign-in (this computer's, or a turned-on WSL distro's, read there by the bridge) from its file at the moment of each call to read and use banked
   resets, holds it only in memory and sends it only to Anthropic (ADR 0007). Codex's sign-in on
   this computer is likewise only read at a clean Codex's start and handed in memory to it, the
   distro's own Codex for a clean conversation in a WSL folder. No telemetry. The app makes a request on its own only when the
   user turned that feature on: the update check (not built yet; at most daily) and each request
   on the user's behalf (connectors, web tools the model calls, Zeca's sleep, routines, the phone's
   relay and push), with its own switch, budget and local trace, through one network gate in `app`
   (`app/src/gate.rs`).

## Before every commit

```
npm run build
node scripts/check-island-geometry.mjs  # dock anchors and initial input region, no browser server
node scripts/check-record-search.mjs  # local records search, no browser server
node scripts/check-memory-items.mjs  # deep memory items in the Nest: by project, drop and restore, outside note
node scripts/check-memory-context.mjs  # the deep memory at each prompt: a switch per agent, its own key, none without its Lab
node scripts/check-nest-close.mjs  # saved close, failure and retry, no desktop server
node scripts/check-chat-models.mjs  # model read failure and explicit retry, no browser server
node scripts/check-resume-offer.mjs  # Resume when it resets: never guessed, one wait, cancel, island/Nest handoff
node scripts/check-flock-place.mjs  # retained flock navigation, no browser server
node scripts/check-project-search.mjs  # retained project search, no browser server
node scripts/check-surface-continuity.mjs  # Nest/Quick handoff, drafts, owners and card visibility
node scripts/check-windows-drop.mjs  # Explorer attachment lifecycle and native transport failures
node scripts/check-card-arming.mjs  # a permission card ignores clicks in its first 600 ms
node scripts/check-session-rename.mjs  # Rename on the island takes the keyboard, Enter sends the name
node scripts/check-chat-queue.mjs  # messages written mid-turn queue, go after it, return on Stop
node scripts/check-chat-paths.mjs  # @ lists the folder's files and folders; a dropped folder goes in by path
node scripts/check-chat-asks.mjs  # an agent's question gets options; typing while a card waits answers it
node scripts/check-chat-thread.mjs  # edits show their diff, the status line says what runs, ↑/↓ history, Ctrl+F, kept nodes
node scripts/check-usage-format.mjs  # tokens as 1.25K or 1M, a plan window's pace
node scripts/check-skill-import.mjs  # a SKILL.md (frontmatter, folded description) becomes a skill with a safe name
node scripts/check-skill-packs.mjs  # skill packs: Install, Update or Remove by what the library has, one at a time, failures in words
node scripts/check-warriors.mjs  # warriors: every clip, known effects, inside the tile, the same weapon, sheets up to date
node scripts/check-icons.mjs  # one icon language: no glyph icons or new hand-drawn SVG outside icons.ts and brands.ts
node scripts/check-engine-branches.mjs  # no new `=== "claude"` in the UI: ask capabilities.gen.ts or engines.ts
node scripts/check-item-detail.mjs  # Connections: an item's reading, Issues, Code, every GitHub change previewed then clicked
node scripts/check-workspace-bar.mjs  # the Chat's repository, branch, worktrees and Open in
node scripts/check-session-machine.mjs  # a distro's session has its own key, row and name, and its machine in every command
node scripts/check-quick-specialist.mjs  # Quick's specialists: one owner, bird click opens its chat, Zeca then the specialists, drops, hand-off draft
node scripts/check-zeca-speech.mjs  # Zeca's unasked lines follow the core's budget; the debrief shows once in Quick; a card's risk line
node scripts/check-scheduled-tasks.mjs  # Scheduled tasks behind their Lab: the list, add, pause, Run now, delete
node scripts/check-preview.mjs  # the preview window's bar, Ctrl+click to the system browser, Open links in only with its Lab
node scripts/check-quick-fold.mjs  # two clicks on Quick's top fold it to the island, never over its controls or with a card waiting
node scripts/check-contracts.mjs  # Rust-generated wire contracts and one-way bridge imports
node scripts/check-watch.mjs  # sequenced Watched<T> snapshot-vs-delta ordering and disposal
node scripts/check-listeners.mjs  # Tauri event listen() centralized in ui/src/watch.ts
node scripts/check-file-size.mjs  # 800-line ceiling on new files, shrink-only floor on legacy ones
node scripts/check-decision-card.mjs  # one decision card owner: pre-approval diffs, plan revision, 1-9 hotkeys
node scripts/check-checkpoints.mjs  # hidden-ref Git checkpoints and isolated-worktree Rewind to here
node scripts/check-plan-mode.mjs  # Plan mode, Accept edits capability clamping, ProposedPlanCard, tactile arming
node scripts/check-work-log.mjs  # Work log v2 grouping, Superseded attempt, visibility modes, 5s status hold
node scripts/check-steer.mjs  # tri-state SteerOutcome (Indeterminate never re-queues) and 1.5s double-Enter
node scripts/check-btw-tables.mjs  # /btw tool-free side question, per-device text size, rich Markdown tables
node scripts/check-settings-diff-v2.mjs  # SettingsRow v2, Restore defaults diff, Diff v2, Commit/push/PR guard, when shortcuts
node scripts/check-flock-zeca-interactivity.mjs  # Zeca pointer/blink/click reactions, hat+face outfits, Flock hover sync
node scripts/check-ui-polish.mjs  # Room empty-state Zeca perch, prompt arrows, Settings search pulse, reduced motion
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo test -p vults-evals --features evals   # policy, redaction, prompts, injection (crates/evals)
scripts/check-brand.sh && scripts/check-english.sh && scripts/check-i18n.sh && scripts/check-layers.sh && scripts/check-network.sh && scripts/check-readme-pt-br.sh
cargo deny check           # after a dependency change (security.yml runs it on those PRs and weekly)
```

Validate renderer changes in the running application. The repository has no separate browser Lab or
Playwright screenshot suite.
