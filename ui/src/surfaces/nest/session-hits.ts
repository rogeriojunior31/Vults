// History's search, with the deep memory on: the messages of the agents' sessions that hold the
// search's words (MEM-14), below the turns. A hit opens on what was said around it in its session.
// Read only, and quiet when the memory is off.
import type { SessionHit, SessionLine } from "../../memory-sessions-bridge";
import { NAME_BY_ID } from "../../agents";
import { brandMark } from "../../brands";
import { el } from "../../dom";
import { locale, t } from "../../i18n";

export interface SessionsBackend {
  search(query: string): Promise<SessionHit[] | null>;
  around(message: number): Promise<SessionLine[] | null>;
}

/** Shortest search asked of the sessions: one or two letters would match nearly everything. */
const MIN_QUERY = 3;
const WAIT_MS = 250;

const when = (ms: number) => new Date(ms).toLocaleString(locale(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
function alert(text: string): HTMLElement {
  const p = el("p", { class: "session-hits-note", text });
  p.setAttribute("role", "alert");
  return p;
}
const agentName = (agent: string) => NAME_BY_ID[agent] ? t(NAME_BY_ID[agent]) : agent;

export function sessionHits(backend: SessionsBackend) {
  const element = el("section", { class: "record-group session-hits" });
  element.hidden = true;
  let asked = "";
  let epoch = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hits: SessionHit[] | null = null;
  let failed = false;
  const opened = new Map<number, SessionLine[] | "loading" | "failed" | "gone">();

  function render() {
    element.hidden = hits === null && !failed;
    if (element.hidden) { element.replaceChildren(); return; }
    const count = hits?.length ?? 0;
    const head = el("h3", { class: "records-head" },
      el("span", { text: t("In the agents' sessions") }),
      el("span", { class: "record-count", text: count === 1 ? t("1 message") : t("{n} messages", { n: count }) }));
    if (failed) {
      const retry = el("button", { class: "btn", text: t("Try again"), onclick: () => { asked = ""; update(pending); } });
      element.replaceChildren(head, alert(t("Could not search the agents' sessions.")), retry);
      return;
    }
    if (!count) {
      element.replaceChildren(head, el("p", { class: "session-hits-note", text: t("No message in the agents' sessions matches.") }));
      return;
    }
    element.replaceChildren(head, ...hits!.map(hitRow));
  }

  function hitRow(h: SessionHit): HTMLElement {
    const project = h.project || t("No project");
    const where = h.machineName ? t("{project} · WSL distro {name}", { project, name: h.machineName }) : project;
    const state = opened.get(h.message);
    const toggle = el("button", { class: "session-hit-open", onclick: () => void open(h.message) },
      brandMark(h.agent, agentName(h.agent)),
      el("span", { class: "record-what", text: h.user ? t("You, to {agent}", { agent: agentName(h.agent) }) : agentName(h.agent) }),
      el("span", { class: "record-meta", text: where }),
      el("span", { class: "record-when", text: when(h.ms) }));
    toggle.setAttribute("aria-expanded", String(state !== undefined));
    toggle.dataset.message = String(h.message);
    toggle.title = h.root;
    const row = el("div", { class: "record session-hit" }, toggle, el("p", { class: "session-hit-text", text: h.text }));
    if (state === "loading") row.append(el("p", { class: "session-hits-note", text: t("Loading…") }));
    else if (state === "failed") row.append(alert(t("Could not open this session. Try again.")));
    else if (state === "gone") row.append(el("p", { class: "session-hits-note", text: t("This message is no longer kept.") }));
    else if (state) row.append(el("ol", { class: "session-lines" }, ...state.map(l => lineRow(l, h))));
    return row;
  }

  function lineRow(l: SessionLine, h: SessionHit): HTMLElement {
    const who = l.user ? t("You") : agentName(h.agent);
    const item = el("li", { class: `session-line${l.message === h.message ? " hit" : ""}${l.user ? " user" : ""}` },
      el("span", { class: "record-who", text: who }),
      l.outside
        ? el("span", { class: "session-hits-note", text: t("Hidden: said after the session read outside content.") })
        : el("span", { class: "session-line-text", text: l.text }));
    if (l.message === h.message) item.setAttribute("aria-current", "true");
    return item;
  }

  async function open(message: number) {
    const state = opened.get(message);
    if (state === "loading") return;
    if (state !== undefined && state !== "failed") { opened.delete(message); render(); return; }
    const mine = epoch;
    opened.set(message, "loading"); render();
    let next: SessionLine[] | "failed" | "gone";
    try { next = (await backend.around(message)) ?? "gone"; } catch { next = "failed"; }
    if (mine !== epoch) return;
    opened.set(message, next); render();
    // The rows were drawn anew: the one just opened keeps the keyboard.
    element.querySelector<HTMLElement>(`.session-hit-open[data-message="${message}"]`)?.focus({ preventScroll: true });
  }

  let pending = "";
  /** Called with the search on every paint: asks again only when it changed. */
  function update(query: string): HTMLElement {
    pending = query.trim();
    if (pending === asked) return element;
    asked = pending;
    const mine = ++epoch;
    clearTimeout(timer);
    opened.clear();
    if (pending.length < MIN_QUERY) { hits = null; failed = false; render(); return element; }
    timer = setTimeout(() => {
      backend.search(pending).then(found => {
        if (mine !== epoch) return;
        hits = found; failed = false; render();
      }, () => {
        if (mine !== epoch) return;
        failed = true; render();
      });
    }, WAIT_MS);
    return element;
  }

  return { element, update };
}
