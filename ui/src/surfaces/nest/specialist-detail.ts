// Feature-driven tabbed Specialist Workspace Hub for inspecting and controlling a specialist.
import type { AgentProfile, AgentStateChange, ChatAccess } from "../../bridge";
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { icon, type IconName } from "../../island/icons";
import { specialistLiveState } from "./specialist-board";
import { capsOf, exportSpecialistProfile, openPromptPreviewModal, renderCapsMatrix } from "./specialist-modals";
import { openSkillReader } from "./skill-reader";
import { accessEffect } from "./specialist-trust";
import type { AgentWorkspaceBackend } from "./agent-workspace";

export type SpecialistDetailTab = "overview" | "skills" | "connections" | "access";

export interface SpecialistDetailAgent extends AgentProfile {
  archived: boolean;
  executor: "claude" | "codex" | "antigravity" | "grok" | "api" | "local";
  model: string;
  provider: string;
  effort: string;
}

export interface SpecialistDetailContext {
  agent: SpecialistDetailAgent;
  sessions: readonly SessionView[];
  backend: AgentWorkspaceBackend;
  pending: () => boolean;
  setBusy: (value: boolean) => void;
  feedback: HTMLElement;
  activeTab: SpecialistDetailTab;
  setActiveTab: (tab: SpecialistDetailTab) => void;
  selectedSkillId: string | null;
  setSelectedSkillId: (id: string | null) => void;
  portrait: (agent: SpecialistDetailAgent) => HTMLElement;
  nameOf: (agent: SpecialistDetailAgent) => string;
  executorName: (agent: SpecialistDetailAgent) => string;
  accessName: (access: ChatAccess) => string;
  onOpenChat: (agent: SpecialistDetailAgent) => void;
  /** Its chat, with a task to try it on in the box (sent only by the user). */
  onTry: (agent: SpecialistDetailAgent) => void;
  /** The Flock, in front on this specialist's running session. */
  onShowSession?: (session: SessionView) => void;
  onEdit: (agent: SpecialistDetailAgent, defaultsOnly?: boolean) => void;
  onChangeState: (agent: SpecialistDetailAgent, change: AgentStateChange) => void;
  onDelete?: (agent: SpecialistDetailAgent) => void;
  onRepaint: () => void;
}

function mkButton(text: string, action: () => void, primary = false): HTMLButtonElement {
  const node = el("button", { class: `btn${primary ? " primary" : ""}`, text, onclick: action });
  node.type = "button";
  return node;
}

const accessDescription = accessEffect;


const countLines = (text: string): number => (text ? text.split(/\r?\n/).length : 0);

