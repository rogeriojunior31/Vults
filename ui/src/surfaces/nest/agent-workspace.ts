// One agent workspace renders production data or an explicitly marked, local-only design preview.
import type { AgentGithubGrant, AgentDefaults, AgentPreferenceEdit, AgentProfile, AgentProfileEdit, AgentProfileState, AgentProvider, AgentStateChange, ChatAccess } from "../../bridge";
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { SPECIES, speciesSet } from "../../character/flock";
import { dress, LOOK_GROUPS } from "../../character/looks";
import { drawFrame, frameAt } from "../../character/sprites";
import { Scene, FOCUS_SCENE } from "../../island/scene";
import { ChatPanel } from "../../island/chat";
import { icon } from "../../island/icons";
import { renderSpecialistBoard, specialistLiveState } from "./specialist-board";
import { renderSpecialistDetail, type SpecialistDetailTab } from "./specialist-detail";
import { openPromptPreviewModal, openTestSpecialistModal, renderCapsMatrix } from "./specialist-modals";
import { askLeave } from "./specialist-leave";

type SpecialistsViewMode = "cards" | "board";
const VIEW_STORAGE_KEY = "vults:specialists-view";
const readViewMode = (): SpecialistsViewMode => {
  try { return globalThis.localStorage?.getItem(VIEW_STORAGE_KEY) === "board" ? "board" : "cards"; } catch { return "cards"; }
};
const writeViewMode = (mode: SpecialistsViewMode): void => {
  try { globalThis.localStorage?.setItem(VIEW_STORAGE_KEY, mode); } catch { /* private mode or non-browser test */ }
};

type Executor = "claude" | "codex" | "api" | "local";
type Example = AgentProfile & { archived: boolean; executor: Executor; model: string; provider: string; effort: string };
export interface AgentWorkspaceBackend {
  save(edit: AgentProfileEdit, preferences: AgentPreferenceEdit): Promise<AgentProfile>;
  state(profile: string, version: number, change: AgentStateChange): Promise<AgentProfileState>;
  access(profile: string, access: ChatAccess): Promise<void>;
  github?: (profile:string,version:number,enabled:boolean,repository:string)=>Promise<AgentGithubGrant>;
  snapshot?: typeof import("../../bridge").Bridge.setSpecialistSnapshot;
  open(profile: AgentProfile): Promise<void>;
  changed(profile: AgentProfile): void;
  reload(): void;
  routinesButton?: () => HTMLElement | null;
}
const initialState = (): AgentProfileState => ({
  version: 0, defaults: { executor: "claude", model: null, effort: null }, archived: false,
});
const sampleProviders: AgentProvider[] = [
  { id: "anthropic", label: "Anthropic", local: false }, { id: "openai", label: "OpenAI", local: false },
  { id: "google", label: "Google Gemini", local: false }, { id: "openrouter", label: "OpenRouter", local: false },
  { id: "groq", label: "Groq", local: false }, { id: "deepseek", label: "DeepSeek", local: false },
  { id: "mistral", label: "Mistral", local: false }, { id: "xai", label: "xAI", local: false },
  { id: "ollama", label: "Ollama", local: true }, { id: "lmstudio", label: "LM Studio", local: true },
];
const view = (profile: AgentProfile): Example => {
  const state = profile.state ?? initialState();
  const defaults = state.defaults;
  const local = defaults.executor === "api" && (profile.providers ?? sampleProviders).some(p => p.id === defaults.provider && p.local);
  return { ...structuredClone(profile), state: structuredClone(state), archived: state.archived,
    executor: local ? "local" : defaults.executor, model: defaults.model ?? "",
    provider: defaults.executor === "api" ? defaults.provider : "anthropic",
    effort: defaults.executor === "api" ? "" : defaults.effort ?? "" };
};
const preferences = (agent: Example): AgentDefaults => agent.executor === "api" || agent.executor === "local"
  ? { executor: "api", provider: agent.provider, model: agent.model.trim() || null }
  : { executor: agent.executor, model: agent.model.trim() || null, effort: agent.effort || null };
