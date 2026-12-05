// The editor's trust section: what a specialist may do on its own (its access) and who checks its
// work before it reaches Zeca. The authority boundary, so each level says its effect in words and
// full access reads as a warning, never as one more option in a list.
import type { ChatAccess } from "../../bridge";
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon, type IconName } from "../../island/icons";

export interface TrustCandidate { id: string; name: string; face: () => HTMLCanvasElement }
export interface TrustOptions {
  name: string;
  /** The levels this engine offers, in order of how much runs without asking. */
  tiers: ChatAccess[];
  access: ChatAccess;
  accessName: (access: ChatAccess) => string;
  setAccess: (access: ChatAccess) => void;
  /** Who may check this one's work; absent when the backend cannot save a checker. */
  checkers?: TrustCandidate[];
  check: string | null;
  setCheck: (checker: string | null) => void;
  /** False for a specialist not saved yet: it starts with Asks first. */
  editable: boolean;
}

const ICONS: Record<ChatAccess, IconName> = { ask: "lock", "accept-edits": "pencil", policies: "list", full: "warning" };

export function accessEffect(access: ChatAccess): string {
  if (access === "ask") return t("Asks for your approval before editing files or running commands.");
  if (access === "accept-edits") return t("Applies file edits in the workspace automatically; asks before running commands.");
  if (access === "policies") return t("Follows your saved allow and deny rules automatically.");
  return t("Runs edits and commands without asking first.");
}

export function renderTrust(o: TrustOptions): HTMLElement {
  const heading = el("h2", { class: "specialist-trust-title", text: t("What {name} may do", { name: o.name || t("this specialist") }) });
  heading.id = `trust-${Math.random().toString(36).slice(2, 8)}`;
  const section = el("section", { class: "specialist-trust" }, heading);
  section.setAttribute("aria-labelledby", heading.id);
  if (!o.editable) {
    section.append(el("p", { class: "note specialist-trust-locked" }, icon("lock", 14, 1.9),
      el("span", { text: t("A new specialist starts with Asks first. Change it once it is saved.") })));
    return section;
  }
  const levels = el("div", { class: "specialist-trust-levels" });
  levels.style.setProperty("--levels", String(o.tiers.length));
  levels.setAttribute("role", "radiogroup");
  levels.setAttribute("aria-label", t("Access for this profile"));
  const paint = () => {
    for (const card of levels.querySelectorAll<HTMLButtonElement>("button")) {
      const on = card.dataset.access === o.access;
      card.setAttribute("aria-checked", String(on)); card.tabIndex = on ? 0 : -1;
    }
  };
  for (const level of o.tiers) {
    const card = el("button", { class: `specialist-trust-level${level === "full" ? " is-full" : ""}` },
      icon(ICONS[level], 16, 1.8),
      el("span", { class: "specialist-trust-text" },
        el("strong", { text: o.accessName(level) }),
        el("span", { text: accessEffect(level) })),
      // The chosen level is said by a mark as well as the border, never by colour alone.
      el("span", { class: "specialist-trust-tick" }, icon("check", 14, 2.2)));
    card.type = "button"; card.dataset.access = level; card.setAttribute("role", "radio");
    card.addEventListener("click", () => { o.access = level; o.setAccess(level); paint(); });
    levels.append(card);
  }
  // One Tab stop for the group; arrows move and choose, as the radios elsewhere in the app.
  levels.addEventListener("keydown", event => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const cards = [...levels.querySelectorAll<HTMLButtonElement>("button")];
    const at = cards.findIndex(c => c.dataset.access === o.access);
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? cards.length - 1 : (at + step + cards.length) % cards.length;
    event.preventDefault(); cards[next]?.focus(); cards[next]?.click();
  });
  paint();
  section.append(levels);
  if (o.checkers) section.append(checkRow(o, o.checkers));
  return section;
}

function checkRow(o: TrustOptions, checkers: TrustCandidate[]): HTMLElement {
  const portrait = el("span", { class: "specialist-trust-checker-face" });
  const summary = el("p", { class: "specialist-trust-check-summary" });
  const input = el("select");
  const who = t("Who checks {name}'s answers", { name: o.name || t("this specialist") });
  input.setAttribute("aria-label", who);
  for (const [value, text] of [["", t("Nobody checks")] as [string, string], ...checkers.map(c => [c.id, c.name] as [string, string])]) {
    const option = el("option", { text }); option.value = value; input.append(option);
  }
  input.value = o.check ?? "";
  const paint = () => {
    const who = checkers.find(c => c.id === input.value);
    portrait.replaceChildren(...(who ? [who.face()] : []));
    portrait.classList.toggle("is-off", !who);
    summary.textContent = who
      ? t("{checker} reads every answer {name} gives Zeca, and {name} fixes what it finds.", { checker: who.name, name: o.name || t("this specialist") })
      : t("Answers go back to Zeca as {name} gives them.", { name: o.name || t("this specialist") });
  };
  input.addEventListener("change", () => { o.check = input.value || null; o.setCheck(o.check); paint(); });
  paint();
  const label = el("label", { class: "agent-preview-select specialist-trust-check-label" }, el("span", { text: who }), input);
  return el("div", { class: "specialist-trust-check" },
    el("div", { class: "specialist-trust-check-row" }, portrait, el("div", { class: "specialist-trust-check-body" }, label, summary)),
    el("details", {}, el("summary", { text: t("How checking works") }),
      el("p", { text: t("When Zeca hands this specialist a task, the checker reviews the answer and this specialist fixes what it finds, up to 3 rounds or 30 minutes. If the checker cannot run, the answer comes back marked Not checked.") })));
}
