// The specialist beside its conversation (the Chat's right panel): who it is, what it does now,
// and how it is set up. Everyday changes (access) happen here; the full editor stays one click
// away. Zeca keeps his own side panel (Memory, Changes, Files).
import type { AgentProfile, ChatAccess } from "../../bridge";
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { brandMark } from "../../brands";
import { specialistSpriteSet } from "../../character/specialist";
import { liveFace } from "./face";
import { specialistLiveState } from "./specialist-board";
import "./profile-panel.css";

export interface ProfilePanelActions {
  sessions: () => readonly SessionView[];
  /** The Flock in front on this specialist's running session. */
  showSession: (session: SessionView) => void;
  setAccess: (profile: AgentProfile, access: ChatAccess) => Promise<void>;
  /** The full editor (name, look, instructions, skills, model). */
  edit: (profile: AgentProfile) => void;
  routines?: { open: () => void; count: () => number };
  close: () => void;
}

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

const OPEN = "vults.profile-panel";

/** The panel, and its toggle for the Chat's title bar: shown only while a specialist is chosen. */
export function createProfilePanel(given: Omit<ProfilePanelActions, "close">): { element: HTMLElement; button: HTMLElement; show: (profile: AgentProfile | null) => void; refresh: () => void; relabel: () => void } {
  const element = el("aside", { class: "profile-panel" });
  element.id = "nest-profile-panel";
  element.hidden = true;
  let profile: AgentProfile | null = null;
  let open = true;
  try { open = localStorage.getItem(OPEN) !== "closed"; } catch { /* Open by default without local storage. */ }
  const label = el("span", { class: "nest-memory-label" });
  const button = el("button", { class: "chat-ico profile-toggle", onclick: () => setOpen(!open, !open) }, icon("sideRight", 15, 1.6), label);
  button.setAttribute("aria-controls", element.id);
  button.hidden = true;
  const setOpen = (next: boolean, focus = false) => {
    open = next;
    try { localStorage.setItem(OPEN, next ? "open" : "closed"); } catch { /* Keep the in-memory choice. */ }
    sync();
    if (next && focus) element.querySelector<HTMLElement>(".profile-tab.on")?.focus();
    else if (!next && element.contains(document.activeElement)) button.focus();
  };
  const sync = () => {
    element.hidden = !profile || !open;
    button.hidden = !profile;
    button.classList.toggle("on", !!profile && open);
    button.setAttribute("aria-pressed", String(!!profile && open));
  };
  const on: ProfilePanelActions = { ...given, close: () => setOpen(false) };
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
    const github = p.github?.enabled
      ? el("span", { class: "profile-inline" }, brandMark("github", "GitHub", 13), el("span", { text: p.github.repository }))
      : el("span", { class: "profile-dim", text: t("Off") });
    return [
      el("div", { class: "profile-lines" },
        line(t("Model"), el("span", { class: "profile-inline" }, brandMark(ex.brand, ex.text, 14), el("span", { text: ex.text })), el("button", { class: "profile-link", onclick: () => on.edit(p) }, el("span", { text: t("Edit") }))),
        line(t("Access"), access),
        line(t("Instructions"), instructions),
        line(t("Skills"), skills),
        line(t("Connections"), github)),
      el("div", { class: "profile-foot" }, el("button", { class: "btn", onclick: () => on.edit(p) }, icon("pencil", 13, 2), el("span", { text: t("Edit specialist") }))),
    ];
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
    const close = el("button", { class: "profile-close", onclick: on.close }, icon("close", 14, 2));
    close.setAttribute("aria-label", t("Close"));
    close.title = t("Close");
    const tabs = el("div", { class: "profile-tabs" });
    tabs.setAttribute("role", "tablist");
    const entries: [Tab, string][] = [["work", t("Work")], ["settings", t("Settings")]];
    for (const [id, words] of entries) {
      const b = el("button", { class: `profile-tab${tab === id ? " on" : ""}`, text: words, onclick: () => { tab = id; paint(); element.querySelector<HTMLElement>(".profile-tab.on")?.focus({ focusVisible: false } as FocusOptions); } });
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(tab === id));
      b.tabIndex = tab === id ? 0 : -1;
      b.addEventListener("keydown", e => {
        const i = entries.findIndex(([x]) => x === id);
        const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? entries.length - 1 : null;
        if (n === null) return;
        e.preventDefault();
        tab = entries[(n + entries.length) % entries.length][0]; paint();
        element.querySelector<HTMLElement>(".profile-tab.on")?.focus();
      });
      tabs.append(b);
    }
    const body = el("div", { class: "profile-body" }, ...(tab === "work" ? work(p) : settings(p)));
    body.setAttribute("role", "tabpanel");
    element.replaceChildren(
      el("header", { class: "profile-hero" }, portrait,
        el("div", { class: "profile-who" },
          el("div", { class: "profile-name-row" }, el("h2", { class: "profile-name", text: nameOf(p) }), close),
          aboutOf(p) ? el("p", { class: "profile-about", text: aboutOf(p) }) : null,
          el("span", { class: `profile-state ${live.tone}`, text: live.label }))),
      tabs, body);
  };

  return {
    element,
    button,
    show(next) { profile = next; sync(); paint(); },
    // The app's view arrives often: repaint only when what the panel says changed, so an open
    // menu or a pressed button is never swapped from under the pointer.
    refresh: () => {
      if (!profile || element.hidden) return;
      const live = specialistLiveState(profile, on.sessions());
      const said = JSON.stringify([profile.id, live.statusLine, live.tone, live.session?.project, on.routines?.count() ?? 0]);
      if (said !== lastLive) paint();
    },
    relabel() { label.textContent = t("Profile"); button.title = t("Profile"); button.setAttribute("aria-label", t("Profile")); if (profile) paint(); },
  };
}
