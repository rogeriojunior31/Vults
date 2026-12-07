import { AGENTS as REGISTRY } from "../../../agents";
import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { t } from "../../../i18n";
import { confirmed, disclosure } from "../pieces";
import { policiesSection, policyCount } from "../policies";
import { accessRows } from "./chat";
import type { SettingsPageContext } from "./context";
import { readState } from "./controls";

export function approvalsPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  const name = (cwd: string) => cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd;
  // What answers without a card, each behind one line: the log is what people come here to read.
  const group = (id: string, title: string, open: boolean, ...body: (HTMLElement | null)[]) => {
    // The page's one fold, as every page-level fold in Settings draws it.
    const d = disclosure(title, ...body.filter((n): n is HTMLElement => n !== null));
    d.classList.add("approvals-group");
    d.dataset.setting = id;
    d.open = open;
    return d;
  };
  const ruleCount = state.rules?.length;
  return [
    el("h1", { text: t("Approvals") }),
    el("p", { class: "lede", text: t("Who answers Zeca's cards, what answers any card without asking you, and the latest answers.") }),
    // Zeca's own cards first: what he may run without asking, then what answers anyone's.
    el("h2", { class: "settings-group-title", text: t("Zeca's cards") }),
    el("section", { class: "card rows" }, ...accessRows(ctx)),
    el("h2", { class: "settings-group-title", text: t("What answers without a card") }),
    group(
      "approvals-rules",
      ruleCount === undefined ? t("Always allowed") : t("Always allowed ({n})", { n: ruleCount }),
      // An empty fold stays shut: its count already says there is nothing in it.
      !!state.rulesNote || state.rulesFailed || !!ruleCount,
      el("p", {
        class: "lede",
        text: t("What you allowed with Always on a card. Each covers only that exact command or file, agent and folder."),
      }),
      ...(state.rulesFailed
        ? [readState(true, "", t("Could not read your always-allowed permissions, so what is allowed is unknown."), () => void ctx.refreshRules())]
        : []),
      ...(state.rulesNote ? [el("p", { class: "note error", text: state.rulesNote })] : []),
      ...(!state.rules
        ? state.rulesFailed
          ? []
          : [readState(false, t("Reading your always-allowed permissions…"), "", () => {})]
        : [
            state.rules.length
              ? el(
                  "section",
                  { class: "card rows" },
                  ...state.rules.map((r, i) =>
                    el(
                      "div",
                      { class: "row" },
                      el(
                        "div",
                        { class: "row-text" },
                        el("div", { class: "row-title", text: r.target }),
                        el("div", { class: "row-about", text: `${REGISTRY.find((a) => a.id === r.agent)?.name ?? r.agent} · ${name(r.cwd)} · ${r.cwd}` }),
                        // A rule answers on one machine only: another machine's says which.
                        r.machine && r.machine !== "local"
                          ? el("div", { class: "row-about", text: t("Answers only in the WSL distro {name}.", { name: r.machine.replace(/^wsl:/, "") }) })
                          : null,
                      ),
                      confirmed(t("Remove"), t("This permission asks again on its next request."), t("Remove permission"), () =>
                        Bridge.ruleRemove(i).then(
                          () => {
                            state.rulesNote = null;
                            return ctx.refreshRules();
                          },
                          () => {
                            state.rulesNote = t("Could not remove the permission. It still applies.");
                            ctx.render();
                          },
                        ),
                      ),
                    ),
                  ),
                )
              : el("section", { class: "card" }, el("p", { class: "note", text: t("No Always rule yet, so every agent permission asks. Choose Always on a card to make one.") })),
          ]),
    ),
    group("approvals-policies", t("Policies ({n})", { n: policyCount() }), policyCount() > 0, ...policiesSection(ctx.render, false)),
    // The rules come first: this page sets them. Every answer, with filters and search, is in
    // Activity's Audit; the last few stay here to show what the rules did.
    el("h2", { class: "settings-group-title", text: t("Latest answers") }),
    el("p", { class: "lede", text: t("Who answered each card, kept 90 days and never changed.") }),
    ctx.answersLog.element,
  ];
}
