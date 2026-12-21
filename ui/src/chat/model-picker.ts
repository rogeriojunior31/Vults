// The chat's engine and model picker: the engines on the left, the browsed one's models on the right
// (searchable, starred first) and its effort under them. It only draws: the panel owns the state and
// every change goes back through `on`, so the picker can never switch an engine by itself.
import type { ApiStatus, ChatEngines, ChatPick, ChatProvider, ModelChoice } from "../bridge";
import { brandMark } from "../brands";
import { el } from "../dom";
import { CLI_ENGINES, isCliEngine, SIGN_IN } from "../engines";
import { t, tk } from "../i18n";
import { icon } from "../island/icons";
import { readCustomModels, saveFavorites } from "../model-prefs";

export { readFavorites } from "../model-prefs";

/** Every effort the CLIs share, as the picker names them. */
export const EFFORTS: Record<string, string> = {
  low: tk("Low"),
  medium: tk("Medium"),
  high: tk("High"),
  xhigh: tk("Extra high"),
  max: tk("Max"),
};

/** How a CLI engine stands, as its menu row says it. */
const ENGINE_STATE = { "signed-in": tk("Signed in"), installed: tk("Installed"), missing: tk("Not installed") } as const;


/** The Favorites view is the picker's own: the panel only repaints it (`on.favorites`). */
let favoritesView = false;
/** Where the rail's indicator stood at the last paint, so it slides from there. */
let railAt = -1;
/** One rail button's height and gap, in px (`.rail-item` in quick-footer.css). */
const RAIL_STEP = 38;

/** Models the picker lists before *More models*. */
const PICKER_FIRST = 6;

/** The model and effort a pick runs: what it names, else what its CLI runs by default (the app
 * sends that, so the picker never shows a vague "default"). */
export function running(pick: ChatPick, models: ModelChoice[]): { model: ModelChoice | null; id: string | null; effort: string | null } {
  const model = (pick.model ? models.find((m) => m.id === pick.model) : models.find((m) => m.default)) ?? null;
  return { model, id: pick.model ?? model?.id ?? null, effort: pick.effort ?? model?.defaultEffort ?? null };
}

/** The efforts a pick can run at: the model's own, else (no model named) what its CLI takes by default. */
export function effortsFor(p: ChatProvider, pick: ChatPick, all: ModelChoice[]): string[] {
  const model = running(pick, all).model;
  if (model) return model.efforts;
  if (pick.model) return [];
  return isCliEngine(p) && CLI_ENGINES[p].anyEffortByDefault ? Object.keys(EFFORTS)
    : all.length ? Object.keys(EFFORTS).filter((e) => all.every((m) => m.efforts.includes(e))) : Object.keys(EFFORTS);
}

/** A model's provider when its label reads "provider/Name" (OpenCode's), else null. */
const modelGroup = (label: string): string | null => /^[\w.-]+\/./.test(label) ? label.slice(0, label.indexOf("/")) : null;
/** A model's label without its provider prefix. */
export const modelName = (label: string): string => modelGroup(label) === null ? label : label.slice(label.indexOf("/") + 1);

export interface ModelPickerView {
  /** The engine whose models show; switching happens only by picking one of them. */
  browsing: ChatProvider;
  provider: ChatProvider;
  providers: ChatProvider[];
  engines: ChatEngines | null;
  api: ApiStatus;
  picks: Record<string, ChatPick>;
  models: Partial<Record<ChatProvider, ModelChoice[]>>;
  modelsFailed: Partial<Record<ChatProvider, boolean>>;
  hiddenModels: Set<string>;
  favorites: Set<string>;
  query: string;
  showAll: boolean;
  /** A specialist's conversation still on its own choice can go back to its defaults. */
  useDefaults: boolean;
  error: string;
  canSignIn: boolean;
  hasSettings: boolean;
  engineName: (p: ChatProvider) => string;
  name: (p: ChatProvider) => string;
  /** The panel's roving-focus marker for a menu item. */
  choice: <T extends HTMLElement>(node: T, key: string, selected?: boolean) => T;
}