function downloadMarkdown(filename: string, content: string): void {
  if (typeof Blob === "undefined" || typeof URL?.createObjectURL !== "function") return;
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  const link = el("a"); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function copyText(text: string, buttonEl: HTMLButtonElement): void {
  const original = buttonEl.textContent ?? "";
  void globalThis.navigator?.clipboard?.writeText?.(text)?.then(() => {
    const label = buttonEl.querySelector("span");
    if (label) { label.textContent = t("Copied"); setTimeout(() => { label.textContent = original; }, 1400); }
  });
}

function activeConnectorCount(agent: SpecialistDetailAgent): number {
  return (agent.github?.enabled ? 1 : 0) + (agent.connector_snapshots?.gitlab?.enabled ? 1 : 0) + (agent.connector_snapshots?.gitea?.enabled ? 1 : 0);
}

/** A connector's button is filled only when it is the next step: a repository typed, not yet on. */
function connButton(toggle: HTMLButtonElement, repository: HTMLInputElement, enabled: boolean): void {
  const paint = () => { toggle.className = `btn ${!enabled && repository.value.trim() ? "primary" : "secondary"} specialist-conn-btn`; };
  repository.addEventListener("input", paint); paint();
}

export function renderSpecialistDetail(ctx: SpecialistDetailContext): HTMLElement[] {
  const { agent, sessions, backend, feedback } = ctx;
  const live = specialistLiveState(agent, sessions);
  const hasConnectors = Boolean(
    (backend.github || backend.snapshot) && ["developer", "reviewer"].includes(agent.id),
  );
  const enabledConnectors = activeConnectorCount(agent);
  const instructionsText = agent.built_in ? t(agent.instructions) : agent.instructions;

  // --- Primary & Secondary Action Buttons (exact text preserved for contracts) ---
  const edit = mkButton(
    agent.built_in ? t("Create a copy") : t("Edit specialist"),
    () => ctx.onEdit(agent),
  );
  edit.dataset.previewEdit = "true";
  edit.className = "btn secondary agent-detail-act";
  edit.replaceChildren(
    icon("pencil", 13, 2),
    el("span", { text: agent.built_in ? t("Create a copy") : t("Edit specialist") }),
  );

  const primaryText = agent.archived
    ? t("Restore specialist")
    : t("Open specialist chat");
  const primary = mkButton(
    primaryText,
    () => {
      if (agent.archived) {
        ctx.onChangeState(agent, { action: "archive", archived: false });
        return;
      }
      ctx.onOpenChat(agent);
    },
    true,
  );
  primary.classList.add("agent-detail-primary");
  if (primaryText === t("Open specialist chat")) primary.classList.add("agent-profile-chat-open");
  primary.replaceChildren(
    icon(agent.archived ? "check" : "chat", 14, 2),
    el("span", { text: primaryText }),
  );

  const actionRow = el("div", { class: "specialist-hub-actions" }, primary);
  const moreActions: HTMLElement[] = [];
  if (!agent.archived) {
    const tryBtn = mkButton(t("Try it"), () => ctx.onTry(agent));
    tryBtn.className = "btn secondary agent-detail-act specialist-try";
    tryBtn.title = agent.sample ? t("Opens the chat with a sample task in the box. Nothing is sent until you send it.")
      : t("Opens the chat with a short request to introduce itself. Nothing is sent until you send it.");
    tryBtn.replaceChildren(icon("play", 13, 2), el("span", { text: t("Try it") }));
    actionRow.append(tryBtn, edit);
  }
  if (agent.built_in) {
    const defBtn = mkButton(t("Conversation defaults"), () => ctx.onEdit(agent, true));
    defBtn.className = "btn secondary agent-detail-act"; defBtn.dataset.previewDefaults = "true";
    defBtn.replaceChildren(icon("gear", 13, 2), el("span", { text: t("Conversation defaults") }));
    actionRow.append(defBtn);
  }
  if (!agent.built_in && !agent.archived) {
    const arch = mkButton(t("Archive specialist"), () =>
      ctx.onChangeState(agent, { action: "archive", archived: true }),
    );
    arch.className = "btn secondary agent-detail-act";
    arch.replaceChildren(icon("archive", 13, 2), el("span", { text: t("Archive specialist") }));
    moreActions.push(arch);
  }
  if (!agent.built_in && ctx.onDelete) {
    const del = mkButton(t("Delete specialist"), () => ctx.onDelete?.(agent));
    del.className = "btn secondary agent-detail-act specialist-delete";
    del.replaceChildren(icon("trash", 13, 2), el("span", { text: t("Delete specialist") }));
    moreActions.push(del);
  }
  if (agent.archived) {
    const viewBtn = mkButton(t("View conversations"), () => {
      if (!ctx.pending()) {
        void backend.open(agent).catch((error) => {
          feedback.textContent = String(error);
        });
      }
    });
    viewBtn.className = "btn secondary agent-detail-act";
    viewBtn.replaceChildren(icon("chat", 13, 2), el("span", { text: t("View conversations") }));
    actionRow.append(viewBtn);
  }
  const previewBtn = mkButton(t("Preview prompt"), () =>
    openPromptPreviewModal(agent, {
      name: ctx.nameOf(agent),
      executorLabel: ctx.executorName(agent),
      accessLabel: ctx.accessName(agent.access),
    }),
  );
  previewBtn.className = "btn secondary agent-detail-act";
  previewBtn.replaceChildren(icon("file", 13, 2), el("span", { text: t("Preview prompt") }));
  const exportJsonBtn = mkButton(t("Export"), () => exportSpecialistProfile(agent, ctx.nameOf(agent)));
  exportJsonBtn.className = "btn secondary agent-detail-act";
  exportJsonBtn.replaceChildren(icon("openOut", 13, 2), el("span", { text: t("Export") }));
  // What is read rather than done sits behind More, so the row keeps one primary action.
  const moreLabel = el("span", { text: t("More") });
  const more = el("details", { class: "specialist-more" },
    el("summary", { class: "btn secondary agent-detail-act" }, icon("chevronDown", 13, 2), moreLabel),
    el("div", { class: "specialist-more-menu" }, previewBtn, exportJsonBtn, ...moreActions));
  more.addEventListener("keydown", (e) => { if (e.key === "Escape" && more.open) { more.open = false; more.querySelector("summary")?.focus(); } });
  // A click or Tab anywhere else closes it, as a menu does.
  more.addEventListener("focusout", (e) => { if (!more.contains(e.relatedTarget as Node | null)) more.open = false; });
  actionRow.append(more);

  // --- Horizontal Hero Header ---
  const statusPill = el(
    "span",
    { class: `specialist-live-pill ${live.tone}` },
    icon(live.iconName, 12, 2),
    el("span", { text: live.label }),
  );

  const heroInfo = el(
    "div",
    { class: "specialist-hub-hero-info" },
    el(
      "div",
      { class: "specialist-hub-title-row" },
      el("h2", { text: ctx.nameOf(agent) }),
      statusPill,
    ),
    el("p", {
      class: "note",
      text: agent.about === "Custom agent profile" ? t("Custom specialist") : t(agent.about),
    }),
    el(
      "div",
      { class: "specialist-hero-chips" },
      el("span", { class: "specialist-hero-chip is-engine", text: ctx.executorName(agent) }),
      el("span", { class: "specialist-hero-chip", text: agent.model || t("Default model") }),
      el("span", { class: "specialist-hero-chip", text: ctx.accessName(agent.access) }),
      el("span", {
        class: "specialist-hero-chip is-muted",
        text: agent.built_in
          ? t("Built-in profile · Revision {revision}", { revision: agent.revision })
          : t("Custom profile · Revision {revision}", { revision: agent.revision }),
      }),
    ),
  );

  const hero = el("header", { class: "specialist-hub-hero" }, ctx.portrait(agent), heroInfo, actionRow);

  // --- Tab Bar & Panel Switcher ---
  const panelMap = new Map<SpecialistDetailTab, HTMLElement>();
  const tabButtons = new Map<SpecialistDetailTab, HTMLButtonElement>();

  const switchTab = (next: SpecialistDetailTab) => {
    ctx.setActiveTab(next);
    for (const [id, panel] of panelMap) panel.hidden = id !== next;
    for (const [id, btn] of tabButtons) { btn.setAttribute("aria-selected", String(id === next)); btn.tabIndex = id === next ? 0 : -1; }
  };

  // --- Tab 1: Overview ---
  const liveBody: HTMLElement[] = [
    el("p", {
      class: "specialist-live-summary",
      text: live.session
        ? live.statusLine
        : t("No active session right now. Open its chat to put it to work."),
    }),
  ];
  if (live.session && ctx.onShowSession) {
    const session = live.session, showBtn = mkButton(t("Show in Flock"), () => ctx.onShowSession!(session));
    showBtn.className = "btn secondary specialist-mini-btn specialist-inline-cta"; liveBody.push(showBtn);
  }

  const liveCard = el(
    "section",
    { class: `specialist-hub-card specialist-live-card ${live.tone}` },
    el(
      "div",
      { class: "specialist-hub-card-head" },
      el("h3", { class: "agent-studio-title" }, icon(live.iconName, 14, 2), el("span", { text: t("Live activity") })),
      live.session?.project
        ? el("span", { class: "specialist-hub-chip", text: live.session.project })
        : null,
    ),
    ...liveBody,
  );

  const copyInstrBtn = mkButton(t("Copy"), () => copyText(instructionsText, copyInstrBtn));
  copyInstrBtn.className = "btn secondary specialist-mini-btn";
  copyInstrBtn.replaceChildren(icon("copy", 12, 2), el("span", { text: t("Copy") }));

  const instrTools: HTMLElement[] = [
    copyInstrBtn,
  ];
  if (!agent.built_in && !agent.archived) {
    const quickEditBtn = mkButton(t("Edit"), () => ctx.onEdit(agent));
    quickEditBtn.className = "btn secondary specialist-mini-btn";
    quickEditBtn.replaceChildren(icon("pencil", 12, 2), el("span", { text: t("Edit") }));
    instrTools.push(quickEditBtn);
  }

  const instructionsCard = el(
    "section",
    { class: "specialist-hub-card" },
    el(
      "div",
      { class: "specialist-hub-card-head" },
      el("h3", { class: "agent-studio-title" }, icon("file", 14, 2), el("span", { text: t("Instructions") })),
      el("div", { class: "specialist-hub-card-tools" }, ...instrTools),
    ),
    el("pre", { class: "specialist-doc-viewer", text: instructionsText }),
  );

  const quickSkills = el("div", { class: "specialist-quick-skills" });
  if (agent.skills.length > 0) {
    for (const s of agent.skills) {
      const chip = mkButton(t(s.title), () => {
        ctx.setSelectedSkillId(s.id);
        switchTab("skills");
        paintSkillsPane();
      });
      chip.className = "specialist-skill-pill";
      chip.replaceChildren(icon("zap", 12, 2), el("span", { text: t(s.title) }));
      quickSkills.append(chip);
    }
  } else {
    quickSkills.append(
      el("p", { class: "note", text: t("No skills pinned yet. Pin skills in the editor to guide this specialist.") }),
    );
    if (!agent.archived) {
      const pinBtn = mkButton(
        agent.built_in ? t("Copy and pin skills") : t("Pin skills in editor"),
        () => ctx.onEdit(agent),
      );
      pinBtn.className = "specialist-link-btn";
      pinBtn.replaceChildren(icon("zap", 12, 2), el("span", { text: agent.built_in ? t("Copy and pin skills") : t("Pin skills in editor") }));
      quickSkills.append(pinBtn);
    }
  }

  const quickSkillsCard = el(
    "section",
    { class: "specialist-hub-card" },
    el(
      "div",
      { class: "specialist-hub-card-head" },
      el("h3", { class: "agent-studio-title" }, icon("zap", 14, 2), el("span", { text: t("Pinned skills") })),
      agent.skills.length ? el("span", { class: "agent-preview-count", text: String(agent.skills.length) }) : null,
    ),
    quickSkills,
  );

  const overviewPanel = el(
    "div",
    { class: "specialist-tab-panel specialist-overview-grid" },
    ...(agent.built_in ? [el("p", { class: "note specialist-template-rule", text: t("A template keeps its instructions, skills and look; Create a copy to change them. Its access and engine are set in Conversation defaults.") })] : []),
    instructionsCard,
    el("div", { class: "specialist-overview-side" }, liveCard, quickSkillsCard),
  );

  // --- Tab 2: Skills (Master-Detail Reader built for large SKILL.md files) ---
  const skillsPanel = el("div", { class: "specialist-tab-panel" });
  // When to use it, from the catalog: a pinned snapshot keeps only its text.
  const aboutOf = (s: { id: string }) => { const about = agent.skill_catalog.find(c => c.id === s.id)?.about; return about ? t(about) : ""; };
  let skillFilter = "";

  const paintSkillsPane = () => {
    skillsPanel.replaceChildren();
    if (agent.skills.length === 0) {
      const emptyBox = el(
        "div",
        { class: "specialist-empty-card" },
        icon("zap", 22, 1.8),
        el("h3", { text: t("No skills pinned") }),
        el("p", {
          class: "note",
          text: t("Skills are reusable instruction guides. Pin them to shape how this specialist works without changing access."),
        }),
      );
      if (!agent.archived) {
        const goEdit = mkButton(
          agent.built_in ? t("Copy and pin skills") : t("Pin skills in editor"),
          () => ctx.onEdit(agent),
          true,
        );
        goEdit.classList.add("specialist-mini-primary");
        emptyBox.append(goEdit);
      }
      skillsPanel.append(emptyBox);
      return;
    }

    const filtered = agent.skills.filter((s) =>
      `${t(s.title)} ${aboutOf(s)} ${s.content}`.toLocaleLowerCase().includes(skillFilter.toLocaleLowerCase()),
    );
    const activeSkill =
      filtered.find((s) => s.id === ctx.selectedSkillId) ?? filtered[0] ?? agent.skills[0];
    ctx.setSelectedSkillId(activeSkill.id);

    const toolbar = el("div", { class: "specialist-skills-bar" });
    if (agent.skills.length > 3) {
      const searchInput = el("input");
      searchInput.type = "search";
      searchInput.value = skillFilter;
      searchInput.placeholder = t("Filter pinned skills");
      searchInput.setAttribute("aria-label", t("Filter pinned skills"));
      searchInput.addEventListener("input", () => {
        skillFilter = searchInput.value;
        paintSkillsPane();
      });
      toolbar.append(searchInput);
    } else {
      toolbar.append(
        el("span", {
          class: "note",
          text: t("Select a skill to inspect its full instructions or export as Markdown."),
        }),
      );
    }

    const listCol = el("div", { class: "specialist-skills-list" });
    for (const s of filtered) {
      const item = mkButton(t(s.title), () => {
        ctx.setSelectedSkillId(s.id);
        paintSkillsPane();
      });
      item.className = "specialist-skill-row";
      item.setAttribute("aria-pressed", String(s.id === activeSkill.id));
      item.replaceChildren(
        el("strong", { text: t(s.title) }),
        el("small", { text: aboutOf(s) || s.content.replace(/\s+/g, " ").trim() }),
      );
      listCol.append(item);
    }

    const activeContent = activeSkill.content;
    const copyBtn = mkButton(t("Copy"), () => copyText(activeContent, copyBtn));
    copyBtn.className = "btn secondary specialist-mini-btn";
    copyBtn.replaceChildren(icon("copy", 12, 2), el("span", { text: t("Copy") }));

    const exportBtn = mkButton(t("Export .md"), () =>
      downloadMarkdown(`${activeSkill.id}.md`, `# ${t(activeSkill.title)}\n\n${activeContent}\n`),
    );
    exportBtn.className = "btn secondary specialist-mini-btn";
    exportBtn.replaceChildren(icon("openOut", 12, 2), el("span", { text: t("Export .md") }));

    // Read it whole in a dialog: formatted, and with the reference documents a pack's skill brings.
    const source = agent.skill_catalog.find(c => c.id === activeSkill.id);
    const readBtn = mkButton(t("Read full skill"), () => openSkillReader({ skill: activeSkill, title: t(activeSkill.title), about: aboutOf(activeSkill),
      tag: !source ? t("Kept copy") : source.library == null ? t("Built in") : (source.source ?? "own") === "own" ? t("Yours") : agent.skill_packs?.find(p => p.id === source.source)?.title ?? source.source ?? "" }));
    readBtn.className = "btn secondary specialist-mini-btn";
    readBtn.replaceChildren(icon("file", 12, 2), el("span", { text: t("Read full skill") }));
    const reader = el(
      "section",
      { class: "specialist-skill-reader" },
      el(
        "header",
        { class: "specialist-skill-reader-head" },
        el(
          "div",
          {},
          el("h3", { text: t(activeSkill.title) }),
          el("p", {
            class: "note",
            text: countLines(activeContent) === 1 ? t("Revision {revision} · 1 line", { revision: activeSkill.revision })
              : t("Revision {revision} · {n} lines", { revision: activeSkill.revision, n: countLines(activeContent) }),
          }),
        ),
        el("div", { class: "specialist-hub-card-tools" }, readBtn, copyBtn, exportBtn),
      ),
      el("pre", { class: "specialist-doc-viewer is-tall", text: activeContent }),
    );

    skillsPanel.append(
      toolbar,
      el("div", { class: "specialist-skills-split" }, listCol, reader),
    );
  };
  paintSkillsPane();

  // --- Tab 3: Connections (Clean Connector Cards preserving exact fieldset/button contracts) ---
  const connectionsPanel = el("div", { class: "specialist-tab-panel specialist-conn-stack" });

  if (backend.github && ["developer", "reviewer"].includes(agent.id)) {
    const grant = agent.github ?? { version: 0, enabled: false, repository: "", host: "", account: "" };
    const repository = el("input");
    repository.value = grant.repository;
    repository.placeholder = "owner/name";
    repository.setAttribute("aria-label", t("GitHub repository"));
    repository.disabled = grant.enabled;
    const toggle = mkButton(grant.enabled ? t("Disable GitHub") : t("Enable GitHub"), () => {
      if (ctx.pending()) return;
      ctx.setBusy(true);
      feedback.textContent = "";
      void backend.github!(agent.id, grant.version, !grant.enabled, repository.value.trim()).then(
        (github) => {
          agent.github = github;
          backend.changed(agent);
          ctx.setBusy(false);
          ctx.onRepaint();
        },
        () => {
          ctx.setBusy(false);
          repository.disabled = grant.enabled;
          feedback.textContent = t(
            "Could not update GitHub access. Check the connector, repository and account, then try again.",
          );
        },
      );
    });
    connButton(toggle, repository, grant.enabled);

    const badge = el("span", {
      class: `specialist-conn-status ${grant.enabled ? "is-on" : "is-off"}`,
      text: grant.enabled ? t("Connected") : t("Off"),
    });

    connectionsPanel.append(
      el(
        "fieldset",
        { class: `agent-preview-defaults specialist-conn-card${grant.enabled ? " is-enabled" : ""}` },
        el(
          "legend",
          { class: "specialist-conn-legend" },
          icon("branch", 14, 2),
          el("span", { text: "GitHub" }),
          badge,
        ),
        el("div", { class: "specialist-conn-row" }, el("label", {}, el("span", { text: t("GitHub repository") }), repository), toggle),
        ...(grant.enabled
          ? [
              el("p", {
                class: "note specialist-conn-grant",
                text: t("Enabled for {account} on {host}", { account: grant.account, host: grant.host }),
              }),
            ]
          : []),
        el("p", {
          class: "note specialist-conn-policy",
          text: t("Only this repository. Writes require approval. This specialist does not inherit Zeca's GitHub access."),
        }),
      ),
    );
  }

  if (backend.snapshot && ["developer", "reviewer"].includes(agent.id)) {
    for (const provider of ["gitlab", "gitea"] as const) {
      const grant = agent.connector_snapshots?.[provider] ?? {
        version: 0,
        enabled: false,
        repository: "",
        host: "",
        account: "",
        namespace: "",
      };
      const repository = el("input");
      repository.value = grant.repository;
      repository.placeholder = provider === "gitlab" ? "group/subgroup/project" : "owner/name";
      repository.disabled = grant.enabled;
      const label = provider === "gitlab" ? t("GitLab repository") : t("Gitea repository");
      repository.setAttribute("aria-label", label);
      const toggle = mkButton(
        grant.enabled ? t("Disable cached read") : t("Enable cached read"),
        () => {
          if (ctx.pending()) return;
          ctx.setBusy(true);
          feedback.textContent = "";
          void backend
            .snapshot!(agent.id, provider, grant.version, !grant.enabled, repository.value.trim())
            .then(
              (snapshot) => {
                (agent.connector_snapshots ??= {})[provider] = snapshot;
                backend.changed(agent);
                ctx.setBusy(false);
                ctx.onRepaint();
              },
              () => {
                ctx.setBusy(false);
                repository.disabled = grant.enabled;
                feedback.textContent = t(
                  "Could not update cached connector access. Check the connector's latest sync, account and repository, then try again.",
                );
              },
            );
        },
      );
      connButton(toggle, repository, grant.enabled);

      const badge = el("span", {
        class: `specialist-conn-status ${grant.enabled ? "is-on" : "is-off"}`,
        text: grant.enabled ? t("Connected") : t("Off"),
      });

      connectionsPanel.append(
        el(
          "fieldset",
          { class: `agent-preview-defaults specialist-conn-card${grant.enabled ? " is-enabled" : ""}` },
          el(
            "legend",
            { class: "specialist-conn-legend" },
            icon("plug", 14, 2),
            el("span", {
              text: provider === "gitlab" ? t("Cached GitLab snapshot") : t("Cached Gitea snapshot"),
            }),
            badge,
          ),
          el("div", { class: "specialist-conn-row" }, el("label", {}, el("span", { text: label }), repository), toggle),
          ...(grant.enabled
            ? [
                el("p", {
                  class: "note specialist-conn-grant",
                  text: t("Enabled for {account} on {host}", { account: grant.account, host: grant.host }),
                }),
              ]
            : []),
          el("p", {
            class: "note specialist-conn-policy",
            text: t(
              "Only this repository's cached board. No live reads or writes. This profile's access is independent from Zeca and other profiles.",
            ),
          }),
        ),
      );
    }
  }

  // --- Tab 4: Access & Engine ---
  const accessPanel = el("div", { class: "specialist-tab-panel specialist-access-grid" });
  const tier = el("div", { class: `specialist-access-tier${agent.access === "full" ? " is-full" : ""}` },
    icon(agent.access === "full" ? "warning" : agent.access === "policies" ? "list" : agent.access === "accept-edits" ? "pencil" : "lock", 16, 1.8),
    el("div", {}, el("strong", { text: ctx.accessName(agent.access) }), el("p", { class: "note", text: accessDescription(agent.access) })));
  const accessCard = el("section", { class: "specialist-hub-card" },
    el("div", { class: "specialist-hub-card-head" },
      el("h3", { class: "agent-studio-title" }, icon("lock", 14, 2), el("span", { text: t("What {name} may do", { name: ctx.nameOf(agent) }) }))),
    tier,
    ...(agent.access === "accept-edits" && !capsOf(agent.executor).acceptEdits
      ? [el("p", { class: "note", text: t("{engine} does not support Accept edits; edits ask first.", { engine: ctx.executorName(agent) }) })] : []),
    // One setting, two doors: the Chat's access menu changes it live, the editor with the engine.
    el("p", { class: "note", text: t("The access menu in this specialist's Chat changes this same setting.") }));
  if (!agent.archived) {
    const change = mkButton(t("Change access and engine"), () => ctx.onEdit(agent, agent.built_in));
    change.className = "btn secondary specialist-mini-btn"; change.dataset.previewDefaults = agent.built_in ? "true" : "";
    change.replaceChildren(icon("pencil", 12, 2), el("span", { text: t("Change access and engine") }));
    accessCard.append(change);
  }
  accessPanel.append(accessCard);

  const runtimeList = el(
    "dl",
    { class: "specialist-runtime-grid" },
    el("dt", { text: t("Executor") }),
    el("dd", { text: ctx.executorName(agent) }),
    el("dt", { text: t("Default model") }),
    el("dd", { text: agent.model || t("Use the executor default") }),
    ...(agent.executor !== "api" && agent.executor !== "local"
      ? [
          el("dt", { text: t("Default effort") }),
          el("dd", { text: agent.effort || t("Use the executor default") }),
        ]
      : []),
  );

  const runtimeCard = el(
    "section",
    { class: "specialist-hub-card" },
    el(
      "div",
      { class: "specialist-hub-card-head" },
      el("h3", { class: "agent-studio-title" }, icon("gear", 14, 2), el("span", { text: t("Runtime defaults") })),
    ),
    runtimeList,
    renderCapsMatrix(agent.executor),
    ...(agent.executor !== "claude"
      ? [
          el("p", { class: "note", text: t("API specialists use their own messages and selected files. CLI specialists use an isolated runtime.") }),
        ]
      : []),
  );
  accessPanel.append(runtimeCard);

  // --- Wire Tabs ---
  panelMap.set("overview", overviewPanel);
  panelMap.set("skills", skillsPanel);
  if (hasConnectors) panelMap.set("connections", connectionsPanel);
  panelMap.set("access", accessPanel);

  const tabSpecs: Array<{ id: SpecialistDetailTab; label: string; iconName: IconName; badge?: number }> = [
    { id: "overview", label: tk("Overview"), iconName: "bird" },
    { id: "skills", label: tk("Skills"), iconName: "zap", badge: agent.skills.length },
    ...(hasConnectors ? [{ id: "connections" as const, label: tk("Connections"), iconName: "plug" as IconName, badge: enabledConnectors }] : []),
    { id: "access", label: tk("Access & engine"), iconName: "lock" },
  ];

  // A tab this specialist does not have (Connections, picked on another one) falls back to Overview.
  const activeTab = tabSpecs.some(x => x.id === ctx.activeTab) ? ctx.activeTab : "overview";
  if (activeTab !== ctx.activeTab) ctx.setActiveTab(activeTab);
  const tabBar = el("div", { class: "specialist-hub-tabs" });
  tabBar.setAttribute("role", "tablist");
  tabBar.setAttribute("aria-label", ctx.nameOf(agent));
  for (const spec of tabSpecs) {
    const btn = mkButton(t(spec.label), () => switchTab(spec.id));
    btn.className = "specialist-hub-tab";
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(activeTab === spec.id));
    btn.tabIndex = activeTab === spec.id ? 0 : -1;
    btn.id = `specialist-tab-${spec.id}`;
    const panel = panelMap.get(spec.id);
    if (panel) {
      panel.id = `specialist-panel-${spec.id}`;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", btn.id);
      btn.setAttribute("aria-controls", panel.id);
    }
    btn.addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const ids = tabSpecs.map((x) => x.id), at = ids.indexOf(spec.id);
      const next = e.key === "Home" ? ids[0] : e.key === "End" ? ids.at(-1)! : ids[(at + (e.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length];
      switchTab(next); tabButtons.get(next)?.focus();
    });
    btn.replaceChildren(
      icon(spec.iconName, 13, 2),
      el("span", { text: t(spec.label) }),
      ...(spec.badge && spec.badge > 0
        ? [el("span", { class: "specialist-tab-badge", text: String(spec.badge) })]
        : []),
    );
    tabButtons.set(spec.id, btn);
    tabBar.append(btn);
  }

  for (const [id, panel] of panelMap) panel.hidden = id !== activeTab;

  return [
    hero,
    tabBar,
    overviewPanel,
    skillsPanel,
    ...(hasConnectors ? [connectionsPanel] : []),
    accessPanel,
    feedback,
  ];
}
