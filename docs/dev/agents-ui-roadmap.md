# Agents UI: one page, the t3code way

The plan to redraw Settings → Agents (and what hangs off it: models, the model picker, usage) so it
reads as one calm page, as t3code's Settings → Providers does. Built from both codebases side by side
(t3code at `c0aa10612f`, Vults at `feat/arch-foundation`) and from screenshots of both running apps.

It is a front-end plan. Where a step needs data the core does not have yet, the step says so and
names the smallest backend change. Every step follows [t3-parity.md](t3-parity.md) section 0 (layers,
rules, states, words in four languages, checks, docs) and [DESIGN.md](../../DESIGN.md). Sizes are
S, M, L.

## Why

The Agents page today is three small list-and-detail boxes stacked on one page:

1. *Agents on this computer* (`ui/src/surfaces/settings/pages/agents.ts:356-452`)
2. *Agents in {distro}*, once per WSL distro (`pages/agents-distro.ts:94-156`)
3. *API providers* (`agents.ts:455-639`)

Below them sits a fourth list, *What each agent can do* (`settings/doctor.ts`), which repeats each
agent's version and hooks. The result:

- **Three panes, one job.** The list, its keyboard handler and its narrow layout exist twice
  (`agents.ts:394-437` and `:455-507`); with a distro on, the page has N+2 panes.
- **Four words for one state.** The list says *Connected*, the card badge *Installed*, the standing
  line *Signed in and ready.*, the doctor a version string.
- **Three *Check again* buttons** (standing, distro block, doctor), and the standing one re-checks every
  engine.
- **Browsing changes things.** Arrowing through API providers calls `Bridge.apiProviderSet`
  (`agents.ts:474-479`): looking is choosing.
- **Models are a checkbox grid** with no favorites, order, hidden group, capabilities or custom
  models, kept in `localStorage` (`ui/src/model-prefs.ts`), and API models are a bare `<select>`.
- **The look drifts.** No spacing tokens; brand marks at 18, 20 and 22 px; `.field` at 6 px radius
  against `--radius-control` 7 px; literal colors and an undefined `--danger` in `rows-v2.css`; CSS-border
  chevrons; h2 for two blocks, h3 for the third.

t3code shows the same information as **one list beside one detail pane**, devices as tabs above it, a
model table with favorites and order, and an *Add provider* wizard. That is the target.

## What stays Vults

- Pure black Dark default, the five themes and their roles (`ui/src/themes.css`). t3code's
  indigo `--primary` and its glass blur are **not** copied: our primary is `--accent` (text-white) and
  `--mark` for the chosen item.
- Lucide through `icon()`, marks through `brandMark()`, no framework, no Tailwind, no downloaded font.
- The rules: a config write is a diff and a click with a backup; a secret only in the keyring; a request
  only through `app/src/gate.rs` for a feature the user turned on.
- Zeca and the flock: the page may show an agent's bird color (`--agent-*`), never replace it.

## The target page

```
Agents                                                     [Checked 5m ago  (refresh)]
Every agent and provider Vults follows, and what Zeca's chat runs.

[ This computer | archlinux ]          <- machine tabs, only when a distro is on

+--------------------------+-------------------------------------------------------+
| Agents                 + |  (mark) Claude Code      v2.1.337          (reset)     |
|  (mark) Claude Code  (o) |  Status        Signed in and ready.                  |
|         Signed in        |  Hooks         Installed  [Reinstall] [Remove]        |
|  (mark) Codex        (o) |  -- Setup ------------------------------------------- |
|  (mark) Antigravity  (!) |  Config path   C:\Users\...\.claude\settings.json     |
|         Update hooks     |  -- What it can do ---------------------------------- |
|  ...                     |  Watch sessions  Yes   Permissions  A card ...        |
| Not on this computer     |  -- Models in Zeca's chat --------------------------- |
|  (mark) Qwen Code        |  [Filter]   Hide all   13 models - 2 favorites        |
| API, with your key       |  Favorites                                            |
|  (mark) OpenAI      (o)  |   * Opus 5.5   claude-opus-5-5   Fast   ^ v  [on]     |
|  (mark) Anthropic        |  All                                                  |
| On this machine          |   ...                                                 |
|  (mark) Ollama           |                                                       |
| + Add agent              |                                                       |
+--------------------------+-------------------------------------------------------+
```

