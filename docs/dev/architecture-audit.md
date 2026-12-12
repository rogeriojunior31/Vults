# Architecture audit: characters, connectors and extensions

Date: 2026-12-11. Read-only audit by four parallel agents (art pipeline, animation engine and tests,
app integration, connectors and extension points), with the key claims re-checked by hand. Nothing was
changed. Paths are from the repository root; `v3/` is `design/mascots/warriors/v3/`.

Goal: make it easy to add pixel art and new character types, add connections, and ship plug-ins or
extensions, without breaking the rules that never bend (CLAUDE.md).

## 1. How it works today

### 1.1 Authoring a warrior (design side)

- `v3/build.sh` concatenates ~45 JS files into one script inside `page.html` → `index.html` (the
  preview page). `v3/export.mjs` runs the same files in a Node `vm` and writes one sheet per warrior to
  `ui/src/character/casts/warriors/<id>.json`.
- A body is a run-length grid (`"8. 5h k 2y k 7v"`, `core.js:94`), 30×36 or 40×48 for Era II, with
  region chars mapped to 4-step ramps; shading is procedural (`shade()`, `core.js:1014`).
- A frame is a sparse override object (`moves, legs, head, lean, band, blink, glow, recolor, vfx, fx,
  under, draw, dx, dy, ms`, …) read by `pose()`/`render()` (`anim.js:245,274`). Clips are code:
  closures, hash noise and `pix()` pictures.
- Everything registers into mutable globals keyed by the display name: `WARRIORS.push`,
  `Object.assign(RAMPS, …)`, `UNIQUE["Avalanche Juggernaut"]`, `BIRDS`, `HEADS`, `WEAPONS`, `CLASS`
  in `page.html`. `UNIQUE` itself is declared inside `cleric.js:4`, so file order matters.

A new warrior touches ~10 places by hand: era body file (or `core.js` for Era I/II), his own clip file,
`build.sh`, `page.html` (CLASS map and era prose), `flock.js` if the species is new, `cast.json`,
three i18n catalogs, then three generate steps (`build.sh`, `export.mjs`,
`VULTS_REGEN=1 cargo test -p vults-core view_ts`). A replaced warrior also needs a hand-written alias in
`crates/core/src/looks.rs:296-302`.

### 1.2 The app side

- A cast is already a data-only pack: `ui/src/character/casts/<id>/cast.json` + one sheet per member
  (`DrawnSheet`, `ui/src/character/drawn/sheet.ts:67-80`).
- But it is build-time only: `crates/core/build.rs` turns every `cast.json` into a static `DRAWN` table;
  `Outfit::Figure(&'static str)` and `Cast(&'static str)` only know that table; `view.gen.ts` carries the
  looks as a TS union; the UI finds casts with `import.meta.glob` (`casts/index.ts:40-41`).
- The seam is good: `drawnPack(members, loaders)` (`drawn/pack.ts:30`) takes loader functions, so a
  runtime pack only needs loaders that fetch through the app.

### 1.3 Connections and extension-like mechanisms

| Mechanism | Interface | Registration |
|---|---|---|
| Connectors | `Connector` trait (`crates/connectors/src/lib.rs:227`) | compile-time `all()`; id repeated in `ui/src/connectors.ts`, `safe_url.rs` HOSTS, `scripts/network-allowlist.txt`, and an undocumented budget arm in `app/src/gate.rs:191` (any other id gets budget 0) |
| Agents | `Agent` + `AgentDriver` traits | static `ALL` table (`crates/agents/src/registry.rs:117`), generates TS |
| Chat providers | data (`crates/chat/src/providers.rs:39`) | compile-time list |
| Skill packs | `catalog.json` pinned by commit + SHA-256, text only | compiled-in catalog, install via gate `SKILL_PACKS`, store table, Nest UI |
| Labs | `LABS` table (`crates/core/src/labs.rs:46`) | compile-time, generates TS |
| Casts | `cast.json` folder | build-time glob (Rust + Vite) |

No general plug-in system exists. Skill packs and casts are the two closest models.

## 2. Problems, by priority

