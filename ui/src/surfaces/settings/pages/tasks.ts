// Settings → Scheduled tasks: the switch that lets runs start on their own, then the same list and
// six-step editor the Room's Specialists page has (nest/routines.ts), so a task is added here in a
// click. Zeca or a specialist runs each one, with no window open.
import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { createNestRoutines } from "../../nest/routines";
import { zecaPerch } from "../empty-perch";
import { row, toggle, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";

export function tasksPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  if (!state.routinesList) {
    state.routinesList = createNestRoutines({
      list: Bridge.routinesList,
      add: Bridge.routineAdd,
      update: Bridge.routineUpdate,
      enable: Bridge.routineEnable,
      runNow: Bridge.routineRunNow,
      remove: Bridge.routineDelete,
      runs: Bridge.routineRuns,
      fullAccessPreview: Bridge.routineFullAccessPreview,
      fullAccessApply: Bridge.routineFullAccessApply,
      // Its conversations open in the Room, where they live.
      openConversation: async () => void Bridge.openNest("chat"),
      emptyArt: () => zecaPerch("tasks"),
    });
    state.routinesList.reload();
  }
  state.routinesList.visible(true);
  return [
    el("h1", { text: t("Scheduled tasks") }),
    el("p", {
      class: "lede",
      text: t("Zeca or a specialist runs a prompt at the times you choose, with no window open."),
    }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Scheduled runs"),
        t("Let scheduled tasks start on their own. Each run calls the engine of Zeca or of its specialist on your behalf, at most 48 runs a day, each kept in the local trace."),
        toggle(withDefault("routines", state.routinesSwitch), async (on) => {
          await Bridge.setRoutines(on);
          state.routinesSwitch = on;
          state.routinesList?.reload();
        }),
        t("A run answers only what your policies cover, never with full access unless you chose it for that task. Anything else waits for you as a card, and a card nobody answers in time stops the run. Run now works with this off."),
      ),
    ),
    el("section", { class: "card tasks-card" }, state.routinesList.element),
  ];
}
