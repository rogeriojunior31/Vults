import { Bridge } from "../../../bridge";
import { SPECIES, speciesSet } from "../../../character/flock";
import { drawFrame } from "../../../character/sprites";
import { perchOf } from "../../../character/zeca";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { FLOCK_POOLS, FLOCKS } from "../flock-pools";
import { row, toggle, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";
import { segmented } from "./controls";

/** The birds the chosen flock perches, still (one frame each): the page shows what it decides. */
function flockBirds(ctx: SettingsPageContext): HTMLElement {
  const SCALE = 2;
  const W = 44;
  const WIRE = 36;
  const ids = FLOCK_POOLS[ctx.state.flock] ?? FLOCK_POOLS.brazil;
  const birds = ids.map((id) => {
    const s = SPECIES.find((x) => x.id === id);
    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE;
    canvas.height = (WIRE + 4) * SCALE;
    canvas.setAttribute("aria-hidden", "true");
    const set = speciesSet(id);
    drawFrame(canvas.getContext("2d")!, set, set.clips.idle.frames[0]!, 10, WIRE - perchOf(set), SCALE);
    const name = s ? t(s.name) : id;
    const bird = el("li", { class: "flock-bird" }, canvas, el("span", { class: "species-name", text: name }));
    bird.title = s?.latin ?? "";
    return bird;
  });
  const list = el("ul", { class: "flock-birds" }, ...birds);
  list.setAttribute("aria-label", t("Birds this flock draws from"));
  return el(
    "section",
    { class: "card flock-preview" },
    list,
    el("p", { class: "hint", text: t("{n} species, plus a king vulture once three sessions are on the wire.", { n: ids.length }) }),
  );
}

export function flockPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  window.clearInterval(state.previews);
  state.previews = undefined;
  const speciesProjects = [
    ...Object.entries(state.projects ?? {}).filter(([, p]) => Boolean(p.species)).map(([cwd]) => cwd),
    ...state.machineProjects.filter((p) => Boolean(p.prefs.species)).map((p) => p.cwd),
  ];
  return [
    el("h1", { text: t("Flock") }),
    el("p", { class: "lede", text: t("Your sessions' birds: where they come from, and who drops by.") }),
    el("h2", { class: "settings-group-title", text: t("Birds") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("The flock draws from"),
        t("Where session birds come from: Brazil, the Americas (with both condors), or the whole world."),
        segmented(
          FLOCKS.map((f) => ({ ...f, label: t(f.label) })),
          state.flock,
          async (f) => {
            await Bridge.setFlock(f);
            state.flock = f;
            ctx.render();
          },
        ),
        t("Each project keeps the same species, and projects on the wire differ while species last. Three or more sessions bring a king vulture."),
        {
          projectOverride: speciesProjects.length > 0
            ? { projects: speciesProjects, onJump: () => ctx.choosePage("projects") }
            : undefined,
          reset: {
            field: "flock",
            current: state.flock,
            defaultLabel: t("Brazil"),
            apply: async () => {
              await Bridge.applySettingsPatch({ field: "flock", value: "brazil" });
              state.flock = "brazil";
              ctx.render();
            },
          },
        },
      ),
      row(
        t("Rare visitors"),
        t("Now and then a vulture from outside your flock crosses the sky once. It never lands."),
        toggle(withDefault("visitors", state.visitors), async (on) => {
          await Bridge.setVisitors(on);
          state.visitors = on;
        }),
      ),
    ),
    flockBirds(ctx),
  ];
}
