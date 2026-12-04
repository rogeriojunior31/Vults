import { Bridge, type Theme } from "../../../bridge";
import { el } from "../../../dom";
import { failure } from "../../../errors";
import { LANGUAGES as APP_LANGUAGES, t } from "../../../i18n";
import { ISLAND_WIDTHS, restoreWidth, saveWidth } from "../../../island/geometry";
import { DEFAULT_THEME, THEMES } from "../../../theme";
import { CHAT_TEXT_SIZES, DEFAULT_CHAT_TEXT_SIZE, readChatTextSize, saveChatTextSize } from "../../../chat/text-size";
import { row } from "../pieces";
import type { SettingsPageContext } from "./context";
import { dropdown, segmented } from "./controls";

/** A small picture of Vults in `value`'s own colors: the island with its flock on the wire, the
 *  Nest's list with its chosen item, a card. Its colors are the theme's tokens, scoped to it. */
function themePreview(value: Theme): HTMLElement {
  const bird = (agent: string) => el("span", { class: `tp-bird tp-${agent}` });
  const preview = el(
    "div",
    { class: "tp" },
    el("div", { class: "tp-island" }, el("span", { class: "tp-wire" }), bird("claude"), bird("codex"), bird("zeca")),
    el(
      "div",
      { class: "tp-nest" },
      el("div", { class: "tp-side" }, el("span", { class: "tp-item on" }), el("span", { class: "tp-item" }), el("span", { class: "tp-item" })),
      el("div", { class: "tp-card" }, el("span", { class: "tp-title" }), el("span", { class: "tp-line" }), el("span", { class: "tp-line short" }), el("span", { class: "tp-chip" })),
    ),
  );
  preview.dataset.theme = value;
  preview.setAttribute("aria-hidden", "true");
  return preview;
}

/** The themes as tiles, each a picture of Vults in its colors; one radio group, arrows move. */
function themeTiles(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  const group = el("div", { class: "theme-tiles" });
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", t("Theme"));
  group.setAttribute("aria-busy", String(state.themeSaving));
  const tiles = THEMES.map(([value, label]) => {
    // SP Night's three keep the family as a tag, so each flavor's own name fits its tile.
    const night = value.startsWith("sp-night") ? label.replace(/^SP Night: /, "") : null;
    const name = night ?? t(label);
    const on = value === state.theme;
    const tile = el(
      "button",
      { class: `theme-tile${on ? " on" : ""}`, onclick: () => choose(value) },
      themePreview(value),
      el("span", { class: "theme-name" }, el("span", { text: name }), value === DEFAULT_THEME ? el("span", { class: "theme-tag", text: t("Default") }) : null),
    );
    tile.setAttribute("aria-label", night ? label : name);
    tile.setAttribute("role", "radio");
    tile.setAttribute("aria-checked", String(on));
    tile.setAttribute("aria-disabled", String(state.themeSaving));
    tile.tabIndex = on ? 0 : -1;
    tile.dataset.setting = `theme:${value}`;
    return tile;
  });
  async function choose(value: Theme): Promise<void> {
    if (value === state.theme || state.themeSaving) return;
    const before = state.theme;
    state.theme = value;
    state.themeSaving = true;
    state.themeNote = null;
    ctx.render();
    document.querySelector?.<HTMLElement>(`[data-setting="theme:${value}"]`)?.focus();
    try {
      await Bridge.setTheme(value);
    } catch (e) {
      state.theme = before;
      state.themeNote = failure(t("Could not change the theme."), e);
    } finally {
      state.themeSaving = false;
      ctx.render();
    }
  }
  group.addEventListener("keydown", (event) => {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const at = THEMES.findIndex(([value]) => value === state.theme);
    const n = THEMES.length;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? n - 1
          : (at + (event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1) + n) % n;
    void choose(THEMES[next][0]);
  });
  // Dark and Light first; SP Night's three views under their family's name.
  const family = el("span", { class: "theme-family", text: "SP Night" });
  family.setAttribute("aria-hidden", "true");
  const first = THEMES.findIndex(([value]) => value.startsWith("sp-night"));
  group.append(...tiles.slice(0, first), family, ...tiles.slice(first));
  return group;
}

/** Settings → Appearance: how every window looks (t3code's Colors & themes, then Interface). */
export function appearancePage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    el("h1", { text: t("Appearance") }),
    el("p", { class: "lede", text: t("Colors, width and language for every window.") }),
    el("h2", { class: "settings-group-title", text: t("Colors and themes") }),
    el(
      "section",
      { class: "card rows" },
      el(
        "div",
        { class: "row theme-row" },
        el("div", { class: "row-title", text: t("Theme") }),
        el("div", { class: "row-about", text: t("Dark, light or SP Night. Every window follows it.") }),
        themeTiles(ctx),
        state.themeNote ? el("p", { class: "note error", text: state.themeNote }) : null,
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Window and language") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Mini and Quick width"),
        t("Shared width, limited to the available screen space."),
        dropdown(
          ISLAND_WIDTHS.map((value) => ({ value, label: value ? `${value} px` : t("Default") })),
          restoreWidth(),
          async (value) => {
            if (!saveWidth(value)) throw new Error(t("Could not save the width. Choose it again to retry."));
          },
        ),
      ),
      row(
        t("Chat text size"),
        t("Text size for messages, code blocks and composer on this device."),
        segmented(
          CHAT_TEXT_SIZES.map((choice) => ({ value: choice.value, label: t(choice.label) })),
          readChatTextSize(),
          async (size) => {
            saveChatTextSize(size);
            ctx.render();
          },
        ),
        {
          reset: {
            isDefault: () => readChatTextSize() === DEFAULT_CHAT_TEXT_SIZE,
            defaultLabel: t("Medium"),
            apply: () => {
              saveChatTextSize(DEFAULT_CHAT_TEXT_SIZE);
              ctx.render();
            },
          },
        },
      ),
      row(
        t("Language"),
        t("For the island, settings, tray and notifications. System follows your desktop."),
        dropdown(
          [{ value: null as string | null, label: t("System") }, ...APP_LANGUAGES.map((l) => ({ value: l.code as string | null, label: l.name }))],
          state.language,
          async (code) => {
            await Bridge.setLanguage(code);
            state.language = code;
          },
        ),
      ),
    ),
  ];
}