One card, one list, one detail. The distro blocks become tabs; API providers become groups in the
same list; the doctor's facts move into each agent's detail.

## Phase 0: the pieces (do first)

Every later phase draws with these. Nothing here changes what a page says.

| # | Step | Where | Size |
|---|---|---|---|
| P0.1 | **Spacing tokens**: `--space-1` 4 ... `--space-7` 24 (DESIGN.md's scale) and `--mark-row` 18 / `--mark-head` 20; replace literals in the files each phase touches, not all at once | `ui/src/themes.css` | S |
| P0.2 | **The shared pane** (t3-parity C2): list + detail, groups with `role=group` and a label, roving focus, Up/Down/Home/End, **focus moves, Enter or click selects** (fixes browsing-is-choosing), a container query instead of `@media 700px`, below 900 px a separate detail view with a *Back* button, `prefers-reduced-motion` respected | new `ui/src/pane.ts` + `ui/src/pane.css` | M |
| P0.3 | **Row v2 tidy**: t3code's row is a container that stacks below 32 rem and is a `1fr auto` grid above; ours stacks at 460 px. Align: title 13 px/500, about 12 px muted, control column right, reset slot 20 px, disabled control wrapped with a reason | `settings/pieces.ts`, `rows-v2.css` | S |
| P0.4 | **Primitives** missing as functions: `switchControl(size)` (20 / 16 px thumb), `segmented()` with t3code's pressed look (`--raised` pill in a `--input` track), `badge(variant)` (tinted 8 % background, 11 px), `alert(kind)` (bordered, tinted), `empty(icon, title, body, action)`, `menu()` (a kebab with items, Escape, arrows) | `settings/pages/controls.ts` -> new `ui/src/controls/` | M |
| P0.5 | **Dialog and wizard**: a modal (`<dialog>`, focus trap, Escape, scale .98 -> 1 in `--motion-enter`), and a step strip (numbered circles: done = filled with check, current = ring, future = muted; `aria-current="step"`; labels hidden when narrow) | new `ui/src/dialog.ts`, `ui/src/wizard.ts` | M |
| P0.6 | **Debts on the way**: `--danger` -> `--error`; literal colors in `rows-v2.css` -> roles; `.field` radius -> `--radius-control`; disclosure chevron -> `icon("chevronRight")` rotated; one heading level per page | `rows-v2.css`, `pages.css` (shrink only) | S |
| P0.7 | **Missing marks**: droid, hermes, groq, xai (official marks, or initials kept on purpose and written down) | `ui/src/brands.ts` | S |

`pages.css` is at its size ceiling (`scripts/file-size-baseline.json`): new CSS goes in new files.

**Status (2026-12-06).**
- **Done: P0.1.** The spacing and mark tokens are in `themes.css`.
- **Done: P0.2.** `ui/src/pane.ts` and `ui/src/pane.css` now draw both Agents lists, which removes the copied keyboard handler. The pane:
  - stacks by its card's width (a container query);
  - scrolls the detail into view after a repaint, respecting reduced motion;
  - selects as you move in the agent lists, while in the API list arrows only move and Enter or a click chooses.

  `pages.css` dropped to 1012 lines.
- **Done: P0.3.** A row stacks below 32 rem (was 460 px), the title is 13 px/500, the reset slot
  20 px, and a disabled control carries its reason (`lockedReason`, a button to the switch that
  lifts it). Above 32 rem the row stays a flex line, which lays out as t3code's `1fr auto`.
- **Done: P0.4 and P0.5, with their users.** `segmented()`, `badge()` and the toggle are functions
  in `pages/controls.ts` and `pieces.ts`; `ui/src/dialog.ts` and `ui/src/wizard.ts` came with W1.
- **Done: P0.6.** Besides the roles and `--radius-control`, a fold's summary in Settings draws the
  Lucide chevron, turned a quarter when open (`summary()` in `pieces.ts`); the CSS-drawn one is
  left only for Room views shown inside Settings.
- **Done: P0.7, by choice.** Factory Droid, Hermes, Groq and xAI keep their initials until an
  official mark and its licence are checked (written in `ui/src/brands.ts`).
- **Fixed along the way:**
  - `check-settings-ui.mjs` and `preview-settings.mjs` now answer `providerSnapshots` with a list.
  - The search index was regenerated.
  - An agent with no Linux build no longer shows a *Check again* with nothing to check.

## Phase 1: one Agents page

| # | Step | Where | Size |
|---|---|---|---|
| A1 | **One status vocabulary**: a single `agentSummary(status, snapshot) -> {dot, headline, detail}` used by the list line, the detail's Status row and the picker. Headlines (whole sentences, t3code's set adapted): *Checking...*, *Signed in*, *Installed, not signed in*, *Update hooks*, *Not connected yet*, *Not found*, *Can't read its setup*, *Key saved*, *Local*, *No key*. Replaces `stateOf`, `agentStatus`, `snapshotSummary` and `apiSummary` | `settings/provider-status.ts` | S |
| A2 | **Merge the three blocks into one pane** (P0.2): groups *Connected*, *On this computer, not connected yet*, *Not found*, *API, with your key*, *On this machine*; one keyboard handler; `agents.ts` keeps rendering the detail only | `pages/agents.ts`, delete the copy in `:455-507` | M |
| A3 | **Machine tabs**: a `segmented()` above the card, shown only when a distro is on; it swaps the list's scope (`ctx.local` or the distro's). The distro's not-connected and error states become the pane's empty state with a *Machines* button. Removes the per-distro h3 block | `pages/agents-distro.ts`, `agents.ts` | M |
| A4 | **Page header**: *Checked 5m ago* (relative, `ui/src/time.ts`) and one refresh button, the only *Check again* on the page; spinning icon while it runs; *Checking...* text for screen readers | `agents.ts`, `agent-standing.ts` | S |
| A5 | **List row anatomy** (t3code `ProviderInstanceCard` list mode): mark 18 px, name 13/600 + version in mono 11 px muted, one line under it (dot only when it needs attention), selected = `--raised` + inset ring, hover = `--raised` 60 %; min-height 56 px | `pane.css` | S |
| A6 | **Detail pane sections** with headings and dividers, no nested cards: **Status** (dot + headline, *Sign in*), **Hooks** (Install / Reinstall / Remove, the review diff), **Setup** (config path in mono, Antigravity's approve switch, Codex trust notes), **What it can do** (the doctor's seven facts as a compact two-column list, the update command with *Copy*), **Models in Zeca's chat** (phase 2). The doctor disclosure at the bottom of the page goes away | `agents.ts:102-248`, `doctor.ts` | M |
| A7 | **API provider detail** in the same sections: **Status**, **Key** (keyring, *Save* / *Remove* confirmed), **Models** (phase 2 table, not a `<select>`), **Test connection** (one request through the gate, on click only) | `agents.ts:511-630` | M |
| A8 | **States**: list loading skeleton (rows with muted bars), detail empty (*Pick an agent* only when side by side), error with *Try again*, a machine that left. No bare `card-title` with no mark | `agents.ts`, `pane.ts` | S |
| A9 | **Help text as data**: the `kind === ...` chain for *How it works* (`agents.ts:183-219`) moves to the agents registry (`crates/agents` -> `agents.gen.ts`), so a new agent brings its words | `crates/agents/src/registry.rs`, `agents.ts` | S |
| A10 | Update `scripts/check-settings-ui.mjs` (class names, strings), add `scripts/check-agents-pane.mjs` (keyboard, focus vs select, narrow Back, machine tabs) | `scripts/` | M |