### P1: blocks the goal

1. **Characters are code, not data.** Clips are JS closures in one concatenated global script; adding
   or renaming a warrior means ~10 manual edits, and the display name is the key everywhere
   (renaming ≈ 8+ edits). The id was derived from the last word of the name (`export.mjs:23`), so ids
   differ from file names (`punk.js` → `grenadier`); since phase 2 it is written in each entry.
2. **Casts cannot load at runtime.** Static `&'static str` in core, generated TS union, Vite globs and
   i18n catalogs all assume a built-in cast. A user/pack cast is impossible today.
3. **Almost no validation.** An unknown region char paints `#ff00ff` silently (`core.js:1037`), rows
   overflow are truncated, mistyped frame keys are ignored, ink outside the tile is clipped silently,
   unknown vfx kinds are ignored and unknown fx glyphs crash. The weapon check (`weapons.js:54-87`) is
   printed into the page, never asserted. No `scripts/check-*` touches warriors.
4. **Connectors need code in five places**, one undocumented (`gate.rs:191`), and `Secret` is a closed
   enum, so a credentialed connector needs a new variant.

### P2: cost and fragility

5. **Duplication.** The frame merge `P` is copied into 20 files, the `F/mix/step/keys` easing into 13,
   arm factories into ~20, the row encoder `G` into 6 (only 2 validate width), the wing helpers
   (`wingRows`, `WF/WL/WS/FW/SFW`) into 5 files with small differences. Warrior code is ~13,000 lines
   against ~2,100 lines of engine.
6. **The clip-set assembly is written three times** (`export.mjs:199`, the act.html heredoc in
   `build.sh`, `page.html:106`) and the clip-name lists twice; they already drifted. The required-clip
   list in `crates/core/src/cast_tests.rs:39-64` (24) differs from `export.mjs` CLIPS (25).
7. **Order and global state.** Mutable `W/H/CW/CH` via `useSize`, `AW` frozen at load, `bigger()` must
   run after the clips it scales and does not scale `moves`, `under` or `hide`, `transformFly` only
   runs automatically for files loaded before `transform.js`, roster order comes from file order plus a
   `splice` (`wing.js:496`).
8. **Effects are closed.** `drawVfx`, `drawGear`, `GLYPHS` are if/else chains; a new kind touches four
   or more switch sites (`anim.js`, `actions.js`, `transform.js:258`, `export.mjs:152`).
9. **Size.** The warriors cast is 14 MB (335–706 KB per sheet, full + small copies, no run-length
   encoding), bundled into the app.

### P3: drift and hygiene

10. `scripts/check-file-size.mjs` only scans `app/src`, `crates`, `ui/src`, so `v3/core.js` (1123),
    `crypt.js`, `guns.js` are over the 800-line ceiling unchecked.
11. Docs: `drawn/sheet.ts:63` points to a missing `docs/contributing/characters.md`;
    `docs/guide/island.md:46` says twenty-five figures (there are 30); `NEW-WARRIOR.md` says
    `cargo build` where the regen is a test. Wider: ADRs 0001-0006 were removed on purpose (commit
    `14144c76`, "CLAUDE.md keeps the rules"), yet about 150 comments still cite ADR 0002, 0004, 0005
    and 0006; they should point at `docs/safety.md`, CLAUDE.md or the code that holds each rule.
12. Core reads UI files at build/test time (`crates/core/build.rs`, `cast_tests.rs:4`,
    `looks.rs:672`), a layering leak `check-layers.sh` cannot see (it checks crate deps only).
13. Zeca is a separate Python pipeline (`design/mascots/zeca/zeca.py`, 1,774 lines) against the
    no-Python rule for the product (it is design-time only, but it is a second authoring system).

## 3. Target architecture

### 3.1 One pack format: "Vults packs"

A `pack.json` manifest parsed with `deny_unknown_fields` in a new Core-layer crate `crates/packs`
(validation only, no IO):

