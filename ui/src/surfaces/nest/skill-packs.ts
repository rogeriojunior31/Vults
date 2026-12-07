// Community skill packs (SPEC-7c): each is pinned to one commit and its files to their hashes, and
// installs only on a click here. Only their text comes in, never their scripts or hooks.
import type { PackPreview, SkillLibrary, SkillPack } from "../../bridge";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { icon } from "../../island/icons";
import { packMark } from "../../brands";
import { openModalShell } from "./specialist-modals";
import type { SkillLibraryBackend } from "./skill-library";
import { renderDiffBlock } from "./diff-viewer";

const ERRORS: Record<string, string> = {
  budget: tk("Today's download limit for skill packs is reached. Try again tomorrow."),
  unavailable: tk("Could not reach GitHub. Check the connection and try again."),
  mismatch: tk("The download did not match the pinned version, so nothing was installed."),
  taken: tk("One of its skills has the same name as one of yours. Rename yours first."),
  full: tk("The skill library is full (200 skills). Delete one first."),
};

export interface SkillPacksOptions {
  backend: SkillLibraryBackend;
  packs: SkillPack[];
  onChanged: (library: SkillLibrary) => void;
}

export function openSkillPacks(opts: SkillPacksOptions): void {
  const opener = document.activeElement as HTMLElement | null;
  let packs = opts.packs;
  let busy = false;
  // An update is shown before it is applied: its diff waits here for Apply update or Cancel.
  let preview: PackPreview | null = null;
  const list = el("ul", { class: "skill-pack-list" });
  const error = el("p", { class: "agent-preview-error" }); error.setAttribute("role", "alert");

  const run = (button: HTMLButtonElement, action: () => Promise<SkillLibrary>, working: string) => {
    if (busy) return;
    busy = true; error.textContent = "";
    for (const b of list.querySelectorAll("button")) b.setAttribute("disabled", "true");
    button.replaceChildren(icon("refresh", 12, 2), el("span", { text: working }));
    button.setAttribute("aria-busy", "true");
    void action().then(library => { busy = false; packs = library.packs; preview = library.preview ?? null; opts.onChanged(library); paint(); },
      e => { busy = false; paint(); error.textContent = t(ERRORS[String(e)] ?? tk("Could not install the pack.")); });
  };

  const button = (label: string, iconName: Parameters<typeof icon>[0], onclick: (b: HTMLButtonElement) => void, primary = false) => {
    const b = el("button", { class: `btn ${primary ? "primary" : "secondary"} specialist-mini-btn` }, icon(iconName, 12, 2), el("span", { text: label })) as HTMLButtonElement;
    b.type = "button"; b.addEventListener("click", () => onclick(b));
    return b;
  };

  const row = (pack: SkillPack) => {
    const installed = pack.installed;
    const outdated = !!installed && installed.commit !== pack.commit;
    const status = !installed ? null : outdated ? t("Update available") : t("Installed");
    const actions: HTMLElement[] = [];
    if (!installed) actions.push(button(t("Install"), "plus", b => run(b, () => opts.backend.installPack(pack.id), t("Installing...")), true));
    const shown = preview?.id === pack.id ? preview : null;
    if (outdated && !shown) actions.push(button(t("Update"), "update", b => run(b, () => opts.backend.previewPack(pack.id), t("Checking the update...")), true));
    if (installed) {
      // Removing asks once more in the same place: a second click is the confirmation.
      let armed = false;
      actions.push(button(t("Remove"), "trash", b => {
        if (!armed) { armed = true; b.replaceChildren(icon("trash", 12, 2), el("span", { text: t("Click again to remove") })); b.classList.add("is-armed"); return; }
        run(b, () => opts.backend.removePack(pack.id), t("Removing..."));
      }));
    }
    const license = installed ? el("details", { class: "skill-pack-license" }, el("summary", { text: t("Read its license") }),
      el("pre", { class: "specialist-doc-viewer", text: [installed.license, installed.notice].filter(Boolean).join("\n\n") })) : null;
    return el("li", { class: `skill-pack${installed ? " is-installed" : ""}` },
      packMark(pack.id, pack.title, 40),
      el("div", { class: "skill-pack-main" },
        el("div", { class: "skill-pack-title" }, el("strong", { text: pack.title }),
          ...(status ? [el("span", { class: `skill-pack-status${outdated ? " is-update" : ""}`, text: status })] : [])),
        el("p", { class: "skill-pack-meta", text: t("By {author} · {license} · version {commit}", { author: pack.author, license: pack.license, commit: pack.commit.slice(0, 7) }) }),
        el("p", { class: "skill-pack-skills", text: t("{n} skills: {names}", { n: pack.skills.length, names: pack.skills.join(", ") }) }),
        el("p", { class: "skill-pack-source", text: pack.home.replace(/^https:\/\//, "").replace(/\/tree\/.*$/, "") }),
        ...(license ? [license] : []),
        ...(shown ? [changes(pack, shown)] : [])),
      el("div", { class: "skill-pack-actions" }, ...actions));
  };
  /** What the update changes, each file's diff, and the click that applies it. */
  const changes = (pack: SkillPack, shown: PackPreview) => {
    const status = { added: t("Added"), changed: t("Changed"), removed: t("Removed") };
    const files = shown.files.map((f, i) => { const d = el("details", { class: "skill-pack-change" },
      el("summary", {}, el("span", { class: `skill-pack-change-status is-${f.status}`, text: status[f.status] }), el("code", { text: f.path })),
      renderDiffBlock({ path: f.path, diff: f.diff, diffIndex: i, layout: "stacked", picked: null, onPick: () => {}, onAskLines: () => {}, readOnly: true })) as HTMLDetailsElement;
      d.open = shown.files.length <= 3; return d; });
    const apply = button(t("Apply update"), "check", b => run(b, () => opts.backend.installPack(pack.id), t("Updating...")), true);
    const cancel = button(t("Cancel"), "close", () => { preview = null; paint(); });
    return el("section", { class: "skill-pack-preview" },
      el("p", { class: "skill-pack-preview-title", text: shown.files.length
        ? t("What changes in version {commit}: every specialist that pinned these skills uses the new text.", { commit: shown.commit.slice(0, 7) })
        : t("Nothing in its skills changes in version {commit}.", { commit: shown.commit.slice(0, 7) }) }),
      ...files,
      el("div", { class: "skill-pack-preview-actions" }, apply, cancel));
  };
  const paint = () => list.replaceChildren(...packs.map(row));
  paint();

  const intro = el("p", { class: "note skill-pack-intro" },
    el("span", { text: t("Packs come from GitHub at a pinned version, checked file by file, and only when you click. Only their text comes in: no scripts or hooks. Installed skills can then be pinned like your own.") }));
  const done = el("button", { class: "btn secondary", text: t("Done") }); done.type = "button";
  const shut = openModalShell(t("Skill packs"), "package", [intro, list, error], [el("span", { class: "specialist-modal-spacer" }), done]);
  const close = () => { shut(); opener?.focus?.({ preventScroll: true }); };
  done.addEventListener("click", close);
  done.focus();
}
