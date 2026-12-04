import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { LABS, labOn } from "../../../labs";
import { row, toggle } from "../pieces";
import type { SettingsPageContext } from "./context";

/** Settings → Labs: each beta feature with its switch, all off until turned on here. */
export function labsPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  const rows = LABS.map((lab) => {
    const blocked = lab.requires !== null && !labOn(state.labs, lab.requires);
    const control = toggle(labOn(state.labs, lab.id), async (on) => {
      await Bridge.setLab(lab.id, on);
      state.labs = { ...state.labs, [lab.id]: on };
    });
    const reqName = lab.requires ? LABS.find((l) => l.id === lab.requires)?.name ?? lab.requires : null;
    const about = lab.restart ? t("{about} It takes effect after Vults restarts.", { about: t(lab.about) }) : t(lab.about);
    return row(t(lab.name), about, control, {
      lockedReason: blocked && reqName ? t("Requires {name} in Labs.", { name: t(reqName) }) : undefined,
    });
  });
  return [
    el("h1", { text: t("Labs") }),
    el("p", { class: "lede", text: t("Beta features. Each stays off until you turn it on, and may change or break.") }),
    el("h2", { class: "settings-group-title", text: t("Chat engines") }),
    el("section", { class: "card rows" }, ...rows),
  ];
}
