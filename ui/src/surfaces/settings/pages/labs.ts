import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { LABS, labOn } from "../../../labs";
import { row, toggle } from "../pieces";
import type { SettingsPageContext } from "./context";
import { createMemoryAgents } from "../memory-agents";
import { memoryAgentsApply, memoryAgentsPreview, memoryAgentsStatus, memoryContextSet } from "../../../memory-agents-bridge";

const memoryAgents = createMemoryAgents({
  status: memoryAgentsStatus, preview: memoryAgentsPreview, apply: memoryAgentsApply, context: memoryContextSet,
});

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
    el("p", { class: "lede", text: t("Beta features, each off until you turn it on, that may change or break.") }),
    el("section", { class: "card rows" }, ...rows),
    // Each agent's memory under its Labs: the config edit with the server shared, the switch with
    // the context at each prompt on.
    labOn(state.labs, "deep-memory") && (labOn(state.labs, "deep-memory-share") || labOn(state.labs, "memory-context"))
      ? memoryAgents.show(labOn(state.labs, "deep-memory-share")) : null,
  ].filter((e): e is HTMLElement => e !== null);
}
