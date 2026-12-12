import { Bridge, type ZecaSpeaks } from "../../../bridge";
import { SPECIES, speciesSet } from "../../../character/flock";
import { LOOK_GROUPS } from "../../../character/looks";
import { CASTS, figureSet, loadUserCasts, memberByLook, onFigureReady, setCast, VULTS, type CastId, type CastMember } from "../../../character/casts";
import { drawFrame, FrameCache, frameAt, type Frame, type SpriteSet } from "../../../character/sprites";
import { perchOf } from "../../../character/zeca";
import { el } from "../../../dom";
import { STAGE_ROOM } from "../../../island/scene-layouts";
import { t } from "../../../i18n";
import { castList, figureCard, liveFigures, splitLabel } from "../figures";
import { button, row, saveSetting, toggle, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";
import { dropdown, segmented } from "./controls";

/** Zeca's looks, as crates/core/src/looks.rs names them. */
const LOOKS = LOOK_GROUPS.flatMap((g) => g.looks);

let redraw: (() => void) | null = null;
/** The Type whose list shows. Picking a Type only browses: Zeca changes when a figure is picked. */
let browse: CastId | null = null;
// A character's sheet arrived: its card drew the bird in its place.
onFigureReady(() => redraw?.());

/** A drawn cast's characters to pick from, each alive and greeting the pointer. */
/** A cast's characters by its groups (the Warriors' eras), as the species are by where they live. */
function memberGrid(castId: CastId, picked: CastMember | null, pick: (m: CastMember) => void): HTMLElement[] {
  const cast = CASTS.find((c) => c.id === castId);
  if (!cast) return [];
  const groups = cast.groups.length ? cast.groups : [{ id: "", label: "" }];
  return groups.flatMap((g) => {
    const members = cast.members.filter((m) => !cast.groups.length || m.group === g.id);
    if (!members.length) return [];
    const canvases = liveFigures(members.map((m) => figureSet(m.species, m.lookId, false)));
    const grid = el("div", { class: "species-grid" }, ...members.map((m, n) => {
      const card = figureCard(canvases[n]!, ...splitLabel(m.label), m === picked, () => pick(m));
      card.dataset.setting = `figure:${m.id}`;
      return card;
    }));
    grid.setAttribute("aria-label", t(g.label || cast.label));
    return g.label ? [el("h3", { class: "species-family", text: t(g.label) }), grid] : [grid];
  });
}

/** What Zeca remembers, and what may work on it: Settings → Memory (deep link `chatmemory`,
 *  from the Nest's Memory). */
function memorySection(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  // The page's title says Memory: this one stays for a reader and as the Nest link's focus target.
  const memoryTitle = el("h2", { class: "settings-group-title", text: t("Journal and recall") });
  memoryTitle.dataset.chatSection = "memory";
  memoryTitle.dataset.setting = "chat-memory-heading";
  memoryTitle.tabIndex = -1;
  return [
    memoryTitle,
    ...(state.chatSection === "memory" ? [button(t("Back to Chat"), () => void Bridge.openNest("memory"))] : []),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Zeca's memory"),
        t("Keeps a local journal, secrets redacted. What Zeca recalls reaches the chat's model. Off, both stop."),
        toggle(state.memory, async (on) => {
          await Bridge.setMemory(on);
          state.memory = on;
          ctx.render();
        }),
        t("Logs each turn's time and changes, each card's answer and the chat on this computer, secrets redacted. Only what Zeca recalls reaches a model; Clear history, on the Usage and budget page, deletes the journal."),
      ),
      ...(state.memory
        ? [
            row(
              t("A summary of each day"),
              t("Sends yesterday's journal to Claude for a short summary, up to 8 times a day."),
              toggle(withDefault("journalSummary", state.journalSummary), async (on) => {
                await Bridge.setJournalSummary(on);
                state.journalSummary = on;
              }),
              t("Claude Code's Haiku, on your subscription and with no tools, writes it once a day for Zeca to recall. Only days since you turned this on; each request is logged locally."),
            ),
            row(
              t("Suggest what to remember"),
              t("Sends the conversation you leave to Claude to suggest memories, up to 20 times a day."),
              toggle(withDefault("memorySuggest", state.memorySuggest), async (on) => {
                await Bridge.setMemorySuggest(on);
                state.memorySuggest = on;
              }),
              t("Claude Code's Haiku, on your subscription and with no tools, proposes up to three facts from it; accept or decline each in the Room's Memory. It skips conversations with outside content; each request is logged locally."),
            ),
            row(
              t("Let Zeca sleep on it"),
              t("At night, while idle, Claude proposes memory merges for you to accept in the Room."),
              toggle(withDefault("sleep", state.sleep), async (on) => {
                await Bridge.setSleep(on);
                state.sleep = on;
              }),
              t("Each night from 2 a.m., while idle, Zeca proposes removing duplicate facts. With this on, Claude Code's Haiku (on your subscription, no tools, up to 4 requests a day) also reads his memories and last week's summaries to propose merges, which wait in the Room, and writes a short debrief."),
            ),
            row(
              t("Recall by meaning"),
              t("Recall by meaning, not only words, with a local Ollama. Nothing leaves this computer."),
              toggle(withDefault("localEmbeddings", state.localEmbeddings), async (on) => {
                await Bridge.setLocalEmbeddings(on);
                state.localEmbeddings = on;
              }),
              t("Uses Ollama's nomic-embed-text model on this computer."),
            ),
          ]
        : []),
    ),
  ];
}

