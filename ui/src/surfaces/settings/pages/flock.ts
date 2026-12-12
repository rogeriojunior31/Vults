import { Bridge } from "../../../bridge";
import { SPECIES, speciesSet } from "../../../character/flock";
import { CASTS, castNow, figureSet, loadUserCasts, onCastsChanged, onFigureReady, setCast, VULTS, type CastEntry, type CastMember } from "../../../character/casts";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { FLOCK_POOLS, FLOCKS } from "../flock-pools";
import { castList, figureCard, liveFigures, splitLabel } from "../figures";
import { labOn } from "../../../labs";
import { packInstallCard } from "../pack-install";
import { row, toggle, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";
import { segmented } from "./controls";

/** The birds the chosen flock perches, alive: the page shows what it decides. With a drawn Type,
 *  its characters, each drawn once its sheet is in. */
function flockBirds(ctx: SettingsPageContext): HTMLElement {
  const drawn = CASTS.find((c) => c.id === castNow() && c.id !== VULTS);
  if (drawn) return castRoster(drawn);
  const ids = FLOCK_POOLS[ctx.state.flock] ?? FLOCK_POOLS.brazil;
  const canvases = liveFigures(ids.map((id) => speciesSet(id)));
  const birds = ids.map((id, n) => {
    const s = SPECIES.find((x) => x.id === id);
    return figureCard(canvases[n]!, s ? t(s.name) : id, s?.latin ?? "", null);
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

/** A drawn cast by its groups (the Warriors' eras), each character live and greeting the pointer;
 *  a row is as tall as its biggest (Era II's brutes stand taller than Era I). */
function castRoster(cast: CastEntry): HTMLElement {
  const groups = cast.groups.length ? cast.groups : [{ id: "", label: "" }];
  const rowOf = (members: readonly CastMember[], title: string): HTMLElement[] => {
    const canvases = liveFigures(members.map((m) => figureSet(m.species, m.lookId, false)));
    const list = el("ul", { class: "flock-birds warrior-era" }, ...members.map((m, n) => figureCard(canvases[n]!, ...splitLabel(m.label), null)));
    list.setAttribute("aria-label", title || t(cast.label));
    return title ? [el("h3", { class: "species-family", text: title }), list] : [list];
  };
  return el(
    "section",
    { class: "card flock-preview" },
    ...groups.flatMap((g) => rowOf(cast.members.filter((m) => m.group === g.id || !cast.groups.length), g.label && t(g.label))),
    el("p", { class: "hint", text: t("Every session is its species' character. Zeca stays a vulture unless you pick him one.") }),
  );
}

let redraw: (() => void) | null = null;
// A character's sheet arrived: the preview drew its bird in its place.
onFigureReady(() => redraw?.());
// A pack's cast joined (installed here or in another window): its Type shows at once.
onCastsChanged(() => redraw?.());

export function flockPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  setCast(state.cast);
  void loadUserCasts();
  redraw = () => { if (state.page === "flock") ctx.render(); };
  window.clearInterval(state.previews);
  state.previews = undefined;
  const drawn = CASTS.some((c) => c.id === state.cast && c.id !== VULTS);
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
        t("Type"),
        t("Draw the flock as vultures, or as a drawn cast: each species its own character."),
        castList(state.cast, async (c) => {
          await Bridge.setCast(c);
          state.cast = c;
          ctx.render();
        }),
        t("Zeca and the specialists keep their own look; pick them a character on their own pages."),
        {
          reset: {
            field: "cast",
            current: state.cast,
            defaultLabel: t("Vults"),
            apply: async () => {
              await Bridge.applySettingsPatch({ field: "cast", value: "vults" });
              state.cast = "vults";
              ctx.render();
            },
          },
        },
      ),
      // A drawn cast draws from its own characters: where the vultures come from does not apply.
      drawn ? null : row(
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
    // A cast from a folder (Lab): checked, shown, installed on a click; it joins Type at once.
    ...(labOn(state.labs, "pack-folder") ? [packInstallCard(() => ctx.render())] : []),
    flockBirds(ctx),
  ];
}