**Status (2026-12-06).** Done and seen in the running app:

- **A2: one list.** Agents and API providers sit in a single list. An item only shows its detail; the active API provider changes only from *Use for the API chat*, with *In use for the API chat* on the one in use. The API part lives in `pages/agents-api.ts`.
- **A3: machine tabs.** This computer and each distro that is on are tabs over the list.
- **A4: one Check again.** The page header has the only *Check again*, with *Checked just now / N min ago*. It re-checks the engines, the doctor and every agent. The standing row's own button is gone.
- **A6: detail sections.** The detail is split into a *Status* section and a *What it can do* fold, built from the doctor's rows (`capabilityRows` in `doctor.ts`). The page-wide doctor disclosure is gone.
- **The list keeps its scroll** across repaints, so the chosen item stays in view.
- **A1: one vocabulary.** `agentSummary` in `provider-status.ts` gives the list line and the card badge the same sentence and dot (a signed-out CLI says *Not signed in*). `snapshotSummary` and `apiSummary` live beside it; `agentStatus` is gone.
- **A5: row anatomy.** A connected agent's row shows its version in mono beside the name (`shortVersion` drops the name some CLIs print after it); rows are 52 px.
- **A8: states.** Before anything is read, the list shows muted skeleton rows and the detail says *Checking this computer...*. A card that could not be read has *Try again*. Every card title carries the agent's mark. To see the skeleton in the preview, open `settings.html?loading#agents`.
- **A9, in TypeScript.** The `kind === ...` chain for *How it works* is now a `HOW` table in `agents.ts`. It stays in TypeScript because `check-i18n` finds sentences by their `t("...")` literals, so text generated from Rust would go untranslated.