/** Now, on your return, or never: the core holds the budget, this only says the choice. */
function speakingChoice(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  const box = segmented<ZecaSpeaks>(
    [
      { value: "now", label: t("Now") },
      { value: "debrief", label: t("On your return") },
      { value: "never", label: t("Never") },
    ],
    state.zecaSpeaks,
    async (speaks) => {
      await Bridge.setZecaSpeaks(speaks);
      state.zecaSpeaks = speaks;
    },
  );
  box.setAttribute("aria-label", t("When Zeca speaks unasked"));
  box.classList.add("zeca-speaks");
  return box;
}

/** Zeca on or off: here and in General → Quick settings. */
export function zecaOnRow(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  return row(
    t("Zeca on"),
    t("Chats and listens. Off, Chat stops; the flock, cards and dictation keep working."),
    toggle(state.zeca, async (on) => {
      await Bridge.setZeca(on);
      state.zeca = on;
      ctx.render();
    }),
  );
}

export function zecaPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  setCast(state.cast); void loadUserCasts();
  redraw = () => { if (state.page === "zeca") ctx.render(); };
  // He never follows Settings → Flock → Type: a character's look makes him that one, any other keeps
  // his feathers (a black vulture until the user picks otherwise).
  const look = state.zecaLook || "auto";
  const member = memberByLook(look) ?? null;
  const worn = member?.cast ?? VULTS;
  const kind = browse ?? worn;
  const choose = async (next: { species: string; look: string }) => {
    if (next.species !== state.zecaSpecies) {
      await Bridge.setZecaSpecies(next.species);
      state.zecaSpecies = next.species;
    }
    await Bridge.setZecaLook(next.look);
    state.zecaLook = next.look;
    browse = null;
    ctx.render();
  };
  const canvases: { id: string; canvas: HTMLCanvasElement }[] = [];
  // Each preview perches on the same wire line, so their sizes compare at a glance.
  const SCALE = 3;
  const W = 44;
  const WIRE = 36;
  const wears = (id: string) => worn === VULTS && id === state.zecaSpecies;
  const card = (id: string, name: string, latin: string): HTMLElement => {
    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE;
    canvas.height = (WIRE + 4) * SCALE;
    // As drawn: the stylesheet's card size would resample it.
    canvas.style.width = `${canvas.width}px`;
    canvas.style.height = `${canvas.height}px`;
    canvas.setAttribute("aria-hidden", "true");
    canvases.push({ id, canvas });
    const b = el(
      "button",
      {
        class: `species${wears(id) ? " on" : ""}`,
        onclick: () => {
          if (wears(id)) return;
          saveSetting(
            b,
            // A character picked before gives way to the bird, in the season's hat.
            () => choose({ species: id, look: worn === VULTS ? look : "auto" }),
            () => ctx.render(),
          );
        },
      },
      canvas,
      el("span", { class: "species-name", text: name }),
      el("span", { class: "species-latin", text: latin }),
    );
    b.setAttribute("aria-pressed", String(wears(id)));
    b.dataset.setting = `species:${id}`;
    return b;
  };
  const group = (family: string, title: string) => [
    el("h3", { class: "species-family", text: title }),
    el("div", { class: "species-grid" }, ...SPECIES.filter((s) => s.family === family).map((s) => card(s.id, t(s.name), s.latin))),
  ];
  // Zeca in his own feathers, or in the look picked (Auto shows his feathers: the season decides).
  const zecaCanvas = document.createElement("canvas");
  zecaCanvas.className = "zeca-preview";
  // His portrait leads the page: twice the species' scale, still whole pixels.
  const HERO = 4;
  zecaCanvas.width = W * HERO;
  zecaCanvas.height = (WIRE + 10) * HERO;
  zecaCanvas.setAttribute("role", "img");
  const labelPreview = () =>
    zecaCanvas.setAttribute(
      "aria-label",
      !state.zecaLook || state.zecaLook === "auto" || state.zecaLook === "none" ? t("Zeca, in his own feathers") : t("Zeca, in the look you picked"),
    );
  labelPreview();
  zecaCanvas.hidden = !state.zeca;
  // He greets the pointer, as the characters' cards do.
  let heroHover: number | null = null;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    zecaCanvas.addEventListener("pointerenter", () => { heroHover = performance.now(); });
    zecaCanvas.addEventListener("pointerleave", () => { heroHover = null; });
  }
  const shown = new WeakMap<HTMLCanvasElement, Frame>();
  const heroCaches = new WeakMap<SpriteSet, FrameCache>();
  const paint = () => {
    // A hidden window draws nothing; the next tick catches up.
    if (document.hidden) return;
    const now = performance.now();
    for (const { id, canvas } of canvases) {
      const set = speciesSet(id);
      // Idle frames last hundreds of ms: most ticks change nothing, and a repaint is a rect per cell.
      const frame = frameAt(set.clips.idle, now);
      if (shown.get(canvas) === frame) continue;
      shown.set(canvas, frame);
      const c = canvas.getContext("2d")!;
      c.clearRect(0, 0, canvas.width, canvas.height);
      drawFrame(c, set, frame, 10, WIRE - perchOf(set), SCALE);
    }
    if (state.zeca) {
      const set = figureSet(state.zecaSpecies, look, false);
      const hello = heroHover !== null ? set.clips.hello : undefined;
      const frame = hello ? frameAt(hello, performance.now() - heroHover!) : frameAt(set.clips.idle, performance.now());
      if (shown.get(zecaCanvas) !== frame) {
        shown.set(zecaCanvas, frame);
        const c = zecaCanvas.getContext("2d")!;
        c.clearRect(0, 0, zecaCanvas.width, zecaCanvas.height);
        // The island's drawing at one scale for every figure, never fitted to the frame: a
        // character from its fine sheet at the size it has on the wire beside a bird. Centred on
        // its resting cells, so a gesture never shifts it.
        let left = Infinity, right = -Infinity;
        for (const [part, x] of set.clips.idle.frames[0]!.layers) for (const r of set.parts[part] ?? []) { left = Math.min(left, x); right = Math.max(right, x + r.length); }
        let cache = heroCaches.get(set);
        if (!cache) heroCaches.set(set, (cache = new FrameCache(set)));
        cache.draw(c, frame, Math.round((W - (right - left)) / 2 - left), WIRE + 6 - perchOf(set), HERO, false, undefined, STAGE_ROOM);
      }
    }
  };
  // One timer at a time: every render of this page replaces it.
  window.clearInterval(state.previews);
  state.previews = undefined;
  paint();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) state.previews = window.setInterval(paint, 100);
  const species = SPECIES.find((x) => x.id === state.zecaSpecies);
  return [
    el("h1", { text: "Zeca" }),
    el("p", { class: "lede", text: t("The bird who chats, listens and remembers, and how he looks.") }),
    el(
      "section",
      { class: "card zeca-hero" },
      zecaCanvas,
      el(
        "div",
        { class: "zeca-hero-body" },
        el("div", { class: "zeca-hero-name" }, el("span", { text: "Zeca" }), member && worn !== VULTS ? el("span", { class: "zeca-hero-species", text: splitLabel(member.label)[0] }) : species ? el("span", { class: "zeca-hero-species", text: t(species.name) }) : null),
        el("p", {
          class: "row-about",
          text: state.zeca
            ? t("Zeca is the bird in front: the session that needs you, or the one you picked.")
            : t("Zeca is off: the session in front keeps its own bird."),
        }),
        el(
          "div",
          { class: "rows" },
          zecaOnRow(ctx),
        ),
      ),
    ),
    el(
      "div",
      { class: state.zeca ? "zeca-details" : "zeca-details zeca-inactive" },
      el("h2", { class: "settings-group-title", text: t("Look") }),
      el(
        "section",
        { class: "card rows" },
        row(
          t("Type"),
          t("A vulture in his own feathers, or a character of a drawn cast."),
          castList(kind, (id) => { browse = id; ctx.render(); }),
          t("He is a vulture until you pick him a character; the Flock's Type does not change him."),
        ),
        kind === VULTS && worn === VULTS ? row(
          t("What he wears"),
          t("Only Zeca wears it; the flock keeps its feathers."),
          // The looks are labelled with tk(): translated here, where they are shown.
          dropdown(
            LOOKS.map((l) => ({ ...l, label: t(l.label) })),
            withDefault("zecaLook", state.zecaLook),
            async (look) => {
              await Bridge.setZecaLook(look);
              state.zecaLook = look;
              shown.delete(zecaCanvas);
              labelPreview();
              paint();
            },
          ),
          t("Auto picks a seasonal hat: witch (Oct 1 to Nov 1), Santa (Dec 1 to 26), party (Dec 31 to Jan 2), bunny ears (Good Friday to Easter Monday). Other outfits only when you pick them."),
        ) : null,
      ),
      el("h2", { class: "settings-group-title", text: t("Speaking") }),
      el(
        "section",
        { class: "card rows" },
        row(
          t("When Zeca speaks unasked"),
          t("News he brings on his own, such as last week's recap. Cards always open the island."),
          speakingChoice(ctx),
          t("Now opens the island for at most 4 of these an hour, and never while a full-screen app is in front (on Windows; Linux can't tell). On your return keeps them for when you unlock the screen or end a pause, with last night's debrief. Never leaves them waiting in the island."),
        ),
      ),
      ...(kind === VULTS ? [
        el("h2", { class: "settings-group-title", text: t("Species") }),
        el("p", { class: "note", text: t("The one you pick is Zeca on the island and in Chat.") }),
        ...group("new-world", t("Vultures of the Americas")),
        // Open, as the Warriors' eras are: every species shows, grouped by where it lives.
        ...group("old-world", t("Vultures of Africa, Europe and Asia")),
      ] : [
        el("h2", { class: "settings-group-title", text: t("Character") }),
        el("p", { class: "note", text: t("The one you pick is Zeca on the island and in Chat.") }),
        ...memberGrid(kind, member, (m) => void choose({ species: m.species, look: m.lookId })),
      ]),
    ),
  ];
}

/** Settings → Memory: what Zeca keeps, and what may work on it. */
export function memoryPage(ctx: SettingsPageContext): HTMLElement[] {
  return [
    el("h1", { text: t("Memory") }),
    el("p", { class: "lede", text: t("What Zeca keeps on this computer and what may read it; nothing leaves unless you turn that on.") }),
    ...memorySection(ctx),
  ];
}
