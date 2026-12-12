// Settings → Flock, behind the Lab "Packs from a folder": choose a folder, see the pack as the app
// checked it (app/src/user_packs.rs), and install it with one click. Nothing is written before the
// click, and the click installs only the pack that was shown (its manifest's hash goes back).
import { Bridge, type PackInspect } from "../../bridge";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { button } from "./pieces";

type Step =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "refused"; why: string }
  | { kind: "shown"; path: string; pack: PackInspect }
  | { kind: "installing"; path: string; pack: PackInspect }
  | { kind: "installed"; title: string };

let step: Step = { kind: "idle" };

// The app's refusals a person acts on, in its words (app/src/user_packs.rs), for t() to translate; a
// check's own detail (a file's name, a hash) is shown as the app wrote it.
tk("This folder has no pack.json.");
tk("Only a drawn cast can be installed from a folder for now.");
tk("This pack's id belongs to a pack built into Vults.");
tk("Turn on Packs from a folder in Labs first.");
tk("The pack changed since you looked: review it again.");
const said = (e: unknown): string => t(String(e));

const size = (bytes: number): string =>
  bytes < 1024 * 1024 ? t("{n} KB", { n: Math.max(1, Math.round(bytes / 1024)) }) : t("{n} MB", { n: (bytes / 1024 / 1024).toFixed(1) });

/** The install card; `render` draws the page again after each step. */
export function packInstallCard(render: () => void): HTMLElement {
  const go = (next: Step) => {
    step = next;
    render();
  };
  const choose = async () => {
    const path = await Bridge.chatPickFolder(t("Choose a pack's folder"));
    if (!path) return;
    go({ kind: "checking" });
    try {
      go({ kind: "shown", path, pack: await Bridge.packInspect(path) });
    } catch (e) {
      go({ kind: "refused", why: said(e) });
    }
  };
  const install = async (path: string, pack: PackInspect) => {
    go({ kind: "installing", path, pack });
    try {
      await Bridge.packInstall(path, pack.shown);
      go({ kind: "installed", title: pack.title });
    } catch (e) {
      go({ kind: "refused", why: said(e) });
    }
  };
  const body: HTMLElement[] = [];
  if (step.kind === "checking") body.push(el("p", { class: "hint", text: t("Checking every file of the pack…") }));
  if (step.kind === "refused") {
    body.push(
      el("p", { class: "row-about", text: t("Vults cannot install this folder.") }),
      el("p", { class: "hint pack-why", text: step.why }),
    );
  }
  if (step.kind === "installed") body.push(el("p", { class: "row-about", text: t("{title} is installed: pick it in Type above.", { title: step.title }) }));
  if (step.kind === "shown" || step.kind === "installing") {
    const { path, pack } = step;
    const busy = step.kind === "installing";
    const facts: [string, string][] = [
      [t("By"), pack.author],
      [t("License"), pack.license],
      [t("Version"), pack.version],
      [t("Files"), t("{n} files, {size}, each checked", { n: pack.files, size: size(pack.bytes) })],
    ];
    const card = el(
      "div",
      { class: "pack-consent" },
      el("h3", { text: pack.title }),
      el("dl", { class: "pack-facts" }, ...facts.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })])),
      el("p", { class: "row-about", text: t("Characters in {cast}:", { cast: pack.label }) }),
      el("ul", { class: "pack-members" }, ...pack.members.map(([label]) => el("li", { text: label }))),
      el("p", { class: "hint", text: t("It is pictures and names: it runs nothing and reaches nothing.") }),
    );
    const actions = el("div", { class: "row-actions" });
    if (pack.installed) actions.append(el("p", { class: "hint", text: t("A pack with this id is already installed.") }));
    else {
      const yes = button(busy ? t("Installing…") : t("Install"), () => void install(path, pack), true);
      yes.disabled = busy;
      actions.append(yes);
    }
    actions.append(button(t("Cancel"), () => go({ kind: "idle" })));
    card.append(actions);
    body.push(card);
  }
  const pick = button(t("Choose a folder…"), () => void choose());
  pick.disabled = step.kind === "checking" || step.kind === "installing";
  return el(
    "section",
    { class: "card rows pack-install" },
    el(
      "div",
      { class: "row" },
      el(
        "div",
        { class: "row-text" },
        el("div", { class: "row-title", text: t("Install a cast from a folder") }),
        el("div", { class: "row-about", text: t("A drawn cast someone made, as a pack. Vults checks every file before it shows you what the pack holds.") }),
      ),
      pick,
    ),
    ...body,
  );
}