**Open:**

- **A7.** *Test connection* needs a gate feature (backend).

**Search index.** The API rows (*Model*, the key) are no longer in the Settings search index, since they show only once a provider is chosen.

## Phase 2: models per agent

Target: t3code's `ProviderModelsSection` (favorites, all, hidden; order; capability text; custom
models), for CLI agents and API providers alike.

| # | Step | Where | Size |
|---|---|---|---|
| M1 | **Store model prefs in settings**, not `localStorage`: `Settings.models: {engine -> {hidden[], favorites[], order[], custom[]}}`, synced to every window, one migration from the two `localStorage` keys | `app/src/settings.rs`, `ui/src/model-prefs.ts` | M |
| M2 | **Capabilities on a model**: `ModelChoice` gains optional `fast`, `reasoning: bool`, `context` from what each engine already reports; nothing guessed | `crates/chat`, `bridge.ts:234` | M |
| M3 | **The models table**: toolbar (filter when more than 8, Escape clears; *Hide all* / *Show all*; *13 models - 2 favorites - 1 hidden*; *Add custom model* at the right); groups *Favorites*, *All*, *Hidden from the picker*; rows 28 px: star, name + id in mono, capability text (*Fast - No reasoning*), up/down (hidden while filtering), a small switch *Show in the picker*; the default model keeps its *New conversations* badge | new `settings/models-table.ts` (replaces `engineModelRows`, `agents.ts:252-335`) | M |
| M4 | **Custom model**: inline input, Enter adds, Escape cancels, errors in words (*Enter a model id.*, *That model is already listed.*); a custom model is always shown and can be edited or removed. Only for engines that accept an arbitrary id (capabilities table) | `models-table.ts`, `capabilities.gen.ts` | S |
| M5 | **Filter keeps focus** without re-rendering the page (today it re-renders and re-queries `.engine-models-filter`) | `models-table.ts` | S |
| M6 | **API models** use the same table; choosing the provider's default model is a radio in the row | `agents.ts` (A7) | S |

**Status (2026-12-06).** Done and seen in the running app:

- **M3: the models table** (`settings/models-table.ts`, `models-table.css`), in place of `engineModelRows`'s checkbox grid.
  - Groups: *Favorites*, *All models*, *Hidden from the picker*.
  - Each row has a star, the name with its id in mono, the *New conversations* badge on the default, and a small switch *Show {model} in the picker*. The default model's switch is off-limits, so it always shows.
  - The toolbar has the filter (more than 8 models), *13 models · 1 favorites · 1 hidden*, and *Hide all* / *Show all*.
  - Effort levels show only where models differ, since the same count on every row says nothing.
  - Favorites moved into `model-prefs.ts` beside the hidden list. Settings and the chat's picker share them, and the island follows a star made in Settings through the `storage` event.
- **M5: the filter keeps focus.** The table repaints only itself. Escape clears the filter without closing Settings. A row that changes group keeps the list's scroll and its focus.
- **M6: API models** use the same table, with a radio per model.
  - The model in use sits on top in *Selected model*, so a 57-model list never hides it.
  - With none saved, the provider's default counts as selected.
  - A provider with neither (OpenAI) says *No model chosen yet: choose one below to use this provider.* with a *Choose a model* badge.

**Open:**

- **M1** (prefs in `Settings`, synced by the backend) and **M2** (capabilities reported by each engine) need backend work. Prefs stay in `localStorage` until then.
- **M4** (custom model) waits for phase 3. The picker has to accept an id it did not list, or a custom model would be listed in Settings and do nothing.
- **Order** (up/down) is not built: the picker sorts by favorites only, so an order would be saved and never used. It lands with K2.
- `check-settings-ui` does not cover the table yet (A10).

## Phase 3: the model picker

