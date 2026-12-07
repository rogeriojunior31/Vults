// Modals, capability matrix and safe profile export for the Specialists Studio.
import type { ChatAccess } from "../../bridge";
import { chatCaps } from "../../capabilities.gen";
import { executorEngine } from "../../chat/executor";
import { el } from "../../dom";
import { locale, t } from "../../i18n";
import { icon, type IconName } from "../../island/icons";
import type { SpecialistDetailAgent } from "./specialist-detail";

function byteLen(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** A size as the reader's language writes it: "512 B", "1.5 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return t("{n} B", { n: bytes });
  return t("{n} KB", { n: (bytes / 1024).toFixed(1) });
}
/** How much of the brief's 32 KB budget is used. */
export const budgetText = (_used: number, pct: number) => t("{pct}% full", { pct });

function downloadFile(filename: string, content: string, mime: string): void {
  if (typeof Blob === "undefined" || typeof URL?.createObjectURL !== "function") return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = el("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openModalShell(title: string, iconName: IconName, bodyNodes: HTMLElement[], footerNodes: HTMLElement[] = []): () => void {
  const host = document.body;
  const close = () => {
    overlay.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") close();
  };

  const closeBtn = el("button", { class: "specialist-modal-close", onclick: close }, icon("close", 15, 2));
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", t("Close"));

  const dialog = el(
    "div",
    { class: "specialist-modal-dialog" },
    el(
      "header",
      { class: "specialist-modal-head" },
      el("h3", { class: "agent-studio-title" }, icon(iconName, 16, 2), el("span", { text: title })),
      closeBtn,
    ),
    el("div", { class: "specialist-modal-body" }, ...bodyNodes),
    ...(footerNodes.length ? [el("footer", { class: "specialist-modal-foot" }, ...footerNodes)] : []),
  );
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.addEventListener("click", (e) => e.stopPropagation());

  const overlay = el("div", { class: "specialist-modal-overlay", onclick: close }, dialog);
  document.addEventListener("keydown", onKey);
  host.append(overlay);
  return close;
}

/** Capability badges driven strictly by chatCaps() rather than executor names. */
/** The capability row a profile's executor reads: a local model is an API, Antigravity and Grok Build ACP agents. */
export const capsOf = (executor: string) => chatCaps(executorEngine(executor));

export function renderCapsMatrix(executor: string): HTMLElement {
  const caps = capsOf(executor);
  const items: Array<[string, boolean]> = [
    [t("Plan mode"), caps.planMode],
    [t("Accept edits"), caps.acceptEdits],
    [t("Mid-turn steer"), caps.steer],
    [t("MCP tools"), caps.mcpTools],
    [t("Subagents"), caps.subagents],
  ];

  // What the engine does reads as pills; what it lacks as one plain sentence, so a crossed-out
  // pill is never mistaken for a switch to turn on or a chip to remove.
  const row = el("div", { class: "specialist-caps-matrix" });
  const yes = el("ul", { class: "specialist-caps-yes" });
  yes.setAttribute("aria-label", t("Supported by this engine"));
  for (const [label, supported] of items) if (supported) yes.append(el("li", { class: "specialist-cap-pill is-yes" }, icon("check", 11, 2.2), el("span", { text: label })));
  if (yes.childElementCount) row.append(yes);
  const missing = items.filter(([, supported]) => !supported).map(([label]) => label);
  if (missing.length) row.append(el("p", { class: "specialist-caps-no", text: t("Not with this engine: {list}", { list: new Intl.ListFormat(locale(), { type: "conjunction" }).format(missing) }) }));
  return row;
}

export interface PromptPreviewOptions {
  name: string;
  executorLabel: string;
  accessLabel: string;
}

/** Modal showing the exact assembled prompt payload and 32 KB byte budget breakdown. */
export function openPromptPreviewModal(agent: SpecialistDetailAgent, opts: PromptPreviewOptions): void {
  const instructions = agent.built_in ? t(agent.instructions) : agent.instructions;
  const skillBlocks = agent.skills.map((s) => ({
    title: t(s.title),
    content: s.content,
    bytes: byteLen(s.content),
  }));
  const assembled = [instructions, ...skillBlocks.map((s) => `## ${s.title}\n${s.content}`)].join("\n\n");
  const totalBytes = byteLen(assembled);
  const pct = Math.min(100, Math.round((totalBytes / 32768) * 100));

  const fill = el("div", { class: `specialist-budget-fill${pct > 85 ? " is-warn" : ""}` });
  fill.style.width = `${pct}%`;

  const meter = el(
    "div",
    { class: "specialist-budget-meter" },
    el(
      "div",
      { class: "specialist-budget-head" },
      el("span", { text: `${opts.name} · ${opts.executorLabel} · ${opts.accessLabel}` }),
      el("span", { text: budgetText(totalBytes, pct) }),
    ),
    el("div", { class: "specialist-budget-track" }, fill),
  );

  const sections: HTMLElement[] = [
    meter,
    el(
      "section",
      { class: "specialist-hub-card" },
      el(
        "div",
        { class: "specialist-hub-card-head" },
        el("h3", { class: "agent-studio-title" }, icon("file", 14, 2), el("span", { text: t("Instructions") })),
        el("span", { class: "specialist-hub-chip", text: formatBytes(byteLen(instructions)) }),
      ),
      el("pre", { class: "specialist-doc-viewer", text: instructions || t("(Empty instructions)") }),
    ),
  ];

  if (skillBlocks.length > 0) {
    const skillWrap = el(
      "section",
      { class: "specialist-hub-card" },
      el(
        "div",
        { class: "specialist-hub-card-head" },
        el("h3", { class: "agent-studio-title" }, icon("zap", 14, 2), el("span", { text: t("Pinned skills") })),
        el("span", { class: "agent-preview-count", text: String(skillBlocks.length) }),
      ),
    );
    for (const s of skillBlocks) {
      skillWrap.append(
        el(
          "details",
          { class: "specialist-modal-detail" },
          el("summary", { text: `${s.title} · ${formatBytes(s.bytes)}` }),
          el("pre", { class: "specialist-doc-viewer", text: s.content }),
        ),
      );
    }
    sections.push(skillWrap);
  }

  const copyBtn = el(
    "button",
    {
      class: "btn secondary specialist-mini-btn",
      onclick: () => {
        void globalThis.navigator?.clipboard?.writeText?.(assembled)?.then(() => {
          const span = copyBtn.querySelector("span");
          if (span) {
            span.textContent = t("Copied");
            setTimeout(() => { span.textContent = t("Copy full prompt"); }, 1400);
          }
        });
      },
    },
    icon("copy", 13, 2),
    el("span", { text: t("Copy full prompt") }),
  );
  copyBtn.type = "button";

  const exportBtn = el(
    "button",
    {
      class: "btn secondary specialist-mini-btn",
      onclick: () => {
        const slug = (opts.name || "specialist").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "specialist";
        downloadFile(`${slug}-prompt.md`, `# ${opts.name}\n\n${assembled}\n`, "text/markdown;charset=utf-8");
      },
    },
    icon("openOut", 13, 2),
    el("span", { text: t("Export .md") }),
  );
  exportBtn.type = "button";

  let closeModal = () => {};
  const doneBtn = el("button", { class: "btn primary", text: t("Close"), onclick: () => closeModal() });
  doneBtn.type = "button";

  closeModal = openModalShell(t("What the model receives"), "file", sections, [copyBtn, exportBtn, doneBtn]);
}

export interface TestSpecialistOptions {
  name: string;
  executorLabel: string;
  access: ChatAccess;
}

/** Modal validating specialist readiness before saving (pre-flight checks + ready for live smoke turn). */
export function openTestSpecialistModal(agent: SpecialistDetailAgent, opts: TestSpecialistOptions): void {
  const instructions = agent.built_in ? t(agent.instructions) : agent.instructions;
  const nameBytes = byteLen(opts.name.trim());
  const briefBytes = byteLen([instructions, ...agent.skills.map((s) => s.content)].join("\n\n"));
  const caps = chatCaps(agent.executor === "local" ? "api" : agent.executor);

  const checks: Array<{ ok: boolean; warn?: boolean; label: string; detail: string }> = [
    {
      ok: nameBytes > 0 && nameBytes <= 160,
      label: t("Specialist name"),
      detail: nameBytes > 0 && nameBytes <= 160 ? `${opts.name.trim()} (${nameBytes} B)` : t("Must be non-empty and up to 160 bytes."),
    },
    {
      ok: instructions.trim().length > 0 && briefBytes <= 32768,
      label: t("Brief budget (32 KB)"),
      detail: t("{used} of {total}", { used: formatBytes(briefBytes), total: formatBytes(32768) }),
    },
    {
      ok: !(opts.access === "accept-edits" && !caps.acceptEdits),
      warn: opts.access === "accept-edits" && !caps.acceptEdits,
      label: t("Executor & access match"),
      detail:
        opts.access === "accept-edits" && !caps.acceptEdits
          ? t("{engine} does not support Accept edits; edits ask first.", { engine: opts.executorLabel })
          : `${opts.executorLabel} · ${t("Ready")}`,
    },
  ];

  const list = el("div", { class: "specialist-check-list" });
  for (const c of checks) {
    const tone = c.ok ? "is-ok" : c.warn ? "is-warn" : "is-err";
    list.append(
      el(
        "div",
        { class: `specialist-check-row ${tone}` },
        icon(c.ok ? "check" : "warning", 14, 2.2),
        el("div", {}, el("strong", { text: c.label }), el("p", { class: "note", text: c.detail })),
      ),
    );
  }

  const allOk = checks.every((c) => c.ok);
  const summary = el(
    "div",
    { class: `specialist-test-banner ${allOk ? "is-ok" : "is-warn"}` },
    icon(allOk ? "check" : "warning", 16, 2.2),
    el("span", {
      text: allOk
        ? t("Configuration checks passed. This specialist is ready to save and open in Chat.")
        : t("Review the highlighted checks before saving."),
    }),
  );

  let closeModal = () => {};
  const closeBtn = el("button", { class: "btn primary", text: t("Done"), onclick: () => closeModal() });
  closeBtn.type = "button";

  closeModal = openModalShell(
    t("Check configuration"),
    "flask",
    [summary, list, el("section", { class: "specialist-hub-card" }, el("h3", { text: t("Executor capabilities") }), renderCapsMatrix(agent.executor))],
    [closeBtn],
  );
}

/** Exports a clean, secret-free JSON snapshot of a specialist profile. */
export function exportSpecialistProfile(agent: SpecialistDetailAgent, name: string): void {
  const payload = {
    schema: "vults-specialist/v1",
    exported_at: new Date().toISOString(),
    title: name,
    about: agent.built_in ? t(agent.about) : agent.about,
    species: agent.species,
    look: agent.look,
    instructions: agent.built_in ? t(agent.instructions) : agent.instructions,
    defaults: {
      executor: agent.executor,
      provider: agent.executor === "api" || agent.executor === "local" ? agent.provider : undefined,
      model: agent.model || null,
      effort: agent.effort || null,
    },
    access: "ask",
    skills: agent.skills.map((s) => ({
      id: s.id,
      title: t(s.title),
      revision: s.revision,
      content: s.content,
    })),
  };
  const slug = (name || "specialist").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "specialist";
  downloadFile(`${slug}.vults-specialist.json`, `${JSON.stringify(payload, null, 2)}\n`, "application/json;charset=utf-8");
}
