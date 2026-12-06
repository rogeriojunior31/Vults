// Settings → Agents → Add agent (t3code's Add provider, ADR 0008 option A): choose one of the agents
// Vults knows, write its hooks through the usual review (diff, dated backup, a click), then its own
// sign-in. It adds nothing Settings could not do before; it only leads the way.
import { AGENTS as REGISTRY } from "../../agents.gen";
import { brandMark } from "../../brands";
import { Bridge, type InstallAgent, type InstallPreview } from "../../bridge";
import { openDialog, type Dialog } from "../../dialog";
import { el } from "../../dom";
import { failure } from "../../errors";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { LABS, labOn } from "../../labs";
import { stepStrip } from "../../wizard";
import { button, diff, row, toggle } from "./pieces";
import { agentStanding } from "./pages/agent-standing";
import { AGENTS, HOW, refresh, setupWord } from "./pages/agents";
import type { SettingsPageContext } from "./pages/context";
import { badge, howItWorks } from "./pages/controls";

type Step = 0 | 1 | 2;

/** The open wizard's repaint on its last step, called on every page paint so its status is the one
 *  just read. */
let repaintOpen: (() => void) | null = null;
export const repaintAddAgent = () => repaintOpen?.();

export function openAddAgent(ctx: SettingsPageContext): void {
  if (repaintOpen) return;
  const { state } = ctx;
  let step: Step = 0;
  let chosen: InstallAgent | null = null;
  let more = false;
  let review: InstallPreview | null = null;
  let reading = false;
  let writing = false;
  let error = "";
  const opener = document.activeElement as HTMLElement | null;
  const dialog: Dialog = openDialog(() => {
    repaintOpen = null;
    opener?.focus();
  }, "add-agent");
  const panel = (kind: InstallAgent) => ctx.local.panels.get(kind)!;
  const lab = (kind: InstallAgent) => LABS.find((l) => l.id === `acp-${kind}`);
  const name = (kind: InstallAgent) => AGENTS.find((a) => a.kind === kind)?.name ?? kind;

  const tile = (kind: InstallAgent, all: InstallAgent[]) => {
    const on = kind === chosen;
    const s = panel(kind).status;
    const early = lab(kind) && !labOn(state.labs, lab(kind)!.id);
    const b = el(
      "button",
      { class: `agent-tile${on ? " on" : ""}` },
      brandMark(kind, name(kind), 20),
      el("span", { class: "agent-tile-name", text: name(kind) }),
      s?.installed ? badge(t("Connected"), "ok") : early ? badge(t("Early access"), "warn") : null,
      on ? el("span", { class: "agent-tile-check" }, icon("check", 12, 2.4)) : null,
    );
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on || (!chosen && kind === all[0]) ? 0 : -1;
    b.dataset.focusKey = `tile:${kind}`;
    b.addEventListener("click", () => {
      chosen = kind;
      paint();
    });
    b.addEventListener("dblclick", () => void next());
    // Two columns: left and right move by one, up and down by a row.
    b.addEventListener("keydown", (e) => {
      const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
      if (!by) return;
      e.preventDefault();
      const to = all[all.indexOf(kind) + by];
      if (!to) return;
      chosen = to;
      paint();
      document.querySelector<HTMLElement>(`.add-agent [data-focus-key="tile:${to}"]`)?.focus();
    });
    return b;
  };

  const chooseStep = (): (HTMLElement | null)[] => {
    const listed = AGENTS.filter((a) => !a.retired).map((a) => a.kind);
    // What is on this computer first, as the list says it; the rest behind *Show more*.
    const present = ctx.local.present;
    const here = listed.filter((k) => !present || present.has(k) || panel(k).status?.installed);
    const rest = listed.filter((k) => !here.includes(k));
    const shown = more ? [...here, ...rest] : here;
    if (!chosen) chosen = shown.find((k) => !panel(k).status?.installed) ?? shown[0] ?? null;
    const grid = el("div", { class: "agent-tiles" }, ...shown.map((k) => tile(k, shown)));
    grid.setAttribute("role", "radiogroup");
    grid.setAttribute("aria-label", t("Agent"));
    const toggleMore = rest.length
      ? el("button", { class: "btn quiet with-icon add-agent-more", onclick: () => { more = !more; paint(); } }, el("span", { text: more ? t("Show less") : t("Show more ({n})", { n: rest.length }) }), icon(more ? "chevronUp" : "chevronDown", 12, 2))
      : null;
    if (toggleMore) toggleMore.dataset.focusKey = "more";
    return [
      el("h3", { class: "detail-section", text: t("Agent") }),
      grid,
      toggleMore,
      el("p", { class: "note with-icon" }, icon("info", 13, 2), el("span", { text: t("One of each agent for now: a second account stays in the agent's own sign-in.") })),
    ];
  };

  const setupStep = (kind: InstallAgent): (HTMLElement | null)[] => {
    const s = panel(kind).status;
    const plugin = setupWord(kind) === "plugin";
    const where = s?.configPath ?? "";
    const engineLab = lab(kind);
    return [
      el("div", { class: "add-agent-who" }, brandMark(kind, name(kind), 20), el("span", { text: name(kind) })),
      el("p", {
        class: "note",
        text: plugin
          ? t("Vults adds its plugin file at {path}. A dated backup is made before anything is written.", { path: where })
          : t("Vults adds its hooks to {path}. Your own hooks there stay, and a dated backup is made first.", { path: where }),
      }),
      HOW[kind] ? howItWorks(HOW[kind]!()) : null,
      s?.installBlocked ? el("p", { class: "note warn", text: s.installBlocked }) : null,
      el("h3", { class: "detail-section", text: t("What changes") }),
      reading ? el("p", { class: "note", text: t("Preparing the review…") }) : review ? (review.diff ? diff(review.diff) : el("p", { class: "note ok", text: t("Nothing to change: it is already set up.") })) : null,
      engineLab
        ? el(
            "div",
            { class: "rows" },
            row(t(engineLab.name), t(engineLab.about), toggle(labOn(state.labs, engineLab.id), async (on) => {
              await Bridge.setLab(engineLab.id, on);
              state.labs = { ...state.labs, [engineLab.id]: on };
            })),
          )
        : null,
    ];
  };

  const signInStep = (kind: InstallAgent): (HTMLElement | null)[] => {
    const login = REGISTRY.find((a) => a.id === kind)?.signIn;
    return [
      el("div", { class: "add-agent-who" }, brandMark(kind, name(kind), 20), el("span", { text: name(kind) }), badge(t("Connected"), "ok")),
      panel(kind).message ? el("p", { class: `note ${panel(kind).message!.error ? "error" : "ok"}`, text: panel(kind).message!.text }) : null,
      el("h3", { class: "detail-section", text: t("Status") }),
      agentStanding(ctx, kind, null),
      el("p", { class: "note", text: login ? t("If it says it is not signed in, Sign in opens its own login in a terminal. Vults never sees your login.") : t("It signs in in its own app; Vults needs nothing more.") }),
    ];
  };

  const loadReview = async (kind: InstallAgent) => {
    reading = true;
    review = null;
    error = "";
    paint();
    try {
      review = await Bridge.installPreview(kind, true, null);
    } catch (e) {
      error = failure(t("Could not prepare the review."), e);
    }
    reading = false;
    paint();
  };

  const write = async (kind: InstallAgent) => {
    if (!review || writing) return;
    writing = true;
    error = "";
    paint();
    try {
      const backup = await Bridge.installApply(kind, true, review.fingerprint, null);
      const done = setupWord(kind) === "plugin" ? t("Plugin installed.") : t("Hooks installed.");
      panel(kind).message = { text: backup ? t("{done} Backup: {path}", { done, path: backup }) : done, error: false };
      writing = false;
      step = 2;
      ctx.checkEngines(true);
      await refresh(ctx, kind);
    } catch (e) {
      error = failure(t("Could not write the file."), e);
      writing = false;
    }
    paint();
  };

  const next = async () => {
    if (step === 0 && chosen) {
      step = 1;
      await loadReview(chosen);
    } else if (step === 1 && chosen && review && !review.diff) {
      step = 2;
      paint();
    }
  };

  const finish = () => {
    if (chosen) ctx.local.selected = chosen;
    state.agentsMachine = null;
    dialog.close();
    ctx.render();
  };

  const paint = () => {
    const kind = chosen;
    const errorNote = error ? el("p", { class: "note error", text: error }) : null;
    errorNote?.setAttribute("role", "alert");
    const cancel = button(t("Cancel"), () => dialog.close());
    cancel.classList.add("modal-spacer");
    const back = step > 0 && step < 2 ? button(t("Back"), () => { step = 0; error = ""; paint(); }) : null;
    let primary: HTMLButtonElement | null = null;
    if (step === 0) {
      primary = button(t("Continue"), () => void next(), true);
      primary.disabled = !kind;
    } else if (step === 1 && kind) {
      const s = panel(kind).status;
      const plugin = setupWord(kind) === "plugin";
      primary = review && !review.diff
        ? button(t("Continue"), () => void next(), true)
        : button(writing ? t("Writing…") : plugin ? t("Install plugin") : t("Install hooks"), () => void write(kind), true);
      primary.disabled = reading || writing || !review || !!s?.installBlocked;
    } else {
      primary = button(t("Done"), finish, true);
    }
    primary.dataset.focusKey = `primary:${step}`;
    dialog.set({
      title: t("Add an agent"),
      about: t("Connect an agent on this computer to Vults: what it does shows in your flock, and its permissions on the island."),
      head: stepStrip([t("Agent"), t("Setup"), t("Sign in")], step),
      body: [...(step === 0 ? chooseStep() : kind && step === 1 ? setupStep(kind) : kind ? signInStep(kind) : []), errorNote],
      actions: [step === 2 ? null : cancel, back, primary],
    });
  };
  repaintOpen = () => { if (step === 2) paint(); };
  paint();
}
