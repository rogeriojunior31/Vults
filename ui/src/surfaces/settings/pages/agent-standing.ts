// Where one agent stands, as its provider status says (found, version, signed in, when checked):
// one row on every agent's page, this computer's or a distro's. A check that failed over a good
// state keeps that state and says so; nothing here asks the CLI itself.
import { AGENTS } from "../../../agents.gen";
import { Bridge, type ChatProvider, type ProviderSnapshot } from "../../../bridge";
import { el } from "../../../dom";
import { failure } from "../../../errors";
import { t } from "../../../i18n";
import { button } from "../pieces";
import { dot, type Summary } from "../provider-status";
import type { SettingsPageContext } from "./context";

export function snapshotSummary(s: ProviderSnapshot): Summary {
  switch (s.state) {
    case "missing":
      return { dot: "off", headline: s.distro ? t("Not installed in {distro}.", { distro: s.distro }) : t("Not installed on this computer.") };
    case "timed-out":
      return { dot: "warn", headline: t("It did not answer in time.") };
    case "failed":
      return { dot: "warn", headline: t("It answered with an error.") };
    case "signed-out":
      return { dot: "warn", headline: t("Installed, not signed in.") };
    default:
      return s.signedIn ? { dot: "ok", headline: t("Signed in and ready.") } : { dot: "unknown", headline: t("Installed. Sign-in is checked in its own app.") };
  }
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** The facts under the headline: version, when it was checked, a failure kept aside. */
function facts(s: ProviderSnapshot): string[] {
  const out: string[] = [];
  if (s.version) out.push(t("Version {version}", { version: s.version }));
  out.push(t("Checked at {time}", { time: clock(s.checkedMs) }));
  return out;
}

/** The chat's name for agent `kind`, for its sign-in. */
const provider = (kind: string): ChatProvider => (AGENTS.find((a) => a.id === kind)?.run === "acp" ? `acp:${kind}` : kind) as ChatProvider;

export function agentStanding(ctx: SettingsPageContext, kind: string, distro: string | null): HTMLElement | null {
  const { state } = ctx;
  if (!state.providers) {
    if (!state.enginesLoading) ctx.checkEngines();
    return el("p", { class: "note agent-status", text: t("Checking where it stands…") });
  }
  const snap = state.providers.find((s) => s.id === kind && (s.distro ?? null) === distro);
  const again = button(state.enginesLoading ? t("Checking…") : t("Check again"), () => ctx.checkEngines(true));
  if (!snap) return el("div", { class: "agent-status" }, el("div", { class: "agent-status-row" }, el("div", { class: "row-about engine-state", text: t("Not checked yet.") }), el("div", { class: "engine-actions" }, again)));
  const summary = snapshotSummary(snap);
  const login = AGENTS.find((a) => a.id === kind)?.signIn;
  // Its own sign-in where it says it is signed out, or where it has no way to say.
  const canSignIn = !distro && !!login && (snap.state === "signed-out" || (snap.state === "ready" && snap.signedIn === null));
  const signIn = canSignIn
    ? button(t("Sign in"), () => {
        Bridge.chatSignIn(provider(kind)).then(
          () => {
            state.enginesNote = t("Finish signing in in the terminal that opened, then check again.");
            ctx.render();
          },
          (e) => {
            state.enginesNote = failure(t("Could not open a terminal."), e);
            ctx.render();
          },
        );
      })
    : null;
  const kept = snap.failedMs
    ? el("p", { class: "note", text: t("The last check failed ({detail}); this is what the one before saw.", { detail: snap.detail ?? t("no answer") }) })
    : snap.state === "failed" && snap.detail
      ? el("p", { class: "note", text: snap.detail })
      : null;
  return el(
    "div",
    { class: "agent-status" },
    el(
      "div",
      { class: "agent-status-row" },
      el(
        "div",
        { class: "agent-status-text" },
        el("div", { class: "row-about engine-state" }, dot(summary.dot), el("span", { text: summary.headline })),
        el("div", { class: "agent-status-facts", text: facts(snap).join(" · ") }),
      ),
      el("div", { class: "engine-actions" }, ...(signIn ? [signIn] : []), again),
    ),
    kept,
    state.enginesNote ? el("p", { class: "note", text: state.enginesNote }) : null,
  );
}