export interface ModelPickerActions {
  browse: (p: ChatProvider) => void;
  /** Picks a model or effort of `p`, which also moves the conversation to `p`. */
  choose: (next: ChatPick, p: ChatProvider) => void;
  /** The API row: no models to pick, it switches at once. */
  switchToApi: () => void;
  query: (text: string) => void;
  showAll: () => void;
  /** Starring changed: the panel repaints. */
  favorites: () => void;
  signIn: (p: ChatProvider, command: string) => void;
  settings: () => void;
  useDefaults: () => void;
}

/** Whether an engine can run here, and what its row says about it. */
function readiness(v: ModelPickerView, p: ChatProvider) {
  const state = p === "api" ? null : p.startsWith("acp:") ? "installed" as const : v.engines?.[p as "claude" | "codex"];
  return { state, ok: p === "api" ? v.api.ready : state === "signed-in" || state === "installed" && p.startsWith("acp:") };
}

export function renderModelPicker(v: ModelPickerView, on: ModelPickerActions): HTMLElement[] {
  const { browsing, choice } = v;
  const apiNote = t("{provider} through its API. It only talks: no commands, no edits. Change it in Settings → Agents.", { provider: v.api.label });
  const favorites = favoritesView && v.favorites.size > 0;
  const railButton = (p: ChatProvider) => {
    const { state, ok } = readiness(v, p);
    const active = p === browsing && !favorites;
    const b = el("button", {
      class: `menu-item engine-row rail-item${active ? " on" : ""}${p === v.provider ? " current" : ""}`,
      onclick: () => { favoritesView = false; if (p === "api") on.switchToApi(); else on.browse(p); },
    },
      brandMark(p === "api" ? v.api.label : p, v.engineName(p), 18),
      el("span", { class: `rail-dot ${ok ? "ok" : state === "missing" ? "off" : "unknown"}` }));
    // Its name and state only in words: the rail shows the mark.
    const label = p === "api" ? t("{engine}: {state}", { engine: v.engineName(p), state: apiNote })
      : state ? t("{engine}: {state}", { engine: v.engineName(p), state: t(ENGINE_STATE[state]) }) : v.engineName(p);
    b.setAttribute("aria-label", label);
    b.title = label;
    return choice(b, `engine:${p}`, active);
  };
  const star = choice(el("button", {
    class: `menu-item rail-item rail-favorites${favorites ? " on" : ""}`,
    onclick: () => { favoritesView = true; on.favorites(); },
  }, icon("star", 15, 2)), "engine:favorites", favorites);
  star.setAttribute("aria-label", t("Favorites"));
  star.title = v.favorites.size ? t("Favorites") : t("Star a model to keep it here.");
  star.disabled = v.favorites.size === 0;
  const railButtons = [star, ...v.providers.map(railButton)];
  // The indicator slides from where it stood to the active button.
  const at = railButtons.findIndex((b) => b.classList.contains("on"));
  const indicator = el("span", { class: "rail-indicator" });
  indicator.setAttribute("aria-hidden", "true");
  const place = (n: number) => { indicator.style.transform = `translateY(${Math.max(0, n) * RAIL_STEP}px)`; indicator.hidden = n < 0; };
  place(railAt >= 0 && at >= 0 ? railAt : at);
  if (railAt !== at && railAt >= 0 && at >= 0) requestAnimationFrame(() => place(at));
  railAt = at;
  const tool = (name: Parameters<typeof icon>[0], text: string, onclick: () => void) => {
    const b = el("button", { class: "menu-item rail-item engine-settings", onclick }, icon(name, 14, 2));
    b.setAttribute("aria-label", text);
    b.title = text;
    return b;
  };
  const enginesPane = el("div", { class: "picker-engines picker-rail" },
    indicator,
    ...railButtons,
    v.useDefaults ? tool("refresh", t("Use agent defaults"), on.useDefaults) : null,
    v.hasSettings ? tool("gear", t("Settings"), on.settings) : null);
  enginesPane.setAttribute("role", "group");
  enginesPane.setAttribute("aria-label", t("Engines"));

  // The right pane: what the browsed engine needs first (its sign-in), then its models.
  const { state } = readiness(v, browsing);
  // A CLI asks only once installed and not signed in; an ACP agent's sign-in is always offered.
  const command = SIGN_IN[browsing];
  const needsSignIn = !!command && (!isCliEngine(browsing) || state === "installed") && v.canSignIn;
  const signIn = needsSignIn ? el("button", {
    class: "menu-item engine-sign-in",
    onclick: () => on.signIn(browsing, command!),
  }, icon("terminal", 13, 2), el("span", { text: t("Sign in") })) : null;
  if (signIn) signIn.title = t("Opens a terminal with {engine}'s own sign-in. Vults never sees your login.", { engine: v.engineName(browsing) });

  const bpick = v.picks[browsing] ?? {};
  const listed = v.models[browsing] ?? [];
  // Ids added by hand in Settings (Claude Code and Codex run any id they are given).
  const all: ModelChoice[] = isCliEngine(browsing)
    ? [...listed, ...readCustomModels(browsing).filter((id) => !listed.some((m) => m.id === id)).map((id) => ({ id, label: id, efforts: [] }))]
    : listed;
  const breal = running(bpick, all);
  const query = v.query.trim().toLowerCase();
  const bchoices = all
    // A hidden model stays out unless it is the one in use.
    .filter((m) => !v.hiddenModels.has(`${browsing}:${m.id}`) || (browsing === v.provider && m.id === breal.id))
    .filter((m) => !query || `${m.label} ${m.id}`.toLowerCase().includes(query))
    .sort((x, y) => Number(v.favorites.has(`${browsing}:${y.id}`)) - Number(v.favorites.has(`${browsing}:${x.id}`)));
  const choose = (next: ChatPick) => on.choose(next, browsing);
  const modelRow = (label: string, selected: boolean, next: ChatPick, key: string, id?: string, isDefault = false, engine: ChatProvider = browsing) => {
    const item = choice(el("button", { class: `menu-item model-item${selected ? " on" : ""}`, onclick: () => on.choose(next, engine) },
      ...(favorites ? [brandMark(engine, v.engineName(engine), 14)] : []),
      el("span", { class: "model-item-name", text: label }),
      isDefault ? el("span", { class: "model-default", text: t("Default") }) : null,
      selected ? icon("check", 13, 2.2) : null), key, selected);
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(selected));
    if (!id) return el("div", { class: "model-row" }, item);
    const favKey = `${engine}:${id}`;
    const starred = v.favorites.has(favKey);
    const star = el("button", { class: `ghost icon model-star${starred ? " on" : ""}`, onclick: () => {
      if (starred) v.favorites.delete(favKey); else v.favorites.add(favKey);
      saveFavorites(v.favorites);
      on.favorites();
    } }, icon("star", 12, 2));
    star.setAttribute("aria-label", starred ? t("Remove {model} from favorites", { model: label }) : t("Add {model} to favorites", { model: label }));
    star.setAttribute("aria-pressed", String(starred));
    return el("div", { class: "model-row" }, item, star);
  };
  const search = el("input", { class: "picker-search" }) as HTMLInputElement;
  search.type = "search";
  search.placeholder = t("Search models");
  search.setAttribute("aria-label", t("Search models"));
  search.value = v.query;
  search.addEventListener("input", () => on.query(search.value));
  const list = el("div", { class: "picker-list" },
    // Only when the CLI names no default: otherwise that model is listed, and marked, by its name.
    ...(query || all.some((m) => m.default) ? [] : [modelRow(t("Default model"), browsing === v.provider ? !bpick.model : false, { effort: bpick.effort }, "model:default")]),
    // The first models (the CLI lists its newest first), the starred and the chosen one; the
    // rest behind *More models*, so a long catalog never fills the picker. A search sees all.
    // OpenCode names its models "provider/Name": the provider becomes a heading over its models.
    ...bchoices
      .filter((m, i) => query || v.showAll || i < PICKER_FIRST || v.favorites.has(`${browsing}:${m.id}`) || (browsing === v.provider && m.id === breal.id))
      .flatMap((m, i, shown) => {
        const group = modelGroup(m.label);
        const heading = group && group !== modelGroup(shown[i - 1]?.label ?? "")
          ? [el("span", { class: "menu-label picker-group", text: group })] : [];
        return [...heading, modelRow(modelName(m.label), browsing === v.provider && m.id === breal.id, {
          model: m.id,
          effort: bpick.effort && m.efforts.includes(bpick.effort) ? bpick.effort : null,
        }, `model:${m.id}`, m.id, !!m.default)];
      }),
    ...(!query && !v.showAll && bchoices.length > PICKER_FIRST + 1
      ? [choice(el("button", { class: "menu-item picker-more", onclick: on.showAll },
          el("span", { text: t("More models ({n})", { n: bchoices.length - PICKER_FIRST }) }), icon("chevronDown", 12, 2)), "model:more")]
      : []),
    ...(v.modelsFailed[browsing] ? [el("p", { class: "picker-note", text: t("{name} did not list its models.", { name: v.name(browsing) }) })]
      : query && !bchoices.length ? [el("p", { class: "picker-note", text: t("No model matches.") })] : []),
  );
  // Effort: only what the chosen model takes (all of them for Claude's default).
  const efforts = effortsFor(browsing, bpick, all);
  const effortRow = efforts.length && browsing !== "api" ? el("div", { class: "picker-effort" },
    el("span", { class: "menu-label", text: t("Effort") }),
    el("div", { class: "picker-effort-options" },
      // A "Default" only when the CLI does not say which effort it runs at; else that one is on.
      ...(breal.effort ? [] : [choice(el("button", { class: "menu-item effort-item on", text: t("Default"), onclick: () => choose({ model: bpick.model, effort: null }) }), "effort:default", true)]),
      ...efforts.map((e) => choice(el("button", { class: `menu-item effort-item${e === breal.effort ? " on" : ""}`, text: t(EFFORTS[e] ?? e), onclick: () => choose({ model: bpick.model, effort: e }) }), `effort:${e}`, e === breal.effort)))) : null;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", t("Models"));
  if (favorites) {
    const rows = [...v.favorites].flatMap((key) => {
      // The longest engine name that prefixes the key: `acp:opencode:x` belongs to OpenCode.
      const engine = v.providers.filter((p) => key.startsWith(`${p}:`)).sort((a, b) => b.length - a.length)[0];
      if (!engine || engine === "api") return [];
      const id = key.slice(engine.length + 1);
      const label = modelName(v.models[engine]?.find((m) => m.id === id)?.label ?? id);
      const selected = engine === v.provider && running(v.picks[engine] ?? {}, v.models[engine] ?? []).id === id;
      return [modelRow(label, selected, { model: id, effort: null }, `favorite:${key}`, id, false, engine)];
    });
    const favList = el("div", { class: "picker-list" }, ...rows);
    favList.setAttribute("role", "listbox");
    favList.setAttribute("aria-label", t("Favorites"));
    const favPane = el("div", { class: "picker-models" },
      el("div", { class: "picker-models-head" }, icon("star", 15, 2), el("span", { class: "picker-models-title", text: t("Favorites") })),
      favList);
    return [withKeys(enginesPane, favPane), favPane];
  }
  const modelsPane = el("div", { class: "picker-models" },
    el("div", { class: "picker-models-head" }, brandMark(browsing === "api" ? v.api.label : browsing, v.engineName(browsing), 16),
      el("span", { class: "picker-models-title", text: v.engineName(browsing) }), signIn),
    ...(browsing === "api" ? [el("p", { class: "picker-note", text: apiNote })]
      : [...(all.length > 6 ? [search] : []), list, effortRow]),
    ...(v.error ? [alertNode(el("p", { class: "picker-note specialist-choice-error", text: v.error }))] : []));
  return [withKeys(enginesPane, modelsPane), modelsPane];
}

/** Right from the rail goes to the models (their search first), Left from the models back to the rail. */
function withKeys(rail: HTMLElement, models: HTMLElement): HTMLElement {
  rail.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight") return;
    const target = models.querySelector<HTMLElement>(".picker-search") ?? models.querySelector<HTMLElement>(".model-item.on, .model-item");
    if (!target) return;
    e.preventDefault();
    target.focus();
  });
  models.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" || (e.target as HTMLElement).matches("input, textarea")) return;
    e.preventDefault();
    (rail.querySelector<HTMLElement>(".rail-item.on") ?? rail.querySelector<HTMLElement>(".rail-item:not(:disabled)"))?.focus();
  });
  return rail;
}

const alertNode = <T extends HTMLElement>(node: T): T => { node.setAttribute("role", "alert"); return node; };
