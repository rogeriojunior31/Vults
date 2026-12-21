// The Specialists tab: the roster, a profile's detail and its editor, over the native profile store.
import type { AgentGithubGrant, AgentDefaults, AgentPreferenceEdit, AgentProfile, AgentProfileEdit, AgentProfileState, AgentSkill, LibrarySkill, SkillLibrary, AgentStateChange, ChatAccess } from "../../bridge";
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t } from "../../i18n";
import { SPECIES } from "../../character/flock";
import { LOOK_GROUPS } from "../../character/looks";
import { specialistSpriteSet } from "../../character/specialist";
import { CASTS, castOfLook, figureReady, memberByLook, membersOf, switchCast, VULTS } from "../../character/casts";
import { greetOnHover, liveFigures } from "../settings/figures";
import { Scene, FOCUS_SCENE } from "../../island/scene";
import { icon } from "../../island/icons";
import { brandTile, packMark } from "../../brands";
import { importSkillFile, openSkillEditor, type SkillLibraryBackend } from "./skill-library";
import { openSkillPacks } from "./skill-packs";
import { openSkillReader } from "./skill-reader";
import { specialistLiveState } from "./specialist-board";
import { editorAside } from "./editor-aside";
import { renderSpecialistDetail, type SpecialistDetailTab } from "./specialist-detail";
import { budgetText, capsOf, openModalShell, openPromptPreviewModal, openTestSpecialistModal, renderCapsMatrix } from "./specialist-modals";
import { askLeave } from "./specialist-leave";
import { renderTrust } from "./specialist-trust";
import { faceCanvas } from "./face";
import { labOn } from "../../labs";

type Executor = "claude" | "codex" | "antigravity" | "grok" | "api" | "local";
type Example = AgentProfile & { archived: boolean; executor: Executor; model: string; provider: string; effort: string };
export interface AgentWorkspaceBackend {
  save(edit: AgentProfileEdit, preferences: AgentPreferenceEdit): Promise<AgentProfile>;
  state(profile: string, version: number, change: AgentStateChange): Promise<AgentProfileState>;
  /** Deletes one the user made, with its conversations and scheduled tasks. */
  remove?: (profile: string, version: number) => Promise<void>;
  access(profile: string, access: ChatAccess): Promise<void>;
  github?: (profile:string,version:number,enabled:boolean,repository:string)=>Promise<AgentGithubGrant>;
  snapshot?: typeof import("../../bridge").Bridge.setSpecialistSnapshot;
  check?: typeof import("../../bridge").Bridge.setSpecialistCheck;
  /** The user's own skills and the packs; none where the library can't be reached. */
  library?: SkillLibraryBackend;
  /** Opens its chat; `draft` goes in the box, never sent. */
  open(profile: AgentProfile, draft?: string): Promise<void>;
  changed(profile: AgentProfile): void;
  reload(): void;
  routinesButton?: () => HTMLElement | null;
  showSession?: (session: SessionView) => void;
}
const initialState = (): AgentProfileState => ({
  version: 0, defaults: { executor: "claude", model: null, effort: null }, archived: false,
});
export const view = (profile: AgentProfile): Example => {
  const state = profile.state ?? initialState();
  const defaults = state.defaults;
  const local = defaults.executor === "api" && (profile.providers ?? []).some(p => p.id === defaults.provider && p.local);
  return { ...structuredClone(profile), state: structuredClone(state), archived: state.archived,
    executor: local ? "local" : defaults.executor, model: defaults.model ?? "",
    provider: defaults.executor === "api" ? defaults.provider : "anthropic",
    effort: defaults.executor === "api" ? "" : defaults.effort ?? "" };
};
const preferences = (agent: Example): AgentDefaults => agent.executor === "api" || agent.executor === "local"
  ? { executor: "api", provider: agent.provider, model: agent.model.trim() || null }
  : { executor: agent.executor, model: agent.model.trim() || null, effort: agent.effort || null };
const executors: [Executor, string][] = [["claude", "Claude Code"], ["codex", "Codex"], ["antigravity", "Antigravity"], ["grok", "Grok Build"], ["api", "API"], ["local", "Local model"]];
const nameOf = (agent: Example) => agent.built_in ? t(agent.title) : agent.title;
const executorName = (agent: Example) => agent.executor === "api" || agent.executor === "local" ? (agent.providers??[]).find(p=>p.id===agent.provider)?.label ?? agent.provider : executors.find(([id]) => id === agent.executor)![1];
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
/** One choice of several, each a card with its brand's mark: the engine, the provider. */
let choiceSerial = 0;
function choices(label: string, options: Array<[string, string, HTMLElement]>, value: string, change: (value: string) => void): HTMLFieldSetElement {
  const name = `engine-choice-${++choiceSerial}`;
  const set = el("fieldset", { class: "engine-choices" }, el("legend", { text: label })) as HTMLFieldSetElement;
  set.setAttribute("aria-label", label);
  for (const [id, text, mark] of options) {
    const input = el("input") as HTMLInputElement; input.type = "radio"; input.name = name; input.value = id; input.checked = id === value;
    input.addEventListener("change", () => { if (input.checked) change(id); });
    set.append(el("label", { class: "engine-choice" }, input, mark, el("span", { text })));
  }
  return set;
}
/** The mark of an engine: its maker's, or for API and a local model what they are. */
const engineMark = (id: string, name: string, size = 24) => {
  if (id !== "api" && id !== "local") return brandTile(id, name, size);
  const tile = el("span", { class: "brand-tile" }, icon(id === "api" ? "plug" : "terminal", Math.round(size * 0.6), 2));
  tile.style.width = tile.style.height = `${size}px`; tile.setAttribute("aria-hidden", "true");
  return tile;
};
/** Zeca, pinned first in the roster: his own card is his detail, and Settings stays his editor. */
export interface ZecaLead { element: HTMLElement; on(): boolean; face(): HTMLCanvasElement; watch(change: () => void): void }
const ZECA = "zeca";
const face = (agent: Example) => faceCanvas(specialistSpriteSet(agent.species, agent.look).set, 44);

