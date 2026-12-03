import { Bridge } from "../../../bridge";
import { el } from "../../../dom";
import { failure } from "../../../errors";
import { locale, t } from "../../../i18n";
import { button, row } from "../pieces";
import type { SettingsPageContext } from "./context";

/** Bytes as people read them: 0 B, 812 KB, 1.4 GB. */
function bytes(n: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${new Intl.NumberFormat(locale(), { maximumFractionDigits: i && n < 10 ? 1 : 0 }).format(n)} ${units[i]}`;
}

/** One *Space used* line: voice models, meetings, the database and the logs. */
function spaceRow(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  if (!state.spaceAsked) {
    state.spaceAsked = true;
    void Bridge.spaceUsed().then(
      (s) => {
        state.spaceUsed = s;
        ctx.render();
      },
      () => {
        state.spaceUsed = "failed";
        ctx.render();
      },
    );
  }
  const used = state.spaceUsed;
  const text =
    used === null
      ? t("Measuring…")
      : used === "failed"
        ? t("Could not measure the space used.")
        : t("{total} in all: voice models {models}, meetings {meetings}, the database {database}, logs {logs}.", {
            total: bytes(used.voiceModels + used.meetings + used.database + used.logs),
            models: bytes(used.voiceModels),
            meetings: bytes(used.meetings),
            database: bytes(used.database),
            logs: bytes(used.logs),
          });
  return row(
    t("Space used"),
    text,
    button(t("Measure again"), () => {
      state.spaceAsked = false;
      state.spaceUsed = null;
      ctx.render();
    }),
  );
}

export function aboutPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    el("h1", { text: t("About") }),
    el("p", { class: "lede", text: t("This copy of Vults: its version, its files, help and diagnostics.") }),
    el(
      "section",
      { class: "card about" },
      (() => {
        const logo = el("img", { class: "logo" });
        logo.alt = "Vults";
        logo.addEventListener("error", () => {
          logo.hidden = true;
        });
        return logo;
      })(),
      el(
        "div",
        {},
        el("div", { class: "card-title", text: state.version ? `Vults ${state.version}` : "Vults" }),
        el("p", { class: "row-about", text: t("A friendly flock watching your coding agents. MIT licensed; no telemetry.") }),
        el(
          "div",
          { class: "actions about-actions" },
          button(t("Documentation"), () => {
            state.aboutNote = null;
            Bridge.openDocs().catch((e) => {
              state.aboutNote = failure(t("Could not open the documentation."), e);
              ctx.render();
            });
          }),
        ),
        state.aboutNote && !state.aboutCopied ? el("p", { class: "note error", text: state.aboutNote }) : null,
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Files on this computer") }),
    el(
      "section",
      { class: "card rows" },
      row(t("Settings file"), t("Every choice on these pages."), el("code", { text: state.settingsPath })),
      row(t("Data folder"), t("The hook relay, the inbox of dropped files, connector state."), el("code", { text: state.dataPath })),
      spaceRow(ctx),
    ),
    el("h2", { class: "settings-group-title", text: t("Help") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Logs"),
        t("What happened, day by day, the last five days. Never what it was about."),
        button(t("Open folder"), () => {
          state.aboutNote = null;
          Bridge.openLogs().catch((e) => {
            state.aboutNote = failure(t("Could not open the logs folder."), e);
            ctx.render();
          });
        }),
      ),
      row(
        t("A report for help"),
        t("Version, system and each agent's version, copied to paste where you ask. No paths or names."),
        button(t("Copy report"), () => {
          state.aboutNote = null;
          Bridge.diagnosticReport()
            .then((text) => navigator.clipboard.writeText(text))
            .then(
              () => {
                state.aboutNote = t("Report copied.");
                state.aboutCopied = true;
                ctx.render();
              },
              (e) => {
                state.aboutNote = failure(t("Could not copy the report."), e);
                state.aboutCopied = false;
                ctx.render();
              },
            );
        }),
      ),
      state.aboutNote && state.aboutCopied ? el("p", { class: "note ok", text: state.aboutNote }) : null,
    ),
    // Every diagnostic lives here, in one place: the microphone, capture and dictation's delivery.
    el("h2", { class: "settings-group-title", text: t("Dictation diagnostics") }),
    el("p", { class: "note", text: t("Test your microphone and inspect capture and delivery problems.") }),
    ctx.dictationDoctor.element,
  ];
}
