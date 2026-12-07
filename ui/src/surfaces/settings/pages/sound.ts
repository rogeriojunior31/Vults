import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { locale, t } from "../../../i18n";
import { icon } from "../../../island/icons";
import { Sound } from "../../../sound";
import { row, saveSetting, toggle, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";
import { segmented } from "./controls";

/** The lengths Settings offers, in minutes. */
const DND_CHOICES = [30, 60, 240];

/** The volume, saved and heard once the slider is let go of. */
function slider(ctx: SettingsPageContext, current: number, disabled: boolean): HTMLElement {
  const { state } = ctx;
  const input = el("input", { class: "slider" });
  input.type = "range";
  input.min = "0";
  input.max = "100";
  input.step = "5";
  input.value = String(current);
  input.disabled = disabled;
  input.setAttribute("aria-label", t("Volume"));
  const shown = el("span", { class: "slider-value", text: `${current}%` });
  input.addEventListener("input", () => {
    state.volume = Number(input.value);
    shown.textContent = `${state.volume}%`;
  });
  input.addEventListener("change", () => {
    const percent = Number(input.value);
    saveSetting(
      input,
      async () => {
        await Bridge.setVolume(percent);
        state.savedVolume = percent;
        // The island may have muted the sounds since: then the preview stays quiet too.
        if (!state.sounds) return;
        Sound.setVolume(percent);
        Sound.play("approval");
      },
      () => {
        state.volume = state.savedVolume;
        input.value = String(state.volume);
        shown.textContent = `${state.volume}%`;
      },
    );
  });
  return el("div", { class: "slider-box" }, input, shown);
}

/** Play sounds, with the projects that mute their own: here and in General → Quick settings. */
export function soundsRow(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  const mutedProjects = [
    ...Object.entries(state.projects ?? {}).filter(([, p]) => p.mute).map(([cwd]) => cwd),
    ...state.machineProjects.filter((p) => p.prefs.mute).map((p) => p.cwd),
  ];
  return row(
    t("Play sounds"),
    t("8-bit blips when a session needs you, finishes or fails, and for connector news."),
    toggle(withDefault("sounds", state.sounds), async (on) => {
      await Bridge.setSounds(on);
      state.sounds = on;
      ctx.render();
    }),
    {
      projectOverride: mutedProjects.length > 0
        ? { projects: mutedProjects, onJump: () => ctx.choosePage("projects") }
        : undefined,
    },
  );
}

/** Do not disturb, for a while: here and in General → Quick settings. */
export function dndRow(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  return row(
    t("Do not disturb"),
    state.dndUntil
      ? t("On until {time}: no sounds, notifications or reminders. A card still opens the island with its sound.", { time: new Date(state.dndUntil * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) })
      : t("No sounds or notifications for a while; it ends by itself. A card still opens the island with its sound."),
    segmented(
      [{ value: 0, label: t("Off") }, ...DND_CHOICES.map((m) => ({ value: m, label: m < 60 ? t("{n} min", { n: m }) : t("{n} h", { n: m / 60 }) }))],
      // On, no length is marked: the time left is in the words.
      state.dndUntil ? -1 : 0,
      async (m) => {
        await Bridge.setDnd(m || null);
        state.dndUntil = m ? Math.floor(Date.now() / 1000) + m * 60 : null;
        ctx.render();
      },
    ),
  );
}

/** Settings → Sound and notifications. */
export function soundPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    el("h1", { text: t("Sound and notifications") }),
    el("p", { class: "lede", text: t("What Vults plays and shows when an agent finishes, fails or needs you.") }),
    el("h2", { class: "settings-group-title", text: t("Sounds") }),
    el(
      "section",
      { class: "card rows" },
      soundsRow(ctx),
      row(
        t("Volume"),
        t("Sound volume. A cue plays when you release the slider."),
        slider(ctx, state.volume, !state.sounds),
        { lockedReason: !state.sounds ? t("Turn on Play sounds to adjust volume.") : undefined, unlockedBy: t("Play sounds") },
      ),
      // On, but at 0%: nothing would be heard, and nothing else says why.
      ...(state.sounds && state.volume === 0
        ? [el("p", { class: "note warn with-icon" }, icon("warning", 14, 2), el("span", { text: t("The volume is at 0%: raise it to hear the sounds.") }))]
        : []),
      row(
        t("Now playing"),
        t("Shows what your music player is playing, with controls, and Zeca dances. Nothing leaves this computer."),
        toggle(withDefault("nowPlaying", state.nowPlaying), async (on) => {
          await Bridge.setNowPlaying(on);
          state.nowPlaying = on;
        }),
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Notifications") }),
    el(
      "section",
      { class: "card rows" },
      dndRow(ctx),
      row(
        t("Desktop notifications"),
        t("Panel only: a desktop notification when a session finishes, fails, goes quiet or a card waits."),
        toggle(withDefault("notifications", state.notifications), async (on) => {
          await Bridge.setNotifications(on);
          state.notifications = on;
        }),
        t("In Island and Quiet, the island shows it all. Its only button opens the island, never answers a card."),
      ),
      row(
        t("Stay quiet when I am looking"),
        t("No sound and no island when a session ends while its terminal is in front. Cards always sound and open."),
        toggle(withDefault("quietWhenWatching", state.quietWhenWatching), async (on) => {
          await Bridge.setQuietWhenWatching(on);
          state.quietWhenWatching = on;
        }),
        t("Vults checks the active window once, when a turn ends. On GNOME Wayland and Windows terminals, every finish still sounds."),
      ),
    ),
  ];
}