const executors: [Executor, string][] = [["claude", "Claude Code"], ["codex", "Codex"], ["api", "API"], ["local", "Local model"]];
const nameOf = (agent: Example) => agent.built_in ? t(agent.title) : agent.title;
const executorName = (agent: Example) => agent.executor === "api" || agent.executor === "local" ? (agent.providers??sampleProviders).find(p=>p.id===agent.provider)?.label ?? agent.provider : executors.find(([id]) => id === agent.executor)![1];
const accessName = (access: ChatAccess) => t(
  access === "ask" ? "Asks first"
    : access === "accept-edits" ? "Accept edits"
    : access === "policies" ? "Your policies"
    : "Full access",
);
const button = (text: string, action: () => void, primary = false) => {
  const node = el("button", { class: `btn${primary ? " primary" : ""}`, text, onclick: action });
  node.type = "button"; return node;
};
function select(label: string, options: [string, string][], value: string, change: (value: string) => void): HTMLLabelElement {
  const input = el("select"); input.setAttribute("aria-label", label);
  for (const [value, text] of options) { const option = el("option", { text }); option.value = value; input.append(option); }
  input.value = value; input.addEventListener("change", () => change(input.value));
  return el("label", { class: "agent-preview-select" }, el("span", { text: label }), input);
}
function face(agent: Example): HTMLCanvasElement {
  const canvas = el("canvas", { class: "agent-preview-face" }); canvas.width = 112; canvas.height = 112;
  const set = dress(speciesSet(agent.species), agent.look);
  const frame = frameAt(set.clips.idle, 0);
  const left = Math.min(...frame.layers.map(([, x]) => x));
  const top = Math.min(...frame.layers.map(([, , y]) => y));
  const right = Math.max(...frame.layers.map(([part, x]) => x + Math.max(...set.parts[part].map(row => row.length))));
  const bottom = Math.max(...frame.layers.map(([part, , y]) => y + set.parts[part].length));
  const scale = Math.max(1, Math.min(2, Math.floor(104 / Math.max(right - left, bottom - top))));
  drawFrame(canvas.getContext("2d")!, set, frame, Math.floor((112 / scale - right + left) / 2) - left - frame.dx, Math.floor((112 / scale - bottom + top) / 2) - top - frame.dy, scale);
  canvas.setAttribute("aria-hidden", "true"); return canvas;
}