| # | Step | Where | Size |
|---|---|---|---|
| K1 | **Provider rail**: a 44 px column of square mark buttons with a sliding 3 px indicator for the active one (t3code `ModelPickerSidebar`), a Favorites star at the top; names in tooltips and `aria-label`; ArrowRight to search, ArrowLeft back | `ui/src/chat/model-picker.ts` | M |
| K2 | **Same order and favorites as Settings** (M1), *Show more* for the rest, the default marked, the same dot vocabulary as A1 (today 6 px and different words) | `model-picker.ts` | S |
| K3 | Fix the stale *Settings -> Chat & voice* note for the API provider (`model-picker.ts:102`): it lives in Agents | `model-picker.ts`, i18n | S |

**Status (2026-12-06).** Done and seen in the running app (Quick and the Room's chat):

- **K1: the rail.** The engines are a 44 px column of marks. Each mark has a dot for how it stands: ok, off, or unknown.
  - A 3 px bar slides to the browsed engine. It does not slide under reduced motion.
  - Each mark's name and state are in its tooltip and `aria-label`.
  - *Favorites* (a star) sits on top. It lists the starred models of every engine with their marks, and one click chooses a model there. It stays off until something is starred.
  - The right arrow goes from the rail to the search (or the first model). The left arrow goes back to the browsed mark.
  - The view lives in `model-picker.ts`, so `chat.ts` did not change.
- **K2: same favorites, default marked.** The picker reads the favorites Settings writes (`model-prefs.ts`). The model the CLI starts with carries a *Default* badge.
- **K3.** The API note says *Settings → Agents*. So does the backend's refusal in `models_ops.rs`.
- **M4: custom model**, for Claude Code and Codex, which take any id; an ACP agent runs only what it lists.
  - *Add custom model* in the models table opens an inline field: Enter adds, Escape cancels.
  - Errors are in words: *Enter a model id.*, *That model is already listed.*, and a pattern error that uses the same rule as `valid_model`.
  - A custom model carries a *Custom* badge and can be removed.
  - The picker lists custom models with the CLI's own. They are kept in `localStorage` with the rest of the model prefs (M1 moves them all).
- **The models table's toolbar** now puts the filter on its own row, the buttons under it, and the count last. At the detail's width, the count used to wrap.

**Open:** the order (up/down) still waits for M1, and `check-chat-models` covers the *Default* badge but not the rail's keys or the Favorites view.

The test model and the test star and hide from phase 2 were removed afterwards, so the app's model prefs are as they were.

## Phase 4: add an agent

t3code's wizard adds *instances* (two Claude accounts, a custom ACP agent). Vults installs hooks for
known agents and runs ACP engines behind Labs. So the wizard starts smaller.

| # | Step | Where | Size |
|---|---|---|---|
| W1 | **Add agent** (the list's `+` and its footer row) opens the wizard (P0.5): step 1 a two-column grid of agent tiles (mark, name, *Early access* badge for a Lab one, a check when chosen; arrows move); *Show more* reveals the not-found and Lab agents | new `settings/add-agent.ts` | M |
| W2 | Step 2 **Setup**: what will be written and where, the diff, *Install hooks* (the existing preview -> apply -> refresh flow); for a Lab engine, the Lab switch with its words | `add-agent.ts` over `agents.ts:64-90` | M |
| W3 | Step 3 **Sign in** when the engine needs it, else *Done* with the agent selected in the list | `add-agent.ts` | S |
| W4 | **Decide first (ADR)**: more than one instance of an agent (another Claude account) and a local ACP command. Both touch the core's agent identity; nothing is built before the ADR | `docs/adr/` | S |

The ACP registry search is **not** planned: it would download agents, a new request and a new trust
question.

**Status (2026-12-06).** Done and seen in the running app:

- **W4 first.** [ADR 0008](../adr/0008-agent-instances.md) (and its pt-BR translation) sets out the three options: one per kind (today), instances with their own config folder, and a local ACP command. It is *Proposed* and waits on the owner. The wizard builds option A only: no new identity, no new program, no new request.
- **P0.5: the pieces.**
  - `ui/src/dialog.ts` is a native `<dialog>` modal, so the page behind it is inert and focus stays inside.
  - Escape closes only the modal (Settings would otherwise close), and the focus returns to the button that opened it.
  - It scales from .98 to 1 when it opens, without the animation under reduced motion.
  - `ui/src/wizard.ts` is the step strip: a check on the steps done, a ring and `aria-current="step"` on the current one.
- **W1: Add agent**, in the page header beside *Check again*, on this computer's tab only.
  - Step 1 is a two-column grid of tiles. The arrows move the choice (left and right by one, up and down by a row), and a double click continues.
  - Each tile shows *Connected* when the agent is set up, or *Early access* when its chat engine is a Lab that is off.
  - *Show more (n)* reveals the agents not found on this computer.
- **W2: Setup** names the file and the dated backup and shows *How it works*. Then *What changes*: the real diff from `installPreview`, or *Nothing to change: it is already set up.* It also shows the engine's Lab switch.
  - *Install hooks* / *Install plugin* is the existing apply: diff seen, backup, click.
- **W3: Sign in** shows the agent's status row (with *Sign in* when it is signed out). *Done* closes the wizard with the agent chosen in the list.

The list itself now ends in a *+ Add agent* row on this computer's tab (`footer` in `ui/src/pane.ts`), beside the header's button.

**Not done:** installing from the wizard was not clicked in the app, to leave the agents' config files as they were. It is the same `installApply` the cards use, and the review was seen for Qwen Code. *Nothing to change* and step 3 were seen for Claude Code.

## Phase 5: around the page

| # | Step | Where | Size |
|---|---|---|---|
| R1 | **Usage access** row in each agent's Status section (the `claude-usage` / `codex-usage` gate switches live there too, with their words), so usage is set where the agent is | `agents.ts`, `general.ts` | S |
| R2 | **Advanced** fold at the bottom of Agents: health check on page open only (Vults never polls), *Settle idle conversations* moved from Chat & voice | `agents.ts`, `pages/chat.ts` | S |
| R3 | **Chat & voice regrouped** like t3code's Threads: *New conversations* (engine, model, permissions), *When a plan runs out*, *Settle*, *Titles*; hard-coded *Claude Code*/*Codex* labels (`chat.ts:345-347`) from the registry | `pages/chat.ts` | M |
| R4 | **Usage sources from a hub or an HTTP endpoint** (t3code's *Usage providers*): only as a gate feature with its own switch, budget and trace; ADR first | later | L |

**Status (2026-12-06).** Done and seen in the running app:

- **R1: usage where the agent is.** `settings/usage-rows.ts` builds the *Claude usage*, *Codex usage* and *Antigravity usage* rows once. General uses it as before, and each of those agents shows its row under *Status* on this computer's tab. It is the same switch and the same gate feature, with the same words.
- **R2: Advanced** folds at the end of Agents, on this computer's tab. It holds *Settle idle conversations*, moved from Chat & voice and still behind its Lab (T7). With the Lab off it is empty, so it is not drawn, and Chat & voice says where it went.
  - It is seen in the preview with the Lab on (`settings.html?lab=resume-after-limit#agents`), because the Lab is off in the app.
  - The health check needs nothing new: the doctor already runs once when the page opens and on *Check again*, and never polls.
- **R3: Chat & voice in groups**, as t3code's Threads: *New conversations* (engine, its model, who answers the cards), *When a plan runs out* and *In a conversation* (titles, work log). The engine names in its menus come from `CLI_ENGINES`, not typed.

**Open:** R4 stays later. It needs an ADR, a gate feature, a budget and a trace before any code.

## Phase 6: usage, same pieces

The Usage page exists (`ui/src/surfaces/nest/usage-page.ts`, Plans in `nest/plans.ts`). It gets the
same pieces so it looks like the rest.

| # | Step | Where | Size |
|---|---|---|---|
| U-a | **SVG chart** (t3-parity's `ui/src/chart.ts`): a line and a soft area per provider in its brand color, monotone curve, 4 gridlines, a hover line and tooltip, 3 x labels, an sr-only table, keyboard read-out kept from today's HTML chart | `ui/src/chart.ts`, `usage-page.ts` | M |
| U-b | **Share bar**: one 8 px rounded bar with 2 px gaps and a legend, for tokens by type, cost by type | `ui/src/share-bar.ts` | S |
| U-c | **Limit bars**: big *NN % left*, the bar with the remaining share filled, a striped refill area, a pace tick, a reset chip *in 4d 4h*; the same in Plans and in the chat ring's popover | `nest/plans.ts`, `chat/plan-usage.ts` | M |
| U-d | **Header**: Cost / Tokens / Limits and 24 h / 7 / 30 / 90 days as `segmented()`, a refresh icon; compact selects when narrow | `usage-page.ts` | S |

**Status (2026-12-06).** Done and seen in the running app (Activity → Cost and Plans). Most of this phase was already built when it started: the total, the provider share bar with its legend, the tiles, the table by model, the segmented header, and plan bars with pace and resets.

- **U-a: kept by design.** Cost stays a stacked column chart and Tokens smooth bands, as `usage-page.ts` says: the columns add up to the total, which t3code's layered lines hide. They already have the hover and keyboard readout and the sr-only table.
- **U-b: by type.** `ui/src/share-bar.ts` draws one rounded bar with 2 px gaps and a legend with every figure. Under the tiles it shows *Cost by type* or *Tokens by type*: input, cache read, cache write and output, in four shades of the text color, so no provider's color is borrowed.
- **The model table** gains *Share*, its part of the period (*<0.1%* below a tenth).
- **U-c: plan bars.** A card's bars take its agent's color (`--usage-claude`, `--usage-codex`, `--usage-antigravity`, as the Cost chart does), 12 px high, with a bigger figure. Warning and critical keep their own colors.
  - Vults keeps saying *used* (22 %), not t3code's *left*: the island, the chat ring and the callouts all say used, and one word everywhere matters more.
- **U-d: refresh.** The header has a refresh button in the same segmented look, labelled *Read the usage again*. Cost and Tokens were already segmented. *Limits* stays its own tab (Plans), since Plans and Cost are separate pages here.

**Open:** compact selects when narrow, and the chat ring's popover with the same bars.

## Order

1. Phase 0 (P0.1 to P0.7), in that order: tokens and the pane first.
2. Phase 1: A1, A2, A5, A4, A6, A3, A7, A8, A9, A10. The page is shippable after A6.
3. Phase 2 (M1 and M2 are the only backend work), then Phase 3, which reuses M1.
4. Phase 6 can run beside Phase 2: it only needs P0.4.
5. Phase 4 after W4's ADR; Phase 5 last.

Each phase ends in the running app (`npm run tauri dev`): dark, light, one SP Night theme, the
Settings window at its smallest, keyboard only; screenshots in the PR.

## Map: t3code -> Vults

| t3code | What it gives | Vults today | Vults target |
|---|---|---|---|
| `components/settings/settingsLayout.tsx` `SettingsSection`, `SettingsRow` | section header with actions, container-query row | `pieces.ts` `row()` | P0.3 |
| `components/settings/SettingsGroup.tsx` | bordered group, dividers | `.card` | P0.3 |
| `components/ui/switch.tsx`, `toggle-group.tsx`, `badge.tsx`, `alert.tsx`, `empty.tsx` | primitives | partly in `controls.ts` | P0.4 |
| `components/ui/dialog.tsx`, `wizard.tsx` | modal, step strip | none | P0.5 |
| `ProviderSettingsPanel.tsx` (1043-1264) | the page, header refresh, device tabs | `pages/agents.ts` `agentsPage()` | A2-A4 |
| `ProviderInstanceCard.tsx` list mode (1212-1298) | list row | `.provider-item` | A5 |
| `ProviderInstanceCard.tsx` editor mode (1301-1588) | detail sections | `agentCard`, `agentStanding` | A6, A7 |
| `settings/providerStatus.ts` | one status vocabulary | four functions | A1 |
| `ProviderModelsSection.tsx`, `CustomModelEditor.tsx` | models table | `engineModelRows` | M3, M4 |
| `chat/ModelPickerSidebar.tsx` | picker rail | `.picker-engines` | K1 |
| `AddProviderInstanceDialog.tsx`, `AddProviderInstanceWizardSteps.tsx` | add wizard | none | W1-W3 |
| `UsageProviderSettings.tsx`, `AddUsageLimitSourceDialog.tsx` | external usage sources | none | R4 (ADR) |
| `usage/UsageProviderChart.tsx`, `UsageShareBar.tsx`, `UsageLimits.tsx` | chart, share bar, limit bars | `usage-page.ts`, `plans.ts` | U-a to U-c |

## Small fixes found while reading

- `t3-parity.md:9` points to a *t3code first* section that `ROADMAP.md` no longer has.
- `t3-parity.md:515` still lists U9 (Claude's reset credits) as *To decide*; ADR 0007 decided and built it.
- `model-picker.ts:102` sends the user to *Chat & voice* for the API provider (K3).