```
{ "schema": 1, "id": "warriors", "kind": "character", "version": "1.4.0",
  "title": "Vults Warriors", "author": "…", "license": "MIT", "vults": ">=0.N",
  "files": { "cast.json": "<sha256>", "knight.json": "<sha256>", … },
  "permissions": [], "i18n": { "pt-BR": {…}, "es": {…}, "zh": {…} },
  "replaces": { "warrior-mercenary": "warrior-cardsharp", "warrior-hacker": "warrior-wing" } }
```

Kinds:

1. **character**: data only (today's `cast.json` + sheets). Ids are prefixed by the pack id; species
   must be known flock species; size caps; the retired/replaced map moves out of `looks.rs` into
   `replaces`.
2. **skills**: today's skill pack under the common manifest.
3. **connector (declarative)**: read-only HTTPS GETs, a mapping from JSON to `Snapshot`/`Row`/`Event`,
   an interval, run by a generic `DeclarativeConnector` that implements `Connector`, so every request
   still goes through `poll_admitted` and the gate. Permissions `net:<host>` and `secret:<pack-id>`
   (a new `Secret::Pack(id)`). CLI-backed connectors (`gh`, `glab`) stay compiled in: a
   manifest-chosen spawn would break `check-network.sh`.
4. Later: `theme`, `sound` (data).

Never allowed: executable code of any kind (JS in the webview, native libraries, scripts, hooks),
spawning processes, raw sockets, non-HTTPS or loopback hosts, remote writes (at first), answering
permissions or touching agent configs, reading other secrets, shadowing built-in ids. WASM is not
justified now: a new runtime, memory and start-up cost; revisit only if declarative connectors prove
too weak.

Discovery: built-in packs compiled in as today; user packs in
`$XDG_DATA_HOME/vults/packs/<id>/<version>/`, from a curated catalog pinned per release (the skill-pack
model); sideloading a folder behind a Lab. Validation on install and every load: schema, hashes,
license allowlist, paths inside the folder, size caps, character checks, connector mapping types.
Consent recorded in `consents` (`kind = "pack"`, `subject = id@version`); install/remove audited;
an update that widens permissions asks again. The gate reads budgets and switches for `pack:<id>`
from the registry, which also removes the hard-coded `gate.rs:191` arm. One "Packs" page in the Nest
generalises `ui/src/surfaces/nest/skill-packs.ts`.

### 3.2 Characters as data

- **Authoring format** per character: `body.json` (grid as plain rows, palette with namespaced ramps,
  regions, views, parts such as head, eyes and arms, weapon, bird, list head) and `clips.json` (clip →
  frames of named ops such as `{ "weapon": [hx, hy, ang] }`, `"use": ["crouch", 4]`, `"$extend"` in place
  of `P`).
- **Procedural pieces stay code behind a small registry**: `register("wing", opts => pixels)`, muzzle
  flash, snowfall, data bits, called from data as `["gen", "wing", { "open": 2, "edge": "chrome" }]`.
  The era kits (`GK`, `TK`) and the wing helpers become modules of that registry (ES imports, not
  concatenation).
- **Effects through registries**: `vfx`, `draw` and `fx` kinds register their draw, scale, centre and
  fly-end functions once; unknown kinds are an error.
- **One loader** validates and builds the clip set; the preview page, the act page and the exporter all
  use it, so the three copies of the assembly and the two clip-name lists collapse into one.
- **The id, class, label and era live once in `body.json`**; `cast.json`, the i18n keys and the page's
  CLASS map are generated from it.

### 3.3 Runtime casts in the app

- Core: `Cast` and `Outfit::Figure` hold owned or interned strings; the registry arrives as data
  (`Input::SetCasts(Vec<CastManifest>)`), with the static `DRAWN` table as the built-in default; core
  stays free of IO. Fallbacks stay: unknown cast → `vults`, unknown look → `auto`, `replaces` applied
  on parse.
- App: finds packs (built-in + user folder), validates, sends manifests to the core, serves sheets to
  the UI through a Tauri command (the CSP stays `connect-src 'self' ipc:`).
- UI: `casts/index.ts` gets loaders from the app instead of `import.meta.glob` for user packs; labels
  fall back to the pack's own i18n, then English; `TALLEST = 48` becomes per cast.

## 4. Migration, in phases

Each phase ships on its own and keeps every warrior pixel-identical (checked by exporting before and
after and comparing the JSON byte for byte).

1. **Guard rails (small, no format change).** A `scripts/check-warriors.mjs` over the existing vm
   harness: every frame inside its tile, weapon identical across frames (assert `weaponCheck`), every
   required clip present in `clips` and `small.clips`, palette under the key cap and free of `A K z`,
   no `#ff00ff`, `ms > 0`, known fx/vfx/draw kinds, deterministic output. One clip-name list shared by
   `export.mjs`, the page and `cast_tests.rs`. Extend `check-file-size.mjs` to `design/**/*.js` with a
   baseline. Fix the doc drift (characters.md, island.md count, NEW-WARRIOR regen step).

   **Done (2026-12-11):** `scripts/check-warriors.mjs` (in CI and CLAUDE.md) checks every clip, frame
   times, known vfx/draw/fx kinds, no `#ff00ff`, no body cut by the tile, the same weapon in every
   frame, and that the sheets on disk are byte-identical to a fresh export. It found 120 frames that
   predate it (119 bodies cut by the tile, most a toe row lost when a frame drops the body by 1, and
   one Dusk Hunter `run` frame with a shorter glaive), kept in `scripts/warriors-baseline.json`, which
   may only shrink. The exporter and the check share `design/mascots/warriors/v3/load.mjs`; the clip
   names live in `ui/src/character/drawn/clips.json`, read by both and by `cast_tests.rs`.
   `check-file-size.mjs` covers `design/` (`.js`, `.mjs`, `.py`). The ADR citations are left for their
   own change.
2. **De-duplicate the engine.** One kit module with `P`, easing `F`, arm factories, `G` (with width
   check), wings, crew; the clip-set assembly in one function; `bigger()` scales `moves`, `under` and
   `hide`; `transformFly` applied by the loader, not by file order; ids explicit instead of last word.

   **Done (2026-12-11):** the clip set is assembled once (`clipSetOf` in `anim.js`) for the page,
   act.html and the exporter. It showed an older exporter bug: the generic `run` and `done` went over
   each warrior's own, so the app never played the run and done drawn for him (the page did); it does
   now, in a commit of its own. Shared instead of copied: the frame merge (`mergeOf`, 20 copies in 6
   variants that differed only in which lists add up), the key-pose clip (`keyFrames`, `mixPose`, 13
   copies each), the body-row encoder (`rowsOf`, 6 copies, now every one checks the width) and the
   gloved arm (`gloveArm` in `actions.js`, 17 arms in 15 files). `bigger()` also scales `moves`, the
   `under` pictures and a list of `drop`s (none reaches it yet; `hide` names cells, not places).
   Every warrior's flight is transformed once, last (`finish.js`), with `AFTER_FLY` for what a warrior
   does to the finished flight; 19 files no longer have to remember the call. Each warrior's `id` is
   written in his entry, and `check-warriors` checks `cast.json` agrees with the sources (members in
   order, look, era, label, the bird he flies as). Every sheet stayed byte-identical except the
   run/done fix. Kept per warrior on purpose: the wings and crew helpers, which are each warrior's own
   art and differ in more than parameters.

3. **Data format for bodies, then clips.** Move bodies to `body.json` first (they are already near
   data), generate `cast.json`, CLASS and i18n keys from them; then move clips one warrior at a time,
   with `gen` calls for procedural parts. Move `replaces` out of `looks.rs`.

   **Done in part (2026-12-11):** the retired and replaced looks left `looks.rs` for the cast's own
   `cast.json` (`retired`, each with `now`, the member in its place); `build.rs` refuses a retired
   look that is a member again, or replaced by one that is not a member, and `Outfit::parse` reads the
   table, so a warrior who leaves needs no Rust. The Warriors' members in `cast.json` are written by the
   exporter from the sources (id, look, bird, era, label) and `check-warriors` fails on a hand edit; the
   cast's name, its eras and `retired` stay hand-written. **Not done, on purpose: the bodies and clips
   as JSON.** The format the app reads is already data, checked (the sheets and `cast.json`), and a
   pack (phase 4) carries those. Moving the *authoring* to `body.json`/`clips.json` changes how every
   warrior is drawn: the bodies are readable text grids composed in code (`BARE.slice`, shared
   colours), the clips lean on per-warrior helpers, and the review page is built from the same files.
   It is the owner's decision (question 2 below), and nothing in phases 4 to 6 depends on it.
4. **Pack manifest and runtime casts.** `crates/packs`, interned looks in core, app-side discovery and
   sheet serving, the Packs page; skill packs migrate onto the same manifest and store table.

   **Done in part (2026-12-11):** `crates/packs` (Core layer, no IO): `parse` reads a `pack.json` with
   `deny_unknown_fields` and refuses a schema other than 1, a bad id or version, an empty title or
   author, a license off the permissive list, a path that could leave the pack (`..`, absolute, hidden,
   backslash, a trailing dot, a Windows device name such as `nul.json`, anything but plain characters),
   two paths that are one file on a case-insensitive disk, a file listed twice, a file type its kind
   does not take (a character pack: `.json` and `.png`; skills: `.md` and `.txt`; never `pack.json`,
   a script or a binary), a hash that is not a SHA-256, more than 256 files, any permission on a data
   kind, a title or author with control or direction marks, a manifest over 64 KiB, and a character
   pack without `cast.json`; `verify` asks the caller's `read` for at most the bytes the caps leave
   (4 MiB a file, 32 MiB a pack), checks each against its pin and returns them, so what the app
   serves is what was checked, the same on install and every load. Refusing a built-in pack's id is
   the app's job (it knows them). A test describes the shipped Warriors folder as a
   pack and verifies it. Kinds today: `character` and `skills`; `connector` joins in phase 5 with its
   permissions. **Waits for the app run (it changes what the running app does):** casts as data in the
   core (`Input::SetCasts`, owned looks), discovery and sheet serving in the app, the Packs page, and
   skill packs moved onto the manifest. Nothing reads a user's pack yet, so nothing new reaches the app.

   **Done (2026-12-11), the built-in path:** the Warriors' folder is a pack: the exporter writes its
   `pack.json` (every file pinned by SHA-256; `check-warriors` fails when it is stale). `app/build.rs`
   builds each cast folder with a `pack.json` into the binary, brotli-compressed (1.03 MB for the
   Warriors; the UI's bundle lost 14.8 MB of sheets). `app/src/packs.rs` reads each manifest with
   `vults_packs::parse` and serves a sheet through `cast_sheet` only if the manifest lists it,
   it decompresses under `MAX_FILE` and its hash is the pin's. The UI asks for each sheet through
   the bridge (imported only when a sheet is first wanted); a refused sheet keeps the bird and is not
   asked for again. Checked in the running app: all 30 sheets served, wrong names refused, the run and
   done of six warriors drawn byte-identical to before. **Still open, for the first pack from
   outside:** packs found at run time (the catalog's install folder), casts as data in the core
   (`Input::SetCasts`, owned looks; today a cast's members are known at build time, from
   `cast.json`), the Packs page, and skill packs on this manifest. Each waits for a real pack to load,
   so it is built and checked against one.
   **Done (2026-12-11), the first pack from outside:** the owner chose to try sideloading behind a
   Lab (*Packs from a folder*), with a cast drawn for it: the Christmas flock (`design/mascots/natal/`,
   three vultures on the Warriors' engine, every clip, kept out of the app; its exporter checks it as
   `check-warriors` does and writes `natal/pack/`). `crates/packs` reads a character pack's
   `cast.json` strictly (`character.rs`: the cast is the pack's, looks are `<pack>-<member>`, every
   sheet a file of the pack, plain labels, no `retired`). The core keeps its built-in table and takes
   casts at run time (`flock::register_cast`, looks leaked once into `&'static str` instead of owned
   ones: a pack is installed a few times in a run at most), refusing a cast id or a look already taken;
   the generated Outfit union stays built-in only. The app (`user_packs.rs`) reads a folder whole,
   checks it and shows it (`pack_inspect`); **Install** (`pack_install`) re-reads it, refuses one that
   changed since it was shown, copies the checked bytes whole or not at all, records the consent to that
   `pack.json` and an audit line (`pack-install`), registers the cast and tells every window. At
   start the installed packs are checked again before the settings load and kept only with their
   consent; each sheet is checked again when served. Broken copies are refused, each for its reason
   (a changed file, a built-in id, a path with `..`, a file over the cap, a look off the naming). **Not
   done:** remove and update, the Packs page, the catalog, and skill packs on this manifest. **Debt:**
   the core reads the registered casts from a process-wide table (a lock taken only when a cast is
   not a built-in one), not from its State; `Input::SetCasts` with owned looks is the clean path. The
   installed packs are read and hashed whole on the setup thread at start (fine at a few MB).
5. **Declarative connectors.** `DeclarativeConnector`, `Secret::Pack`, gate budgets from the pack
   registry, consent and audit; port Gitea as the proof (GitHub and GitLab stay CLI-backed).

   **Done (2026-12-11), the base:** a `connector` kind in `crates/packs` (`connector.rs`): the API base
   (HTTPS, a named host, never loopback or an IP literal), the one `net:<host>` permission it must ask
   for, a token header with `secret:<id>`, an interval of 60 s to a day, and 1 to 8 lists, each a plain
   path and query, 1 to 5 pages and JSON Pointers to an item's key, title, link and watched fields; no
   expression, condition or loop; lists × pages at its interval fit in 3000 requests a day, and a
   path that pages has no `page=` of its own. The host is read with the URL standard's parser, so
   `0x7f.1` is the IP it is and refused. `crates/connectors/src/declarative.rs` runs one: each GET admitted
   by the gate as `pack:<id>`, the token from `Secret::Pack(id)` read off the async workers, no proxy
   or redirects, a resolver that refuses loopback, private, CGNAT and link-local addresses, every
   request traced even when the deadline drops it, 1 MiB and 60 s caps, `Declarative::new` checking
   a manifest again whoever built it, links kept only under the base, duplicate keys or a bad field
   failing the whole snapshot; news is an item that appears or a watched field that changes, told in
   the service's words and the pack's label. `gate::budget` asks `vults_connectors::is_connector`
   instead of listing `"github" | "gitlab" | "gitea"`. Tested against a loopback server. **Gitea stays
   compiled, on purpose:** its pull requests need a request per item (details, statuses, Actions runs
   and jobs, reviews) and rules (a stale or dismissed approval never counts, an unknown check never
   turns green) that a declarative format could only hold by becoming code, which a pack never is.
   **Not done:** loading connector packs (the catalog), their consent and audit on install, and a
   switch for each in Settings; nothing the user sees changed.
6. **Size.** Run-length encode sheets and drop the `small` copy if it can be derived at load; ship big
   casts as downloadable packs on a click instead of bundling all 14 MB.

   **Measured, and dropped (2026-12-11):** the 14 MB is the sheets as raw JSON. Tauri embeds the
   UI's assets brotli-compressed, and the 30 sheets compress to 0.88 MB (0.52 MB without `small`); in
   memory a sheet is parsed only when its member is first drawn. Run-length encoding, deriving
   `small` at load or downloading casts would save at most ~0.4 MB of the binary for a new format,
   load-time work and a network path, so none of it is done. Revisit if a cast grows past a few MB
   compressed (`brotli` of the folder is the number to watch, not its size on disk).

## 5. Open questions for the owner

Until they are answered, the work keeps every door open: only a curated catalog pinned per release
(no sideloading, no user-made packs), no editor page (the sources stay hand-written, checked by
`check-warriors`), and Zeca stays on `zeca.py`. Each of these can still change without undoing a phase.

- Should user packs be allowed at all at first, or only a curated catalog per release?
- Is a design-time authoring tool (an editor page that writes `body.json`/`clips.json`) wanted, or is
  hand-editing data files enough?
- Should Zeca move to the same format, retiring `zeca.py`?
