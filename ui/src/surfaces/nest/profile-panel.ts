// The specialist in the Chat's side panel: who it is, what it does now, and how it is set up.
// The side panel is one for every bird: Zeca's tabs (Memory, Changes, Files, Project) or these,
// in the same frame, tab row and buttons. Everyday changes (access) happen here; the full
// editor stays one click away.
import type { AgentProfile, ChatAccess } from "../../bridge";
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { brandMark } from "../../brands";
import { specialistSpriteSet } from "../../character/specialist";
import { liveFace } from "./face";
import { specialistLiveState } from "./specialist-board";
import { exportSpecialistProfile, openPromptPreviewModal } from "./specialist-modals";
import { view } from "./agent-workspace";
import "./profile-panel.css";

export interface ProfilePanelActions {
  sessions: () => readonly SessionView[];
  /** The Flock in front on this specialist's running session. */
  showSession: (session: SessionView) => void;
  setAccess: (profile: AgentProfile, access: ChatAccess) => Promise<void>;
  /** The full editor (name, look, instructions, skills, model). */
  edit: (profile: AgentProfile) => void;
  routines?: { open: () => void; count: () => number };
  /** A template's copy, in the editor's dialog. */
  copy?: (profile: AgentProfile) => void;
  manage?: {
    archive: (profile: AgentProfile, archived: boolean) => Promise<void>;
    connect?: (profile: AgentProfile, provider: Provider, enabled: boolean, repository: string) => Promise<void>;
    /** Asks first; true once deleted. */
    remove?: (profile: AgentProfile, name: string) => Promise<boolean>;
  };
  removed?: (profile: AgentProfile) => void;
}
type Provider = "github" | "gitlab" | "gitea";
// Only these may read a repository, as on the Specialists page (specialist-detail.ts).
const CONNECTS = ["developer", "reviewer"];
const PROVIDERS: [Provider, string, string][] = [["github", "GitHub", "owner/name"], ["gitlab", "GitLab", "group/subgroup/project"], ["gitea", "Gitea", "owner/name"]];