export function createAgentWorkspace(presets: AgentProfile[], backend: AgentWorkspaceBackend) {
  const root = el("section", { class: "agent-preview" });
  let examples: Example[] = presets.map(view);
  let selected = examples[0]?.id;
  let serial = 1;
  // The archived stay folded under their own heading until asked for.
  let showArchived = false;
  let zeca: ZecaLead | null = null;
  let query = "";
  let sessions: SessionView[] = [];
  let liveSeen = "";
  // Grok Build is offered as an executor only while its Lab is on (a saved choice still shows).
  let labs: Record<string, boolean> = {};
  let refreshCards: (() => void) | null = null;
  let detailTab: SpecialistDetailTab = "overview";
  // Narrow, the detail is its own view over the list; kept across repaints until Back.
  let narrowDetail = false;
  let selectedSkillId: string | null = null;
  let draft: Example | null = null;
  // What the draft was when it opened: anything else is unsaved work a leave must ask about.
  let draftStart = "";
  let saveCurrent: (() => Promise<boolean>) | null = null;
  // What the user edits: the library beside it (its catalog, its packs) changes on its own.
  const edited = (d: object) => JSON.stringify({ ...d, skill_catalog: undefined, skill_packs: undefined });
  const dirty = () => !!draft && edited(draft) !== draftStart;
  let original: Example | null = null;
  let defaultsOnly = false;
  let pending = false;
  let saveError = "";
  const feedback = el("p", { class: "agent-preview-error" }); feedback.setAttribute("role", "alert");
  const errorText = (error: unknown) => error === "conflict" ? t("This profile changed. Cancel and reopen it before saving.")
    : error === "invalid" ? t("Give your specialist a short name and write what it does.")
    : error === "brief" ? t("The instructions and pinned skills do not fit. Shorten the instructions or unpin a skill.")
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
    backend.changed(profile); return agent;
  };
  let active = false;
  let skillQuery = "";
  // The open editor's room line, repainted as the instructions are typed, not only on a skill.
  let paintRoom = () => {};
  // Drawn at its shown size, 3 pixels a cell: a canvas shrunk by CSS is resampled, and smears.
  const scene = new Scene({ ...FOCUS_SCENE, width: 144, height: 132, wire: null, zeca: { x: 36, wire: 111, scale: 3 }, emotes: false, headroom: 28 });
  scene.setActive(false);
  const motion = () => scene.setActive(active && !document.hidden && scene.canvas.isConnected);
  document.addEventListener("visibilitychange", motion);
  const syncPortrait = (node: HTMLElement, species: string, look: string) => {
    const { set } = specialistSpriteSet(species, look);
    // A character is drawn from its own sheet, whole: the scene would blow up
    // the island's small cells and smear its detail. 3 pixels a cell, as the scene draws a bird.
    if (memberByLook(look) && set !== specialistSpriteSet(species, null).set) {
      const [figure] = liveFigures([set], 3, 4);
      figure!.classList.add("is-figure");
      node.replaceChildren(figure!);
      greetOnHover(node, figure!);
      scene.setActive(false);
      return;
    }
    scene.update([], null, { clip: "idle", agent: "other", alone: true, set });
    scene.canvas.setAttribute("aria-hidden", "true");
    node.replaceChildren(scene.canvas);
    motion();
    // A drawn character's sheet loads on first use: the bird stood in, it takes its place.
    void figureReady(species, look, false).then(() => {
      if (specialistSpriteSet(species, look).set !== set && node.isConnected) syncPortrait(node, species, look);
    });
  };
  const portrait = (agent: Example) => {
    const node = button("", () => {
      if (!document.body.classList.contains("still") && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        scene.react("hello");
      }
    });
    node.className = "agent-profile-character agent-preview-hero";
    node.setAttribute("aria-label", t("Greet {name}", { name: nameOf(agent) || t("Create specialist") }));
    syncPortrait(node, agent.species, agent.look);
    node.addEventListener("pointerenter", () => scene.lookAt("front"));
    node.addEventListener("pointerleave", () => scene.lookAt(null));
    return node;
  };
  const field = (label: string, value: string, update: (value: string) => void, multiline = false) => {
    const input = multiline ? el("textarea") : el("input"); input.value = value;
    input.setAttribute("aria-label", label); input.addEventListener("input", () => update(input.value));
    return el("label", {}, el("span", { text: label }), input);
  };
  // The control that opened the editor: closing it gives the focus back there, not to the page.
  let opener: { id: string | null; defaults: boolean } | null = null;
  // Set while the editor is open in the Chat's dialog: closing the draft closes the dialog, with what was saved.
  let closedHook: ((saved: string | null) => void) | null = null;
  let savedId: string | null = null;
  let closedAt = 0;
  const begin = (agent: Example | null, onlyDefaults=false) => {
    if(pending||agent?.archived)return; opener = { id: agent?.id ?? null, defaults: onlyDefaults }; original=agent; defaultsOnly=onlyDefaults; feedback.textContent=""; saveError="";
    const base = agent ?? examples.find(a => a.built_in);
    if (!base) return;
    draft = { ...structuredClone(base), id: !agent || (agent.built_in && !onlyDefaults) ? `draft-${++serial}` : agent.id, built_in: false, archived: false,
      title: !agent ? "" : agent.built_in && !onlyDefaults ? t("{name} copy", { name: nameOf(agent) }) : agent.title,
      access: !agent || (agent.built_in && !onlyDefaults) ? "ask" : agent.access,
      instructions: !agent ? "" : agent.built_in ? t(agent.instructions) : agent.instructions, skills: !agent ? [] : structuredClone(agent.skills) };
    if (!agent) { draft.executor="claude"; draft.model=""; draft.effort=""; draft.provider="anthropic"; }
    skillQuery = ""; draftStart = edited(draft); draw();
    // The first field is the one this page edits: the name, or on the defaults page the executor.
    root.querySelector<HTMLElement>(onlyDefaults ? ".specialist-engine-fields input:checked" : ".agent-preview-editor input")?.focus();
  };
  const defaults = (agent: Example, modelField: HTMLLabelElement) => {
    // Only the built-in Developer and Reviewer can hold a repository connector.
    const connects = defaultsOnly && ["developer", "reviewer"].includes(original?.id ?? "");
    const provider = el("div");
    const capsHost = el("div", { class: "specialist-caps-slot" });
    const effort = select(t("Default effort"), [["",t("Use the executor default")],["low",t("Low")],["medium",t("Medium")],["high",t("High")],["xhigh",t("Extra high")],["max",t("Maximum")]], agent.effort, value=>{agent.effort=value;});
    const paintProvider = () => {
      provider.replaceChildren(); effort.hidden=agent.executor==="api"||agent.executor==="local";
      if (agent.executor === "api" || agent.executor === "local") provider.append(choices(t("Provider"),
        (agent.providers??[]).filter(p=>p.local===(agent.executor==="local")).map(p=>[p.id, p.label, brandTile(p.id, p.label, 24)]), agent.provider, value => { agent.provider = value; }));
      capsHost.replaceChildren(renderCapsMatrix(agent.executor));
    };
    paintProvider();
    return el("fieldset", { class: "specialist-engine-fields" }, el("legend", { class: "sr-only", text: t("Conversation defaults") }),
      choices(t("Executor"), executors.filter(([id]) => id !== "grok" || agent.executor === "grok" || labOn(labs, "acp-grok")).map(([id, name]) => [id, id === "local" ? t("Local model") : name, engineMark(id, name)]), agent.executor, value => {
        agent.executor = value as Executor; agent.provider = value === "local" ? "ollama" : "anthropic"; agent.model = ""; paintProvider();
        const model = modelField.querySelector("input"); if (model) model.value = "";
      }), provider,
      modelField,
      effort,
      capsHost,
      el("p", { class: "note", text: connects ? t("Defaults apply to new conversations. GitHub access is selected separately for each specialist.")
        : t("Defaults apply to new conversations. This specialist uses no repository connectors.") }));
  };
  // Keep each model field with its defaults form rather than a shared mutable selection.
  const defaultFields = (agent: Example) => {
    const modelField = field(t("Default model"), agent.model, value => { agent.model = value; });
    modelField.querySelector("input")!.placeholder = t("Use the executor default");
    return defaults(agent, modelField);
  };
  const label = (skill: AgentSkill) => skill.library != null ? skill.title : t(skill.title);
  const own = (skill: AgentSkill) => skill.library != null && (skill.source ?? "own") === "own";
  const about = (skill: AgentSkill) => !skill.about ? "" : skill.library != null ? skill.about : t(skill.about);
  const skills = (agent: Example) => {
    const content = el("ul", { class: "agent-preview-skill-list" });
    const count = el("span", { class: "agent-preview-count" });
    const budget = el("div", { class: "specialist-budget-meter" });
    const paintCount = () => {
      count.textContent = t("{n} selected", { n: agent.skills.length });
      count.classList.toggle("is-zero", !agent.skills.length);
      const used = new TextEncoder().encode([agent.instructions, ...agent.skills.map(s => s.content)].join("\n\n")).length;
      const pct = Math.min(100, Math.round((used / 32768) * 100));
      const fill = el("div", { class: `specialist-budget-fill${pct > 85 ? " is-warn" : ""}` });
      fill.style.width = `${pct}%`;
      const track = el("div", { class: "specialist-budget-track" }, fill);
      track.setAttribute("role", "meter"); track.setAttribute("aria-valuemin", "0"); track.setAttribute("aria-valuemax", "100");
      track.setAttribute("aria-valuenow", String(pct)); track.setAttribute("aria-label", t("Room for instructions and skills"));
      budget.replaceChildren(el("span", { text: t("Room for instructions and skills") }), track, el("span", { text: budgetText(used, pct) }));
    };
    paintRoom = paintCount;
    // One row per skill, the pinned ones first. The order is fixed when the list paints, so a row
    // never jumps from under the pointer as it is checked.
    const paint = () => {
      paintCount();
      const pinned = (id: string) => agent.skills.some(s => s.id === id);
      // A pinned skill since deleted from the library is still listed: the profile keeps its copy.
      const kept = agent.skills.filter(s => !agent.skill_catalog.some(c => c.id === s.id));
      const found = [...agent.skill_catalog, ...kept].filter(skill => `${label(skill)} ${about(skill)} ${skill.content}`.toLocaleLowerCase().includes(skillQuery.toLocaleLowerCase()))
        .sort((a, b) => Number(pinned(b.id)) - Number(pinned(a.id)));
      content.replaceChildren(...found.map(skill => {
        const check = el("input"); check.type = "checkbox"; check.checked = pinned(skill.id); check.setAttribute("aria-label", label(skill));
        const fullText = skill.content;
        const row = el("li", { class: `specialist-skill-item${check.checked ? " is-selected" : ""}` },
          el("label", {}, check, el("span", { class: "specialist-skill-text" }, el("strong", {}, el("span", { text: label(skill) }),
            ...(skill.library != null ? [el("span", { class: "specialist-skill-own" }, ...(own(skill) ? [] : [packMark(skill.source ?? "", packTitle(skill), 16)]), el("span", { text: own(skill) ? t("Yours") : packTitle(skill) }))] : kept.includes(skill) ? [el("span", { class: "specialist-skill-own", text: t("Kept copy") })] : [])),
            el("span", { class: "specialist-skill-snippet", text: about(skill) || fullText.replace(/\s+/g, " ").trim() }))),
          el("div", { class: "specialist-skill-more" }, readButton(skill, kept.includes(skill)),
            ...(own(skill) && backend.library ? [editOwn(skill)] : [])));
        check.addEventListener("change", () => {
          agent.skills = check.checked ? [...agent.skills.filter(s => s.id !== skill.id), structuredClone(skill)] : agent.skills.filter(s => s.id !== skill.id);
          row.classList.toggle("is-selected", check.checked); paintCount();
        });
        return row;
      }));
      if (!found.length) content.append(el("li", { class: "note", text: t("No matching skills.") }));
    };
    // The user's own skills: a new one is pinned here at once; an edit refreshes the pinned copy.
    const library = backend.library;
    const libraryError = el("p", { class: "specialist-field-error" }); libraryError.setAttribute("role", "alert");
    const changed = (lib: SkillLibrary, name: string, pinNew: boolean) => {
      const catalog = agent.skill_catalog = lib.skills; agent.skill_packs = lib.packs;
      const fresh = catalog.find(c => c.id === name);
      if (fresh && agent.skills.some(s => s.id === name)) agent.skills = agent.skills.map(s => s.id === name ? structuredClone(fresh) : s);
      else if (fresh && pinNew && agent.skills.length < 8) agent.skills = [...agent.skills, structuredClone(fresh)];
      libraryError.textContent = ""; paint();
    };
    const open = (draft?: Partial<LibrarySkill>, imported = false, skill?: AgentSkill) => library && openSkillEditor({ backend: library, draft, imported, skill,
      onSaved: (catalog, name, created) => changed(catalog, name, created),
      onDeleted: (lib, name) => { agent.skill_catalog = lib.skills; agent.skill_packs = lib.packs; agent.skills = agent.skills.filter(s => s.id !== name); paint(); } });
    function packTitle(skill: AgentSkill) { return agent.skill_packs?.find(p => p.id === skill.source)?.title ?? skill.source ?? ""; }
    function readButton(skill: AgentSkill, keptCopy: boolean) {
      const ofPack = !keptCopy && !own(skill) && skill.library != null;
      const tag = keptCopy ? t("Kept copy") : own(skill) ? t("Yours") : ofPack ? packTitle(skill) : t("Built in");
      const read = el("button", { class: "btn secondary specialist-mini-btn", onclick: () => openSkillReader({ skill, title: label(skill), about: about(skill), tag,
        mark: ofPack ? packMark(skill.source ?? "", tag, 18) : undefined }) },
        icon("file", 12, 2), el("span", { text: t("Read full skill") }));
      read.type = "button"; read.setAttribute("aria-label", t("Read skill {name}", { name: label(skill) }));
      return read;
    }
    function editOwn(skill: AgentSkill) {
      const edit = el("button", { class: "btn secondary specialist-mini-btn", onclick: () => open(undefined, false, skill) }, icon("pencil", 12, 2), el("span", { text: t("Edit") }));
      edit.type = "button"; edit.setAttribute("aria-label", t("Edit skill {name}", { name: skill.title }));
      return edit;
    }
    const tools = library ? el("div", { class: "specialist-skill-tools" },
      (() => { const b = el("button", { class: "btn secondary specialist-mini-btn", onclick: () => open() }, icon("plus", 12, 2), el("span", { text: t("New skill") })); b.type = "button"; return b; })(),
      (() => { const b = el("button", { class: "btn secondary specialist-mini-btn", onclick: () => importSkillFile(draft => open(draft, true), message => { libraryError.textContent = message; }) },
        icon("file", 12, 2), el("span", { text: t("Import SKILL.md") })); b.type = "button"; return b; })(),
      (() => { const b = el("button", { class: "btn secondary specialist-mini-btn", onclick: () => openSkillPacks({ backend: library, packs: agent.skill_packs ?? [],
        onChanged: lib => { agent.skill_catalog = lib.skills; agent.skill_packs = lib.packs; libraryError.textContent = ""; paint(); } }) },
        icon("package", 12, 2), el("span", { text: t("Skill packs") })); b.type = "button"; return b; })()) : null;
    const search = el("input"); search.type = "search"; search.value = skillQuery; search.placeholder = t("Search skills"); search.setAttribute("aria-label", t("Search skills"));
    search.addEventListener("input", () => { skillQuery = search.value; paint(); }); paint();
    return el("section", { class: "agent-preview-skills specialist-chapter" }, el("div", { class: "agent-preview-section-heading" }, el("h2", { class: "specialist-chapter-title", text: t("Pinned skills") }), count),
      el("p", { class: "note", text: t("Skills guide the specialist. They do not enable tools or increase access.") }), budget,
      el("div", { class: "specialist-skill-bar" }, search, ...(tools ? [tools] : [])), libraryError, content);
  };
  const editor = (agent: Example) => {
    const error = el("p", { class: "agent-preview-error", text: saveError }); error.setAttribute("role", "alert");
    // Our own messages, under each field and translated, replace the browser's bubble.
    const form = el("form", { class: "agent-preview-editor" }); form.noValidate = true;
    const name = field(t("Specialist name"), agent.title, value => { agent.title = value; }); name.querySelector("input")!.required = true;
    const styleRows: Array<[string, string, Array<[string, string, string]>]> = [
      ["Tone", t("Tone"), [["Direct", t("Direct"), ""], ["Didactic", t("Didactic"), ""], ["Rigorous", t("Rigorous"), ""]]],
      ["Length", t("Length"), [["Concise", t("Concise"), ""], ["Balanced", t("Balanced"), ""], ["Detailed", t("Detailed"), ""]]],
      ["Language", t("Language"), [["English", "English", "en"], ["Brazilian Portuguese", "Portugu\u00eas", "pt-BR"], ["Spanish", "Espa\u00f1ol", "es"], ["Simplified Chinese", "\u4e2d\u6587", "zh"], ["the user's", t("Match user"), ""]]],
    ];
    const styleLine = /\n*Style:([^\n]*)$/;
    const styleState: Record<string, string> = {};
    for (const part of (styleLine.exec(agent.instructions)?.[1] ?? "").split("·")) {
      const [key, value] = part.split(":").map(x => x.trim());
      if (key && value && styleRows.some(([k, , opts]) => k === key && opts.some(([id]) => id === value))) styleState[key] = value;
    }
    // The style stays one line at the end of the saved instructions, in English for the model, but
    // the textarea shows only what the user wrote: the line is kept out of it and said translated below.
    let base = agent.instructions.replace(styleLine, "").trimEnd();
    const styleNote = el("p", { class: "note specialist-style-added" });
    const applyStyleLine = () => {
      const parts = styleRows.flatMap(([k]) => styleState[k] ? [`${k}: ${styleState[k]}`] : []);
      agent.instructions = parts.length ? `${base}${base ? "\n\n" : ""}Style: ${parts.join(" · ")}` : base;
      paintStyleNote(); paintRoom();
    };
    // Painted on open without touching the instructions, so opening never leaves an unsaved change.
    function paintStyleNote() {
      const shown = styleRows.flatMap(([k, label, opts]) => { const o = opts.find(([id]) => id === styleState[k]); return o ? [`${label}: ${o[1]}`] : []; });
      styleNote.textContent = shown.length ? t("Added at the end of the instructions: {style}", { style: shown.join(" · ") }) : "";
    }
    const instructions = field(t("Instructions"), base, value => { base = value; applyStyleLine(); }, true);
    const instrArea = instructions.querySelector("textarea")!; instrArea.required = true;
    instrArea.placeholder = t("For example: You review changes before they ship. Point out bugs and risks with the file and line, and suggest the fix.");
    const styleChips = el("div", { class: "specialist-style-chips" });
    for (const [key, label, opts] of styleRows) {
      const rowLabel = el("span", { class: "specialist-style-label", text: label }); rowLabel.id = `style-${key.toLowerCase()}-${serial}`;
      const chipRow = el("div", { class: "specialist-style-row" }, rowLabel);
      chipRow.setAttribute("role", "group"); chipRow.setAttribute("aria-labelledby", rowLabel.id);
      for (const [optId, optLabel, lang] of opts) {
        const chip = button(optLabel, () => {
          styleState[key] = styleState[key] === optId ? "" : optId;
          for (const b of chipRow.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.opt === styleState[key]));
          applyStyleLine();
        });
        chip.className = "specialist-style-chip"; chip.dataset.opt = optId; chip.setAttribute("aria-pressed", String(styleState[key] === optId));
        if (lang) chip.lang = lang;
        chipRow.append(chip);
      }
      styleChips.append(chipRow);
    }
    styleChips.append(styleNote); paintStyleNote();
    // The bird is the specialist: its name and look lead the page, beside it, not in a form row.
    const nameInput = name.querySelector("input")!; nameInput.placeholder = t("Name your specialist");
    name.className = "specialist-identity-name"; name.querySelector("span")!.className = "sr-only";
    const hero = portrait(agent);
    const classicLooks: [string, string][] = LOOK_GROUPS.flatMap(g => g.looks)
      .filter(l => l.value !== "auto")
      .map((l): [string, string] => [l.value, t(l.label)]);
    const looksSlot = el("div", { class: "specialist-identity-looks" });
    const paintLooks = () => {
      // Each specialist picks its own Type: a vulture (species and accessory) or one of a cast.
      const kind = castOfLook(agent.look);
      const typeSelect = select(t("Type"), CASTS.map((c): [string, string] => [c.id, t(c.label)]), kind, value => {
        if (value === castOfLook(agent.look)) return;
        ({ species: agent.species, look: agent.look } = switchCast(value, agent.species));
        syncPortrait(hero, agent.species, agent.look);
        paintLooks();
      });
      if (kind !== VULTS) {
        const memberSelect = select(t("Character"), membersOf(kind).map((m): [string, string] => [m.lookId, t(m.label)]), agent.look, value => {
          const m = memberByLook(value);
          if (!m) return;
          agent.look = m.lookId;
          agent.species = m.species;
          syncPortrait(hero, agent.species, agent.look);
        });
        looksSlot.replaceChildren(typeSelect, memberSelect);
        return;
      }
      const speciesSelect = select(t("Species"), SPECIES.map(s => [s.id, t(s.name)]), agent.species, value => {
        agent.species = value;
        syncPortrait(hero, value, agent.look);
      });
      // A look this build no longer draws (an old profile's) shows as None until another is picked.
      const known = classicLooks.some(([v]) => v === agent.look);
      const accessorySelect = select(t("Accessory"), classicLooks, known ? agent.look : "none", value => {
        agent.look = value;
        syncPortrait(hero, agent.species, value);
      });
      looksSlot.replaceChildren(typeSelect, speciesSelect, accessorySelect);
    };
    paintLooks();
    const identity = el("section", { class: `specialist-identity${defaultsOnly ? " is-compact" : ""}` }, hero, el("div", { class: "specialist-identity-body" },
      ...(defaultsOnly ? [el("p", { class: "specialist-identity-title", text: nameOf(original ?? agent) }),
        el("p", { class: "note", text: t("A template keeps its instructions, skills and look. Here you choose how its conversations run.") })] : [name, looksSlot])));
    const chapter = (title: string, note: string, ...body: HTMLElement[]) =>
      el("section", { class: "specialist-chapter" }, el("h2", { class: "specialist-chapter-title", text: title }), el("p", { class: "note", text: note }), ...body);
    const personality = chapter(t("Personality"), t("What this specialist does and how it answers. Tone, length and language add one line at the end of the instructions."), instructions, styleChips);
    // The engine is how it runs, not who it is: folded to one line, open only where it is all you edit.
    const engineLine = el("span", { class: "specialist-engine-line" });
    const paintEngine = () => engineLine.replaceChildren(agent.executor === "api" || agent.executor === "local" ? brandTile(agent.provider, executorName(agent), 18) : engineMark(agent.executor, executorName(agent), 18),
      el("span", { text: `${executorName(agent)} · ${agent.model.trim() || t("Default model")}` }));
    const engine = el("details", { class: "specialist-chapter specialist-engine" },
      el("summary", {}, icon("chevron", 14, 2), el("h2", { class: "specialist-chapter-title", text: t("Engine") }), engineLine), defaultFields(agent));
    engine.open = defaultsOnly; engine.addEventListener("change", paintEngine); engine.addEventListener("input", paintEngine); paintEngine();
    const flag = (input: HTMLInputElement | HTMLTextAreaElement, text: string) => {
      const id = `${input === nameInput ? "name" : "instructions"}-error-${serial}`;
      document.getElementById(id)?.remove();
      const note = el("p", { class: "specialist-field-error", text }); note.id = id;
      (input.closest("label") ?? input).after(note); input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", id);
      input.addEventListener("input", () => { note.remove(); input.removeAttribute("aria-invalid"); input.removeAttribute("aria-describedby"); }, { once: true });
    };
    const editsAccess = !!original && (defaultsOnly || !original.built_in);
    const tiers: ChatAccess[] = capsOf(agent.executor).acceptEdits || agent.access === "accept-edits" ? ["ask", "accept-edits", "policies", "full"] : ["ask", "policies", "full"];
    // Check before done (SPEC-2): another specialist, never itself, checks this one's answers to Zeca.
    const trust = renderTrust({ name: original?.built_in ? nameOf(original) : agent.title.trim(), tiers, access: agent.access, accessName,
      setAccess: value => { agent.access = value; }, check: agent.check ?? null, setCheck: value => { agent.check = value; }, editable: editsAccess,
      checkers: backend.check ? examples.filter(a => a.id !== agent.id && !a.archived).map(a => ({ id: a.id, name: nameOf(a), face: () => face(a) })) : undefined });
    const unsaved = el("span", { class: "specialist-unsaved", text: t("Unsaved changes") }); unsaved.setAttribute("role", "status");
    const paintUnsaved = () => { unsaved.hidden = !dirty(); };
    form.addEventListener("input", paintUnsaved); form.addEventListener("change", paintUnsaved); form.addEventListener("click", () => queueMicrotask(paintUnsaved));
    paintUnsaved();
    const save = el("button", { class: "btn primary agent-save-btn" }, icon("check", 14, 2.2), el("span", { text: defaultsOnly ? t("Save defaults") : t("Save profile") })); save.type = "submit";
    const commit = (): Promise<boolean> => {
      if(pending)return Promise.resolve(false);
      // Each problem is said under its own field, in words, and the first one takes the focus.
      const bytes = (text: string) => new TextEncoder().encode(text).length;
      const problems: Array<[HTMLInputElement | HTMLTextAreaElement, string]> = [];
      if (!agent.title.trim()) problems.push([nameInput, t("Give your specialist a name.")]);
      else if (bytes(agent.title) > 160) problems.push([nameInput, t("Use a shorter name.")]);
      if (!base.trim()) problems.push([instrArea, t("Write what this specialist does.")]);
      else if (bytes([agent.instructions, ...agent.skills.map(s => s.content)].join("\n\n")) > 32768)
        problems.push([instrArea, t("The instructions and pinned skills do not fit. Shorten the instructions or unpin a skill.")]);
      if (problems.length) {
        for (const [input, text] of problems) flag(input, text);
        // On the defaults page neither field is shown, so the problem is said in the save bar.
        if (defaultsOnly) error.textContent = problems[0][1]; else problems[0][0].focus();
        return Promise.resolve(false);
      }
      agent.title=agent.title.trim();
      const values={title:agent.title,instructions:agent.instructions,species:agent.species,look:agent.look,skill_ids:agent.skills.map(s=>s.id)};
      const edit:AgentProfileEdit=!original?{action:"create",...values}:original.built_in?{action:"copy",preset:original.id,...values}:{action:"update",id:Number(original.id.slice(7)),revision:original.revision,...values};
      const expected=(!original||original.built_in)&&!defaultsOnly?0:original?.state?.version??0;
      busy(true);saveError="";error.textContent="";
      const saved=defaultsOnly&&original
        ?backend.state(original.id,expected,{action:"defaults",defaults:preferences(agent)}).then(state=>({...original!,state}))
        :backend.save(edit,{version:expected,defaults:preferences(agent)});
      return saved.then(async profile => {
        if (editsAccess && original && agent.access !== original.access) {
          try { await backend.access(profile.id, agent.access); profile = { ...profile, access: agent.access }; }
          catch { feedback.textContent = t("Could not save this profile's access level."); }
        }
        if (editsAccess && original && backend.check && (agent.check ?? null) !== (original.check ?? null)) {
          try { await backend.check(profile.id, agent.check ?? null); profile = { ...profile, check: agent.check ?? null }; }
          catch { feedback.textContent = t("Could not save who checks this specialist's answers."); }
        }
        replace(profile); selected = savedId = profile.id; draft = null; pending = false; query = ""; closedAt = Date.now(); draw();
        refocus(); return true;
      }, failure => { pending = false; saveError = errorText(failure); draw(); return false; });
    };
    saveCurrent = commit;
    form.addEventListener("submit", event => { event.preventDefault(); void commit(); });
    form.addEventListener("keydown", event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void commit(); } });
    const previewPromptBtn = el("button", { class: "btn secondary agent-cancel-btn", onclick: () => openPromptPreviewModal(agent, { name: agent.title.trim() || t("Untitled specialist"), executorLabel: executorName(agent), accessLabel: accessName(agent.access) }) }, icon("file", 13, 2), el("span", { text: t("Preview prompt") }));
    previewPromptBtn.type = "button";
    const testBtn = el("button", { class: "btn secondary agent-cancel-btn", onclick: () => openTestSpecialistModal(agent, { name: agent.title.trim(), executorLabel: executorName(agent), access: agent.access }) }, icon("flask", 13, 2), el("span", { text: t("Check configuration") }));
    testBtn.type = "button";
    const skillsPart = defaultsOnly ? null : skills(agent);
    // In the Chat's dialog the bird stands in a live preview beside the editor, with its sections.
    if (closedHook) form.append(editorAside(form, hero, () => ({ name: defaultsOnly && original ? nameOf(original) : agent.title, engine: { brand: agent.executor === "api" || agent.executor === "local" ? agent.provider : agent.executor, text: `${executorName(agent)} · ${agent.model.trim() || t("Default model")}` }, access: accessName(agent.access), skills: agent.skills.length }),
      [{ node: identity, title: t("Identity"), done: () => !!agent.title.trim() }, ...(defaultsOnly ? [] : [{ node: personality, title: t("Personality"), done: () => !!base.trim() }, { node: skillsPart!, title: t("Skills"), done: () => agent.skills.length > 0 }]),
        { node: engine, title: t("Engine"), done: () => true }, { node: trust, title: t("Access"), done: () => true }]));
    form.append(el("div", { class: "specialist-editor-flow" }, identity, ...(defaultsOnly ? [engine, trust] : [personality, skillsPart!, engine, trust])),
      el("footer", { class: "agent-preview-save" }, error, save, unsaved, (() => { const c = button(t("Cancel"), () => { if(!pending) leave(() => {}); }); c.className = "btn secondary agent-cancel-btn"; return c; })(), el("div", { class: "specialist-save-tools" }, previewPromptBtn, testBtn)));
    return form;
  };
  // A template brings its own task; the user's own specialist is asked to show how it would work.
  const tryDraft = (agent: Example) => agent.sample ? t(agent.sample)
    : t("Introduce yourself in a few lines: what you do, how you work, and which pinned skills you follow and when.");
  const openSpecialistChat = (agent: Example, draft?: string) => {
    if (agent.archived) return;
    selected = agent.id;
    if (pending) return;
    busy(true); feedback.textContent = "";
    void backend.open(agent, draft).then(() => busy(false), error => { busy(false); feedback.textContent = String(error); });
  };
  // The roster is the Nest's list and detail: who works for you at the left, the one picked at the right.
  const catalogue = () => {
    const list = el("div", { class: "specialist-rail-list" });
    const detail = el("section", { class: "agent-preview-detail" });
    const stacked = () => window.matchMedia?.("(max-width: 760px)").matches ?? false;
    const roster = el("div", { class: "specialist-roster" });
    const showDetail = (on: boolean) => { narrowDetail = on; roster.classList.toggle("is-detail", on); };
    // Arrows move the choice in the list; a click or Enter opens it, which narrow is its own view.
    const pick = (id: string, open = true) => {
      selected = id;
      if (open && stacked()) showDetail(true);
      paintResults();
      if (open && stacked()) { detail.scrollTop = 0; detail.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true }); }
      else list.querySelector<HTMLButtonElement>(`[data-example="${id}"]`)?.focus({ preventScroll: true });
    };
    const back = button(t("Specialists"), () => {
      showDetail(false); list.querySelector<HTMLButtonElement>(`[data-example="${selected ?? ZECA}"]`)?.focus();
    });
    back.className = "btn secondary specialist-detail-back"; back.replaceChildren(icon("arrowLeft", 13, 2), el("span", { text: t("Specialists") }));
    list.addEventListener("keydown", event => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const rows = [...list.querySelectorAll<HTMLButtonElement>(".specialist-row")];
      const at = rows.indexOf(document.activeElement as HTMLButtonElement);
      const next = rows[at + (event.key === "ArrowDown" ? 1 : -1)];
      if (next?.dataset.example) { event.preventDefault(); pick(next.dataset.example, false); }
    });
    const changeState = (agent:Example,change:AgentStateChange) => {
      if(pending)return;
      busy(true); feedback.textContent="";
      void backend.state(agent.id,agent.state?.version??0,change).then(state=>{replace({...agent,state});pending=false;selected=agent.id;if(state.archived)showArchived=true;draw();},failure=>{busy(false);feedback.textContent=errorText(failure);});
    };
    const deleteAgent = (agent: Example) => {
      if (pending || !backend.remove) return;
      const said = el("p", { class: "agent-feedback" }); said.setAttribute("role", "alert"); said.hidden = true;
      let close = (): void => {};
      const keep = el("button", { class: "btn secondary", text: t("Keep"), onclick: () => close() });
      const yes = el("button", { class: "btn danger" }, icon("trash", 13, 2), el("span", { text: t("Delete specialist") }));
      yes.addEventListener("click", () => {
        yes.disabled = keep.disabled = true; said.hidden = true;
        void backend.remove!(agent.id, agent.state?.version ?? 0).then(() => {
          close(); examples = examples.filter(a => a.id !== agent.id); selected = examples[0]?.id; draw(); backend.reload();
        }, failure => { yes.disabled = keep.disabled = false; said.textContent = errorText(failure); said.hidden = false; });
      });
      close = openModalShell(t("Delete specialist"), "trash", [
        el("p", { text: t("Delete {name}? Its conversations and scheduled tasks are deleted too. This cannot be undone.", { name: nameOf(agent) }) }),
        el("p", { class: "note", text: t("Archive it instead to hide it and keep what it did.") }), said,
      ], [keep, yes]);
      // The safe answer is the default: Enter never deletes by accident.
      keep.focus();
    };
    const paintDetail = () => {
      if (zeca && (selected === ZECA || !examples.some(a => a.id === selected))) { detail.replaceChildren(back, zeca.element); detail.setAttribute("aria-label", "Zeca"); motion(); return; }
      const agent = examples.find(a => a.id === selected);
      detail.replaceChildren(); if (!agent) return;
      detail.setAttribute("aria-label", nameOf(agent));
      if (!agent.skills.some(s => s.id === selectedSkillId)) selectedSkillId = agent.skills[0]?.id ?? null;
      detail.replaceChildren(back, ...renderSpecialistDetail({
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
        onTry: agent => openSpecialistChat(agent, tryDraft(agent)),
        onShowSession: backend.showSession,
        onEdit: (target, onlyDefaults = false) => begin(target, onlyDefaults),
        onChangeState: changeState, onDelete: backend.remove ? deleteAgent : undefined,
        onRepaint: paintDetail,
      }));
      detail.querySelector("h2")?.setAttribute("tabindex", "-1");
      motion();
      // Every rebuild of the detail (a live refresh, its own repaint) keeps the focus a close gave back.
      if (opener && root.contains(detail) && !root.contains(document.activeElement)) refocus();
    };
    const matchesSearch = (a: Example) =>
      `${nameOf(a)} ${t(a.about)} ${executorName(a)}`.toLocaleLowerCase().includes(query.toLocaleLowerCase());
    const row = (agent: Example) => {
      const live = specialistLiveState(agent, sessions);
      const choice = button("", () => pick(agent.id));
      choice.addEventListener("dblclick", () => { if (!agent.archived) openSpecialistChat(agent); });
      choice.className = "agent-preview-card specialist-row"; choice.dataset.example = agent.id; choice.setAttribute("aria-pressed", String(selected === agent.id));
      // Asleep is the resting state: only a bird that works, waits or finished says so.
      const state = live.column === "asleep" ? [] : [el("span", { class: `specialist-card-state ${live.tone}` }, icon(live.iconName, 12, 2), el("span", { text: live.label }))];
      choice.append(face(agent), el("span", { class: "specialist-card-meta" }, el("strong", { text: nameOf(agent) }), el("span", { text: executorName(agent) }), ...state));
      return choice;
    };
    const zecaRow = () => {
      if (!zeca || (query && !"zeca".includes(query.toLocaleLowerCase()))) return [];
      const choice = button("", () => pick(ZECA));
      choice.className = "specialist-row specialist-zeca-row"; choice.dataset.example = ZECA; choice.setAttribute("aria-pressed", String(selected === ZECA || !examples.some(a => a.id === selected)));
      const portrait = zeca.face(); portrait.classList.toggle("off", !zeca.on());
      choice.append(portrait, el("span", { class: "specialist-card-meta" }, el("strong", { text: "Zeca" }), el("span", { text: zeca.on() ? t("Your companion") : t("Off") })));
      return [choice];
    };
    const paintResults = () => {
      // Who needs you first, then who works; your own specialists, then the templates, then the archived.
      const rank = { waiting: 0, working: 1, done: 2, asleep: 3 } as const;
      const matches = examples.filter(matchesSearch).map(a => ({ a, live: specialistLiveState(a, sessions) }))
        .sort((x, y) => rank[x.live.column] - rank[y.live.column]).map(({ a }) => a);
      const mine = matches.filter(a => !a.archived && !a.built_in), templates = matches.filter(a => !a.archived && a.built_in);
      const archived = matches.filter(a => a.archived);
      const shown = [...mine, ...templates, ...(showArchived ? archived : [])];
      // Zeca stays picked only when clicked: with no specialist to show, his card fills the detail meanwhile.
      if (selected !== ZECA && !shown.some(a => a.id === selected)) selected = shown[0]?.id;
      const head = (label: string) => el("h3", { class: "specialist-rail-head", text: label });
      const toggle = button(t("Archived"), () => {
        showArchived = !showArchived;
        if (showArchived && archived[0]) pick(archived[0].id); else paintResults();
      });
      toggle.className = "specialist-rail-head specialist-rail-toggle"; toggle.setAttribute("aria-expanded", String(showArchived));
      toggle.append(icon(showArchived ? "chevronUp" : "chevronDown", 12, 2));
      list.replaceChildren(...zecaRow(),
        ...(mine.length ? [head(t("Your specialists")), ...mine.map(row)] : []),
        ...(templates.length ? [head(t("Templates")), ...templates.map(row)] : []),
        ...(archived.length ? [toggle, ...(showArchived ? archived.map(row) : [])] : []));
      if (!matches.length) list.append(el("p", { class: "note", text: t("No matching specialists. Try another search or create one.") }));
      paintDetail();
    };
    refreshCards = paintResults;
    const search = el("input", { class: "specialist-rail-search" }); search.type = "search"; search.value = query; search.placeholder = t("Search specialists"); search.setAttribute("aria-label", t("Search specialists"));
    search.addEventListener("input", () => { query = search.value; paintResults(); });
    const create = button(t("Create specialist"), () => begin(null));
    create.className = "btn specialist-rail-create"; create.replaceChildren(icon("plus", 13, 2.2), el("span", { text: t("Create specialist") }));
    const rail = el("aside", { class: "specialist-rail" }, el("h2", { class: "specialist-rail-title", text: t("Specialists") }),
      el("div", { class: "specialist-rail-actions" }, create, backend.routinesButton?.() ?? null), search, list);
    rail.setAttribute("aria-label", t("Specialists"));
    paintResults();
    roster.append(rail, detail); showDetail(narrowDetail && stacked());
    return roster;
  };
  function draw() {
    scene.setActive(false);
    refreshCards = null;
    root.classList.toggle("is-roster", !draft);
    // The dialog closes after the page is back on its list, so the Specialists tab never shows a left editor.
    if (!draft && closedHook) { const hook = closedHook; closedHook = null; draw(); hook(savedId); return; }
    if (!draft) {
      root.replaceChildren(catalogue()); if (pending) busy(true); motion();
      if (opener && !root.contains(document.activeElement)) refocus();
      return;
    }
    const backBtn = button(closedHook ? t("Close") : t("Back to specialists"), () => leave(() => {}));
    backBtn.className = "btn secondary agent-back-btn"; backBtn.replaceChildren(icon(closedHook ? "close" : "arrowLeft", 13, 2), el("span", { text: closedHook ? t("Close") : t("Back to specialists") }));
    // Each editor says what it edits: a new specialist, a copy of a template, one of yours, or only its defaults.
    const title = defaultsOnly && original ? t("Conversation defaults")
      : !original ? t("New specialist") : original.built_in ? t("Copy of {name}", { name: nameOf(original) }) : t("Edit specialist");
    root.replaceChildren(el("header", { class: "agent-preview-heading" }, el("div", {}, el("h1", { class: "agent-studio-heading" }, icon("bird", 20, 1.9), el("span", { text: title })),
      ...(defaultsOnly ? [] : [el("p", { class: "note", text: t("Give each specialist a role, a look and its own way of working.") })])), backBtn),
      editor(draft));
    if(pending)busy(true);
    motion();
  }
  /** Drops the draft (asking first when it has changes), then goes on. */
  function leave(proceed: () => void) {
    const discard = () => { draft = null; saveError = ""; saveCurrent = null; closedAt = Date.now(); draw(); backend.reload(); refocus(); };
    if (pending) return;
    if (!draft) { proceed(); return; }
    if (!dirty()) { discard(); proceed(); return; }
    askLeave(() => saveCurrent?.() ?? Promise.resolve(false), discard, proceed);
  }
  // Kept for a moment after a close, until the user acts again: the reload that follows redraws the
  // roster, and a redraw that left the focus outside it puts it back on the opener.
  function refocus() {
    const from = opener; if (!from || draft || Date.now() - closedAt > 3000) return;
    const target = !from?.id ? root.querySelector<HTMLElement>(".specialist-rail-create")
      : root.querySelector<HTMLElement>(from.defaults ? "[data-preview-defaults]" : "[data-preview-edit]");
    (target ?? root.querySelector<HTMLElement>(`[data-example="${from?.id}"]`))?.focus();
  }
  for (const kind of ["pointerdown", "keydown"]) root.addEventListener(kind, () => { if (!draft) opener = null; });
  function visible(on: boolean) { active = on; motion(); }
  draw();
  return { element: root, visible, relabel: draw,
    setLabs(on: Record<string, boolean>) { labs = on; draw(); },
    /** The editor alone (a new specialist, or one to edit), for the Chat's dialog; `closed` gets the saved id, or null. */
    openEditor(id: string | null, closed: (saved: string | null) => void, copy = false) {
      savedId = null; closedHook = closed;
      const agent = id ? examples.find(a => a.id === id) ?? null : null;
      // Your own specialist opens to edit; a template to its defaults, as its card's Edit does, or to a copy.
      begin(agent, !!agent?.built_in && !copy);
      if (!draft) { closedHook = null; closed(null); }
    },
    /** Leaves the editor as its Close does: asks first when it has changes. */
    closeEditor() { leave(() => {}); },
    setZeca(lead: ZecaLead) { zeca = lead; lead.watch(() => refreshCards?.()); if (!draft) draw(); },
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
      if (examples.find(a => a.id === id)?.archived) showArchived = true;
      if (!draft) { query = ""; draw(); }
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
      // Every flock view lands here: repaint only when someone's state moved, or an open menu,
      // the focus and a scroll would be lost several times a second.
      const now = examples.map(a => { const l = specialistLiveState(a, next); return `${a.id}:${l.column}:${l.tone}:${l.statusLine}:${l.session?.project ?? ""}`; }).join("|");
      if (now === liveSeen) return;
      liveSeen = now;
      if (!pending && !draft) refreshCards?.();
    },
  };
}
