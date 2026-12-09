// Zeca's look, picked in his card: the Type, then a vulture species or a drawn character. It saves
// as Settings → Zeca does; the card repaints when the app's view says what he wears.
import { CASTS, figureSet, memberByLook, membersOf, VULTS, type CastEntry, type CastId } from "../../character/casts";
import { SPECIES, speciesSet } from "../../character/flock";
import { el } from "../../dom";
import { t } from "../../i18n";
import { castList, figureCard, liveFigures, splitLabel } from "../settings/figures";

export interface ZecaLookChoice { species: string; look: string }

export function zecaLookPicker(species: string, look: string | null, choose: (next: ZecaLookChoice) => Promise<void>): HTMLElement {
  const member = memberByLook(look) ?? null;
  const pick = (next: ZecaLookChoice) => void choose(next).catch((e: unknown) => console.warn("look not saved", e));
  const figures = el("div", { class: "zeca-look-figures" });
  // A Type only shows its list: Zeca changes when a figure in it is picked.
  const show = (kind: CastId) => {
    const drawn = CASTS.find((c) => c.id === kind && c.id !== VULTS);
    figures.replaceChildren(...(drawn ? castGrid(drawn, look, pick) : birdGrid(species, look, pick)));
  };
  const type = castList(member?.cast ?? VULTS, show);
  type.setAttribute("aria-label", t("Type"));
  show(member?.cast ?? VULTS);
  return el("div", { class: "zeca-look" }, el("div", { class: "zeca-look-type" }, type), figures);
}

function castGrid(c: CastEntry, look: string | null, pick: (next: ZecaLookChoice) => void): HTMLElement[] {
  const groups = c.groups.length ? c.groups : [{ id: "", label: "" }];
  return groups.flatMap((g) => {
    const members = membersOf(c.id).filter((m) => !c.groups.length || m.group === g.id);
    if (!members.length) return [];
    const canvases = liveFigures(members.map((m) => figureSet(m.species, m.lookId, false)));
    const grid = el("div", { class: "species-grid" }, ...members.map((m, n) =>
      figureCard(canvases[n]!, ...splitLabel(m.label), m.lookId === look, () => pick({ species: m.species, look: m.lookId }))));
    grid.setAttribute("aria-label", t(g.label || c.label));
    return [...(g.label ? [el("h3", { class: "zeca-look-group", text: t(g.label) })] : []), grid];
  });
}

function birdGrid(species: string, look: string | null, pick: (next: ZecaLookChoice) => void): HTMLElement[] {
  // A species keeps the hat he wears; a character's look would make him that character again.
  const keep = !look || memberByLook(look) ? "auto" : look;
  // Grouped by where they live, as the Warriors by their eras.
  const families: [string, string][] = [["new-world", "Vultures of the Americas"], ["old-world", "Vultures of Africa, Europe and Asia"]];
  return families.flatMap(([family, title]) => {
    const list = SPECIES.filter((s) => s.family === family);
    const canvases = liveFigures(list.map((s) => speciesSet(s.id)));
    const grid = el("div", { class: "species-grid" }, ...list.map((s, n) =>
      figureCard(canvases[n]!, t(s.name), s.latin, !memberByLook(look) && s.id === species, () => pick({ species: s.id, look: keep }))));
    grid.setAttribute("aria-label", t(title));
    return [el("h3", { class: "zeca-look-group", text: t(title) }), grid];
  });
}