type Tab = "work" | "settings";
const ACCESS: [ChatAccess, string][] = [["ask", "Asks first"], ["accept-edits", "Accept edits"], ["policies", "Your policies"], ["full", "Full access"]];
const EXECUTORS: Record<string, string> = { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity", grok: "Grok Build", api: "API" };

const nameOf = (p: AgentProfile) => p.built_in ? t(p.title) : p.title;
const aboutOf = (p: AgentProfile) => p.built_in ? t(p.about) : p.about;

/** The engine, model and effort a new conversation of this specialist starts with. */
function executor(p: AgentProfile): { brand: string; text: string } {
  const d = p.state?.defaults ?? { executor: "claude" as const, model: null, effort: null };
  if (d.executor === "api") {
    const provider = (p.providers ?? []).find(x => x.id === d.provider);
    return { brand: d.provider, text: [provider?.label ?? d.provider, d.model ?? t("Default model")].join(" · ") };
  }
  return { brand: d.executor, text: [EXECUTORS[d.executor] ?? d.executor, d.model ?? t("Default model"), d.effort].filter(Boolean).join(" · ") };
}

/** The specialist's tabs and pages, inside the side panel (render.ts shows it in place of Zeca's). */
export function createProfilePanel(on: ProfilePanelActions): { element: HTMLElement; show: (profile: AgentProfile | null, at?: Tab) => void; refresh: () => void; relabel: () => void } {
  // The side panel's own workspace frame: its tab row lines up with the panel's buttons.
  const element = el("div", { class: "workspace profile-panel" });
  element.hidden = true;
  let profile: AgentProfile | null = null;
  let tab: Tab = "work";
  let faceFor = "";
  let lastLive = "";
  let portrait: HTMLElement | null = null;

  const line = (label: string, value: Node, action?: HTMLElement | null) =>
    el("div", { class: "profile-line" }, el("span", { class: "profile-label", text: label }), el("div", { class: "profile-value" }, value), action ?? null);

  const work = (p: AgentProfile): HTMLElement[] => {
    const live = specialistLiveState(p, on.sessions());
    const out: HTMLElement[] = [];
    if (live.session && (live.column === "working" || live.column === "waiting")) {
      const s = live.session;
      const show = el("button", { class: "btn small", onclick: () => on.showSession(s) }, icon("flock", 13, 2), el("span", { text: t("Open the Flock") }));
      out.push(el("section", { class: "profile-block" },
        el("h3", {}, icon(live.iconName, 13, 2), el("span", { text: live.column === "waiting" ? live.label : t("Now") })),
        el("p", { class: `profile-live ${live.tone}`, text: live.statusLine }),
        s.project ? el("p", { class: "profile-dim", text: s.project }) : null,
        el("div", { class: "profile-actions" }, show)));
    }
    out.push(el("section", { class: "profile-block" }, el("h3", { text: t("Done today") }),
      el("p", { class: "profile-dim", text: live.column === "done" ? live.statusLine : t("Nothing yet today") })));
    if (on.routines) {
      const count = on.routines.count();
      out.push(el("section", { class: "profile-block" },
        el("h3", {}, el("span", { text: t("Scheduled tasks") }), count ? el("span", { class: "profile-count", text: String(count) }) : null),
        el("button", { class: "btn small", onclick: on.routines.open }, icon("clock", 13, 2), el("span", { text: t("Show all") }))));
    }
    return out;
  };

  const settings = (p: AgentProfile): HTMLElement[] => {
    const ex = executor(p);
    const access = el("select", { class: "profile-select" });
    for (const [id, words] of ACCESS) { const o = el("option", { text: t(words) }); o.value = id; access.append(o); }
    access.value = p.access;
    access.setAttribute("aria-label", t("Access"));
    access.addEventListener("change", () => {
      const before = p.access, next = access.value as ChatAccess;
      access.disabled = true;
      // The saved value wins: a failed save puts the old one back.
      void on.setAccess(p, next).then(() => { p.access = next; }, () => { access.value = before; }).finally(() => { access.disabled = false; });
    });
    const instructions = el("p", { class: "profile-instructions", text: p.instructions.trim() || t("No instructions yet") });
    const skills = p.skills.length
      ? el("div", { class: "profile-chips" }, ...p.skills.map(s => { const name = s.library != null ? s.title : t(s.title); const chip = el("span", { class: "profile-chip", text: name }); chip.title = name; return chip; }))
      : el("span", { class: "profile-dim", text: t("No skills yet") });
    const github = on.manage?.connect && CONNECTS.includes(p.id) ? connections(p)
      : p.github?.enabled ? el("span", { class: "profile-inline" }, brandMark("github", "GitHub", 13), el("span", { text: p.github.repository }))
      : el("span", { class: "profile-dim", text: t("Off") });
    return [
      el("div", { class: "profile-lines" },
        line(t("Model"), el("span", { class: "profile-inline" }, brandMark(ex.brand, ex.text, 14), el("span", { text: ex.text })), el("button", { class: "profile-link", onclick: () => on.edit(p) }, el("span", { text: t("Edit") }))),
        line(t("Access"), access),
        line(t("Instructions"), instructions),
        line(t("Skills"), skills),
        line(t("Connections"), github)),
      el("div", { class: "profile-foot" }, el("button", { class: "btn", onclick: () => on.edit(p) }, icon("pencil", 13, 2), el("span", { text: t("Edit specialist") }))),
      more(p),
    ];
  };

  /** One row per forge: its repository, and Enable or Disable; the grant is saved at once. */
  const connections = (p: AgentProfile): HTMLElement => el("div", { class: "profile-conns" }, ...PROVIDERS.map(([id, label, hint]) => {
    const grant = id === "github" ? p.github : p.connector_snapshots?.[id];
    const enabled = !!grant?.enabled;
    const repository = el("input", { class: "profile-input" }) as HTMLInputElement;
    repository.value = grant?.repository ?? ""; repository.placeholder = hint; repository.disabled = enabled;
    repository.setAttribute("aria-label", t("{forge} repository", { forge: label }));
    const said = el("p", { class: "profile-error" }); said.setAttribute("role", "alert"); said.hidden = true;
    const toggle = el("button", { class: "profile-link", onclick: () => {
      toggle.disabled = repository.disabled = true; said.hidden = true;
      void on.manage!.connect!(p, id, !enabled, repository.value.trim()).then(() => paint(), () => {
        toggle.disabled = false; repository.disabled = enabled; said.hidden = false;
        said.textContent = t("Could not update {forge} access. Check the connector, repository and account, then try again.", { forge: label });
      });
    } }, el("span", { text: enabled ? t("Disable") : t("Enable") }));
    return el("div", { class: "profile-conn" }, el("div", { class: "profile-conn-row" }, brandMark(id, label, 14), repository, toggle), said);
  }));

  /** The rarer things: read the prompt, export, a template's copy, archive or delete one of yours. */
  const more = (p: AgentProfile): HTMLElement => {
    const archived = !!p.state?.archived;
    const said = el("p", { class: "profile-error" }); said.setAttribute("role", "alert"); said.hidden = true;
    const act = (iconName: Parameters<typeof icon>[0], words: string, run: () => void, danger = false) =>
      el("button", { class: `profile-action${danger ? " danger" : ""}`, onclick: run }, icon(iconName, 13, 2), el("span", { text: words }));
    const detail = view(p);
    return el("div", { class: "profile-more" },
      act("file", t("Preview prompt"), () => openPromptPreviewModal(detail, { name: nameOf(p), executorLabel: executor(p).text, accessLabel: t(ACCESS.find(([id]) => id === p.access)?.[1] ?? "Asks first") })),
      act("openOut", t("Export"), () => exportSpecialistProfile(detail, nameOf(p))),
      p.built_in && on.copy ? act("copy", t("Create a copy"), () => on.copy!(p)) : null,
      !p.built_in && on.manage ? act("archive", archived ? t("Unarchive") : t("Archive specialist"), () => {
        void on.manage!.archive(p, !archived).then(() => undefined, () => { said.textContent = t("Could not update this specialist."); said.hidden = false; });
      }) : null,
      !p.built_in && on.manage?.remove ? act("trash", t("Delete specialist"), () => {
        void on.manage!.remove!(p, nameOf(p)).then(gone => { if (gone) on.removed?.(p); });
      }, true) : null,
      said);
  };

  const paint = () => {
    const p = profile;
    if (!p) { element.replaceChildren(); return; }
    const key = `${p.id}/${p.species}/${p.look}`;
    if (key !== faceFor || !portrait) {
      faceFor = key;
      portrait = el("span", { class: "profile-portrait" });
      portrait.append(liveFace(specialistSpriteSet(p.species, p.look).set, 72, "profile-portrait-canvas",
        () => specialistLiveState(p, on.sessions()).column === "working" ? "think" : null, portrait));
    }
    const live = specialistLiveState(p, on.sessions());
    lastLive = JSON.stringify([p.id, live.statusLine, live.tone, live.session?.project, on.routines?.count() ?? 0]);
    const tabs = el("div", { class: "workspace-tabs" });
    tabs.setAttribute("role", "tablist");
    const entries: [Tab, string][] = [["work", t("Work")], ["settings", t("Settings")]];
    for (const [id, words] of entries) {
      const b = el("button", { class: `workspace-tab${tab === id ? " on" : ""}`, text: words, onclick: () => { tab = id; paint(); element.querySelector<HTMLElement>(".workspace-tab.on")?.focus({ focusVisible: false } as FocusOptions); } });
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(tab === id));
      b.tabIndex = tab === id ? 0 : -1;
      b.addEventListener("keydown", e => {
        const i = entries.findIndex(([x]) => x === id);
        const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? entries.length - 1 : null;
        if (n === null) return;
        e.preventDefault();
        tab = entries[(n + entries.length) % entries.length][0]; paint();
        element.querySelector<HTMLElement>(".workspace-tab.on")?.focus();
      });
      tabs.append(b);
    }
    const page = el("div", { class: "profile-body" }, ...(tab === "work" ? work(p) : settings(p)));
    page.setAttribute("role", "tabpanel");
    const scroll = element.querySelector(".workspace-body")?.scrollTop ?? 0;
    const body = el("div", { class: "workspace-body" },
      el("header", { class: "profile-hero" }, portrait,
        el("div", { class: "profile-who" },
          el("h2", { class: "profile-name", text: nameOf(p) }),
          aboutOf(p) ? el("p", { class: "profile-about", text: aboutOf(p) }) : null,
          el("span", { class: `profile-state ${live.tone}`, text: live.label }))),
      page);
    element.replaceChildren(tabs, body);
    body.scrollTop = scroll;
  };

  return {
    element,
    show(next, at) { if (at) tab = at; else if (next?.id !== profile?.id) tab = "work"; profile = next; element.hidden = !next; paint(); },
    // The app's view arrives often: repaint only when what the panel says changed, so an open
    // menu or a pressed button is never swapped from under the pointer.
    refresh: () => {
      if (!profile || element.closest("[hidden]")) return;
      const live = specialistLiveState(profile, on.sessions());
      const said = JSON.stringify([profile.id, live.statusLine, live.tone, live.session?.project, on.routines?.count() ?? 0]);
      if (said !== lastLive) paint();
    },
    relabel() { if (profile) paint(); },
  };
}