export function createAgentWorkspace(presets: AgentProfile[], back: () => void, backend?: AgentWorkspaceBackend, start: "catalogue" | "editor" | "chat" = "catalogue") {
  const root = el("section", { class: "agent-preview" });
  let examples: Example[] = presets.filter(p=>backend||p.built_in).map(view);
  if (!backend && examples[0]) examples.unshift({ ...structuredClone(examples[0]), id: "preview-custom-1", built_in: false, title: t("My developer"), executor: "codex", skills: examples[0].skill_catalog.slice(0, 2) });
  let selected = examples[0]?.id;
  let serial = 1;
  let filter = "all";
  let executorFilter = "all";
  let query = "";
  let viewMode: SpecialistsViewMode = readViewMode();
  let sessions: SessionView[] = [];
  let refreshBoard: (() => void) | null = null;
  let refreshCards: (() => void) | null = null;
  let detailTab: SpecialistDetailTab = "overview";
  let selectedSkillId: string | null = null;
  let draft: Example | null = null;
  // What the draft was when it opened: anything else is unsaved work a leave must ask about.
  let draftStart = "";
  let saveCurrent: (() => Promise<boolean>) | null = null;
  const dirty = () => !!draft && JSON.stringify(draft) !== draftStart;
  let original: Example | null = null;
  let defaultsOnly = false;
  let pending = false;
  let saveError = "";
  const feedback = el("p", { class: "agent-preview-error" }); feedback.setAttribute("role", "alert");
  const errorText = (error: unknown) => error === "conflict" ? t("This profile changed. Cancel and reopen it before saving.")
    : error === "invalid" ? t("Use a name up to 160 bytes and non-empty instructions up to 32768 bytes.")
    : error === "brief" ? t("The profile and pinned skills must fit within 32768 bytes.")
    : error === "limit" ? t("You can save up to 100 custom profiles.")
    : error === "appearance" ? t("Choose an available species and accessory.")
    : error === "archived" ? t("This specialist is archived. Restore it before sending a new message.")
    : t("Could not save the profile. Your draft is preserved.");
  const busy = (value: boolean) => {
    pending = value;
    for (const control of root.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement>("button,input,select,textarea")) control.disabled = value;
  };
  const replace = (profile: AgentProfile) => {
    const agent = view(profile);
    const index = examples.findIndex(a => a.id === agent.id);
    if (index < 0) examples.unshift(agent); else examples[index] = agent;
    backend?.changed(profile); return agent;
  };
  let chatFor: string | null = null;
  let active = false;
  let skillQuery = "";
  const panels = new Map<string, ChatPanel>();
  const chatChoices = new Map<string, { agent: Example; project: string }>();
  const scene = new Scene({ ...FOCUS_SCENE, width: 192, height: 176, wire: null, zeca: { x: 48, wire: 148, scale: 4 }, emotes: false });
  scene.setActive(false);
  const motion = () => scene.setActive(active && !document.hidden && root.isConnected && !!root.querySelector(".agent-preview-hero"));
  document.addEventListener("visibilitychange", motion);
  const portrait = (agent: Example) => {
    scene.update([], null, { clip: "idle", agent: "other", set: dress(speciesSet(agent.species), agent.look) });
    scene.canvas.setAttribute("aria-hidden", "true");
    const node = button("", () => {
      if (!document.body.classList.contains("still") && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) scene.react("hello");
    });
    node.className = "agent-profile-character agent-preview-hero";
    node.setAttribute("aria-label", t("Greet {name}", { name: nameOf(agent) || t("Create specialist") }));
    node.append(scene.canvas);
    node.addEventListener("pointerenter", () => scene.lookAt("front"));
    node.addEventListener("pointerleave", () => scene.lookAt(null)); return node;
  };
  const field = (label: string, value: string, update: (value: string) => void, multiline = false) => {
    const input = multiline ? el("textarea") : el("input"); input.value = value;
    input.setAttribute("aria-label", label); input.addEventListener("input", () => update(input.value));
    return el("label", {}, el("span", { text: label }), input);
  };
  const begin = (agent: Example | null, onlyDefaults=false) => {
    if(pending||agent?.archived)return; original=agent; defaultsOnly=onlyDefaults; feedback.textContent=""; saveError="";
    const base = agent ?? examples.find(a => a.built_in);
    if (!base) return;
    draft = { ...structuredClone(base), id: !agent || (agent.built_in && !onlyDefaults) ? `preview-custom-${++serial}` : agent.id, built_in: false, archived: false,
      title: !agent ? "" : agent.built_in && !onlyDefaults ? t("{name} copy", { name: nameOf(agent) }) : agent.title,
      access: !agent || (agent.built_in && !onlyDefaults) ? "ask" : agent.access,
      instructions: !agent ? "" : agent.built_in ? t(agent.instructions) : agent.instructions, skills: !agent ? [] : structuredClone(agent.skills) };
    if (!agent) { draft.executor="claude"; draft.model=""; draft.effort=""; draft.provider="anthropic"; }
    skillQuery = ""; chatFor = null; draftStart = JSON.stringify(draft); draw();
    root.querySelector<HTMLInputElement>(".agent-preview-editor input")?.focus();
  };
  const defaults = (agent: Example, modelField: HTMLLabelElement) => {
    const provider = el("div");
    const capsHost = el("div", { class: "specialist-caps-slot" });
    const effort = select(t("Default effort"), [["",t("Use the executor default")],["low",t("Low")],["medium",t("Medium")],["high",t("High")],["xhigh",t("Extra high")],["max",t("Maximum")]], agent.effort, value=>{agent.effort=value;});
    const paintProvider = () => {
      provider.replaceChildren(); effort.hidden=agent.executor==="api"||agent.executor==="local";
      if (agent.executor === "api" || agent.executor === "local") provider.append(select(t("Provider"),
        (agent.providers??sampleProviders).filter(p=>p.local===(agent.executor==="local")).map(p=>[p.id,p.label]), agent.provider, value => { agent.provider = value; }));
      capsHost.replaceChildren(renderCapsMatrix(agent.executor));
    };
    paintProvider();
    return el("fieldset", { class: "agent-preview-defaults" }, el("legend", { class: "agent-studio-title" }, icon("gear", 14, 2), el("span", { text: t("Conversation defaults") })),
      select(t("Executor"), executors.map(([id, name]) => [id, id === "local" ? t("Local model") : name]), agent.executor, value => {
        agent.executor = value as Executor; agent.provider = value === "local" ? "ollama" : "anthropic"; agent.model = ""; paintProvider();
        const model = modelField.querySelector("input"); if (model) model.value = "";
      }), provider,
      modelField,
      effort,
      capsHost,
      el("p", { class: "note", text: backend?t("Defaults apply to new conversations. GitHub access is selected separately for each specialist."):t("Use these defaults for new conversations. You can choose another executor or model in Chat.") }));
  };
  // Keep each model field with its defaults form rather than a shared mutable selection.
  const defaultFields = (agent: Example) => {
    const modelField = field(t("Default model"), agent.model, value => { agent.model = value; });
    modelField.querySelector("input")!.placeholder = t("Use the executor default");
    return defaults(agent, modelField);
  };
  const skills = (agent: Example) => {
    const content = el("div", { class: "agent-preview-skill-list" });
    const count = el("span", { class: "agent-preview-count" });
    const budget = el("div", { class: "specialist-budget-meter" });
    const picked = el("div", { class: "agent-preview-selected-skills" });
    const paintBudget = () => {
      const used = new TextEncoder().encode([agent.instructions, ...agent.skills.map(s => s.content)].join("\n\n")).length;
      const pct = Math.min(100, Math.round((used / 32768) * 100));
      const fill = el("div", { class: `specialist-budget-fill${pct > 85 ? " is-warn" : ""}` });
      fill.style.width = `${pct}%`;
      budget.replaceChildren(
        el("div", { class: "specialist-budget-head" },
          el("span", { text: t("Brief size (instructions + skills)") }),
          el("span", { text: `${(used / 1024).toFixed(1)} / 32.0 KB (${pct}%)` })),
        el("div", { class: "specialist-budget-track" }, fill),
      );
    };
    const paint = () => {
      count.textContent = t("{n} selected", { n: agent.skills.length });
      paintBudget();
      picked.replaceChildren(...agent.skills.map(skill => {
        const remove = button(t("Remove {name}", { name: t(skill.title) }), () => { agent.skills = agent.skills.filter(s => s.id !== skill.id); paint(); });
        remove.setAttribute("aria-label", t("Remove {name}", { name: t(skill.title) }));
        remove.replaceChildren(el("span", { text: t(skill.title) }), icon("close", 12, 2)); return remove;
      }));
      const found = agent.skill_catalog.filter(skill => `${t(skill.title)} ${t(skill.content)}`.toLocaleLowerCase().includes(skillQuery.toLocaleLowerCase()));
      content.replaceChildren(...found.map(skill => {
        const checked = agent.skills.some(s => s.id === skill.id);
        const check = el("input"); check.type = "checkbox"; check.checked = checked;
        check.setAttribute("aria-label", t(skill.title));
        check.addEventListener("change", () => { agent.skills = check.checked ? [...agent.skills.filter(s => s.id !== skill.id), structuredClone(skill)] : agent.skills.filter(s => s.id !== skill.id); paint(); });
        const fullText = t(skill.content);
        const bytes = new TextEncoder().encode(fullText).length;
        const sizeText = bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
        const snippet = fullText.replace(/\s+/g, " ").trim();
        return el("article", { class: checked ? "is-selected" : "" },
          el("div", { class: "specialist-skill-card-head" },
            el("label", {}, check, el("strong", { text: t(skill.title) })),
            el("span", { class: "specialist-hub-chip", text: sizeText })),
          el("p", { class: "specialist-skill-snippet", text: snippet }),
          el("details", {}, el("summary", { text: t("Read full skill") }), el("p", { text: fullText })));
      }));
      if (!found.length) content.append(el("p", { class: "note", text: t("No matching skills.") }));
    };
    const search = el("input"); search.type = "search"; search.value = skillQuery; search.placeholder = t("Search skills"); search.setAttribute("aria-label", t("Search skills"));
    search.addEventListener("input", () => { skillQuery = search.value; paint(); }); paint();
    return el("section", { class: "agent-preview-skills" }, el("div", { class: "agent-preview-section-heading" }, el("h3", { class: "agent-studio-title" }, icon("zap", 14, 2), el("span", { text: t("Pinned skills") })), count),
      el("p", { class: "note", text: t("Skills guide the specialist. They do not enable tools or increase access.") }), budget, picked, search, content);
  };
  const editor = (agent: Example) => {
    const error = el("p", { class: "agent-preview-error", text: saveError }); error.setAttribute("role", "alert");
    const form = el("form", { class: "agent-preview-editor" });
    const name = field(t("Specialist name"), agent.title, value => { agent.title = value; }); name.querySelector("input")!.required = true;
    const instructions = field(t("Instructions"), agent.instructions, value => { agent.instructions = value; }, true);
    const instrArea = instructions.querySelector("textarea")!; instrArea.required = true;
    const styleState: Record<string, string> = {};
    const styleRows: Array<[string, string, Array<[string, string]>]> = [
      ["tone", t("Tone"), [["direct", t("Direct")], ["didactic", t("Didactic")], ["rigorous", t("Rigorous")]]],
      ["length", t("Length"), [["concise", t("Concise")], ["balanced", t("Balanced")], ["detailed", t("Detailed")]]],
      ["lang", t("Language"), [["pt-BR", "PT-BR"], ["en", "English"], ["auto", t("Match user")]]],
    ];
    const applyStyleLine = () => {
      const base = agent.instructions.replace(/\n*Style:[^\n]*$/m, "").trimEnd();
      const parts = styleRows.map(([k, lbl, opts]) => styleState[k] ? `${lbl}: ${opts.find(([id]) => id === styleState[k])?.[1] ?? styleState[k]}` : "").filter(Boolean);
      agent.instructions = parts.length ? `${base}${base ? "\n\n" : ""}Style: ${parts.join(" · ")}` : base;
      instrArea.value = agent.instructions;
    };
    const styleChips = el("div", { class: "specialist-style-chips" });
    for (const [key, label, opts] of styleRows) {
      const chipRow = el("div", { class: "specialist-style-row" }, el("span", { class: "specialist-style-label", text: label }));
      for (const [optId, optLabel] of opts) {
        const chip = button(optLabel, () => {
          styleState[key] = styleState[key] === optId ? "" : optId;
          for (const b of chipRow.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.opt === styleState[key]));
          applyStyleLine();
        });
        chip.className = "specialist-style-chip"; chip.dataset.opt = optId; chip.setAttribute("aria-pressed", "false");
        chipRow.append(chip);
      }
      styleChips.append(chipRow);
    }
    const appearance = el("section", { class: "agent-preview-appearance" }, portrait(agent),
      select(t("Species"), SPECIES.map(s => [s.id, t(s.name)]), agent.species, value => { agent.species = value; scene.update([], null, { clip: "idle", agent: "other", set: dress(speciesSet(value), agent.look) }); }),
      select(t("Accessory"), LOOK_GROUPS.flatMap(g => g.looks).filter(l => l.value !== "auto").map(l => [l.value, t(l.label)]), agent.look, value => { agent.look = value; scene.update([], null, { clip: "idle", agent: "other", set: dress(speciesSet(agent.species), value) }); }));
    const access = select(t("Access for this profile"), (["ask", "policies", "full"] as ChatAccess[]).map(level => [level, accessName(level)]), agent.access, value => { agent.access = value as ChatAccess; });
    if(backend)access.querySelector("select")!.disabled=true;
    const save = el("button", { class: "btn primary agent-save-btn" }, icon("check", 14, 2.2), el("span", { text: backend?t("Save profile"):t("Save preview") })); save.type = "submit";
    const commit = (): Promise<boolean> => {
      if(pending)return Promise.resolve(false);
      if (!agent.title.trim() || !agent.instructions.trim() || new TextEncoder().encode(agent.title).length > 160 || new TextEncoder().encode([agent.instructions, ...agent.skills.map(s => s.content)].join("\n\n")).length > 32768) {
        error.textContent = t("Use a name up to 160 bytes and non-empty instructions up to 32768 bytes."); return Promise.resolve(false);
      }
      agent.title=agent.title.trim();
      if(!backend){const i=examples.findIndex(a=>a.id===agent.id);if(i<0)examples.unshift(agent);else examples[i]=agent;selected=agent.id;draft=null;filter="all";query="";draw();return Promise.resolve(true);}
      const values={title:agent.title,instructions:agent.instructions,species:agent.species,look:agent.look,skill_ids:agent.skills.map(s=>s.id)};
      const edit:AgentProfileEdit=!original?{action:"create",...values}:original.built_in?{action:"copy",preset:original.id,...values}:{action:"update",id:Number(original.id.slice(7)),revision:original.revision,...values};
      const expected=(!original||original.built_in)&&!defaultsOnly?0:original?.state?.version??0;
      busy(true);saveError="";error.textContent="";
      const saved=defaultsOnly&&original
        ?backend.state(original.id,expected,{action:"defaults",defaults:preferences(agent)}).then(state=>({...original!,state}))
        :backend.save(edit,{version:expected,defaults:preferences(agent)});
      return saved.then(profile => {
        replace(profile); selected = profile.id; draft = null; pending = false; filter = "all"; query = ""; draw();
        root.querySelector<HTMLButtonElement>("[data-preview-edit]")?.focus(); return true;
      }, failure => { pending = false; saveError = errorText(failure); draw(); return false; });
    };
    saveCurrent = commit;
    form.addEventListener("submit", event => { event.preventDefault(); void commit(); });
    const previewPromptBtn = el("button", { class: "btn secondary agent-cancel-btn", onclick: () => openPromptPreviewModal(agent, { name: agent.title.trim() || t("Untitled specialist"), executorLabel: executorName(agent), accessLabel: accessName(agent.access) }) }, icon("file", 13, 2), el("span", { text: t("Preview prompt") }));
    previewPromptBtn.type = "button";
    const testBtn = el("button", { class: "btn secondary agent-cancel-btn", onclick: () => openTestSpecialistModal(agent, { name: agent.title.trim(), executorLabel: executorName(agent), access: agent.access }) }, icon("flask", 13, 2), el("span", { text: t("Test") }));
    testBtn.type = "button";
    form.append(el("div", { class: "agent-preview-editor-grid" },
      el("div", { class: "agent-preview-fields" }, el("h2", { class: "agent-studio-title" }, icon("pencil", 15, 2), el("span", { text: defaultsOnly?t("Conversation defaults"):t("Make this specialist yours") })), ...(defaultsOnly?[portrait(agent),el("h3",{text:agent.built_in?t(agent.title):agent.title})]:[name,instructions,styleChips,skills(agent)])),
      el("aside", { class: "agent-preview-aside" }, ...(defaultsOnly?[]:[appearance]), defaultFields(agent), ...(backend?[el("p",{class:"note agent-perm-note"},icon("lock",14,1.9),el("span",{text:t("Access: {level}. Change it in this specialist's Access & engine tab, or in its Chat.",{level:accessName(agent.access)})}))]:[access]))),
      el("footer", { class: "agent-preview-save" }, error, save, (() => { const c = button(t("Cancel"), () => { if(!pending) leave(() => {}); }); c.className = "btn secondary agent-cancel-btn"; return c; })(), el("div", { class: "specialist-save-tools" }, previewPromptBtn, testBtn)));
    return form;
  };
  const chat = (agent: Example) => {
    let panel = panels.get(agent.id);
    if (!panel) {
      panel = new ChatPanel({ keyboard() {}, models: async () => [], pick: async () => ({}), setPick: async () => {},
        conversations: async () => [], rename: async () => {}, remove: async () => false,
        open: async () => { throw new Error("Preview conversations are kept in this panel."); },
        reset: async () => "claude", stop: async () => {}, decide() {},
        send: async () => { panel!.receive({ kind: "text", text: t("Preview only. Your message was not sent to a model.") }); panel!.receive({ kind: "done" }); },
      }, () => {
        if (!panel) return;
        const started = panel.element.classList.contains("has-messages");
        for (const control of panel.element.querySelectorAll<HTMLInputElement | HTMLSelectElement>(".agent-preview-chat-controls input, .agent-preview-chat-controls select")) {
          if (control.getAttribute("aria-label") !== t("Access for this profile")) control.disabled = started;
        }
      }, { window: "nest", specialist: { name: nameOf(agent), revision: agent.revision, species: agent.species, look: agent.look } });
      panels.set(agent.id, panel);
    }
    const retained = chatChoices.get(agent.id) ?? { agent: { ...agent }, project: "" };
    chatChoices.set(agent.id, retained);
    const choices = retained.agent;
    const provider = el("div", { class: "agent-preview-chat-provider" });
    const paintProvider = () => {
      provider.replaceChildren();
      if (choices.executor !== "api" && choices.executor !== "local") { provider.hidden = true; return; }
      provider.hidden = false;
      const available = (agent.providers ?? sampleProviders).filter(p => p.local === (choices.executor === "local"));
      if (!available.some(p => p.id === choices.provider)) choices.provider = available[0].id;
      provider.append(select(t("Provider"), available.map(p => [p.id, p.label]), choices.provider, value => { choices.provider = value; }));
      provider.querySelector("span")?.classList.add("agent-preview-sr-only");
    };
    paintProvider();
    const heading = el("div", { class: "agent-preview-chat-controls" }, button(nameOf(agent), () => { chatFor = null; draw(); }),
      select(t("Executor"), executors.map(([id, name]) => [id, id === "local" ? t("Local model") : name]), choices.executor, value => { choices.executor = value as Executor; paintProvider(); }), provider,
      field(t("Model"), choices.model, value => { choices.model = value; }),
      select(t("Project"), [["", t("No project")], ["example", t("Example project")]], retained.project, value => { retained.project = value; }),
      select(t("Access for this profile"), (["ask", "policies", "full"] as ChatAccess[]).map(level => [level, accessName(level)]), choices.access, value => { choices.access = value as ChatAccess; agent.access = choices.access; }),
      button(t("New conversation"), () => { panels.get(agent.id)?.toggle(false); panels.delete(agent.id); chatChoices.delete(agent.id); draw(); }));
    for (const label of heading.querySelectorAll("label")) label.querySelector("span")?.classList.add("agent-preview-sr-only");
    const modelInput = heading.querySelector<HTMLInputElement>('input[aria-label="'+t("Model")+'"]');
    if (modelInput) modelInput.placeholder = t("Default model");
    panel.element.querySelector(".chat-head")!.replaceChildren(heading);
    const caption = panel.element.querySelector<HTMLElement>(".chat-caption");
    if (caption) caption.textContent = t("Choose an executor and an optional project for this conversation.");
    panel.element.querySelector(".log-box")?.prepend(panel.perchSlot);
    panel.perchSlot.replaceChildren(portrait(agent));
    panel.setEnabled(!agent.archived); panel.toggle(true);
    const started = panel.element.classList.contains("has-messages");
    for (const control of heading.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")) if (control.getAttribute("aria-label") !== t("Access for this profile")) control.disabled = started;
    const attach = button(t("Attach an example file"), () => panel!.attach(["preview-notes.txt"])); attach.className = "attach"; attach.setAttribute("aria-label", t("Attach an example file")); attach.replaceChildren(icon("clip", 16, 2));
    const row = panel.element.querySelector(".composer-row")!; if (!row.querySelector(".attach")) row.prepend(attach);
    return el("div", { class: "nest-chat agent-preview-chat" }, panel.element);
  };
  const openSpecialistChat = (agent: Example) => {
    if (agent.archived) return;
    selected = agent.id;
    if (backend) {
      if (pending) return;
      busy(true); feedback.textContent = "";
      void backend.open(agent).then(() => busy(false), error => { busy(false); feedback.textContent = String(error); });
      return;
    }
    chatFor = agent.id; draw();
  };
  const catalogue = () => {
    const results = el("div", { class: "agent-preview-results" });
    const detail = el("aside", { class: "agent-preview-detail" });
    const cardsHost = el("div", { class: "agent-preview-catalogue" }, results, detail);
    const boardHost = el("div", { class: "specialist-board-wrap" });
    const body = el("div");
    const changeState = (agent:Example,change:AgentStateChange) => {
      if(pending)return;
      if(!backend){agent.archived=change.action==="archive"?change.archived:agent.archived;filter=agent.archived?"archived":"mine";paintResults();return;}
      busy(true); feedback.textContent="";
      void backend.state(agent.id,agent.state?.version??0,change).then(state=>{replace({...agent,state});pending=false;selected=agent.id;filter=state.archived?"archived":"mine";draw();},failure=>{busy(false);feedback.textContent=errorText(failure);});
    };
    const paintDetail = () => {
      const agent = examples.find(a => a.id === selected);
      detail.replaceChildren(); if (!agent) return;
      if (!agent.skills.some(s => s.id === selectedSkillId)) selectedSkillId = agent.skills[0]?.id ?? null;
      detail.replaceChildren(...renderSpecialistDetail({
        agent,
        sessions,
        backend,
        pending: () => pending,
        setBusy: busy,
        feedback,
        activeTab: detailTab,
        setActiveTab: tab => { detailTab = tab; },
        selectedSkillId,
        setSelectedSkillId: id => { selectedSkillId = id; },
        portrait,
        nameOf,
        executorName,
        accessName,
        onOpenChat: openSpecialistChat,
        onEdit: (target, onlyDefaults = false) => begin(target, onlyDefaults),
        onChangeState: changeState,
        onRepaint: paintDetail,
      }));
      motion();
    };
    const matchesSearch = (a: Example) =>
      (executorFilter === "all" || a.executor === executorFilter) &&
      `${nameOf(a)} ${t(a.about)} ${executorName(a)}`.toLocaleLowerCase().includes(query.toLocaleLowerCase());
    const filteredExamples = () =>
      examples.filter(a => (filter === "archived" ? a.archived : !a.archived && (filter === "all" || (filter === "templates" ? a.built_in : !a.built_in))) && matchesSearch(a));
    const paintResults = () => {
      results.replaceChildren();
      // Who needs you first, then who works, then the rest: the order a glance needs.
      const rank = { waiting: 0, working: 1, done: 2, asleep: 3 } as const;
      const matches = filteredExamples().map(a => ({ a, live: specialistLiveState(a, sessions) }))
        .sort((x, y) => rank[x.live.column] - rank[y.live.column]).map(({ a }) => a);
      if (!matches.some(a => a.id === selected)) selected = matches[0]?.id;
      const grid = el("div", { class: "agent-preview-grid" });
      for (const agent of matches) {
        const choice = button("", () => { selected = agent.id; paintResults(); root.querySelector<HTMLButtonElement>(`[data-example="${agent.id}"]`)?.focus({ preventScroll: true }); });
        choice.addEventListener("dblclick", () => { if (!agent.archived) openSpecialistChat(agent); });
        choice.className = "agent-preview-card"; choice.dataset.example = agent.id; choice.setAttribute("aria-pressed", String(selected === agent.id));
        const live = specialistLiveState(agent, sessions);
        const state = el("span", { class: `specialist-card-state ${live.tone}` }, icon(live.iconName, 12, 2), el("span", { text: live.label }));
        const meta = el("div", { class: "specialist-card-meta" },
          el("strong", { text: nameOf(agent) }),
          el("span", { text: executorName(agent) }),
          el("small", { text: agent.archived ? t("Archived") : agent.built_in ? t("Template") : t("Skills: {n}", { n: agent.skills.length }) }),
          state,
        );
        choice.append(face(agent), meta);
        grid.append(choice);
      }
      if (matches.length) results.append(grid);
      else results.append(el("p", { class: "note", text: t("No matching specialists. Try another search or create one.") }));
      paintDetail();
    };
    const paintBoard = () => {
      const boardProfiles = filteredExamples();
      boardHost.replaceChildren(
        renderSpecialistBoard({
          profiles: boardProfiles,
          sessions,
          onOpenChat: profile => openSpecialistChat(examples.find(a => a.id === profile.id) ?? (profile as Example)),
          executorLabel: profile => executorName(examples.find(a => a.id === profile.id) ?? (profile as Example)),
        }),
        feedback,
      );
    };
    const tabs = el("div", { class: "agent-preview-filters" });
    const paintView = () => {
      tabs.hidden = false;
      if (viewMode === "board") {
        body.replaceChildren(boardHost);
        paintBoard();
      } else {
        body.replaceChildren(cardsHost);
        paintResults();
      }
    };
    const repaintActiveView = () => { if (viewMode === "board") paintBoard(); else paintResults(); };
    refreshBoard = () => { if (viewMode === "board") paintBoard(); };
    refreshCards = () => { if (viewMode === "cards") paintResults(); };
    const search = el("input"); search.type = "search"; search.value = query; search.placeholder = t("Search specialists"); search.setAttribute("aria-label", t("Search specialists"));
    search.addEventListener("input", () => { query = search.value; repaintActiveView(); });
    const execSelect = el("select", { class: "specialist-exec-filter" });
    execSelect.setAttribute("aria-label", t("Filter by executor"));
    for (const [id, label] of [["all", t("All executors")], ["claude", "Claude Code"], ["codex", "Codex"], ["api", "API"], ["local", t("Local model")]] as const) {
      const opt = el("option", { text: label }); opt.value = id; execSelect.append(opt);
    }
    execSelect.value = executorFilter;
    execSelect.addEventListener("change", () => { executorFilter = execSelect.value; repaintActiveView(); });
    for (const [id, label] of [["all", tk("All specialists")], ["mine", tk("Your specialists")], ["templates", tk("Templates")], ["archived", tk("Archived")]] as const) {
      const choice = button(t(label), () => { filter = id; for (const child of tabs.querySelectorAll("button")) child.setAttribute("aria-pressed", String(child === choice)); repaintActiveView(); });
      choice.setAttribute("aria-pressed", String(filter === id)); tabs.append(choice);
    }
    const viewToggle = el("div", { class: "agent-preview-view-toggle" });
    viewToggle.setAttribute("role", "group");
    viewToggle.setAttribute("aria-label", t("Specialists view"));
    for (const [id, label] of [["cards", tk("Cards")], ["board", tk("Board")]] as const) {
      const choice = button(t(label), () => {
        if (viewMode === id) return;
        viewMode = id;
        writeViewMode(id);
        for (const child of viewToggle.querySelectorAll("button")) child.setAttribute("aria-pressed", String(child === choice));
        paintView();
      });
      choice.dataset.view = id;
      choice.setAttribute("aria-pressed", String(viewMode === id));
      viewToggle.append(choice);
    }
    paintView();
    return el("div", {}, el("div", { class: "agent-preview-toolbar" }, search, execSelect, tabs, viewToggle), body);
  };
  function draw() {
    scene.setActive(false);
    refreshBoard = null;
    refreshCards = null;
    const agent = examples.find(a => a.id === chatFor);
    const backText = chatFor || draft ? t("Back to specialists") : t("Close preview");
    const backBtn = backend && !draft && !chatFor ? null : button(backText, () => {
      if (chatFor) { panels.get(chatFor)?.toggle(false); chatFor = null; draw(); }
      else if (draft) leave(() => {});
      else { visible(false); back(); }
    });
    if (backBtn) { backBtn.className = "btn secondary agent-back-btn"; backBtn.replaceChildren(icon("arrowLeft", 13, 2), el("span", { text: backText })); }
    const createBtn = draft || chatFor ? null : (() => { const b = button(t("Create specialist"), () => begin(null), true); b.replaceChildren(icon("plus", 13, 2.2), el("span", { text: t("Create specialist") })); return b; })();
    root.replaceChildren(...(backend?[]:[el("div", { class: "agent-preview-banner" }, el("span", { text: t("Design preview. Examples stay here; your specialists and settings are unchanged.") }))]),
      el("header", { class: "agent-preview-heading" }, el("div", {}, el("h1", { class: "agent-studio-heading" }, icon("bird", 20, 1.9), el("span", { text: draft ? t("Configure specialist") : chatFor ? t("Chat") : t("Specialists") })), el("p", { class: "note", text: t("Give each specialist a role, a look and its own way of working.") })),
        draft || chatFor ? null : backend?.routinesButton?.() ?? null,
        createBtn,
        backBtn),
      draft ? editor(draft) : agent ? chat(agent) : catalogue());
    if(pending)busy(true);
    motion();
  }
  /** Drops the draft (asking first when it has changes), then goes on. */
  function leave(proceed: () => void) {
    const discard = () => { draft = null; saveError = ""; saveCurrent = null; draw(); backend?.reload(); };
    if (pending) return;
    if (!draft) { proceed(); return; }
    if (!dirty()) { discard(); proceed(); return; }
    askLeave(() => saveCurrent?.() ?? Promise.resolve(false), discard, proceed);
  }
  function visible(on: boolean) { active = on; for (const panel of panels.values()) panel.toggle(on && panel === panels.get(chatFor ?? "")); motion(); }
  if (start === "editor") begin(examples[0] ?? null);
  else { if (start === "chat") chatFor = selected ?? null; draw(); }
  return { element: root, visible, relabel: draw,
    /** Only unsaved changes stop a leave; a draft left as it opened just closes. */
    beforeLeave(proceed: () => void) { if (dirty() && !pending) leave(proceed); else proceed(); },
    update(rows: AgentProfile[]) {
      for (const row of rows) {
        const current = examples.find(a => a.id === row.id);
        if (current && row.state && row.state.version > (current.state?.version ?? 0))
          examples[examples.indexOf(current)] = view({ ...current, state: row.state });
      }
      if (pending || draft) return;
      examples = rows.map(row => {
        const current = examples.find(a => a.id === row.id);
        return view(current && (current.state?.version ?? 0) > (row.state?.version ?? 0) ? { ...row, state: current.state } : row);
      });
      draw();
    },
    select(id: string) {
      selected = id;
      if (!draft) { filter = examples.find(a => a.id === id)?.archived ? "archived" : "all"; query = ""; draw(); }
    },
    updateState(id: string, state: AgentProfileState) {
      const current = examples.find(a => a.id === id);
      if (!current || state.version <= (current.state?.version ?? 0)) return;
      examples[examples.indexOf(current)] = view({ ...current, state });
      if (!pending && !draft) draw();
    },
    updateAccess(id: string, access: ChatAccess) {
      const current = examples.find(a => a.id === id);
      if (current) { current.access = access; if (!draft && !pending) draw(); }
    },
    updateSessions(next: SessionView[]) {
      sessions = next;
      if (!pending && !draft && !chatFor) {
        refreshBoard?.();
        refreshCards?.();
      }
    },
  };
}
