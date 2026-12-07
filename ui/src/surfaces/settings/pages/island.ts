import { Bridge, type Corner, type IslandSpot, type Presence } from "../../../bridge";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { ISLAND_WIDTHS, restoreWidth, saveWidth } from "../../../island/geometry";
import { row, toggle, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";
import { dropdown, segmented } from "./controls";

/** Seconds the open island waits before folding, as the settings offer them. */
export const FOLD_CHOICES = [5, 10, 15, 30, 60];

/** How present Vults is: here and in General → Quick settings. */
export function presenceRow(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  return row(
    t("Presence"),
    t("Choose how Vults stays visible. A card always opens the island with its sound."),
    segmented(
      [
        { value: "island" as Presence, label: t("Island"), icon: "island" },
        { value: "panel" as Presence, label: t("Panel"), icon: "sideRight" },
        { value: "quiet" as Presence, label: t("Quiet"), icon: "mute" },
        { value: "paused" as Presence, label: t("Paused"), icon: "pause" },
      ],
      state.presence,
      async (p) => {
        await Bridge.setPresence(p);
        state.presence = p;
      },
    ),
    t("Island: the flock at the top. Panel: Zeca in the tray. Quiet: cards only. Paused: agents ask in their terminals; connectors and notifications stop."),
  );
}

/** How long the open island waits: here and in General → Quick settings. */
export function foldRow(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  return row(
    t("Fold the island"),
    t("How long the island stays open after the pointer leaves. A permission keeps it open."),
    segmented(
      FOLD_CHOICES.map((n) => ({ value: n, label: `${n} s` })),
      state.foldAfter,
      async (n) => {
        await Bridge.setFoldAfter(n);
        state.foldAfter = n;
      },
    ),
  );
}

/** Settings → Island. */
export function islandPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    el("h1", { text: t("Island") }),
    el("p", { class: "lede", text: t("Where the island sits, how it opens and folds, and how present it is.") }),
    el("h2", { class: "settings-group-title", text: t("Behavior") }),
    el(
      "section",
      { class: "card rows" },
      presenceRow(ctx),
      foldRow(ctx),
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
        t("Open on hover"),
        t("Hover to open the island fully, no click needed. It folds when the pointer leaves, unless you clicked in it. Not in Panel."),
        toggle(withDefault("openOnHover", state.openOnHover), async (on) => {
          await Bridge.setOpenOnHover(on);
          state.openOnHover = on;
        }),
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Placement") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Corner widget"),
        t("A corner window with up to three birds and how many sessions work or need you."),
        dropdown(
          [
            { value: null as Corner | null, label: t("Off") },
            { value: "top-left" as Corner | null, label: t("Top left") },
            { value: "top-right" as Corner | null, label: t("Top right") },
            { value: "bottom-left" as Corner | null, label: t("Bottom left") },
            { value: "bottom-right" as Corner | null, label: t("Bottom right") },
          ],
          state.widget,
          async (c) => {
            await Bridge.setWidget(c);
            state.widget = c;
          },
        ),
        t("A click opens the island, on the card when one waits; it never answers one."),
      ),
      // Windows only: elsewhere a panel of the desktop's own takes the tray (Panel mode).
      ...(navigator.userAgent.includes("Windows")
        ? [
            row(
              t("Island position"),
              t("On the taskbar, the island sits in it, at the top or the bottom of the screen, and opens away from it."),
              dropdown(
                [
                  { value: "top" as IslandSpot, label: t("Top of the screen") },
                  { value: "taskbar-center" as IslandSpot, label: t("Taskbar, in the middle") },
                  { value: "taskbar-status" as IslandSpot, label: t("Taskbar, beside the status icons") },
                ],
                state.islandSpot,
                async (spot) => {
                  await Bridge.setIslandSpot(spot);
                  state.islandSpot = spot;
                },
              ),
            ),
          ]
        : []),
      row(
        t("Screen"),
        t("Automatic lets the desktop choose. If the chosen screen is unplugged, the island moves until it returns."),
        // A list, not buttons: screen names are long and a narrow window would break them.
        dropdown(
          [
            { value: null as string | null, label: t("Automatic") },
            ...state.monitors.map((m) => ({ value: m.name as string | null, label: m.label, title: m.name })),
            // Keep showing a saved screen that is unplugged right now.
            ...(state.monitor && !state.monitors.some((m) => m.name === state.monitor)
              ? [{ value: state.monitor as string | null, label: t("{name} (not connected)", { name: state.monitor }), title: state.monitor }]
              : []),
          ],
          state.monitor,
          async (m) => {
            await Bridge.setMonitor(m);
            state.monitor = m;
          },
        ),
      ),
    ),
  ];
}
