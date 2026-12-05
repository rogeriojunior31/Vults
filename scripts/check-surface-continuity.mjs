// Exercise production Nest, Chat, island state and input regions together; no browser or desktop server.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const nodes = node => [node, ...node.children.flatMap(nodes)];
class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; value = ""; hidden = false; scrollTop = 0;
  constructor(tag) { this.tag = tag; this.tagName = tag.toUpperCase(); }
  classList = {
    contains: name => this.className.split(" ").includes(name),
    add: name => { if (!this.classList.contains(name)) this.className += ` ${name}`; },
    remove: name => { this.className = this.className.split(" ").filter(value => value !== name).join(" "); },
    toggle: (name, force = !this.classList.contains(name)) => { this.classList[force ? "add" : "remove"](name); return force; },
  };
  set textContent(text) { this.replaceChildren(); this.text = text; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  append(...children) { for (const node of children) { node.remove(); node.parentElement = this; this.children.push(node); } }
  after(...children) {
    const parent = this.parentElement;
    if (!parent) return;
    for (const node of children) node.remove();
    parent.children.splice(parent.children.indexOf(this) + 1, 0, ...children);
    for (const node of children) node.parentElement = parent;
  }
  prepend(...children) { this.append(...children); this.children = [...children, ...this.children.filter(node => !children.includes(node))]; }
  replaceChildren(...children) { this.text = ""; for (const node of this.children) node.parentElement = null; this.children = []; this.append(...children); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(node => node !== this); this.parentElement = null; }
  insertBefore(node, reference) { node.remove(); node.parentElement = this; const index = this.children.indexOf(reference); this.children.splice(index < 0 ? this.children.length : index, 0, node); }
  showModal() { this.returnFocus = document.activeElement; this.open = true; }
  close() { this.open = false; this.returnFocus?.focus(); }
  contains(node) { return nodes(this).includes(node); }
  get options() { return this.children.filter(node => node.tagName === "OPTION"); }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { return this.children.at(-1) ?? null; }
  get childNodes() { return this.children; }
  get isConnected() { return this === document.body || !!this.parentElement?.isConnected; }
  get offsetParent() { return this.isConnected && !this.hidden && this.parentElement?.offsetParent !== null ? this.parentElement ?? this : null; }
  removeEventListener(event, fn) { this.listeners[event] = (this.listeners[event] ?? []).filter(f => f !== fn); }
  addEventListener(event, fn) { (this.listeners[event] ??= []).push(fn); }
  fire(event, value = {}) { for (const fn of this.listeners[event] ?? []) fn({ target: this, ...value }); }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name]; }
  removeAttribute(name) { delete this.attributes[name]; }
  hasAttribute(name) { return name === "hidden" ? this.hidden : name in this.attributes; }
  toggleAttribute(name, force) { if (force) this.setAttribute(name, ""); else this.removeAttribute(name); }
  click() { if (!this.disabled) this.fire("click"); }
  matches(selector) {
    if (selector.includes(",")) return selector.split(",").some(value => this.matches(value.trim()));
    const attr = selector.match(/\[([^=\]]+)(?:="([^"]*)")?\]/);
    if (attr) { const value = attr[1].startsWith("data-") ? this.dataset[attr[1].slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] : this.getAttribute(attr[1]); if (attr[2] !== undefined ? value !== attr[2] : value === undefined) return false; }
    const plain = selector.replace(/\[[^\]]*\]/g, "");
    if (!plain) return true;
    if (plain.startsWith(".")) return plain.slice(1).split(".").every(name => this.classList.contains(name));
    if (plain.startsWith("#")) return this.id === plain.slice(1);
    return this.tag === plain;
  }
  querySelectorAll(selector) { return nodes(this).slice(1).filter(node => selector.split(",").some(value => node.matches(value.trim()))); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; }
  focus() { document.activeElement = this; }
  setSelectionRange() {}
  scrollTo() {}
  scrollIntoView(options) { this.scrolledIntoView = options; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 480, height: 200 }; }
  getContext() { return { clearRect() {}, fillRect() {} }; }
  attachShadow() { const shadow = new Element("shadow"); shadow.parentElement = this; this.shadowRoot = shadow; return shadow; }
  toDataURL() { return "data:image/png;base64,"; }
}
const windowEvents = {}, documentEvents = {}, storage = new Map(), mediaChanges = [];
globalThis.document = { hidden: false, body: new Element("body"),
  createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; },
  createDocumentFragment: () => new Element("fragment"),
  querySelector: selector => document.body.querySelector(selector),
  addEventListener: (event, fn) => (documentEvents[event] ??= []).push(fn),
  dispatchEvent: event => { for (const fn of documentEvents[event.type] ?? []) fn(event); },
};
globalThis.window = { innerWidth: 480, innerHeight: 640,
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  addEventListener: (event, fn) => (windowEvents[event] ??= []).push(fn),
  removeEventListener: (event, fn) => { windowEvents[event] = (windowEvents[event] ?? []).filter(listener => listener !== fn); },
  matchMedia: query => ({ get matches() {
    const rules = [...query.matchAll(/(min|max)-(width|height):\s*(\d+)px/g)];
    return rules.length > 0 && rules.every(rule => {
      const value = rule[2] === "width" ? window.innerWidth : window.innerHeight;
      return rule[1] === "min" ? value >= Number(rule[3]) : value <= Number(rule[3]);
    });
  }, addEventListener: (_event, fn) => mediaChanges.push({ query, fn }) }),
};
globalThis.matchMedia = window.matchMedia;
globalThis.devicePixelRatio = 1;
globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
globalThis.requestAnimationFrame = () => 0;
globalThis.ResizeObserver = class { observe() {} };
globalThis.CSS = { escape: value => value };
globalThis.HTMLElement = globalThis.Node = Element;
globalThis.getComputedStyle = () => ({ lineHeight: "20", borderTopWidth: "1", borderBottomWidth: "1" });
const root = fileURLToPath(new URL("../ui/", import.meta.url));
const source = path => JSON.stringify(`${root}src/${path}`.replaceAll("\\", "/"));
const bundles = await build({ configFile: false, root, logLevel: "silent",
  plugins: [{ name: "continuity-entry", resolveId: id => id.endsWith("continuity-entry") ? "\0continuity-entry" : null,
    load: id => id === "\0continuity-entry" ? `
      export { createMeetings } from ${source("surfaces/nest/dictation/meetings.ts")};
      export { createMemory } from ${source("surfaces/nest/memory.ts")};
      export { createConnections } from ${source("surfaces/nest/connections.ts")};
      export { createRecent } from ${source("surfaces/nest/recent.ts")};
      export { setDayPart } from ${source("island/daypart.ts")};
      export { setMusic, emoteFor } from ${source("island/behavior.ts")};
      export { badgeOf } from ${source("island/views.ts")};
      export { createNow } from ${source("island/now.ts")};
      export { createAgentPreview } from ${source("surfaces/nest/agent-preview.ts")};
      export { createProfiles } from ${source("surfaces/nest/profiles.ts")};
      export { settingsQuick } from ${source("island/quick.ts")};
      export { focusCard, questionBody } from ${source("island/views.ts")};
      export { applyTheme } from ${source("theme.ts")};
      export { sidePanel } from ${source("surfaces/nest/panels.ts")};
      export { createWeek } from ${source("surfaces/nest/week.ts")};
      export { toggle } from ${source("surfaces/settings/pieces.ts")};
      export { paletteItems } from ${source("palette.ts")};
      export { settingsRow, settingsRowLink } from ${source("surfaces/settings/search.ts")};
      export { SETTINGS_INDEX } from ${source("surfaces/settings/search-index.gen.ts")};
      export { NEST_TABS, tabByKey } from ${source("surfaces/nest/head.ts")};
      export { createNest } from ${source("surfaces/nest/render.ts")};
      export { speciesSet } from ${source("character/flock/index.ts")};
      export { dress } from ${source("character/looks.ts")};
      export { ChatPanel } from ${source("island/chat.ts")};
      export { specialistBackend } from ${source("island/specialist.ts")};
      export { Sky } from ${source("island/sky.ts")};
      export { Scene } from ${source("island/scene.ts")};
      export { Clock } from ${source("clock.ts")};
      export { SPECIES } from ${source("character/flock/species.ts")};
      export * as temper from ${source("character/flock/temper.ts")};
      export { birdTouch } from ${source("island/bird-touch.ts")};
      export { TINTS, tintOf } from ${source("agent-tint.ts")};
      export { savedClose, savedTransition } from ${source("surfaces/nest/close.ts")};
      export * as fsm from ${source("island/fsm.ts")};
      export * as dock from ${source("island/dock.ts")};` : null }],
  build: { write: false, minify: false, lib: { entry: "continuity-entry", formats: ["es"] } },
});
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { specialistBackend, createAgentPreview, toggle, speciesSet, dress, createProfiles, settingsQuick, createMeetings, setDayPart, setMusic, emoteFor, badgeOf, createNow, focusCard, questionBody, applyTheme, sidePanel, paletteItems, settingsRow, settingsRowLink, SETTINGS_INDEX, NEST_TABS, tabByKey, createWeek, createMemory, createConnections, createRecent, createNest, ChatPanel, Scene, Sky, Clock, SPECIES, temper, birdTouch, TINTS, tintOf, savedClose, savedTransition, fsm, dock } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const scenes = new WeakMap(), active = new WeakMap();
const updateScene = Scene.prototype.update, activateScene = Scene.prototype.setActive;
Scene.prototype.update = function (...args) { scenes.set(this.canvas, this); return updateScene.apply(this, args); };
Scene.prototype.setActive = function (on) { active.set(this.canvas, on); return activateScene.call(this, on); };
const tick = () => new Promise(resolve => setImmediate(resolve));
const visibility = hidden => { document.hidden = hidden; for (const fn of documentEvents.visibilitychange ?? []) fn(); };
const row = { item: "org/alpha#7", group: "to-review", name: "org/alpha#7", title: "Review alpha", checks: null, review: null, link: true, merge: false,
  facts: { repo: "org/alpha", branch: "feature/alpha", diff: null, author: null, reviewers: [], updated: 1_770_000_000, runs: [], release: null, command: null } };

for (const width of [480, 760, 900, 1180]) {
  window.innerWidth = width;
  for (const presence of ["island", "panel", "quiet"]) {
    fsm.setPresence(presence); fsm.setNestOpen(false); fsm.setNestHolds(false);
    const machine = new fsm.IslandMachine();
    const session = { id: "owned-run", agent: "codex", project: "Alpha", cwd: "/work/alpha", status: "approval", attention: "needs-you", card: true,
      activity: null, step: null, steps: [], step_count: 0, subagents: 0, note: null, editor: null, species: "black", bird_chosen: false };
    const view = { sessions: [session], alerts: [], focus: { agent: "codex", id: "owned-run" }, front: { agent: "codex", id: "owned-run" },
      approval: { agent: "codex", session: "owned-run", request: "pending-request", tool: "Bash", target: "git status", description: "Current permission", questions: [], queue: 1, always: false },
      boards: [{ connector: "github", rows: [row] }] };
    const originalView = structuredClone(view), actions = [], voiceCalls = [], preparations = [];
    let draft = { text: "Unsent", files: ["/inbox/note.txt"], folder: "/work/alpha", provider: "codex" };
    let place = "audit", flockPlace = { query: "Alpha", onlyNeeds: true, status: null, detail: "context", change: null };
    let connectionPlace = { chosen: "github", picked: row.item, repo: "org/alpha", tab: "prs", detailOpen: width < 900 };
    const queries = { history: "History query", audit: "Audit query", projects: "Project query" };
    const current = { provider: "codex", label: "Codex", folder: "/work/alpha", started: true, model: "gpt", effort: "high", lines: [], busy: true, partial: "", waiting: [] };
    let nest, page, quick, requested, saveFails = false, transitionErrors = 0;
    const chat = from => ({ current: async () => current, draft: async () => structuredClone(draft),
      prepareZeca: async generation => { preparations.push([from, generation]); },
      saveDraft: async value => { if (saveFails) throw new Error("Draft save unavailable."); draft = structuredClone(value); (from === "nest" ? quick : nest?.chat)?.sync({ kind: "draft", from, draft }); },
      models: async () => [], pick: async () => ({}), conversations: async () => [], keyboard() {},
      voice: { start: async tap => { voiceCalls.push(["start", from, tap]); },
        stop: async () => { voiceCalls.push(["stop", from]); return ""; }, cancel: () => voiceCalls.push(["cancel", from]) },
      ...Object.fromEntries(["send", "reset", "open", "decide", "stop"].map(name => [name, () => { actions.push(`chat:${name}`); throw new Error(`Unexpected ${name}`); }])),
    });
    quick = new ChatPanel(chat("island"), () => {});
    const quickRoot = new Element("main"); quickRoot.append(quick.element); document.body.replaceChildren(quickRoot);
    await quick.restore();
    let readSpend = async () => ({ usd: 0, tokens: 0, budget: null, subscription: false });
    const settingsRoutes = [];
    let dictationReturns = 0;
    let dictationReads = 0;
    let realtimePhase = "recording", realtimeStarts = 0;
    const realtimeControls = [];
    const backend = {
      dictation: { meetings: {status:async()=>({id:91,phase:'finished',hasTranscript:true,elapsedMs:1000}),transcript:async()=>({id:91,microphone:{durationMs:1000,segments:[{startMs:0,endMs:1000,text:'Keep this meeting'}]},system:{durationMs:0,segments:[]}}),end:async()=>({id:91,phase:'cancelled',hasTranscript:false}),archive:{list:async()=>({epoch:0,rows:[]}),save:async()=>"kept-meeting"}}, commandCheck: async () => ({ status: "parsed", actions: [{ action: "focus", target: "Alpha", value: null, status: "recognized", candidates: [] }] }), conversation: {
        start: async () => { realtimeStarts++; return { id: "voice-fixture", phase: realtimePhase, response: "reply-token", capture: "capture-token", reason: null, draft: null, reply: null }; },
        status: async () => { throw Error("Unexpected heartbeat in synchronous scene checks"); },
        control: async (...args) => { realtimeControls.push(args); }, copy: async () => {},
      }, statistics: async period => ({ period, usage: { count: 0, words: 0, secs: 0, saved_minutes: null, wpm: null }, days: [], apps: [], apps_complete: true }), words: async () => ({ words: [], replacements: [], snippets: [] }), change: async () => {}, trySentence: async () => ({ text: "", cancelled: false, segments: [] }), load: async () => { dictationReads++; return { retention: "30", rows: [], today: null }; },
        remove: async () => actions.push("dictation:remove"), clear: async () => actions.push("dictation:clear"), again: async () => actions.push("dictation:again") },
      chat: chat("nest"), savePlace: async value => { place = value; },
      flock: { loadPlace: async () => structuredClone(flockPlace), savePlace: async value => { flockPlace = structuredClone(value); },
        diff: async () => null, usage: async () => [], ...Object.fromEntries(["focus", "jump", "review", "decide", "decideAlways", "answer", "release", "hush", "openFolder", "projectPref"].map(name => [name, () => actions.push(name)])) },
      connections: { loadPlace: async () => structuredClone(connectionPlace), savePlace: async value => { connectionPlace = structuredClone(value); },
        status: async () => [], refresh: async () => {}, onMerged() {}, open: () => actions.push("connection:open"), merge: () => actions.push("merge"), settings() {} },
      records: { query: async (tab, value) => { if (value !== undefined) queries[tab] = value; return queries[tab]; }, history: async () => ({ on: true, turns: [] }), audit: async () => [], usage: async () => ({ windows: [], days: [], roosts: [], budget: null, subscription: false }), traces: async () => [] },
      roosts: { query: async value => { if (value !== undefined) queries.projects = value; return queries.projects; }, load: async () => [], week: async () => null },
      memory: { load: async () => ({ on: false, facts: [], proposals: [] }) }, spend: () => readSpend(),
      week: { activity: async () => ({ history: false, today: "2026-10-14", weeks: ["2026-10-12"], week: { monday: "2026-10-12", sunday: "2026-10-18", turns: 0, headline: "No completed turns.", projects: [], days: [0, 0, 0, 0, 0, 0, 0] }, grid: [] }) },
      openDictation: () => { dictationReturns++; },
      settings: section => settingsRoutes.push(section), setZeca() {}, island: () => backend.size("quick"), sound() {}, media() {}, endDnd() {}, look() {},
      size: size => { requested = resize(async () => {
        if (size === "room" || size === "full") nest.setFull(size === "full");
        else { await close({ preventDefault() {} }); if (size === "quick") machine.open(0); else machine.fold(0); }
      }); },
    };
    const mount = async zeca => {
      page?.remove(); page = new Element("main"); document.body.append(page);
      nest = createNest(page, backend, zeca); nest.view(view); nest.open(place);
      await tick(); await nest.chat.restore();
    };
    let region;
    dock.routeLayout((...value) => { region = value; });
    const hiddenIsland = () => { fsm.setNestOpen(true); fsm.setNestHolds(true); machine.unpin(0); machine.away(0); dock.layout(110, 0, 500, 600, true); assert.deepEqual(region, [0, 0, 0, 0]); };
    const close = savedClose(() => nest.flushState(), async () => { page.remove(); fsm.setNestOpen(false); fsm.setNestHolds(false); }, () => { transitionErrors++; });
    const resize = savedTransition(() => nest.flushState(), () => { transitionErrors++; });
    await mount(true); hiddenIsland();
    assert.equal(nest.current(), "audit");
    // Audit lives under Log: the strip selects Log, and Log's switch selects Answers and changes.
    const auditTab = nodes(page).find(node => node.dataset.sub === "records");
    assert.equal(auditTab.attributes["aria-pressed"], "true");
    assert.equal(nodes(page).find(node => node.dataset.record === "audit").attributes["aria-pressed"], "true");
    assert.equal(nodes(page).find(node => node.dataset.record === "history").attributes["aria-pressed"], "false");
    assert.deepEqual(auditTab.scrolledIntoView, { block: "nearest", inline: "nearest" }, "Restoring a sub-tab keeps its selection visible in the navigation strip");
    if (width === 480 && presence === "island") {
      const specialist = { id: "reviewer", built_in: true, revision: 1, title: "Reviewer", about: "Review fixture", species: "gypaetus", look: "none", instructions: "Inspect changes.", skills: [], skill_catalog: [], access: "ask" };
      const specialistCalls = [];
      let specialistGeneration = 7, specialistReads = 0;
      let specialistDraft = { text: "Profile draft", files: [], folder: null, provider: "claude", mentions: [] };
      backend.profiles = async () => [specialist];
      backend.profileChat = {
        current: async id => { specialistReads++; assert.equal(id, "reviewer"); return { generation: specialistGeneration, profileTitle: "Reviewer", profileRevision: 1, profileSpecies: "gyps-rueppelli", profileLook: "crown", conversation: null, draft: specialistDraft }; },
        conversations: async () => [],
        saveDraft: async (id, value, generation) => { assert.equal(id, "reviewer"); assert.equal(generation, specialistGeneration); specialistDraft = value; },
        send: async (...args) => { specialistCalls.push(args); },
        decide: async (...args) => { specialistCalls.push(args); },
        stop: async () => {}, reset: async () => { specialistGeneration = 8; return { provider: "claude", generation: 8, profileTitle: "Reviewer", profileRevision: 2, profileSpecies: "atratus", profileLook: "none", conversation: null, draft: specialistDraft }; },
        rename: async () => {}, remove: async () => ({current:false,reset:null}),
      };
      nest.open("specialists"); await tick();
      page.querySelector(".agent-preview-card").click();
      nodes(page.querySelector(".agent-preview-detail")).find(n => n.tag === "button" && n.textContent === "Open specialist chat").click();
      await tick(); await tick();
      assert.equal(nest.current(), "chat", "A profile opens the existing Chat tab");
      const recipient = page.querySelector(".chat-recipient-picker");
      assert.equal(recipient.value, "reviewer");
      assert.equal(page.querySelector(".nest-memory-toggle").hidden,true,"A specialist never exposes companion memory controls");
      assert.equal(page.querySelector(".specialist-chat-view"), null, "No parallel specialist chat screen");
      const sharedMain = page.querySelector(".nest-chat-main");
      const specialistCanvas = sharedMain.querySelector(".scene");
      assert.ok(specialistCanvas, "The selected specialist shares the production animated perch");
      const specialistScene = scenes.get(specialistCanvas);
      const specialistSet = specialistScene.zeca.set;
      assert.equal(active.get(specialistCanvas), true);
      assert.equal(sharedMain.querySelector(".chat-character").getAttribute("aria-label"), "Greet Reviewer");
      assert.equal(specialistSet, dress(speciesSet("gyps-rueppelli"), "crown"), "The retained conversation appearance overrides the edited catalog species");
      const specialistInput = sharedMain.querySelector("textarea");
      assert.equal(specialistInput.value, "Profile draft");
      assert.equal(specialistInput.getAttribute("aria-label"), "Message Reviewer…");
      assert.equal(sharedMain.querySelector(".attach"), null);
      assert.equal(page.querySelector(".model").disabled, true, "The specialist executor stays isolated");
      page.querySelector(".composer-foot").querySelectorAll(".place").find(n=>n.tagName==="BUTTON"&&!n.classList.contains("model")&&!n.classList.contains("access")).click();
      const projectChoice=nodes(page).find(n=>n.dataset.choice==="folder:/work/alpha");
      assert.ok(projectChoice,"A specialist can explicitly choose a project before the first turn");projectChoice.click();
      specialistInput.value = "Review this change"; specialistInput.fire("input");
      specialistInput.fire("keydown", { key: "Enter", preventDefault() {} }); await tick();
      assert.deepEqual(specialistCalls[0], ["reviewer", "Review this change", 7, "/work/alpha", []], "The shared composer sends to its selected native profile and generation");
      nest.receiveSpecialistChat("reviewer", { kind: "permission", id: "profile-card", tool: "Bash", target: "git status", description: null, full: null, added: 0, removed: 0, always: false, outside: null });
      assert.ok(sharedMain.textContent.includes("Reviewer requests Bash"));
      const agentState={version:1,defaults:{executor:"claude",model:null,effort:null},archived:true};
      nest.profileStateChanged("reviewer",agentState);
      assert.equal(specialistInput.readOnly,true);
      assert.equal(Boolean(sharedMain.querySelector(".send").disabled),false,"An archive retains the running turn Stop control");
      assert.ok(sharedMain.textContent.includes("This agent is archived."));
      // Past the card's first 600 ms (rule 2); a key earlier answers nothing.
      const armedNow = performance.now.bind(performance); performance.now = () => armedNow() + 1000;
      nest.shortcut("deny"); await tick();
      performance.now = armedNow;
      assert.deepEqual(specialistCalls.at(-1), ["reviewer", "profile-card", "deny"]);
      nest.receiveSpecialistChat("reviewer", { kind: "text", text: "Profile-only answer" });
      nest.receiveSpecialistChat("reviewer", { kind: "done" });
      assert.ok(sharedMain.querySelector(".msg-face-profile"), "Replies after tool/approval activity still show the specialist sprite");
      specialistInput.value="Retained archived draft";specialistInput.fire("input");
      const callsBefore=specialistCalls.length;specialistInput.fire("keydown",{key:"Enter",preventDefault(){}});await tick();
      assert.equal(specialistCalls.length,callsBefore);assert.equal(specialistInput.value,"Retained archived draft");
      nest.profileStateChanged("reviewer",{...agentState,version:2,archived:false,defaults:{executor:"codex",model:null,effort:null}});
      assert.equal(specialistInput.readOnly,false,"New defaults never replace a bound conversation executor");
      nest.profileStateChanged("reviewer",{...agentState,version:3,archived:false});

      nest.setZeca(false); assert.equal(nest.current(), "chat", "Specialists remain available with Zeca off");
      assert.equal(active.get(specialistCanvas), true, "Zeca off keeps the selected specialist portrait active");
      nest.setZeca(true);
      recipient.value = "zeca"; recipient.fire("change"); await tick(); await tick();
      assert.equal(sharedMain.querySelector(".scene"), specialistCanvas, "Recipient changes keep one scene owner");
      assert.notEqual(specialistScene.zeca.set, specialistSet, "Returning to Zeca restores his own appearance");
      assert.equal(sharedMain.querySelector("textarea").value, "Unsent", "Returning to Zeca retains his own draft");
      assert.ok(!sharedMain.textContent.includes("Profile-only answer"));
      assert.ok(!nest.chat.element.textContent.includes("git status"), "Specialist cards never enter the companion transcript");
      recipient.value = "reviewer"; recipient.fire("change"); await tick(); await tick();
      assert.ok(sharedMain.textContent.includes("Profile-only answer"), "Switching back reuses the production panel and transcript");
      backend.profiles = async () => [{ ...specialist, revision: 2, access: "full" }];
      nest.open("flock-profiles"); await tick();
      page.querySelector(".agent-profile-chat-open").click(); await tick(); await tick();
      const revisionNotice = sharedMain.querySelector(".chat-profile-notice");
      assert.equal(revisionNotice.hidden, false, "An older pinned conversation explicitly discloses the available revision");
      assert.ok(revisionNotice.textContent.includes("revision 1"));
      assert.ok(page.querySelector(".access").textContent.includes("Full access"), "Reopening profiles synchronizes saved access into the cached Chat panel");
      page.querySelector(".nest-new-chat").click(); await tick(); await tick();
      assert.equal(revisionNotice.hidden, true, "A new conversation uses the current profile revision");
      assert.ok(!sharedMain.textContent.includes("Profile-only answer"));
      assert.equal(specialistReads, 1, "A successful reset never depends on a second current read");
      nest.profileStateChanged("reviewer",{...agentState,version:4,archived:false,defaults:{executor:"codex",model:"test",effort:null}});
      assert.equal(specialistInput.readOnly,false,"The qualified Codex runtime is selectable without falling back to Claude");
      assert.ok(page.querySelector(".model").textContent.includes("Codex"));
      nest.profileStateChanged("reviewer",{...agentState,version:5,archived:false});
      assert.equal(specialistInput.readOnly,false);
      nest.profileStateChanged("reviewer",{...agentState,version:6,archived:false,defaults:{executor:"api",provider:"ollama",model:"local-model"}});
      assert.equal(specialistInput.readOnly,false,"API specialists can send without inheriting companion capabilities");
      assert.ok(page.querySelector(".model").textContent.includes("ollama"));
      assert.ok(sharedMain.querySelector(".chat-caption").textContent.includes("selected files"));
      assert.equal(page.querySelector(".composer-foot").querySelectorAll(".place").find(n=>n.tagName==="BUTTON"&&!n.classList.contains("model")&&!n.classList.contains("access")).hidden,true,"API specialists cannot read a project");
      assert.equal(specialistInput.value,"","New conversations clear the former project's draft");
      specialistInput.value="API question";specialistInput.fire("input");specialistInput.fire("keydown",{key:"Enter",preventDefault(){}});await tick();
      assert.deepEqual(specialistCalls.at(-1),["reviewer","API question",8,null,[]]);
      nest.receiveSpecialistChat("reviewer",{kind:"text",text:"Own API answer"});nest.receiveSpecialistChat("reviewer",{kind:"done"});
      nest.profileStateChanged("reviewer",{...agentState,version:7,archived:false});
      assert.ok(page.querySelector(".model").textContent.includes("ollama"),"Future defaults cannot relabel a bound API conversation");



      recipient.value = "zeca"; recipient.fire("change"); await tick(); await tick();
      console.log("check-surface-continuity: specialists share the Chat tab/composer, scoped generation, approval shortcuts, Zeca-off and retained isolated transcripts/drafts");
      const recipientFailure = page.querySelector(".chat-recipient-error");
      backend.profiles = async () => { throw new Error("Raw profile transport failure"); };
      recipient.fire("focus"); await tick();
      assert.equal(recipientFailure.hidden, false);
      assert.equal(recipient.value, "zeca");
      assert.ok(recipientFailure.querySelector("p").textContent.includes("Your current conversation stays open"));
      assert.equal(recipientFailure.querySelector("details").open, false, "Technical failure detail starts collapsed");
      backend.profiles = async () => [specialist];
      recipientFailure.querySelector("button").focus();
      recipientFailure.querySelector("button").click(); await tick();
      assert.equal(recipientFailure.hidden, true, "An explicit retry recovers recipient loading");
      assert.ok(document.activeElement === nest.chat.input, "Recovering recipients returns focus to the retained draft");
      backend.profiles = async () => { throw new Error("Recipient read failed again"); };
      recipient.fire("focus"); await tick();
      let settleRecipientRead;
      backend.profiles = () => new Promise((resolve, reject) => { settleRecipientRead = { resolve, reject }; });
      const recipientRetry = recipientFailure.querySelector("button");
      recipientRetry.focus(); recipientRetry.click(); document.activeElement = document.body;
      settleRecipientRead.reject(new Error("Retry failed")); await tick();
      assert.ok(document.activeElement === recipientRetry, "A failed recipient retry restores its keyboard focus");
      recipientRetry.click();
      const independentRecipientControl = page.querySelector(".composer-foot").querySelector(".model");
      independentRecipientControl.focus(); settleRecipientRead.resolve([specialist]); await tick();
      assert.ok(document.activeElement === independentRecipientControl, "A late recipient recovery respects a newer focus choice");
      backend.profiles = async () => [specialist];
      saveFails = true;
      nest.chat.input.value = "Retained after switch failure"; nest.chat.input.fire("input"); await tick();
      recipient.value = "reviewer"; recipient.fire("change"); await tick(); await tick();
      assert.equal(recipient.value, "zeca", "A failed draft save keeps the original recipient");
      assert.equal(sharedMain.querySelector("textarea").value, "Retained after switch failure");
      assert.equal(recipientFailure.hidden, false);
      assert.ok(recipientFailure.querySelector("p").textContent.includes("Could not open this conversation"));
      saveFails = false;
      recipientFailure.querySelector("button").focus();
      recipientFailure.querySelector("button").click(); await tick(); await tick();
      assert.equal(recipient.value, "reviewer");
      assert.equal(recipientFailure.hidden, true);
      let rejectOldRecipients;
      backend.profiles = () => new Promise((_, reject) => { rejectOldRecipients = reject; });
      recipient.fire("focus");
      recipient.value = "zeca"; recipient.fire("change"); await tick(); await tick();
      rejectOldRecipients(new Error("Obsolete recipient read")); await tick();
      assert.equal(recipientFailure.hidden, true, "A late list failure cannot replace a successful recipient switch");
      backend.profiles = async () => [specialist];
      nest.chat.input.value = "Unsent"; nest.chat.input.fire("input"); await tick();
      console.log("check-surface-continuity: recipient errors preserve conversation/draft, disclose details, retry explicitly and ignore obsolete reads");
      const header = page.querySelector(".chat-titlebar"), options = page.querySelector(".nest-chat-options");
      const optionsBody = page.querySelector(".nest-chat-options-body");
      const composerFoot = page.querySelector(".composer-foot");
      const originalFolder = composerFoot.querySelector(".place-box"), originalMemory = page.querySelector(".nest-memory-toggle");
      const originalNew = header.querySelector(".chat-new");
      const originalHead = page.querySelector(".chat-controls").firstElementChild;
      const beforeHeaderActions = [...actions];
      const resizeHeader = (w, h) => { window.innerWidth = w; window.innerHeight = h; for (const change of mediaChanges.filter(item => item.query === "(max-width: 760px) and (max-height: 560px)")) change.fn(); };
      resizeHeader(480,360);
      assert.equal(options.hidden,false); assert.equal(options.open,false);
      assert.ok(optionsBody.contains(originalNew)); assert.ok(optionsBody.contains(originalMemory));
      assert.ok(composerFoot.contains(originalFolder) && composerFoot.querySelector(".model"), "Folder and executor stay in the composer's footer, always visible");
      nest.chat.dismissMenus(); options.open=true;
      header.fire("keydown",{key:"Escape",preventDefault(){},stopPropagation(){}});
      assert.equal(options.open,false); assert.equal(document.activeElement,options.querySelector("summary"));
      options.open=true; originalNew.focus();
      resizeHeader(1000,720);
      assert.equal(options.hidden,true); assert.equal(originalNew.parentElement,originalHead);
      assert.equal(document.activeElement,originalNew,"Resizing preserves focus on the actual control");
      resizeHeader(480,360);
      assert.equal(options.open,true,"A focused secondary control remains accessible on compacting");
      recipient.value="reviewer";recipient.fire("change");await tick();await tick();
      assert.ok(optionsBody.querySelector(".chat-new"));
      assert.equal(originalNew.parentElement,originalHead,"Switching recipients restores the previous header's controls");
      recipient.value="zeca";recipient.fire("change");await tick();await tick();
      assert.equal(optionsBody.querySelector(".chat-new"),originalNew,"Returning reuses the original New control");
      assert.equal(nest.chat.input.value,"Unsent");assert.deepEqual(actions,beforeHeaderActions);
      resizeHeader(480,640);
      assert.equal(options.hidden,true,"Narrow but tall Chat keeps the complete header");
      console.log("check-surface-continuity: short Chat moves real secondary controls, preserves draft/focus/recipient owners and dismisses options without actions");
      const reads = [];
      const originalSpend = readSpend;
      readSpend = () => new Promise((resolve, reject) => reads.push({ resolve, reject }));
      nest.open("cost");
      const today = page.querySelector(".cost-today");
      assert.ok(today.textContent.includes("Loading"));
      assert.ok(!today.textContent.includes("$0.00"), "An unreadable spend is not zero");
      reads[0].reject("Cannot read spend."); await tick();
      assert.ok(today.textContent.includes("Cannot read spend."));
      nodes(today).find(n => n.tag === "button" && n.textContent === "Try again").click();
      reads[1].resolve({ usd: 1, tokens: 100, budget: 2, subscription: true }); await tick();
      assert.ok(today.textContent.includes("$1.00 of your $2.00"));
      assert.equal(today.querySelector("input"), null, "Cost never edits the budget");
      const originalSettings = backend.settings;
      backend.settings = section => actions.push(["settings", section]);
      nodes(page).find(n => n.tag === "button" && n.textContent === "Budget settings").click();
      assert.deepEqual(actions.pop(), ["settings", "activity"]);
      backend.settings = originalSettings;
      nest.spendChanged(); nest.spendChanged();
      reads[3].reject("Latest spend read failed."); await tick();
      reads[2].resolve({ usd: 99, tokens: 100, budget: 2, subscription: true }); await tick();
      assert.ok(today.textContent.includes("$1.00 of your $2.00"));
      assert.ok(today.textContent.includes("Latest spend read failed."));
      assert.ok(!today.textContent.includes("$99"), "An obsolete spend cannot replace the current result");
      readSpend = originalSpend;
      nest.open("audit");
    }
    nest.open("chat"); nest.chat.draft("More context");
    const character = nest.chat.perchSlot.querySelector(".chat-character");
    const canvas = character.querySelector("canvas");
    assert.equal(canvas.isConnected, true, "The chat's companion remains mounted outside the scrolling messages");
    const portrait = scenes.get(canvas);
    assert.ok(portrait, "Room uses the production animated scene in the chat's own perch");
    assert.equal(active.get(canvas), true);
    Clock.freeze(Clock.now() + 1000);
    assert.equal(portrait.playing("zeca"), "think", "A restored running conversation animates its own companion");
    character.fire("click");
    assert.equal(portrait.playing("zeca"), "think", "Greeting never replaces an active reply");
    nest.chat.load({ ...current, busy: false });
    assert.equal(canvas.isConnected, true, "Replacing restored messages keeps the same companion attached");
    Clock.freeze(Clock.now() + 1000);
    document.body.classList.add("still");
    character.fire("click");
    assert.equal(portrait.playing("zeca"), "idle", "Paused motion does not play a greeting");
    document.body.classList.remove("still");
    character.fire("click");
    assert.equal(portrait.playing("zeca"), "hello");
    nest.chat.element.querySelector("textarea").fire("input");
    assert.equal(portrait.playing("zeca"), "listen", "Typing cuts a cosmetic greeting at once");
    nest.chat.receive({ kind: "permission", id: "portrait-card", tool: "Bash", target: "git status", description: null, full: null, added: 0, removed: 0, always: false, outside: null });
    character.fire("click");
    assert.equal(portrait.playing("zeca"), "question", "A waiting card outranks a cosmetic reaction");
    assert.deepEqual(actions, [], "The companion's reaction never sends, starts or answers anything");
    nest.chat.load(current);
    Clock.freeze(null);
    nest.chat.setVoiceReady(true);
    nest.open("flock");
    await nest.chat.flushDraft();
    const questionSnapshot = structuredClone(draft);
    const questionDraft = nest.chat.element.querySelector("textarea").value;
    assert.equal(page.querySelector('[data-fid="act:ask"]'), null, "While a decision waits, the card offers only its answers");
    const detailBefore = page.querySelector('.detail-tab[aria-selected="true"]')?.id;
    page.querySelector("#nest-detail-zeca").click(); await tick();
    const ask = page.querySelector('[data-fid="act:ask-pane"]');
    assert.ok(ask, "The selected session retains its Ask Zeca action in the Zeca tab");
    ask.click(); await tick(); await tick();
    assert.equal(nest.current(), "chat");
    assert.deepEqual(preparations.at(-1), ["nest", undefined]);
    assert.ok(nest.chat.element.querySelector("textarea").value.startsWith(questionDraft));
    assert.ok(nest.chat.element.querySelector("textarea").value.includes("What is Alpha doing now?"));
    assert.deepEqual(actions, [], "A session question never resets, sends or answers its permission");
    nest.chat.restoreDraft(questionSnapshot); await nest.chat.flushDraft();
    nest.open("flock");
    if (detailBefore) { page.querySelector(`#${detailBefore}`).click(); await tick(); }
    const beforeDictation = voiceCalls.length;
    nest.shortcut("talk"); nest.shortcut("talk-up"); await tick();
    assert.equal(nest.current(), "flock", "The dictation shortcut never opens Chat");
    assert.equal(voiceCalls.length, beforeDictation, "Dictation events never start Chat voice");
    nest.open("chat");
    nest.shortcut("talk"); nest.shortcut("talk-up"); await tick();
    assert.equal(voiceCalls.length, beforeDictation, "A focused Chat cannot steal dictation");
    const mic = nest.chat.element.querySelector(".mic");
    const area = nest.chat.element.querySelector("textarea");
    mic.fire("click"); await tick();
    const speakingEscape = { key: "Escape", target: area, preventDefault() { this.defaultPrevented = true; } };
    for (const fn of windowEvents.keydown ?? []) fn(speakingEscape);
    assert.deepEqual(voiceCalls.at(-1), ["cancel", "nest"], "Escape cancels speech even with focus on the hidden input in Room");
    assert.equal(speakingEscape.defaultPrevented, true);
    assert.equal(nest.current(), "chat");
    for (const leave of [() => nest.open("flock"), () => visibility(true), () => nest.view({ ...view, locked: true }), () => nest.flushState()]) {
      mic.fire("click"); await tick();
      await leave();
      assert.deepEqual(voiceCalls.at(-1), ["cancel", "nest"], "Leaving, hiding, locking or saving the surface cancels recording");
      const calls = voiceCalls.length;
      nest.shortcut("talk-up"); await tick();
      assert.equal(voiceCalls.length, calls, "A late release never transcribes a cancelled recording");
      visibility(false); nest.view(view); nest.open("chat");
    }
    visibility(true); assert.equal(active.get(canvas), false);
    visibility(false); assert.equal(active.get(canvas), true);
    if (width < 600) {
      page.querySelector(".nest-memory-toggle").fire("click");
      assert.equal(active.get(canvas), false, "Memory hides the narrow conversation and stops its portrait");
      page.querySelector(".nest-memory-back").fire("click");
      assert.equal(active.get(canvas), true);
    }
    nest.view({ ...view, locked: true }); assert.equal(active.get(canvas), false);
    nest.view(view); assert.equal(active.get(canvas), true);
    window.innerHeight = 360;
    for (const media of mediaChanges.filter(media => media.query.includes("height"))) media.fn();
    assert.equal(active.get(canvas), false, "Short windows stop drawing the hidden portrait");
    window.innerHeight = 640;
    for (const media of mediaChanges.filter(media => media.query.includes("height"))) media.fn();
    assert.equal(active.get(canvas), true);
    const startRealtime = async phase => {
      realtimePhase = phase; nest.open("dictation-conversation");
      const work = page.querySelector(".voice-conversation");
      await nodes(work).find(n => n.tag === "button" && n.textContent === "Start recording").onclick();
      return work;
    };
    const stopRealtime = work => nodes(work).find(n => n.tag === "button" && ["Cancel", "End conversation"].includes(n.textContent)).onclick();
    for (const [phase, clip] of [["preparing", "think"], ["recording", "listen"], ["responding", "think"], ["waiting", "idle"], ["speaking", "speak"]]) {
      const work = await startRealtime(phase);
      assert.equal(work.querySelector("canvas"), canvas, "Voice reuses the Chat canvas instead of creating a second character");
      assert.equal(portrait.playing("zeca"), clip, phase);
      assert.equal(active.get(canvas), true);
      const starts = realtimeStarts, since = portrait.zeca.bird.since;
      Clock.freeze(Clock.now() + 123);
      nest.setFull(true); nest.setFull(false);
      assert.equal(portrait.zeca.bird.since, since, "Redraws preserve the current sprite phase");
      Clock.freeze(null);
      assert.equal(work.querySelector("canvas"), canvas);
      assert.equal(realtimeStarts, starts, "Layout changes never start another capture");
      if (phase === "speaking") {
        const now = Clock.now(); Clock.freeze(now);
        await nodes(work).find(n => n.tag === "button" && n.textContent === "Stop response").onclick();
        assert.equal(portrait.playing("zeca"), "idle", "Interruption cuts speaking immediately without waiting for the cosmetic minimum");
        assert.deepEqual(realtimeControls.at(-1), ["voice-fixture", "interrupt", "reply-token", undefined]);
        Clock.freeze(null);
      }
      stopRealtime(work);
      assert.equal(active.get(canvas), true);
      assert.equal(portrait.playing("zeca"), "idle", "Ending capture returns the visible portrait to idle");
      assert.equal(work.querySelector("canvas"), canvas);
    }
    let voiceWork = await startRealtime("speaking");
    nest.setZeca(false);
    assert.equal(active.get(canvas), false); assert.equal(voiceWork.querySelector(".voice-conversation-character").hidden, true);
    nest.setZeca(true); assert.equal(active.get(canvas), true);
    window.innerHeight = 360;
    for (const media of mediaChanges.filter(media => media.query.includes("height"))) media.fn();
    assert.equal(active.get(canvas), false);
    window.innerHeight = 640;
    for (const media of mediaChanges.filter(media => media.query.includes("height"))) media.fn();
    assert.equal(active.get(canvas), true);
    visibility(true); assert.equal(active.get(canvas), false);
    assert.equal(realtimeControls.at(-1)[1], "cancel", "Hiding revokes the conversation and its animated feedback");
    visibility(false); assert.equal(portrait.playing("zeca"), "idle", "Showing again cannot replay stale speaking");
    voiceWork = await startRealtime("recording");
    nest.view({ ...view, locked: true }); assert.equal(active.get(canvas), false);
    nest.view(view); assert.equal(portrait.playing("zeca"), "idle", "Unlocking cannot replay cancelled recording");
    voiceWork = await startRealtime("speaking");
    nest.open("chat");
    assert.equal(nest.chat.perchSlot.querySelector("canvas"), canvas);
    assert.equal(voiceWork.querySelector(".voice-conversation-character").hidden, true);
    assert.equal(realtimeControls.at(-1)[1], "cancel");
    const beforeHistory = structuredClone(draft);
    page.querySelector(".recent-toggle").fire("click");
    if (width < 900) {
      assert.equal(page.querySelector(".nest-chat").classList.contains("recent-open"), true);
      assert.equal(active.get(canvas), false, "Narrow history stops the hidden portrait");
      assert.equal(document.activeElement, page.querySelector(".nest-recent-search"));
      page.querySelector(".nest-recent-back").fire("click");
      assert.equal(page.querySelector(".nest-chat").classList.contains("recent-open"), false);
      assert.equal(active.get(canvas), true);
      assert.equal(document.activeElement, page.querySelector(".recent-toggle"));
    } else {
      assert.equal(page.querySelector(".nest-chat").classList.contains("no-recent"), true);
      page.querySelector(".recent-toggle").fire("click");
      assert.equal(page.querySelector(".nest-chat").classList.contains("no-recent"), false);
    }
    // X15: Ctrl+B shows and folds the same panel as its header button, from anywhere in the Chat.
    const recentShown = () => width < 900 ? page.querySelector(".nest-chat").classList.contains("recent-open")
      : !page.querySelector(".nest-chat").classList.contains("no-recent");
    const ctrlB = () => {
      const event = { key: "b", ctrlKey: true, target: page, preventDefault() { this.defaultPrevented = true; } };
      for (const fn of windowEvents.keydown ?? []) fn(event);
      return event.defaultPrevented;
    };
    const shownBefore = recentShown();
    assert.equal(ctrlB(), true); assert.equal(recentShown(), !shownBefore, "Ctrl+B toggles the Chat's conversations panel");
    assert.equal(ctrlB(), true); assert.equal(recentShown(), shownBefore);
    assert.deepEqual(draft, beforeHistory, "History navigation never rewrites the draft or files");
    const expectedDraft = { ...draft, text: "Unsent\n\nMore context" };
    for (const full of [true, false, true, false]) {
      page.querySelector(full ? ".nest-fullscreen" : '[data-size="room"]').fire("click"); await requested;
      assert.equal(page.classList.contains("full"), full); assert.deepEqual(draft, expectedDraft);
      assert.equal(nest.chat.perchSlot.querySelector("canvas"), canvas, "Room/Full keeps the same scene and animation phase");
    }
    page.querySelector(".nest-fullscreen").fire("click"); await requested;
    const escape = { key: "Escape", target: page, preventDefault() { this.defaultPrevented = true; } };
    for (const fn of windowEvents.keydown ?? []) fn(escape);
    await requested; assert.equal(page.classList.contains("full"), false); assert.equal(nest.current(), "chat");
    page.querySelectorAll("button").find(b=>b.dataset.tab==="dictation").click();
    assert.equal(dictationReturns,1,"The header returns through the native Dictation owner rather than opening a hidden work page");
    nest.open("connections"); await nest.flushState();
    assert.equal(active.get(canvas), false, "Leaving Chat stops its renderer");
    assert.deepEqual(connectionPlace, { chosen: "github", picked: row.item, repo: "org/alpha", tab: "prs", detailOpen: width < 900 });
    if (width >= 900) assert.equal(page.querySelector('[data-fid="row:org/alpha#7"]').getAttribute("aria-current"), "true");
    else assert.ok(page.textContent.includes("Review alpha"), "Narrow recreation restores the selected connection detail");
    const technical = page.querySelector(".conn-technical");
    assert.ok(technical, "Selected connections expose technical details separately");
    assert.ok(!technical.open);
    technical.open = true;
    const changedView = structuredClone(view);
    changedView.boards[0].rows[0].title = "Review alpha updated";
    nest.view(changedView);
    assert.equal(page.querySelector(".conn-technical").open, true, "Polling retains expanded technical context");
    nest.view(view);
    nest.open("audit");
    saveFails = true;
    page.querySelector('[data-size="quick"]').fire("click"); await requested;
    assert.equal(transitionErrors, 1); assert.equal(page.isConnected, true);
    assert.equal(fsm.nestIsOpen(), true); assert.deepEqual(region, [0, 0, 0, 0]);
    saveFails = false;
    page.querySelector('[data-size="quick"]').fire("click"); await requested;
    assert.equal(page.isConnected, false); assert.equal(machine.mode, "open");
    assert.deepEqual(draft, expectedDraft); assert.equal(place, "audit");
    await mount(true); hiddenIsland();
    assert.equal(nest.current(), "audit");
    assert.deepEqual(flockPlace, { query: "Alpha", onlyNeeds: true, status: null, detail: "context", change: null });
    assert.deepEqual(queries, { history: "History query", audit: "Audit query", projects: "Project query" });
    // Minimize, deliver a pending card to the island, then restore without answering it.
    visibility(true); fsm.setNestHolds(false); fsm.setNestOpen(false); machine.openPinned();
    dock.layout(110, 0, 500, 600, false); assert.deepEqual(region, [110, 0, 500, 600]);
    nest.open("flock"); nest.shortcut("allow"); assert.deepEqual(actions, []);
    visibility(false); hiddenIsland();
    page.querySelector('[data-size="mini"]').fire("click"); await requested;
    assert.equal(page.isConnected, false); assert.equal(fsm.nestIsOpen(), false);
    machine.openPinned(); machine.fold(0);
    assert.equal(machine.mode, "open", "A pending card stays reachable even after a Mini request");
    await mount(true); hiddenIsland();
    nest.setZeca(false); nest.open("chat"); assert.equal(nest.current(), "flock");
    assert.ok(page.textContent.includes("Current permission"));
    await nest.flushState(); await close({ preventDefault() {} }); await mount(false);
    assert.equal(nest.current(), "flock"); assert.deepEqual(draft, expectedDraft);
    const readsBefore = dictationReads;
    for (const tab of ["flock", "chat", "activity", "connections", "dictation", "chat"]) {
      nest.open(tab); await tick();
      if (tab === "dictation") {
        page.querySelector(".dictation-history").querySelectorAll("button").find(button => button.textContent === "Dictation settings").fire("click");
        assert.deepEqual(settingsRoutes, ["dictation"], "The work area links to the central Dictation settings owner");
      }
      const panes = page.children.filter(node => node.getAttribute("role") === "tabpanel");
      assert.equal(panes.length, 6);
      assert.deepEqual(panes.filter(node => !node.hidden).map(node => node.id), [`nest-pane-${tab === "chat" ? "flock" : tab}`],
        "Only the selected pane is shown, with Zeca-off Chat returning to Flock");
    }
    assert.equal(dictationReads, readsBefore + 1, "History loads when its own tab opens, not while Chat is selected");
    assert.ok(!page.querySelector(".dictation-history").textContent.includes("Reading dictation history"), "Opening Dictation settles its loading state");
    nest.open("dictation-meetings");await tick();await tick();
    const meetingPopup=()=>nodes(document.body).find(n=>n.tagName==='DIALOG'&&n.open);
    let windowDeparture=0;nest.beforeLeave(()=>windowDeparture++);assert.ok(meetingPopup());nodes(meetingPopup()).find(n=>n.tagName==='BUTTON'&&n.textContent==='Continue reviewing').click();assert.equal(windowDeparture,0,'An explicit window departure uses the same meeting decision');
    nest.open("connections");assert.equal(nest.current(),"dictation-meetings");assert.ok(meetingPopup());
    nodes(meetingPopup()).find(n=>n.tagName==='BUTTON'&&n.textContent==='Continue reviewing').click();
    nest.open("dictation-history");assert.equal(nest.current(),"dictation-meetings");
    nodes(meetingPopup()).find(n=>n.tagName==='BUTTON'&&n.textContent==='Continue reviewing').click();
    const beforeMeetingSettings=settingsRoutes.length;
    page.querySelector('.dictation-groups').querySelectorAll('button').find(n=>n.textContent==='Styles').click();
    assert.equal(settingsRoutes.length,beforeMeetingSettings,'Tool settings cannot bypass the draft decision');assert.ok(meetingPopup());
    nodes(meetingPopup()).find(n=>n.tagName==='BUTTON'&&n.textContent==='Continue reviewing').click();
    nest.open("connections");nodes(meetingPopup()).find(n=>n.tagName==='BUTTON'&&n.textContent==='Discard and leave').click();await tick();assert.equal(nest.current(),"connections");
    nest.open("dictation-history");await tick();
    nest.open("dictation"); await tick();
    assert.deepEqual(page.querySelector(".dictation-groups").querySelectorAll("button").map(button => button.textContent),
      ["History", "Voice commands", "Voice conversation", "Meetings", "Dictionary", "Snippets", "Styles"],
      "Dictation keeps its writing tools; diagnostics live in Settings → About, statistics in Activity");
    assert.equal(page.querySelector(".dictation-styles"), null, "No duplicate settings editor remains");
    nest.open("dictation-dictionary");await tick();
    assert.equal(page.querySelector(".your-words").hidden,false,"Settings can return to an exact Dictation work page");
    page.querySelector(".dictation-groups").querySelectorAll("button").find(button => button.textContent === "History").click(); await tick();
    const commandNav = () => page.querySelector(".dictation-groups").querySelectorAll("button").find(button => button.textContent === "Voice commands");
    assert.ok(!commandNav().disabled);
    commandNav().click(); await tick();
    const workPage = () => page.querySelectorAll(".dictation-history").find(element => !element.hidden);
    assert.equal(workPage().querySelector("h2").textContent, "Voice commands");
    workPage().querySelectorAll("button").find(button=>button.textContent==="Command settings").click();
    assert.equal(settingsRoutes.at(-1),"dictationcommands","Command settings opens its own configuration directly");
    const commandSearch = workPage().querySelector(".dictation-search");
    assert.ok(workPage().classList.contains("command-view-recent"), "Commands opens with recent outcomes");
    assert.ok(workPage().querySelector('.command-explore').hidden);
    workPage().querySelectorAll('button').find(button=>button.textContent==='Explore and test').click();
    assert.ok(!workPage().querySelector('.command-explore').hidden);
    const examplesQuery = workPage().querySelector('[data-setting="command-example-search"]');
    examplesQuery.value = "Obsidian"; examplesQuery.fire("input");
    const examplesScope = workPage().querySelector('[data-setting="command-example-scope"]');
    examplesScope.value = "apps"; examplesScope.fire("change");
    commandSearch.value = "Keep this command search"; commandSearch.fire("input");
    workPage().querySelector("details").open = true;
    page.querySelector(".dictation-groups").querySelectorAll("button").find(button => button.textContent === "Dictionary").click();
    commandNav().click(); await tick();
    nest.open("chat"); nest.open("dictation"); await tick();
    assert.equal(workPage().querySelector("h2").textContent, "Voice commands", "Tab handoffs retain the command work page");
    assert.equal(workPage().querySelector(".dictation-search"), commandSearch);
    assert.equal(workPage().querySelector('[data-setting="command-example-search"]').value, "Obsidian", "Examples retain their query across navigation");
    assert.equal(workPage().querySelector('[data-setting="command-example-scope"]').value, "apps", "Examples retain their own scope independently of command history");
    assert.equal(commandSearch.value, "Keep this command search");
    assert.equal(workPage().querySelector("details").open, true);
    const commandPhrase = workPage().querySelector('[data-setting="command-check-phrase"]');
    commandPhrase.value = "open project Alpha"; commandPhrase.fire("input");
    workPage().querySelector('[data-setting="command-check-submit"]').click(); await tick();
    nest.view({ ...view, sessions: [{ ...session, step: "More progress" }] });
    assert.ok(workPage().querySelector('.voice-command-check').textContent.includes("Focus session"), "Nest keeps results through ordinary progress");
    nest.view({ ...view, sessions: [] });
    assert.ok(workPage().querySelector('.voice-command-check').textContent.includes("Command targets changed"), "Nest view events invalidate departed targets");
    assert.equal(commandPhrase.value, "open project Alpha");
    nest.view(view);
    assert.ok(!actions.includes("dictation:again") && !actions.includes("dictation:clear"));
    await nest.flushState();
    assert.equal(place, "dictation-commands", "Native navigation keeps the exact selected work page");
    await mount(false);
    assert.equal(nest.current(), "dictation-commands", "Recreating the Nest restores Commands instead of History");
    assert.equal(workPage().querySelector("h2").textContent, "Voice commands");
    page.querySelector(".dictation-groups").querySelectorAll("button").find(button => button.textContent === "Snippets").click();
    await nest.flushState();
    assert.equal(place, "dictation-snippets", "An internal sidebar selection updates the native destination");
    nest.setFull(true); nest.setFull(false);
    assert.equal(nest.current(), "dictation-snippets", "Room/Full changes keep the work-page identity");
    await mount(false);
    assert.equal(nest.current(), "dictation-snippets");
    assert.equal(page.querySelectorAll(".your-words")[0].hidden, true);
    assert.equal(page.querySelectorAll(".your-words")[1].hidden, false);
    nest.open("dictation-dictionary"); await nest.flushState();
    await mount(false);
    assert.equal(nest.current(), "dictation-dictionary");
    assert.equal(page.querySelectorAll(".your-words")[0].hidden, false);
    assert.equal(page.querySelectorAll(".your-words")[1].hidden, true);
    nest.open("dictation-statistics"); await tick();
    assert.equal(nest.current(), "dictation-statistics", "Activity keeps the single statistics owner");
    await nest.flushState();
    assert.equal(place, "dictation-statistics", "Statistics navigation survives the Room/Full handoff");
    nest.open("connections"); await nest.flushState();
    assert.equal(connectionPlace.picked, row.item); assert.equal(connectionPlace.repo, "org/alpha");
    assert.deepEqual(view, originalView, "Layouts retain the same selected session/run/request owner");
    assert.deepEqual(actions, [], "Transitions never send, start/stop a run, answer, merge or change selection");
    page.remove(); fsm.setNestOpen(false); fsm.setNestHolds(false); machine.unpin(0);
  }
}
console.log("check-surface-continuity: ok (480/760/900/1180, Island/Panel/Quiet, Room/Full/Quick/Mini, failed save/retry, saved recreation, minimize/restore, Zeca off, source/draft/files/filters/connection/owner, no actions)");

// A retained search field filters the whole local list, including entries past the first page.
const requests = [], opened = [];
let recentBusy = false;
const recent = createRecent({ list: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
  open: id => opened.push(id), fresh: () => opened.push("fresh"), busy: () => recentBusy });
document.body.replaceChildren(recent.element);
const now = new Date();
const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
const rows = Array.from({ length: 35 }, (_, i) => ({ id: i, title: i === 34 ? "Old login failure" : `Conversation ${i}`, label: i === 34 ? "Codex" : "API", folder: i === 34 ? "/work/legacy" : "/work/current", updatedMs: i === 34 ? yesterday.getTime() : now.getTime() - i * 1000, current: i === 0 }));
recent.refresh();
assert.ok(recent.element.textContent.includes("Loading"));
requests.at(-1).resolve(rows); await tick();
assert.equal(recent.element.querySelectorAll(".nest-recent-row").length, 30);
assert.ok(recent.element.querySelector('[aria-current="true"]'));
const search = recent.element.querySelector("input"); search.value = "legacy"; search.focus(); search.fire("input");
assert.equal(recent.element.querySelectorAll(".nest-recent-row").length, 1);
assert.ok(recent.element.textContent.includes("Yesterday"));
assert.equal(document.activeElement, search);
recent.element.querySelector(".nest-recent-row").fire("click"); assert.deepEqual(opened, [34]);
search.value = "Codex"; search.fire("input"); assert.equal(recent.element.querySelectorAll(".nest-recent-row").length, 1);
search.value = "missing"; search.fire("input"); assert.ok(recent.element.textContent.includes("No conversations match"));
search.value = "legacy"; search.fire("input");
recent.refresh(); requests.at(-1).reject(new Error("Offline")); await tick();
assert.ok(recent.element.textContent.includes("The last loaded list may be out of date"));
assert.ok(recent.element.textContent.includes("Old login failure"));
assert.equal(search.value, "legacy"); assert.equal(document.activeElement, search);
const recreatedRecent = createRecent({ list: async () => rows, open() {}, fresh() {}, busy: () => false });
assert.equal(recreatedRecent.element.querySelector("input").value, "legacy", "Closing and recreating Nest keeps the local history search");
const stableRetry=recent.element.querySelector(".nest-recent-status").querySelector("button");
search.fire("input");
assert.equal(recent.element.querySelector(".nest-recent-status").querySelector("button"),stableRetry,"Filtering does not recreate an unchanged error notice");
stableRetry.focus();
recent.element.querySelector(".nest-recent-status").querySelector("button").fire("click");
document.activeElement=document.body;
assert.equal(recent.element.querySelector(".nest-recent-status").querySelector("button").disabled, true);
requests.at(-1).reject(new Error("Still offline"));await tick();
assert.equal(document.activeElement,recent.element.querySelector(".nest-recent-status").querySelector("button"),"A failed retry restores focus to Retry");
document.activeElement.fire("click");document.activeElement=document.body;
requests.at(-1).resolve(rows); await tick();
assert.equal(document.activeElement,search,"A successful retry returns to search when Retry disappears");
assert.ok(!recent.element.textContent.includes("The last loaded list"));
recentBusy = true; recent.refresh(); requests.at(-1).resolve(rows); await tick();
const recentBusyNotice=recent.element.querySelector(".nest-recent-busy");
assert.equal(recentBusyNotice.hidden,false);assert.equal(recentBusyNotice.getAttribute("role"),"status");
assert.ok(recentBusyNotice.textContent.includes("current action"));assert.ok(!recentBusyNotice.textContent.includes("Zeca"),"The shared Recent view also serves specialist conversations");
assert.equal(recent.element.querySelector(".nest-new-chat").disabled,true);
assert.equal(search.value,"legacy","Busy feedback preserves the user's filter");
recent.element.querySelector(".nest-recent-row").fire("click");
assert.deepEqual(opened, [34], "Even an old row cannot switch conversations during a turn");
recentBusy = false; search.value = ""; search.fire("input");
assert.equal(recent.element.querySelector(".nest-recent-busy"),recentBusyNotice,"Updates retain one live-status node");
assert.equal(recentBusyNotice.hidden,true);assert.equal(recent.element.querySelector(".nest-new-chat").disabled,false);
// By project (section 4): each folder heads its conversations, the latest five shown, with a new
// conversation there beside its name; the choice is kept.
{
  const started = [];
  const grouped = createRecent({ list: async () => rows, open() {}, fresh() {}, freshIn: folder => started.push(folder), busy: () => false });
  document.body.replaceChildren(grouped.element);
  grouped.refresh(); await tick();
  grouped.element.querySelector(".nest-recent-grouping").children.find(b => b.textContent === "By project").fire("click");
  const heads = [...grouped.element.querySelectorAll(".nest-recent-project")].map(h => h.textContent);
  assert.deepEqual(heads, ["current", "legacy"], "a group per folder, the latest used first");
  assert.equal(grouped.element.querySelectorAll(".nest-recent-row").length, 6, "five of current's, legacy's one");
  grouped.element.querySelector(".nest-recent-project-new").fire("click");
  assert.deepEqual(started, ["/work/current"]);
  grouped.element.querySelector(".nest-recent-project-more").fire("click");
  assert.equal(grouped.element.querySelectorAll(".nest-recent-row").length, 35, "more shows the rest of that project");
  const again = createRecent({ list: async () => rows, open() {}, fresh() {}, busy: () => false });
  again.refresh(); await tick();
  assert.ok(again.element.querySelector(".nest-recent-project"), "the grouping is kept");
  // A project is pinned (it leads) or archived (out of the list, under its own heading), by a
  // button on its heading; its conversations are not touched and a search still finds them.
  const kept = new Map(), changes = [];
  const marked = createRecent({ list: async () => rows, open() {}, fresh() {}, busy: () => false, projects: {
    read: async () => [...kept].map(([root, m]) => ({ root, ...m })),
    mark: async (root, change) => { changes.push([root, change]); kept.set(root, { pinned: false, archived: false, ...change }); },
  } });
  document.body.replaceChildren(marked.element);
  marked.refresh(); await tick(); await tick();
  const headsOf = () => [...marked.element.querySelectorAll(".nest-recent-project")].map(h => h.textContent);
  const act = label => [...marked.element.querySelectorAll(".nest-recent-project-act")].find(b => b.attributes["aria-label"] === label);
  assert.deepEqual(headsOf(), ["current", "legacy"]);
  act("Pin legacy").fire("click"); await tick(); await tick();
  assert.deepEqual(changes.at(-1), ["/work/legacy", { pinned: true }]);
  assert.deepEqual(headsOf(), ["legacy", "current"], "a pinned project leads");
  assert.equal(act("Unpin legacy").attributes["aria-pressed"], "true");
  act("Archive current").fire("click"); await tick(); await tick();
  assert.deepEqual(headsOf(), ["legacy"], "an archived project leaves the list");
  const archivedToggle = marked.element.querySelector(".nest-recent-archived-projects");
  assert.equal(archivedToggle.textContent, "1 archived project");
  assert.equal(archivedToggle.attributes["aria-expanded"], "false");
  archivedToggle.fire("click");
  assert.deepEqual(headsOf(), ["legacy", "current"], "its heading shows when asked for");
  act("Bring current back").fire("click"); await tick(); await tick();
  assert.deepEqual(changes.at(-1), ["/work/current", { archived: false }]);
  assert.equal(marked.element.querySelector(".nest-recent-archived-projects"), null);
  again.element.querySelector(".nest-recent-grouping").children.find(b => b.textContent === "By day").fire("click");
  document.body.replaceChildren(recent.element);
}
// Section 4, step 8: deleting a conversation in a worktree Vults made offers to remove that
// worktree too, unticked; a worktree of the user's, or one another conversation works in, is not.
{
  const removed = [], trees = [];
  let dirty = false;
  const now = Date.now();
  const listed = [
    { id: 1, title: "In a worktree", label: "Claude", folder: "/w/app-ab12cd", updatedMs: now, current: false, worktree: true },
    { id: 2, title: "Mine", label: "Claude", folder: "/w/app-mine", updatedMs: now - 1, current: false, worktree: false },
    { id: 3, title: "Shared one", label: "Claude", folder: "/w/app-zz", updatedMs: now - 2, current: false, worktree: true },
    { id: 4, title: "Shared two", label: "Claude", folder: "/w/app-zz", updatedMs: now - 3, current: false, worktree: true },
    { id: 5, title: "Dirty", label: "Claude", folder: "/w/app-dirty", updatedMs: now - 4, current: false, worktree: true },
  ];
  const r = createRecent({ list: async () => listed.filter(x => !removed.includes(x.id)), open() {}, fresh() {}, busy: () => false,
    remove: async id => { removed.push(id); return true; },
    removeWorktree: async path => { trees.push(path); if (dirty) throw "The worktree has uncommitted changes, so it stays. Commit or discard them first."; } });
  document.body.replaceChildren(r.element);
  r.refresh(); await tick();
  const confirm = async id => {
    r.element.querySelector(`[data-recent-focus="menu:${id}"]`).fire("click");
    r.element.querySelector(`[data-recent-focus="delete:${id}"]`).fire("click");
    await tick();
    return r.element.querySelector(".nest-recent-confirm");
  };
  let box = await confirm(2);
  assert.equal(box.querySelector(".nest-recent-worktree"), null, "a worktree of the user's is never offered");
  box.querySelectorAll("button").find(b => b.textContent === "Keep").fire("click");
  box = await confirm(3);
  assert.equal(box.querySelector(".nest-recent-worktree"), null, "nor one another conversation works in");
  box.querySelectorAll("button").find(b => b.textContent === "Keep").fire("click");
  box = await confirm(1);
  const tick1 = box.querySelector(".nest-recent-worktree-box");
  assert.ok(tick1 && !tick1.checked, "offered, unticked");
  assert.ok(box.textContent.includes("Also remove its worktree, /w/app-ab12cd, if nothing in it is uncommitted. Its branch stays."));
  tick1.checked = true; tick1.fire("change");
  box.querySelectorAll("button").find(b => b.textContent === "Delete").fire("click");
  await tick(); await tick();
  assert.deepEqual([removed, trees], [[1], ["/w/app-ab12cd"]], "the conversation goes, then its worktree");
  assert.ok(r.element.textContent.includes("The worktree /w/app-ab12cd was removed; its branch stays."));
  dirty = true;
  box = await confirm(5);
  box.querySelector(".nest-recent-worktree-box").checked = true;
  box.querySelector(".nest-recent-worktree-box").fire("change");
  box.querySelectorAll("button").find(b => b.textContent === "Delete").fire("click");
  await tick(); await tick();
  assert.deepEqual(removed, [1, 5]);
  assert.ok(r.element.textContent.includes("The worktree has uncommitted changes, so it stays."), "a worktree with changes is kept, and said");
  // T3: *Name again* for every engine a title is asked of (Claude Code, Codex, an API provider),
  // never for an ACP agent's conversation.
  const engines = ["claude", "codex", "api", "acp:opencode"];
  const n = createRecent({ list: async () => engines.map((provider, i) => ({ id: i + 1, title: provider, label: provider, provider, folder: "/w/named", updatedMs: now - i, current: false })),
    open() {}, fresh() {}, busy: () => false, rename: async () => true, retitle: async () => "Named" });
  document.body.replaceChildren(n.element);
  n.refresh(); await tick();
  const offered = engines.filter((_, i) => { const id = i + 1;
    n.element.querySelector(`[data-recent-focus="menu:${id}"]`).fire("click");
    return !!n.element.querySelector(`[data-recent-focus="retitle:${id}"]`);
  });
  assert.deepEqual(offered, ["claude", "codex", "api"], "Name again follows the engines titles are asked of");
  document.body.replaceChildren(recent.element);
}
let showMore = recent.element.querySelectorAll("button").find(n => n.textContent === "Show more");
showMore.focus();
recent.refresh(); requests.at(-1).resolve(rows); await tick();
showMore = recent.element.querySelectorAll("button").find(n => n.textContent === "Show more");
assert.equal(document.activeElement, showMore, "A refresh retains focus on Show more");
showMore.fire("click");
assert.equal(document.activeElement, recent.element.querySelectorAll(".nest-recent-row")[30], "Expanding focuses the first newly revealed conversation");
search.value = "missing"; search.fire("input");
recent.element.querySelectorAll("button").find(n => n.textContent === "Clear filters").focus();
recent.refresh(); requests.at(-1).resolve(rows); await tick();
const clearFilters = recent.element.querySelectorAll("button").find(n => n.textContent === "Clear filters");
assert.equal(document.activeElement, clearFilters, "A refresh retains focus on Clear filters");
clearFilters.fire("click");
assert.equal(document.activeElement, search); assert.equal(search.value, "");
showMore = recent.element.querySelectorAll("button").find(n => n.textContent === "Show more");
showMore.focus(); recent.refresh(); requests.at(-1).resolve(rows.slice(0, 2)); await tick();
assert.equal(document.activeElement, search, "If pagination disappears, focus returns to search");
recent.refresh(); requests.at(-1).resolve(rows); await tick();
recent.element.querySelectorAll("button").find(n => n.textContent === "Show more").fire("click");
assert.equal(recent.element.querySelectorAll(".nest-recent-row").length, 35);
recent.refresh(); const olderRequest = requests.at(-1); recent.refresh();
requests.at(-1).resolve(rows); await tick(); olderRequest.reject(new Error("Obsolete")); await tick();
assert.ok(!recent.element.textContent.includes("The last loaded list"));
const disappearingRow=recent.element.querySelectorAll(".nest-recent-row")[0];disappearingRow.focus();
recent.refresh();requests.at(-1).resolve(rows.filter(row=>String(row.id)!==disappearingRow.dataset.conversation));await tick();
assert.equal(document.activeElement,search,"A removed focused conversation returns to search");
const anotherRow=recent.element.querySelectorAll(".nest-recent-row")[0];anotherRow.focus();
recent.refresh();const independentInput=new Element("input");document.body.append(independentInput);independentInput.focus();
requests.at(-1).resolve(rows);await tick();
assert.equal(document.activeElement,independentInput,"A late read never takes focus back from another control");
console.log("check-surface-continuity: Recent local search, date groups, pagination, busy guard, retained query/focus, stale list/retry and response ordering");

// Only the explicit second click merges; updates and retry never perform this action.
window.innerWidth = 480;
const polls = [], merges = [];
const connections = createConnections({ status: async () => [], refresh: () => new Promise((resolve, reject) => polls.push({ resolve, reject })),
  onMerged() {}, merge: async (...args) => { merges.push(args); }, settings() {}, open() {}, zeca: () => null });
const mergeRow = { ...row, group: "yours", checks: "passing", merge: true,
  facts: { ...row.facts, runs: [{ name: "CI", state: "passed" }] } };
const gitlabUI = createConnections({ status: async () => [], refresh: async () => {},
  onMerged() {}, merge: async () => { throw Error("GitLab must stay read only"); }, settings() {}, open() {}, zeca: () => null });
gitlabUI.update({ boards: [{ connector: "gitlab", rows: [{ ...mergeRow, name: "app!7", item: "mr:alice:team/app!7:item", merge: false }] }] });
await tick();
assert.ok(gitlabUI.element.textContent.includes("Merge requests"));
assert.ok(gitlabUI.element.textContent.includes("Your merge requests"));
assert.ok(!gitlabUI.element.textContent.includes("Squash and merge"));
assert.ok(gitlabUI.element.querySelector('[data-fid="tab:runs"]'));
assert.ok(gitlabUI.element.querySelector('[data-fid="tab:rels"]'));
assert.ok(gitlabUI.element.textContent.includes("Pipelines"));
assert.equal(gitlabUI.element.querySelector('.nest-add'),null,'Off connectors do not consume the active board detail area');
assert.ok(gitlabUI.element.querySelector('[data-fid="act:manage"]'),'Managing other connections stays available');
console.log("check-surface-continuity: GitLab uses merge-request/pipeline labels and keeps mutations disabled");
const giteaUI = createConnections({ status: async () => [], refresh: async () => {},
  onMerged() {}, merge: async () => { throw Error("Gitea must stay read only"); }, settings() {}, open() {}, zeca: () => null });
giteaUI.update({ boards: [{ connector: "gitea", rows: [{ ...mergeRow, name: "app#7", item: "gitea:generation:alice:yours:team/app#7:item", merge: false, checks: null, review: null }] }] });
await tick();
assert.ok(giteaUI.element.textContent.includes("Pull requests"));
assert.ok(!giteaUI.element.textContent.includes("Squash and merge"));
assert.ok(giteaUI.element.querySelector('[data-fid="tab:runs"]'));
assert.ok(giteaUI.element.querySelector('[data-fid="tab:rels"]'));
console.log("check-surface-continuity: Gitea exposes Actions and Releases while keeping mutations disabled");
connections.update({ boards: [{ connector: "github", rows: [mergeRow] }] });
document.body.replaceChildren(connections.element); await tick();
connections.element.querySelector(".conn-row").fire("click");
const at = id => connections.element.querySelector(`[data-fid="act:${id}"]`);
assert.ok(connections.element.querySelector(".conn-check-summary").textContent.includes("1 of 1 passed"));
assert.equal(connections.element.querySelector(".conn-technical").contains(at("merge")), false);
at("merge").fire("click"); assert.equal(merges.length, 0);
at("merge-cancel").fire("click"); assert.equal(merges.length, 0);
at("merge").fire("click"); const confirmation = at("merge-yes"); confirmation.fire("click"); confirmation.fire("click");
await tick(); assert.equal(merges.length, 1, "A stale confirmation cannot submit a duplicate merge");
at("refresh").fire("click"); at("refresh").fire("click"); assert.equal(polls.length, 1);
assert.equal(at("refresh").getAttribute("aria-busy"), "true");
polls[0].reject(new Error("Offline")); await tick();
assert.ok(connections.element.textContent.includes("Connections could not update"));
at("refresh").fire("click"); polls[1].resolve(); await tick();
assert.ok(!connections.element.textContent.includes("Connections could not update"));
assert.equal(merges.length, 1);
console.log("check-surface-continuity: Connections check/action hierarchy, explicit merge/cancel, duplicate guards, refresh error/retry");

const memoryReads = [], memoryWrites = [], decisions = [];
const memory = createMemory({ load: () => new Promise((resolve, reject) => memoryReads.push({ resolve, reject })),
  decide: (...args) => new Promise((resolve, reject) => { memoryWrites.push(args); decisions.push({ resolve, reject }); }),
  undo: async id => { memoryWrites.push(["undo", id]); } });
const memoryHost = new Element("aside"); memoryHost.append(memory.element); document.body.replaceChildren(memoryHost);
let memoryView = { on: true, files: [{ place: "user", path: "/memory/user.md", facts: ["Prefers short answers"], used: 90, limit: 100 }],
  pending: [{ id: 7, op: "replace", place: "user", folder: "/work/alpha", old: "Short answers", new: "Concise answers with evidence", reason: "Your preference", source: "tool" }],
  history: [{ id: "ours", message: "Remember preference", by: "you", seconds: 1 }, { id: "external", message: "Manual edit", by: "other", seconds: 2 }],
  accepted: 1, rejected: 0, night: { day: "2026-10-15", debrief: "Yesterday's review" } };
const memoryButton = id => memory.element.querySelector(`[data-fid="${id}"]`);
memory.refresh(); assert.ok(memory.element.textContent.includes("Loading"));
memoryReads.at(-1).resolve(memoryView); await tick();
assert.ok(memory.element.textContent.indexOf("Waiting for you") < memory.element.textContent.indexOf("Yesterday's review"));
assert.ok(memory.element.textContent.includes("Current memoryShort answers"));
assert.ok(memory.element.textContent.includes("Proposed memoryConcise answers"));
assert.equal(memory.element.querySelectorAll(".memory-commit").filter(n => n.querySelector("button")).length, 1, "External edits never acquire Undo");
const fileDisclosure = memory.element.querySelector(".memory-file"); fileDisclosure.open = false;
memory.element.querySelector(".memory-history").open = true;
memoryHost.scrollTop = 140;
memory.refresh(); memoryReads.at(-1).resolve(memoryView); await tick();
assert.equal(memory.element.querySelector(".memory-file").open, false);
assert.equal(memory.element.querySelector(".memory-history").open, true);
assert.equal(memoryHost.scrollTop, 140);
assert.deepEqual(memoryWrites, [], "Loading and disclosing memory never accepts or reverts a change");
memoryButton("accept:7").focus(); memoryButton("accept:7").fire("click"); document.activeElement = document.body; await tick();
assert.deepEqual(memoryWrites, [[7, true]]);
assert.equal(memoryButton("reject:7").disabled, true);
memoryButton("reject:7").fire("click"); await tick(); assert.equal(memoryWrites.length, 1);
memory.refresh(); memoryReads.at(-1).resolve(memoryView); await tick();
assert.equal(memoryButton("accept:7").disabled, true, "An external refresh cannot unlock a pending decision");
decisions[0].reject("Cannot save this memory."); await tick(); memoryReads.at(-1).resolve(memoryView); await tick();
assert.ok(memory.element.textContent.includes("Cannot save this memory."));
assert.ok(memory.element.textContent.includes("Could not confirm the memory change."));
assert.equal(Boolean(memory.element.querySelector(".view-state-detail").open),false,"Technical mutation detail starts collapsed");
const writesBeforeReview = memoryWrites.length;
assert.equal(document.activeElement, memoryButton("accept:7"), "The pending action regains focus after a failed write");
memoryButton("review-memory").focus();memoryButton("review-memory").fire("click");document.activeElement=document.body; await tick(); memoryReads.at(-1).resolve(memoryView); await tick();
assert.equal(memoryWrites.length,writesBeforeReview,"Refreshing after an uncertain result never repeats a mutation");
assert.equal(memoryButton("accept:7").disabled, false);
assert.equal(document.activeElement, memoryButton("review-memory"), "Refreshing retains focus on the read-only recovery action");
memory.refresh(); memoryReads.at(-1).reject(new Error("Offline")); await tick();
assert.ok(memory.element.textContent.includes("The last loaded view may be out of date"));
assert.ok(memory.element.textContent.includes("Concise answers"));
assert.ok(memory.element.textContent.includes("Cannot save this memory."));
assert.equal(memoryButton("accept:7").disabled,true,"Stale memory cannot be changed before a successful refresh");
memoryButton("review-memory").fire("click"); assert.equal(memoryButton("review-memory").disabled, true);
memoryReads.at(-1).resolve(memoryView); await tick();
assert.ok(!memory.element.textContent.includes("The last loaded view"));
memoryButton("accept:7").focus(); memoryButton("accept:7").fire("click"); document.activeElement = document.body; await tick();
memoryView = { ...memoryView, pending: [] }; decisions[1].resolve(); await tick(); memoryReads.at(-1).resolve(memoryView); await tick();
assert.equal(memoryButton("accept:7"), null); assert.equal(document.activeElement.className, "memory-heading");
assert.ok(memory.element.textContent.includes("Memory updated."));
memory.refresh(); const obsolete = memoryReads.at(-1); memory.refresh();
memoryReads.at(-1).resolve(memoryView); await tick(); obsolete.reject(new Error("Obsolete")); await tick();
assert.ok(!memory.element.textContent.includes("The last loaded view"));
memoryButton("undo:ours").fire("click"); await tick(); memoryReads.at(-1).resolve(memoryView); await tick();
assert.ok(memory.element.textContent.includes("Memory change undone."));
const memoryRoutes = [];
const disabledMemory = createMemory({ load:async()=>({on:false}), decide:async()=>{throw Error("Unexpected mutation");},undo:async()=>{throw Error("Unexpected mutation");} },()=>memoryRoutes.push("chatmemory"));
disabledMemory.refresh();await tick();
disabledMemory.element.querySelector('[data-fid="memory-settings"]').fire("click");
assert.deepEqual(memoryRoutes,["chatmemory"],"Memory off offers explicit navigation, never automatic activation");
let undoFailed=true;const uncertainUndos=[];
const undoMemory=createMemory({load:async()=>memoryView,decide:async()=>{},undo:async id=>{uncertainUndos.push(id);if(undoFailed)throw Error("Unknown undo result");}});
undoMemory.refresh();await tick();
undoMemory.element.querySelector('[data-fid="undo:ours"]').fire("click");await tick();await tick();
assert.ok(undoMemory.element.textContent.includes("Could not confirm the undo."));
undoMemory.element.querySelector('[data-fid="review-memory"]').fire("click");await tick();
assert.deepEqual(uncertainUndos,["ours"],"An uncertain undo is never replayed by recovery");
undoFailed=false;undoMemory.element.querySelector('[data-fid="undo:ours"]').fire("click");await tick();await tick();
assert.ok(undoMemory.element.textContent.includes("Memory change undone."));
const rejectedMemory=createMemory({load:async()=>({...memoryView,pending:[{id:9,op:"add",place:"user",old:"",new:"An unaccepted proposal",source:"tool"}]}),decide:async(_id,accept)=>{assert.equal(accept,false);},undo:async()=>{}});
rejectedMemory.refresh();await tick();rejectedMemory.element.querySelector('[data-fid="reject:9"]').fire("click");await tick();await tick();
assert.ok(rejectedMemory.element.textContent.includes("Memory proposal declined."));
assert.ok(!rejectedMemory.element.textContent.includes("Memory updated."),"Declining a proposal never claims to have changed remembered facts");
console.log("check-surface-continuity: Memory proposal/fact/history hierarchy, explicit decisions, pending guard across refresh, stale/error/retry, retained disclosures/scroll/focus and response ordering");

// Connections searches the loaded snapshot and retains both reading panes through a poll.
storage.delete("vults.connections-query");
window.innerWidth = 1180;
const connectionReads = [], connectionEffects = [];
const connectionUI = createConnections({ status: () => new Promise((resolve, reject) => connectionReads.push({ resolve, reject })),
  refresh: async () => { connectionEffects.push("refresh"); }, onMerged() {}, merge: async () => { connectionEffects.push("merge"); },
  open: () => connectionEffects.push("open"), settings: () => connectionEffects.push("settings"), zeca: () => null });
const second = { ...row, item: "org/beta#9", name: "org/beta#9", title: "An old useful result", facts: { ...row.facts, repo: "org/beta", branch: "fix/needle", author: "river" } };
let connectionView = { boards: [{ connector: "github", rows: [mergeRow, second] }] };
const healthy = [{ id: "github", enabled: true, lastOk: Date.now() / 1000, error: null, watching: 2, overBudget: false }];
const cHost = new Element("main"); cHost.append(connectionUI.element); document.body.replaceChildren(cHost);
connectionUI.update(connectionView); connectionReads.at(-1).resolve(healthy); await tick();
const cAt = id => connectionUI.element.querySelector(`[data-fid="${id}"]`);
assert.equal(connectionUI.element.querySelectorAll(".conn-rail-head").filter(h => h.textContent.includes("GitHub")).length, 1, "The connector is named once, in the rail, with its mark");
assert.ok(connectionUI.element.querySelectorAll(".conn-rail-head").find(h => h.classList.contains("on"))?.querySelector(".conn-ring"), "The chosen connection shows its sync ring");
assert.equal(connectionUI.element.querySelectorAll('[data-fid="act:manage"]').length, 1);
const cSearch = connectionUI.element.querySelector(".conn-search");
assert.equal(cSearch.getAttribute("aria-label"), "Search connections");
cSearch.focus(); cSearch.value = "needle"; cSearch.fire("input");
assert.equal(connectionUI.element.querySelectorAll(".conn-row").length, 1);
assert.equal(connectionUI.element.querySelector(".conn-row").getAttribute("aria-current"), "true");
assert.equal(document.activeElement, cSearch);
assert.ok(connectionUI.element.textContent.includes("Results: 1 of 2"));
cSearch.value = "@missing"; cSearch.fire("input");
assert.ok(connectionUI.element.textContent.includes("No items match your search"));
assert.equal(connectionUI.element.querySelector(".conn-detail"), null);
connectionUI.element.querySelectorAll("button").find(b => b.textContent === "Clear filters").fire("click");
assert.equal(cSearch.value, ""); assert.equal(document.activeElement, cSearch);
cAt("act:repo").value = "org/beta"; cAt("act:repo").fire("change");
assert.equal(connectionUI.element.querySelectorAll(".conn-row").length, 1);
cAt("act:repo").value = ""; cAt("act:repo").fire("change");
cAt("row:org/alpha#7").fire("click");
assert.equal(connectionUI.element.querySelector(".conn-check-list").open, true, "Checks are visible on the initial triage view");
const detailBefore = connectionUI.element.querySelector(".conn-detail");
assert.ok(nodes(detailBefore).indexOf(cAt("act:merge")) < nodes(detailBefore).indexOf(cAt("act:checks")), "Actions precede an arbitrarily long check list");
connectionUI.element.querySelector(".conn-list").scrollTop = 120;
detailBefore.scrollTop = 75; cAt("act:technical").parentElement.open = true;
connectionUI.redraw();
assert.equal(connectionUI.element.querySelector(".conn-list").scrollTop, 120);
assert.equal(connectionUI.element.querySelector(".conn-detail").scrollTop, 75);
assert.equal(cAt("act:technical").parentElement.open, true);
connectionView = { boards: [{ connector: "github", rows: [{ ...mergeRow, checks: "failing", review: "approved", merge: false,
  facts: { ...mergeRow.facts, runs: [{ name: "Fine", state: "passed" }, { name: "Very long failed check name", state: "failed" }] } }, second] }] };
connectionUI.update(connectionView); connectionReads.at(-1).resolve(healthy); await tick();
assert.equal(connectionUI.element.querySelector(".conn-check-list").open, true, "Newly failing checks become visible even after success was collapsed");
assert.equal(cAt("row:org/alpha#7").querySelector(".conn-tag").textContent, "Very long failed check name failed", "A review approval cannot conceal failing checks, named by the one that failed");
assert.ok(connectionUI.element.querySelector(".conn-check").classList.contains("failed"));
const checkOverview = cAt("row:org/alpha#7").querySelector(".conn-check-bar");
assert.equal(checkOverview.children.length, 2);
assert.equal(checkOverview.children[0].className, "failed", "The list exposes failing checks first, like the detail");
assert.ok(checkOverview.getAttribute("aria-label").includes("Very long failed check name: failed"));
assert.ok(checkOverview.getAttribute("aria-label").includes("Fine: passed"), "The visual overview also exposes named states without color");

assert.equal(cAt("act:merge"), null, "Only the real row offers merge");
const matrix = [...Array.from({ length: 20 }, (_, i) => ({ name: `Build ${i}`, state: "passed" })),
  { name: "Final failure", state: "failed" }, { name: "Still running", state: "running" },
  { name: "Queued", state: "waiting" }, { name: "Optional", state: "skipped" }];
const matrixOrder = matrix.map(run => run.name);
connectionView = { boards: [{ ...connectionView.boards[0], rows: [{ ...connectionView.boards[0].rows[0], facts: { ...connectionView.boards[0].rows[0].facts, runs: matrix } }, second] }] };
connectionUI.update(connectionView); connectionReads.at(-1).resolve(healthy); await tick();
const matrixBar = cAt("row:org/alpha#7").querySelector(".conn-check-bar");
assert.equal(matrixBar.children.filter(node => node.tag === "i").length, 12);
assert.equal(matrixBar.children[0].className, "failed");
assert.equal(matrixBar.children[1].className, "running");
assert.equal(matrixBar.children[2].className, "waiting");
assert.equal(matrixBar.querySelector("small").textContent, "+12");
assert.ok(matrixBar.title.includes("Optional: skipped"));
assert.deepEqual(matrix.map(run => run.name), matrixOrder, "Rendering never sorts the connector snapshot in place");
assert.equal(cAt("row:org/beta#9").querySelector(".conn-check-bar"), null, "No check data never invents a passing overview");
connectionUI.element.querySelector(".conn-check-list").open = false; connectionUI.redraw();
assert.equal(connectionUI.element.querySelector(".conn-check-list").open, false, "Manual disclosure choice survives an unchanged status");
const outsideControl = new Element("button"); outsideControl.dataset.fid = "act:open"; document.body.append(outsideControl); outsideControl.focus();
connectionUI.redraw(); assert.equal(document.activeElement, outsideControl, "A poll cannot steal focus from another region");
cSearch.value = "river"; cSearch.fire("input"); assert.equal(connectionUI.element.querySelectorAll(".conn-row").length, 1);
assert.equal(connectionUI.element.querySelector(".conn-list").scrollTop, 0);
connectionUI.refresh(); connectionReads.at(-1).reject(new Error("Status offline")); await tick();
assert.ok(connectionUI.element.textContent.includes("Connection status could not load"));
assert.ok(connectionUI.element.textContent.includes("An old useful result"));
assert.equal(connectionUI.element.querySelector(".conn-search"), cSearch);
cAt("act:status-retry").fire("click"); const obsoleteStatus = connectionReads.at(-1);
cAt("act:status-retry").fire("click"); connectionReads.at(-1).resolve(healthy); await tick();
obsoleteStatus.reject(new Error("Obsolete")); await tick();
assert.equal(connectionUI.element.querySelector(".view-state.error"), null);
assert.deepEqual(connectionEffects, [], "Search, filtering, disclosing and local status retry perform no external action");
window.innerWidth = 480; connectionUI.redraw(); cAt("row:org/beta#9").fire("click");
assert.ok(cAt("act:back-detail"));
connectionUI.element.fire("keydown", { key: "Escape", preventDefault() {}, stopPropagation() {} });
assert.equal(connectionUI.element.querySelector(".conn-detail"), null);
assert.equal(document.activeElement, cAt("row:org/beta#9"));
cSearch.focus(); connectionUI.element.fire("keydown", { key: "Escape", target: cSearch, isComposing: true, preventDefault() {}, stopPropagation() {} });
assert.equal(cSearch.value, "river");
connectionUI.element.fire("keydown", { key: "Escape", target: cSearch, preventDefault() {}, stopPropagation() {} });
assert.equal(cSearch.value, ""); assert.equal(document.activeElement, cSearch);
storage.delete("vults.connections-query");
const unknownReads = [];
const unknownUI = createConnections({ status: () => new Promise((resolve, reject) => unknownReads.push({ resolve, reject })), refresh: async () => {},
  onMerged() {}, merge: async () => {}, open() {}, settings() {}, zeca: () => null });
unknownUI.update({ boards: [] }); unknownReads.at(-1).reject(new Error("Unavailable")); await tick();
assert.equal(unknownUI.element.querySelector(".nest-add"), null, "An unreadable status never claims the connector is off");
unknownUI.element.querySelector('[data-fid="act:status-retry"]').fire("click"); unknownReads.at(-1).resolve(healthy); await tick();
assert.ok(unknownUI.element.querySelector(".conn-waiting"));
assert.equal(unknownUI.element.querySelector('[data-fid="add:github"]'), null, "The enabled GitHub connector is not offered as off");
assert.equal(unknownUI.element.querySelector('[data-fid="add:gitlab"]'), null, "A connector that is off is not listed: turning it on is Settings' job");
assert.ok(!unknownUI.element.textContent.includes("No connection is on"), "One connection on never reads as none");
{
  // None on: one way to Settings instead of every connector there could be.
  let opened = 0;
  const noneUI = createConnections({ status: async () => [{ id: "github", enabled: false, lastOk: null, error: null, watching: 0, overBudget: false }],
    refresh: async () => {}, onMerged() {}, merge: async () => {}, open() {}, settings() { opened++; }, zeca: () => null });
  noneUI.update({ boards: [] }); await tick(); await tick();
  assert.ok(noneUI.element.textContent.includes("No connection is on."));
  noneUI.element.querySelector('[data-fid="act:add-connection"]').fire("click");
  assert.equal(opened, 1, "Add a connection opens Settings");
}
console.log("check-surface-continuity: Connections search/filter/empty states, independent scroll, explicit actions, check priority/disclosures, narrow Escape and stale status ordering without side effects");


// Week failures stop loading, keep a known recap and cannot replace a newer read.
const weekReads = [], weekEffects = [];
const weekUI = createWeek({ activity: () => new Promise((resolve, reject) => weekReads.push({ resolve, reject })),
  github: async () => ({ state: "off" }), saveImage: async () => { weekEffects.push("save"); return null; },
  settings: () => weekEffects.push("history-settings"), connectors: () => weekEffects.push("settings") });
const weekPage = weekUI.element.shadowRoot.querySelector(".page");
weekUI.refresh(); assert.ok(weekPage.textContent.includes("Reading the history"));
weekReads[0].reject(new Error("History unavailable")); await tick();
assert.ok(weekPage.textContent.includes("Could not load This week"));
assert.ok(!weekPage.textContent.includes("Reading the history"));
const weekRetry = weekPage.querySelectorAll("button").find(b => b.textContent === "Try again");
weekRetry.focus(); weekRetry.fire("click"); weekRetry.fire("click"); assert.equal(weekReads.length, 2);
const recap = { dictatedWords: 135, history: true, today: "2026-10-15", weeks: ["2026-10-12"], grid: [],
  week: { monday: "2026-10-12", sunday: "2026-10-18", turns: 0, headline: "Known recap", projects: [], days: [0, 0, 0, 0, 0, 0, 0] } };
weekReads[1].resolve(recap); await tick(); assert.ok(weekPage.textContent.includes("Known recap"));
assert.ok(weekPage.textContent.includes("135") && weekPage.textContent.includes("Dictated words"), "Dictation totals remain visible without agent turns");
weekUI.refresh(); weekReads[2].reject(new Error("Stale recap")); await tick();
assert.ok(weekPage.textContent.includes("Known recap")); assert.ok(weekPage.textContent.includes("last loaded view is kept"));
weekUI.refresh(); const oldWeek = weekReads.at(-1); weekUI.refresh(); weekReads.at(-1).resolve(recap); await tick();
oldWeek.reject(new Error("Obsolete")); await tick(); assert.equal(weekPage.querySelector(".view-state.error"), null);
assert.deepEqual(weekEffects, [], "Retrying the recap never clears, exports or changes history settings");
const populatedWeek = { ...recap.week, turns: 4, active_secs: 120, steps: 12, added: 8, removed: 2, files: 2,
  allowed: 0, denied: 0, answered: 0, longest_secs: 60, agents: [["codex", 4]], days: [120, 0, 0, 0, 0, 0, 0] };
weekUI.refresh(); weekReads.at(-1).resolve({ ...recap, week: populatedWeek, previous: { ...populatedWeek, turns: 2, active_secs: 60 } }); await tick();
assert.ok(weekPage.textContent.includes("Too little the week before to compare.") && !weekPage.textContent.includes("compared with the previous week"), "A thin week before is no baseline for a percent");
weekUI.refresh(); weekReads.at(-1).resolve({ ...recap, week: populatedWeek, previous: { ...populatedWeek, turns: 6, active_secs: 60 } }); await tick();
assert.ok(weekPage.textContent.includes("+100% compared with the previous week"));
assert.ok(weekPage.textContent.includes("The previous week's value was zero."));
assert.ok(weekPage.textContent.includes("Turns by agent"));
assert.ok(!weekPage.textContent.includes("Keep a history"), "Activity does not edit retention settings");
weekUI.refresh(); weekReads.at(-1).resolve({ ...recap, week: populatedWeek, previous: { ...populatedWeek, turns: 0 } }); await tick();
assert.ok(weekPage.textContent.includes("No recorded baseline for comparison."));

console.log("check-surface-continuity: Week initial error/retry, retained recap and obsolete read rejection without setting/export actions");

{
  const oldContext = Element.prototype.getContext, oldBlob = Element.prototype.toBlob;
  const blobs = [], saves = [], drawn = [];
  Element.prototype.getContext = function () { return { fillRect() {}, clearRect() {}, beginPath() {}, roundRect() {}, fill() {},
    measureText: text => ({ width: text.length * 10 }), fillText: text => drawn.push(text) }; };
  Element.prototype.toBlob = function (done) { blobs.push(done); };
  try {
    const current = { ...populatedWeek, commands: 2, top_project: "PrivateAlpha", top_agent: null };
    const older = { ...current, monday: "2026-10-05", sunday: "2026-10-11" };
    const panel = createWeek({ activity: async monday => ({ ...recap, weeks: [current.monday, older.monday], week: monday === older.monday ? older : current }),
      github: async () => ({ state: "off" }), settings() {}, connectors() {},
      saveImage: (name, png) => new Promise((resolve, reject) => saves.push({ name, png, resolve, reject })) });
    const page = panel.element.shadowRoot.querySelector(".page");
    const save = () => page.querySelector(".week-export");
    const privacy = () => page.querySelector(".recap-card").querySelector("input");
    panel.refresh(); await tick();
    privacy().checked = true; privacy().fire("change"); await tick();
    const recapText = page.querySelector(".recap-card").textContent;
    for (let i = 0; i < 20; i++) {
      privacy().checked = !privacy().checked; privacy().fire("change"); await tick();
      assert.equal(page.querySelector(".recap-card").textContent, recapText);
      assert.equal(page.querySelector(".recap-card").querySelectorAll(".setting-feedback").length, 0,
        "An export privacy choice never adds setting-save messages");
    }
    const staleButton = save(); staleButton.click(); staleButton.fire("click");
    assert.equal(blobs.length, 1, "Repeated clicks cannot draw or export the image twice");
    assert.equal(save().disabled, true); assert.equal(save().getAttribute("aria-busy"), "true");
    assert.ok(save().textContent.includes("Saving image"));
    assert.equal(privacy().disabled, true, "The displayed privacy choice stays fixed for the in-flight image");
    panel.refresh(); await tick(); assert.equal(save().disabled, true, "Refreshing cannot unlock a pending export");
    page.querySelectorAll("button").find(button => button.getAttribute("aria-label") === "Older week").click(); await tick();
    blobs[0](new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })); await tick(); await tick();
    assert.equal(saves.length, 1);
    assert.equal(saves[0].name, "vults-week-2026-10-12.png", "Navigation never changes the image's captured week");
    assert.deepEqual([...saves[0].png], [1, 2, 3]);
    assert.ok(drawn.every(text => !text.includes("PrivateAlpha")), "The in-flight image honors the captured privacy choice");
    saves[0].resolve("/exports/current.png"); await tick();
    assert.ok(!page.textContent.includes("/exports/current.png"), "An old week's completion cannot appear as the displayed week's export result");
    assert.equal(save().disabled, false); assert.equal(privacy().disabled, false); assert.equal(privacy().checked, true);
    save().click(); blobs[1](null); await tick();
    assert.ok(page.querySelector('[role="alert"]').textContent.includes("Not saved"));
    assert.equal(saves.length, 1, "A failed encoding never opens a save dialog");
    save().click(); blobs[2](new Blob([new Uint8Array([4])])); await tick(); await tick();
    saves[1].reject(new Error("Disk unavailable")); await tick();
    assert.ok(page.querySelector('[role="alert"]').textContent.includes("Disk unavailable"));
    assert.equal(save().disabled, false, "A failed save is retryable");
    save().click(); blobs[3](new Blob([new Uint8Array([5])])); await tick(); await tick();
    saves[2].resolve(null); await tick();
    assert.equal(page.querySelector('[role="alert"]'), null, "Cancelling the save dialog reports no failure or success");
    save().click(); blobs[4](new Blob([new Uint8Array([6])])); await tick(); await tick();
    assert.equal(saves[3].name, "vults-week-2026-10-05.png");
    saves[3].resolve("/exports/older.png"); await tick();
    assert.ok(page.querySelector('[role="status"]').textContent.includes("/exports/older.png"));
    assert.equal(save().disabled, false);
  } finally {
    Element.prototype.getContext = oldContext;
    if (oldBlob) Element.prototype.toBlob = oldBlob; else delete Element.prototype.toBlob;
  }
}
console.log("check-surface-continuity: Week export pending/duplicate guard, retained privacy, captured period, stale-result isolation, encoder/save failure retry, cancellation and accessible success");


assert.deepEqual(NEST_TABS, ["flock", "chat", "specialists", "dictation", "connections", "activity"]);
for (const zeca of [true, false]) {
  const tabs = NEST_TABS.filter(id => id !== "chat" || zeca);
  for (let n = 1; n <= 6; n++) {
    assert.equal(tabByKey({ code: `Digit${n}`, altKey: true }, zeca), tabs[n - 1]);
  }
  const commands = [], routes = [];
  const items = paletteItems({ sessions: [], focus() {}, review() {},
    command: zeca ? text => commands.push(text) : null, tab: id => routes.push(id) });
  assert.ok(!items.some(item => /task|delegate/i.test(item.label)), "No retired entry points remain in the palette");
  for (const item of items) item.run();
  assert.deepEqual(routes, tabs);
  assert.deepEqual(commands, zeca ? ["/continue ", "/remember "] : []);
  // The Nest's palette also finds conversations, starts a new one and opens Settings pages.
  const opened = [], pages = []; let freshCount = 0;
  const more = paletteItems({ sessions: [], focus() {}, review() {}, command: zeca ? () => {} : null, tab() {},
    conversations: [{ id: 7, title: "Build fix", label: "Claude Code" }], open: id => opened.push(id),
    fresh: () => freshCount++, settings: page => pages.push(page) });
  more.find(i => i.label === "Build fix")?.run();
  more.find(i => i.label === "New conversation" && i.hint === "In the Chat")?.run();
  more.find(i => i.label === "Agents" && i.hint === "Settings")?.run();
  assert.deepEqual([opened, freshCount, pages], zeca ? [[7], 1, ["agents"]] : [[], 0, ["agents"]], "conversations and New only with Zeca on; Settings pages always");
  // A Settings page behind a Lab is offered only while that Lab is on.
  const withLabs = labs => paletteItems({ sessions: [], focus() {}, review() {}, command: null, tab() {}, settings() {}, labs });
  assert.ok(!more.some(i => i.label === "Machines") && !withLabs({}).some(i => i.label === "Machines"), "Machines is not in the palette with its Lab off");
  assert.ok(withLabs({ wsl: true }).some(i => i.label === "Machines" && i.hint === "Settings"), "and is with it on");
  // X3: every Settings row of the search index, found by typing, opens Settings at that row.
  const rows = more.filter(i => i.hint.startsWith("Settings · "));
  assert.equal(rows.length, SETTINGS_INDEX.filter(r => r.place !== "machines").length, "each indexed row once, Machines' behind its Lab");
  assert.ok(rows.every(i => i.searchOnly), "rows wait for a query instead of burying the list");
  pages.length = 0;
  rows.find(i => i.label === "Name conversations with a model").run();
  const found = settingsRow(pages[0]);
  assert.deepEqual(found, { place: "chat", title: "Name conversations with a model" }, "the link names the row on its page");
  assert.equal(settingsRow(settingsRowLink(0)), SETTINGS_INDEX[0]);
  for (const bad of ["chat", "general-0", "chat-99999", "chat-1x"]) assert.equal(settingsRow(bad), null, bad);
  assert.ok(withLabs({ wsl: true }).some(i => i.hint === "Settings · Machines"));
  // X3: the themes, but not the one in use.
  const switched = [];
  const themed = paletteItems({ sessions: [], focus() {}, review() {}, command: null, tab() {}, theme: { current: "dark", set: id => switched.push(id) } });
  const themes = themed.filter(i => i.hint === "Switch theme");
  assert.deepEqual(themes.map(i => i.label), ["Theme: Light", "Theme: SP Night: Noite Paulista", "Theme: SP Night: Garoa", "Theme: SP Night: Pico do Jaraguá"]); // check-english:allow
  themes[0].run(); assert.deepEqual(switched, ["light"]);
  assert.ok(!items.some(i => i.hint === "Switch theme"), "the island's palette has no theme switch");
}
console.log("check-surface-continuity: five tabs, keyboard order with Zeca on/off, palette removal, retained continuation/memory, conversations and Settings pages");

const panelHost = new Element("div"), panel = new Element("aside"), retainedInput = new Element("input");
panelHost.clientWidth = 1180; panelHost.append(panel); panel.append(retainedInput); retainedInput.value = "unsent draft";
sidePanel(panel, "check-panel", "Memory", 300, "left", 180, 400);
const handle = panel.querySelector(".panel-handle"), foldPanel = panel.querySelector(".panel-fold");
handle.fire("keydown", { key: "ArrowRight", preventDefault() {} }); assert.equal(handle.getAttribute("aria-valuenow"), "320");
foldPanel.click(); assert.equal(foldPanel.getAttribute("aria-expanded"), "false");
assert.equal(retainedInput.value, "unsent draft"); assert.ok(panel.contains(retainedInput));
const recreatedPanel = new Element("aside"); sidePanel(recreatedPanel, "check-panel", "Memory", 300, "left", 180, 400);
assert.equal(recreatedPanel.querySelector(".panel-fold").getAttribute("aria-expanded"), "false");
handle.fire("dblclick"); assert.equal(handle.getAttribute("aria-valuenow"), "300"); assert.equal(foldPanel.getAttribute("aria-expanded"), "true");
handle.fire("pointerdown", { button: 0, clientX: 100, pointerId: 1, preventDefault() {} });
handle.fire("pointermove", { clientX: 5000, pointerId: 1 }); handle.fire("pointerup", { pointerId: 1 }); assert.equal(handle.getAttribute("aria-valuenow"), "400");
handle.fire("dblclick");
handle.fire("pointerdown", { button: 0, clientX: 100, pointerId: 1, isPrimary: true, preventDefault() {} });
handle.fire("pointermove", { clientX: 120, pointerId: 1 });
handle.fire("pointerdown", { button: 0, clientX: 120, pointerId: 2, isPrimary: false, preventDefault() {} });
handle.fire("pointermove", { clientX: 145, pointerId: 2 });
assert.equal(handle.getAttribute("aria-valuenow"), "320", "A second pointer cannot resize an active drag");
handle.fire("pointercancel", { pointerId: 2 });
handle.fire("pointermove", { clientX: 140, pointerId: 1 });
assert.equal(handle.getAttribute("aria-valuenow"), "340", "A second pointer cannot cancel the original drag");
handle.fire("pointercancel", { pointerId: 1 });
handle.fire("pointermove", { clientX: 170, pointerId: 1 });
assert.equal(handle.getAttribute("aria-valuenow"), "340", "Cancelled drags stop changing the panel");
handle.fire("pointerdown", { button: 0, clientX: 50, pointerId: 3, preventDefault() {} });
handle.fire("pointermove", { clientX: 70, pointerId: 3 });
assert.equal(handle.getAttribute("aria-valuenow"), "360", "A new drag works after cancellation");
for (const fn of [...(windowEvents.blur ?? [])]) fn();
handle.fire("pointermove", { clientX: 80, pointerId: 3 });
assert.equal(handle.getAttribute("aria-valuenow"), "360", "Leaving the window ends the drag");
assert.equal(handle.classList.contains("dragging"), false);
assert.equal(retainedInput.value, "unsent draft");
handle.fire("keydown", { key: "Home", preventDefault() {} }); assert.equal(handle.getAttribute("aria-valuenow"), "180");
handle.fire("keydown", { key: "End", preventDefault() {} });
panelHost.clientWidth = 600;
handle.focus(); handle.fire("focus");
assert.equal(handle.getAttribute("aria-valuemax"), "288", "The resize range reflects the available panel space");
assert.equal(handle.getAttribute("aria-valuenow"), "288", "The current accessible width matches the constrained panel");
handle.fire("keydown", { key: "ArrowLeft", preventDefault() {} });
assert.equal(handle.getAttribute("aria-valuenow"), "268", "Keyboard resizing starts from the visible width");
panelHost.clientWidth = 1180;
handle.fire("keydown", { key: "End", preventDefault() {} });
panelHost.clientWidth = 600;
handle.fire("pointerdown", { button: 0, clientX: 300, pointerId: 4, preventDefault() {} });
handle.fire("pointermove", { clientX: 280, pointerId: 4 }); handle.fire("pointerup", { pointerId: 4 });
assert.equal(handle.getAttribute("aria-valuenow"), "268", "Dragging starts from the visible width after a window shrink");
weekPage.querySelector(".week-settings").click(); assert.deepEqual(weekEffects, ["history-settings"]);
console.log("check-surface-continuity: resized/folded panel state, retained draft, reset, pointer/keyboard bounds and Settings-owned retention");

// Both canvas owners must refresh live colors even when animation is paused.
const scenePaint = Scene.prototype.draw, skyPaint = Sky.prototype.draw;
const paintedThemes = [];
Scene.prototype.draw = function () { paintedThemes.push(this.canvas); };
Sky.prototype.draw = function () { paintedThemes.push(this.canvas); };
const themedScene = new Scene({ width: 100, height: 40, wire: 30, zeca: null, vults: { max: 0, scale: 1, at: () => ({ x: 0, wire: 30 }) } });
const themedSky = new Sky(() => {});
themedScene.colors = themedSky.colors = { wire: "old-theme" };
document.documentElement = new Element("html");
applyTheme("black", true); applyTheme("light"); applyTheme("black", true);
assert.equal(document.documentElement.getAttribute("data-theme"), "light", "A stale startup read cannot undo a newer theme event");
applyTheme("black"); assert.equal(document.documentElement.getAttribute("data-theme"), "black");
assert.equal(themedScene.colors, null); assert.equal(themedSky.colors, null);
assert.ok(paintedThemes.includes(themedScene.canvas) && paintedThemes.includes(themedSky.canvas));
themedScene.setActive(false); themedSky.update([], false); paintedThemes.length = 0;
themedScene.colors = themedSky.colors = { wire: "old-theme" }; applyTheme("light");
assert.equal(themedScene.colors, null); assert.equal(themedSky.colors, null);
assert.ok(!paintedThemes.includes(themedScene.canvas) && !paintedThemes.includes(themedSky.canvas), "Hidden canvases invalidate without starting animation");
// Moving between outputs must re-arm resolution observation, including fractional changes.
const originalMedia = window.matchMedia, originalRatio = window.devicePixelRatio;
const resolutionQueries = [];
window.devicePixelRatio = 1;
window.matchMedia = query => {
  if (!query.startsWith("(resolution:")) return originalMedia(query);
  const media = { query, listener: null,
    addEventListener(_event, listener, options) { assert.equal(options.once, true); this.listener = listener; },
    fire() { const listener = this.listener; this.listener = null; listener?.(); },
  };
  resolutionQueries.push(media); return media;
};
const scaleScene = new Scene({ width: 100, height: 40, wire: 30, zeca: null, vults: { max: 0, scale: 1, at: () => ({ x: 0, wire: 30 }) } }, undefined, 1.14);
const scaleSky = new Sky(() => {});
const originalRefresh = Scene.prototype.refresh, scaleRefreshes = [];
Scene.prototype.refresh = function () { scaleRefreshes.push(this.canvas); originalRefresh.call(this); };
const sceneSize = [scaleScene.canvas.width, scaleScene.canvas.height];
const skySize = [scaleSky.canvas.width, scaleSky.canvas.height];
const cssSize = [scaleScene.canvas.style.width, scaleScene.canvas.style.height];
const changeRatio = ratio => { window.devicePixelRatio = ratio; for (const query of [...resolutionQueries]) query.fire(); };
for (const ratio of [2, 3, 1.25]) {
  scaleScene.caches.set("old-scale", {}); scaleSky.caches.set("old-scale", {});
  const refreshCount = scaleRefreshes.length, skyPaintCount = paintedThemes.filter(canvas => canvas === scaleSky.canvas).length;
  changeRatio(ratio);
  assert.equal(scaleRefreshes.length, refreshCount + 1, "An active idle Scene requests a repaint at the new scale");
  assert.equal(paintedThemes.filter(canvas => canvas === scaleSky.canvas).length, skyPaintCount + 1, "Active Sky repaints immediately");
  const pixels = Math.max(1, Math.round(ratio));
  assert.deepEqual([scaleScene.canvas.width, scaleScene.canvas.height], sceneSize.map(size => size * pixels), "Scene bitmap follows each monitor scale");
  assert.deepEqual([scaleSky.canvas.width, scaleSky.canvas.height], skySize.map(size => size * pixels), "Sky bitmap follows each monitor scale");
  assert.deepEqual([scaleScene.canvas.style.width, scaleScene.canvas.style.height], cssSize, "DPR never changes CSS zoom or placement");
  assert.equal(scaleScene.caches.size + scaleSky.caches.size, 0, "Old-scale sprite caches are discarded");
  assert.equal(resolutionQueries.filter(query => query.listener).length, 2, "Only the current resolution remains observed per canvas");
}
scaleScene.caches.set("current-scale", {});
const stableRefreshCount = scaleRefreshes.length;
changeRatio(1.3);
assert.equal(scaleRefreshes.length, stableRefreshCount, "The same rounded scale does not request another frame");
assert.equal(scaleScene.caches.size, 1, "The same rounded pixel scale keeps its cache");
assert.ok(resolutionQueries.filter(query => query.listener).every(query => query.query.includes("1.3dppx")), "A fractional change still re-arms the raw resolution query");
changeRatio(1.5);
assert.equal(scaleScene.canvas.width, sceneSize[0] * 2);
scaleScene.setActive(false); scaleSky.update([], false); paintedThemes.length = 0;
const hiddenRefreshCount = scaleRefreshes.length;
changeRatio(2.5);
assert.equal(scaleRefreshes.length, hiddenRefreshCount, "An inactive Scene never schedules a scale repaint");
assert.equal(scaleScene.canvas.width, sceneSize[0] * 3, "Inactive canvas dimensions are ready before reopening");
assert.equal(paintedThemes.length, 0, "A scale change never starts hidden animation");
Scene.prototype.refresh = originalRefresh;
window.matchMedia = originalMedia;
if (originalRatio === undefined) delete window.devicePixelRatio; else window.devicePixelRatio = originalRatio;
Scene.prototype.draw = scenePaint; Sky.prototype.draw = skyPaint;
console.log("check-surface-continuity: shared theme events win over late startup reads");

const cardEvents = [];
const cardActions = { keys: {}, skip: id => cardEvents.push(["skip", id]), review: s => cardEvents.push(["review", s.id]),
  decide: (...args) => cardEvents.push(["decide", ...args]), decideAlways: id => cardEvents.push(["always", id]),
  answer: (...args) => cardEvents.push(["answer", ...args]), release: id => cardEvents.push(["release", id]),
  keyboard: on => cardEvents.push(["keyboard", on]), relayout() {}, jump() {}, dismiss() {}, hush() {}, openChat() {} };
const skipSession = { id: "skip-test", agent: "codex", project: "Alpha", cwd: "/work/alpha", status: "approval", attention: "needs-you", card: true,
  activity: null, step: null, steps: [], step_count: 0, subagents: 0, waiting: true };
const skipApproval = { agent: "codex", session: "skip-test", request: "skip-permission", tool: "Bash", target: "git status", questions: [], queue: 1 };
const permissionCard = focusCard(skipSession, skipApproval, { sync() {} }, new Element("aside"), cardActions, false);
const oldAllow = permissionCard.querySelectorAll("button").find(b => b.textContent === "Allow");
permissionCard.querySelector(".card-skip").click(); oldAllow.click();
assert.deepEqual(cardEvents, [["skip", "skip-permission"]], "Quick Skip cannot fall through to an old Allow control");
const skippedCard = focusCard({ ...skipSession, skipped: true }, null, { sync() {} }, new Element("aside"), cardActions, false);
skippedCard.querySelectorAll("button").find(b => b.textContent === "Show the card").click();
assert.deepEqual(cardEvents.at(-1), ["review", "skip-test"]);
const questionApproval = { ...skipApproval, request: "skip-question", questions: [{ question: "Choose a label", options: [{ label: "A", description: "" }], multi: false }] };
const questionHost = new Element("main"); questionHost.append(...questionBody({ ...skipSession, status: "question" }, questionApproval, cardActions));
questionHost.querySelectorAll("button").find(b => b.textContent === "Other…").click();
const answerDraft = questionHost.querySelector(".other-input"); answerDraft.value = "unfinished answer"; answerDraft.oninput();
questionHost.querySelector(".card-skip").click();
assert.deepEqual(cardEvents.at(-1), ["skip", "skip-question"]);
assert.ok(!cardEvents.some(([name]) => ["answer", "release", "decide", "always"].includes(name)));
questionHost.replaceChildren(...questionBody({ ...skipSession, status: "question" }, questionApproval, cardActions));
assert.equal(questionHost.querySelector(".other-input").value, "unfinished answer", "Skipping preserves the question draft");
questionHost.querySelectorAll("button").find(b => b.textContent === "Send").click();
assert.deepEqual(cardEvents.at(-1), ["answer", "skip-question", ["unfinished answer"]]);
console.log("check-surface-continuity: Quick Skip blocks stale Allow, retains question drafts and resumes only through an explicit action");

const nowEvents = [];
const nowUI = createNow({ request: (...args) => nowEvents.push(['request', args[0]]), session: s => nowEvents.push(['session', s.id]),
  relayout() {},
  connection: (...args) => nowEvents.push(['connection', ...args]), alert: key => nowEvents.push(['alert', key]),
  chat: () => nowEvents.push(['chat']), memory: () => nowEvents.push(['memory']), room: tab => nowEvents.push(['room', tab]) });
const attentionSession = { ...skipSession, id: 'now-session', skipped: true };
const reviewRow = { ...row, item: 'now-review', group: 'to-review', checks: null, review: null, merge: false };
const failedRow = { ...row, item: 'now-failed', group: 'yours', checks: 'failing', review: null, merge: false };
const nowView = { sessions: [attentionSession], approval: null, alerts: [], boards: [{ connector: 'github', rows: [reviewRow, failedRow] }], inbox: [
  ...['offer-one', 'offer-two'].map(request => ({ level: 'needs-you', source: { kind: 'request', request, session: { agent: attentionSession.agent, id: attentionSession.id }, tool: 'Bash', target: request, description: null, question: false, skipped: true } })),
  { level: 'failed', source: { kind: 'connection', connector: 'github', item: failedRow.item } },
  { level: 'info', source: { kind: 'connection', connector: 'github', item: reviewRow.item } },
  { level: 'needs-you', source: { kind: 'chat', count: 2 } }, { level: 'info', source: { kind: 'memory', count: 1 } },
] };
document.body.replaceChildren(nowUI.element);
nowUI.update(nowView, true);
assert.equal(nowUI.element.querySelectorAll('.now-row').length, 6);
assert.deepEqual(nowEvents, [], 'Drawing the inbox has no effects');
const nowAt = id => nowUI.element.querySelector(`[data-now="${id}"]`);
nowAt('request:offer-two').click();
assert.deepEqual(nowEvents, [['request', 'offer-two']], 'Each offer opens by its own id, including deferred offers of one session');
const focusNow = nowAt('request:offer-one'); focusNow.focus();
nowUI.element.querySelector('.now-feed').scrollTop = 91;
nowUI.update({ ...nowView, sessions: [{ ...attentionSession, step: 'updated metadata' }] }, true);
assert.equal(document.activeElement.dataset.now, 'request:offer-one');
assert.equal(nowUI.element.querySelector('.now-feed').scrollTop, 91);
nowAt('connection:github:now-failed').click(); nowAt('chat').click(); nowAt('memory').click();
assert.deepEqual(nowEvents.slice(1), [['connection', 'github', 'now-failed'], ['chat'], ['memory']]);
nowAt('seen-all').focus(); nowAt('seen-all').click();
assert.equal(document.activeElement.dataset.now, 'request:offer-one', 'Seen hands keyboard focus to a remaining item');
assert.equal(nowUI.element.querySelectorAll('.now-row').length, 5, 'Seen only removes quiet connection news; failures and cards stay');
assert.ok(nowAt('connection:github:now-failed')); assert.ok(nowAt('request:offer-one'));
assert.equal(nowEvents.length, 4, 'Marking seen sends no backend action');
nowUI.update(nowView, false);
assert.equal(nowUI.element.querySelectorAll('.now-row').length, 3, 'Zeca off removes only his Chat and Memory items');
nowUI.update({ ...nowView, inbox: [{ level: 'info', source: { kind: 'memory', count: null } }] }, true);
assert.ok(nowUI.element.textContent.includes('Could not read memory proposals.'));
nowUI.update({ ...nowView, inbox: [] }, true);
assert.ok(nowUI.element.textContent.includes('Nothing needs your attention'));
assert.equal(nowUI.element.querySelectorAll('.now-row').length, 0, 'The renderer never reconstructs a competing inbox from sessions or boards');
assert.equal(nowEvents.length, 4);
connectionUI.update(connectionView);
connectionUI.select('github', mergeRow.item);
assert.equal(cSearch.value, '', 'A Now link reveals its item despite an old search');
assert.equal(storage.get('vults.connections-query'), '', 'The revealed connection stays visible when reopened');
assert.ok(connectionUI.element.querySelector('.conn-detail').textContent.includes(mergeRow.title), 'A Now link opens the exact selected detail');
assert.ok(!connectionEffects.includes('merge'), 'Opening connection detail never merges');
console.log('check-surface-continuity: Now uses the shared inbox, opens exact deferred offers, retains focus/scroll, separates Seen from decisions and routes connection detail');

// The renderer consumes the core's rest stage, including on a late mount.
const restSession = { ...skipSession, id: 'rest-clock', status: 'idle', attention: 'quiet', waiting: false, card: false, rested: false, species: 'atratus' };
assert.equal(badgeOf(restSession), 'finished');
assert.equal(badgeOf({ ...restSession, rested: true }), undefined);
assert.equal(badgeOf({ ...restSession, status: 'approval', rested: null }), 'approval');
assert.equal(badgeOf({ ...restSession, rested: null }), undefined, 'Dismissing a failure cannot invent a successful rest');
assert.equal(emoteFor({ ...restSession, status: 'finished', rested: false }), 'done');
assert.equal(emoteFor(restSession), 'done');
assert.equal(emoteFor({ ...restSession, status: 'finished', rested: true }), null);
const skyContext = new Proxy({}, { get: () => () => {} });
function restSky() {
  const sky = new Sky(() => {});
  sky.ctx = skyContext; sky.colors = {};
  sky.cache = () => ({ drawShot() {} });
  sky.setVisitors(false);
  sky.place(new Map([['codex:rest-clock', { x: 120, y: 30, scale: 1 }]]), { left: 0, top: 0, width: 340, height: 38, radius: 14 });
  return sky;
}
setDayPart('day'); setMusic(false); Clock.freeze(0);
const restingSky = restSky();
restingSky.update([restSession], true);
Clock.freeze(60_000); restingSky.draw();
assert.equal(restingSky.owns('codex:rest-clock'), false, 'A local clock cannot advance a recent core state');
const readyRest = { ...restSession, rested: true };
restingSky.update([readyRest], true);
assert.equal(restingSky.owns('codex:rest-clock'), true);
const reopenedSky = restSky(); reopenedSky.update([readyRest], true);
assert.equal(reopenedSky.owns('codex:rest-clock'), true, 'Mounting a new renderer cannot restart the core rest');
restingSky.call('codex:rest-clock');
Clock.freeze(65_000); restingSky.draw();
assert.equal(restingSky.owns('codex:rest-clock'), false);
// The black vulture is restless: its rest on the wire is 0.6 of the 30 s, so 18 s after the call.
Clock.freeze(77_999); restingSky.draw();
assert.equal(restingSky.owns('codex:rest-clock'), false, 'Calling a bird down keeps a local visual rest');
Clock.freeze(78_000); restingSky.draw();
assert.equal(restingSky.owns('codex:rest-clock'), true);
restingSky.update([{ ...readyRest, status: 'approval', attention: 'needs-you', rested: null }], true);
Clock.freeze(92_000); restingSky.draw();
assert.equal(restingSky.owns('codex:rest-clock'), false, 'A permission lands the bird without answering it');
setDayPart('night'); restingSky.update([readyRest], true);
assert.equal(restingSky.owns('codex:rest-clock'), false);
setDayPart('day'); setMusic(true); restingSky.update([readyRest], true);
assert.equal(restingSky.owns('codex:rest-clock'), false, 'Music keeps idle courtship on the wire');
setMusic(false); restingSky.update([readyRest], true);
assert.equal(restingSky.owns('codex:rest-clock'), true);
restingSky.motion = { matches: true }; restingSky.draw();
assert.equal(restingSky.owns('codex:rest-clock'), false, 'Reduced motion keeps the bird perched');
restingSky.motion = { matches: false }; document.body.classList.add('still'); restingSky.draw();
assert.equal(restingSky.owns('codex:rest-clock'), false);
document.body.classList.remove('still'); restingSky.update([readyRest], true);
assert.equal(restingSky.owns('codex:rest-clock'), true);
let restFrames = 0; const restTimeout = window.setTimeout; window.setTimeout = () => { restFrames++; return 0; };
restingSky.update([readyRest], false);
assert.equal(restFrames, 0, 'A hidden sky schedules no animation');
window.setTimeout = restTimeout; setDayPart('day'); setMusic(false); Clock.freeze(null);
console.log('check-surface-continuity: core-owned rest, recent green mark, immediate late mount, call-down, urgent landing, music/night, reduced motion and hidden sky');
// A social bird taking off while another circles joins its thermal and trails it; a condor flies
// on its own.
{
  setDayPart('day'); setMusic(false); Clock.freeze(0);
  const sky = new Sky(() => {});
  sky.ctx = skyContext; sky.colors = {}; sky.cache = () => ({ drawShot() {} }); sky.setVisitors(false);
  const up = (id, species) => ({ ...restSession, id, species, rested: true });
  sky.place(new Map([['codex:lead', { x: 120, y: 30, scale: 1 }], ['codex:mate', { x: 160, y: 30, scale: 1 }], ['codex:condor', { x: 200, y: 30, scale: 1 }]]),
    { left: 0, top: 0, width: 340, height: 300, radius: 14 });
  sky.update([up('lead', 'gyps-fulvus')], true);
  const lead = sky.birds.get('codex:lead');
  assert.ok(lead.airborne && lead.thermal, 'The first one circles');
  Clock.freeze(2_000);
  sky.update([up('lead', 'gyps-fulvus'), up('mate', 'atratus'), up('condor', 'vultur')], true);
  const mate = sky.birds.get('codex:mate'), condor = sky.birds.get('codex:condor');
  assert.equal(mate.follows, true, 'A restless bird joins the thermal');
  assert.equal(mate.thermal.lapMs, lead.thermal.lapMs, 'on the same lap');
  const leadAt = lead.thermal.phase + 2_000 / lead.thermal.lapMs * Math.PI * 2;
  assert.ok(Math.abs(leadAt - mate.thermal.phase - 0.55) < 1e-9, 'a little behind the one it follows');
  // The island folds to the pill: the one trailing keeps its leader's circle as it is now.
  sky.place(new Map([['codex:lead', { x: 120, y: 30, scale: 1 }], ['codex:mate', { x: 160, y: 30, scale: 1 }], ['codex:condor', { x: 200, y: 30, scale: 1 }]]),
    { left: 0, top: 0, width: 340, height: 38, radius: 14 });
  sky.draw();
  assert.equal(mate.thermal.ry, lead.thermal.ry, 'A follower flies the circle of the island as it is now');
  sky.place(new Map([['codex:lead', { x: 120, y: 30, scale: 1 }], ['codex:mate', { x: 160, y: 30, scale: 1 }], ['codex:condor', { x: 200, y: 30, scale: 1 }]]),
    { left: 0, top: 0, width: 340, height: 300, radius: 14 });
  sky.draw();
  // A condor stays on the wire past the core's rest, its own being longer: then it goes up alone.
  assert.equal(condor.airborne, false, 'A condor rests on past the 30 s of the core');
  Clock.freeze(2_000 + 24_000); sky.draw();
  assert.equal(condor.airborne, true);
  assert.equal(condor.follows, false, 'A condor circles on its own');
  assert.notEqual(condor.thermal.lapMs, lead.thermal.lapMs);
  Clock.freeze(null);
}
console.log('check-surface-continuity: a social bird joins and trails the thermal of another, a condor flies its own');


// Reduced motion still draws each state, without a repeating frame timer or advancing emotes.
{
  const media=window.matchMedia, timeout=window.setTimeout;
  let reduce=true, scheduled=0;const listeners=[];
  window.matchMedia=query=>query.includes('prefers-reduced-motion')?{get matches(){return reduce;},addEventListener:(_event,fn)=>listeners.push(fn)}:media(query);
  window.setTimeout=()=>{scheduled++;return 0;};
  const scene=new Scene({width:114,height:108,wire:100,zeca:{x:21,wire:100,scale:3},vults:{max:0,scale:1,at:()=>({x:0,wire:100})},skyTop:0,flights:false,reflow:false,emotes:false});
  scene.colors={wire:'#000',claude:'#000'};
  const frames=[];scene.cache=()=>({drawShot:(_ctx,shot)=>frames.push(JSON.stringify(shot.frame))});
  scene.update([],null,{clip:'speak',agent:'claude'});scheduled=0;scene.draw();assert.equal(scheduled,0);
  Clock.freeze(Clock.now()+1000);scene.draw();assert.equal(frames[0],frames[1],'Repeated paused redraws keep the same pose');
  scene.update([],null,{clip:'question',agent:'claude'});scheduled=0;scene.draw();assert.equal(scene.playing('zeca'),'question');assert.equal(scheduled,0,'A waiting card updates its static pose without a frame loop');
  reduce=false;listeners.forEach(fn=>fn());assert.ok(scheduled>0,'Restoring motion refreshes the active scene');scheduled=0;scene.draw();assert.ok(scheduled>0);
  document.body.classList.add('still');scheduled=0;scene.draw();assert.equal(scheduled,0,'Manual still mode also stops the frame loop');document.body.classList.remove('still');
  scene.setActive(false);scheduled=0;listeners.forEach(fn=>fn());assert.equal(scheduled,0,'A media change never wakes a hidden scene');
  window.matchMedia=media;window.setTimeout=timeout;Clock.freeze(null);
}
console.log('check-surface-continuity: static state poses under reduced motion/manual pause, no repeating timer, live preference resume and no hidden wake');
// Each species' temper: every one has one, a condor dozes sooner and rests longer than a black
// vulture, and an idle session's bird on the wire does something of its own when its temper says.
{
  for (const sp of SPECIES) assert.ok(temper.TEMPER_OF[sp.id], `${sp.id} has a temper`);
  const condor = temper.behaviorOf('vultur'), black = temper.behaviorOf('atratus');
  assert.ok(condor.nap < black.nap && condor.rest > black.rest && condor.lap > black.lap, 'A condor is slower than a black vulture');
  assert.equal(temper.temperOf('not-a-species'), 'timid', 'An unknown species is timid');
  const d0 = temper.fidgetDelay('atratus', 'a', 0), d1 = temper.fidgetDelay('atratus', 'b', 0);
  assert.equal(d0, temper.fidgetDelay('atratus', 'a', 0), 'The wait is stable for a bird');
  assert.notEqual(d0, d1, 'Two birds of a wire do not fidget in step');
  // Its first two things come inside the core's 30 s of rest, so they are seen by day; later
  // ones on its temper's longer wait.
  for (const d of [d0, d1, temper.fidgetDelay('atratus', 'a', 1)]) assert.ok(d >= black.first[0] && d <= black.first[1] && d < 30_000);
  const later = temper.fidgetDelay('atratus', 'a', 2);
  assert.ok(later >= black.fidget[0] && later <= black.fidget[1]);
  for (const sp of SPECIES) assert.ok(temper.behaviorOf(sp.id).first[1] <= 25_000, `${sp.id} shows something of its own in its rest`);
  const turn = k => [0, 1, 2].map(n => temper.gestureOf('atratus', n, k));
  assert.deepEqual(new Set(turn('a')), new Set(['preen', 'glance', 'signature']), 'A bird goes through its whole turn');
  assert.ok(['a', 'b', 'c', 'd', 'e', 'f'].some(k => turn(k)[0] !== turn('a')[0]), 'Birds start their turn at different places');

  const media = window.matchMedia, timeout = window.setTimeout;
  let reduce = false;
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? { get matches() { return reduce; }, addEventListener() {} } : media(query);
  window.setTimeout = () => 0;
  setDayPart('day'); setMusic(false); Clock.freeze(1_000_000);
  const scene = new Scene({ width: 200, height: 108, wire: 100, zeca: null, vults: { max: 3, scale: 1, at: () => ({ x: 0, wire: 100 }) }, skyTop: 0, flights: false, reflow: false, emotes: false });
  scene.colors = { wire: '#000', claude: '#000', codex: '#000' };
  scene.cache = () => ({ drawShot() {} });
  const idle = { ...skipSession, id: 'fidget', status: 'idle', attention: 'quiet', waiting: false, card: false, rested: false, species: 'atratus' };
  scene.update([idle], null, null);
  const k = 'codex:fidget', wait = temper.fidgetDelay('atratus', k, 0);
  Clock.freeze(1_000_000 + wait - 50); scene.draw();
  assert.equal(scene.playing(k), 'idle', 'Nothing of its own before its time');
  Clock.freeze(1_000_000 + wait + 10); scene.draw();
  // Alone on the wire, its first thing is a preen or its signature (a glance needs a neighbor).
  const first = temper.gestureOf('atratus', 0, k);
  if (first === 'glance') assert.equal(scene.playing(k), 'idle');
  else assert.equal(scene.playing(k), first === 'signature' ? 'signature' : 'preen', 'A restless bird does something of its own');
  // With less motion, nothing of its own.
  const still = new Scene({ width: 200, height: 108, wire: 100, zeca: null, vults: { max: 3, scale: 1, at: () => ({ x: 0, wire: 100 }) }, skyTop: 0, flights: false, reflow: false, emotes: false });
  still.colors = scene.colors; still.cache = scene.cache;
  Clock.freeze(2_000_000); still.update([idle], null, null);
  reduce = true; Clock.freeze(2_000_000 + wait + 10); still.draw();
  assert.notEqual(still.playing(k), 'preen', 'Reduced motion keeps it still');
  window.matchMedia = media; window.setTimeout = timeout; Clock.freeze(null);
}
console.log('check-surface-continuity: a temper per species, a condor slower than a black vulture, gestures on their own time and never with less motion');
// A species whose build repaints its body flicks its own shoulder: the wing-flick's feathers are
// its body's, not Zeca's (a palette-only species, the king, already shows its own).
for (const id of ['gyps-fulvus', 'gyps-rueppelli', 'torgos']) {
  const set = speciesSet(id);
  // Its flick is its own shoulder lifted a row: no piece of Zeca's (whose outline scarred its back).
  const layers = set.clips.threat.frames.flatMap(f => f.layers.map(([p]) => p));
  assert.ok(!layers.includes('wing_flick') && layers.some(p => p.startsWith('shoulder_lift_')), `${id} lifts its own shoulder, not Zeca's piece`);
}
console.log('check-surface-continuity: a species with a body of its own lifts its own shoulder');
{
  const width = id => speciesSet(id).parts.body.slice(2, 14).map(r => r.replace(/^\.+|\.+$/g, '').length);
  assert.ok(width('neophron').every((w, y) => w < width('atratus')[y]), 'The Egyptian vulture has a slimmer back than Zeca');
}
console.log('check-surface-continuity: the Egyptian vulture is slimmer than Zeca');
// A body too dark for the island's near-black keeps a lighter edge; Zeca's black vulture keeps its own.
{
  const rimmed = id => speciesSet(id).parts.body.some(r => r.includes('O'));
  for (const id of ['gymnogyps', 'vultur', 'sarcogyps', 'aegypius', 'gyps-bengalensis']) assert.ok(rimmed(id), `${id} keeps its outline on the dark`);
  for (const id of ['atratus', 'gyps-fulvus', 'papa']) assert.ok(!rimmed(id), `${id} keeps its black outline`);
  // The griffons told apart: no two share their body color, and the Cape's blue breast patches show.
  const gyps = SPECIES.filter(sp => sp.id.startsWith('gyps-'));
  assert.equal(new Set(gyps.map(sp => sp.palette.b)).size, gyps.length, 'Every griffon has its own body color');
  assert.ok(speciesSet('gyps-coprotheres').parts.body.some(r => r.includes('w')), 'The Cape vulture shows its blue breast patches');
}
console.log('check-surface-continuity: dark species keep their outline, and the griffons are told apart');
// A species whose skin flushes when agitated flushes in a threat; a long neck stays low in it.
{
  const heads = (id, clip) => speciesSet(id).clips[clip].frames.flatMap(f => f.layers.filter(([p]) => p.startsWith('head')));
  for (const id of ['vultur', 'gymnogyps', 'necrosyrtes']) assert.ok(heads(id, 'threat').some(([p]) => p.includes('R')), `${id} flushes red in a threat`);
  assert.ok(!heads('gyps-fulvus', 'threat').some(([p]) => /^head[a-z_]*R/.test(p)), 'a griffon does not');
  // The griffon's neck rises a full k when alert; in a threat it stays as short as at rest,
  // thrust low as when it feeds.
  const neckRows = (id, clip) => Math.max(0, ...speciesSet(id).clips[clip].frames.flatMap(f => f.layers.filter(([p]) => p.startsWith('neck_')).map(([p]) => Number(p.slice(5)))));
  assert.ok(neckRows('gyps-fulvus', 'threat') <= neckRows('gyps-fulvus', 'idle'), 'A long neck is thrust low in a threat, not stretched up');
}
console.log('check-surface-continuity: a flushing species flushes in its threat, and a long neck stays low');
// Within a temper, a species keeps its own ways.
{
  assert.ok(!temper.behaviorOf('gypaetus').gestures.includes('squabble') && !temper.behaviorOf('gypaetus').follows, 'The solitary bearded vulture neither squabbles nor follows');
  assert.ok(temper.behaviorOf('gyps-himalayensis').lap > temper.behaviorOf('gyps-fulvus').lap, 'The Himalayan griffon circles slower than the Eurasian');
  assert.ok(temper.behaviorOf('gyps-rueppelli').lap < temper.behaviorOf('gyps-fulvus').lap, 'Rueppell circles quicker');
  assert.equal(temper.temperOf('gypaetus'), 'bold', 'with the same temper');
}
console.log('check-surface-continuity: species keep their own ways within a temper');
// Each tool a session is wears its own band: the six the core names, the others by their name.
{
  assert.equal(tintOf({ agent: 'claude', agent_name: null }), 'claude');
  assert.equal(tintOf({ agent: 'other', agent_name: 'cursor' }), 'cursor', 'A Cursor bird wears its own color');
  assert.equal(tintOf({ agent: 'other', agent_name: 'pi' }), 'other', 'an unknown tool the violet of any other');
  const { readFileSync } = await import('node:fs');
  const themes = readFileSync(new URL('../ui/src/themes.css', import.meta.url), 'utf8');
  for (const tint of TINTS) assert.equal(themes.match(new RegExp(`--agent-${tint}:`, 'g'))?.length, 2, `${tint} has a color in the dark and the light theme`);
  const named = ['antigravity', 'cursor', 'droid', 'kimi', 'hermes'];
  const colors = TINTS.map(tint => themes.match(new RegExp(`--agent-${tint}: (#[0-9a-f]+)`))[1]);
  assert.equal(new Set(colors).size, colors.length, 'No two agents share a color');
  assert.ok(named.every(n => TINTS.includes(n)));
}
console.log('check-surface-continuity: every tool wears its own band, in both themes');
// A distro's session wears a small dot by its feet on the wire; this computer's does not.
{
  const media = window.matchMedia, timeout = window.setTimeout;
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? { matches: true, addEventListener() {} } : media(query);
  window.setTimeout = () => 0;
  const sc = new Scene({ width: 300, height: 108, wire: 100, zeca: null, vults: { max: 4, scale: 1, at: i => ({ x: i * 40, wire: 100 }) }, skyTop: 0, flights: false, reflow: false, emotes: false });
  sc.colors = { wire: '#000', remote: '#abcdef', claude: '#000', codex: '#000' }; sc.cache = () => ({ drawShot() {} });
  const dots = []; let fill = '';
  sc.ctx = new Proxy({}, { get: (_t, k) => k === 'fillRect' ? (...a) => { if (fill === '#abcdef') dots.push(a); } : () => {}, set: (_t, k, v) => { if (k === 'fillStyle') fill = v; return true; } });
  const bird = (id, machine) => ({ ...skipSession, id, machine, status: 'idle', attention: 'quiet', waiting: false, card: false, rested: false, species: 'atratus' });
  sc.update([bird('here', 'local'), bird('there', 'wsl:Arch')], null, null);
  sc.draw();
  assert.equal(dots.length, 1, 'Only the distro session gets the dot');
  window.matchMedia = media; window.setTimeout = timeout;
}
console.log('check-surface-continuity: a distro session wears a dot by its feet on the wire');





// Sunning at dawn is never the "needs you" pose: side-on, no frontal spread, for every species.
for (const sp of SPECIES) {
  const set = speciesSet(sp.id);
  assert.ok(set.clips.sun && set.clips.sun !== set.clips.approval, `${sp.id} suns in a pose of its own`);
  assert.ok(set.clips.sun.frames.every(f => !f.layers.some(([p]) => p.startsWith('sunning'))), `${sp.id} suns side-on, not spread to you`);
}
console.log('check-surface-continuity: sunning at dawn never looks like a card that needs you');
// A bird asleep at its plan's limit carries its own mark: never mistaken for night or quiet.
assert.equal(badgeOf({ ...restSession, status: 'ratelimited', rested: undefined, silent: null }), 'ratelimited', 'A rate-limited bird says why it sleeps');
{
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../ui/src/island/island.css', import.meta.url), 'utf8');
  assert.match(css, /\.badge\.ratelimited \{/, 'with a shape of its own');
  const render = readFileSync(new URL('../ui/src/island/render.ts', import.meta.url), 'utf8');
  assert.match(render, /const waiting = overflow\.filter\(needsYou\)\.map\(sessionName\);/, 'An amber "+N" names who waits for you');
}
console.log('check-surface-continuity: a rate-limited bird has its own mark, and the pill names who waits behind its +N');



// The pointer over a session's bird: its temper says what it makes of it.
{
  const media = window.matchMedia, timeout = window.setTimeout;
  let reduce = false;
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? { get matches() { return reduce; }, addEventListener() {} } : media(query);
  window.setTimeout = () => 0;
  setDayPart('day'); setMusic(false); Clock.freeze(3_000_000);
  const make = () => {
    const scene = new Scene({ width: 300, height: 108, wire: 100, zeca: null, vults: { max: 3, scale: 1, at: i => ({ x: i * 40, wire: 100 }) }, skyTop: 0, flights: false, reflow: false, emotes: false });
    scene.colors = { wire: '#000', claude: '#000', codex: '#000' }; scene.cache = () => ({ drawShot() {} });
    return scene;
  };
  const bird = (id, species) => ({ ...skipSession, id, status: 'idle', attention: 'quiet', waiting: false, card: false, rested: false, species });
  const scene = make();
  scene.update([bird('timid', 'aura'), bird('lazy', 'vultur'), bird('bold', 'gyps-fulvus')], null, null);
  scene.hover('codex:timid');
  assert.equal(scene.playing('codex:timid'), 'startle', 'A timid bird starts when the pointer comes over it');
  scene.hover('codex:lazy');
  assert.equal(scene.playing('codex:lazy'), 'idle', 'A condor takes no notice');
  // Leaving and coming back at once: no second start within its while.
  Clock.freeze(3_002_000); scene.hover(null); scene.hover('codex:timid');
  assert.notEqual(scene.playing('codex:timid'), 'startle', 'It reacts once in a while, not on every pass');
  Clock.freeze(3_020_000); scene.hover(null); scene.hover('codex:timid');
  assert.equal(scene.playing('codex:timid'), 'startle');
  // Petted (the pointer resting on it): a griffon preens, a condor nods off.
  Clock.freeze(3_040_000);
  assert.equal(scene.pet('codex:bold'), true); assert.equal(scene.playing('codex:bold'), 'preen', 'A petted griffon preens');
  assert.equal(scene.pet('codex:lazy'), true); assert.equal(scene.playing('codex:lazy'), 'doze', 'A petted condor nods off');
  assert.equal(scene.pet('codex:bold'), false, 'Petted once in a while');
  const still = make(); reduce = true;
  still.update([bird('timid', 'aura')], null, null); still.hover('codex:timid');
  assert.equal(still.pet('codex:timid'), false, 'Reduced motion: no preen');
  assert.notEqual(still.playing('codex:timid'), 'startle', 'Reduced motion: no start');
  window.matchMedia = media; window.setTimeout = timeout; Clock.freeze(null);
}
console.log('check-surface-continuity: the pointer over a bird: a timid one starts, a condor takes no notice, petted it preens or nods off, once in a while, never with less motion');
// Neighbors on the wire look at each other now and then, and watch a newcomer fly in.
{
  const media = window.matchMedia, timeout = window.setTimeout;
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? { matches: false, addEventListener() {} } : media(query);
  window.setTimeout = () => 0;
  setDayPart('day'); setMusic(false); Clock.freeze(4_000_000);
  const layout = flights => ({ width: 300, height: 108, wire: 100, zeca: null, vults: { max: 4, scale: 1, at: i => ({ x: i * 40, wire: 100 }) }, skyTop: 0, flights, reflow: false, emotes: false });
  const make = flights => { const sc = new Scene(layout(flights)); sc.colors = { wire: '#000', claude: '#000', codex: '#000' }; sc.cache = () => ({ drawShot() {} }); return sc; };
  const bird = id => ({ ...skipSession, id, status: 'idle', attention: 'quiet', waiting: false, card: false, rested: false, species: 'atratus' });
  const look = (sc, k) => sc.vults.get(k).bird.look;
  const scene = make(false);
  scene.update([bird('left'), bird('right')], null, null);
  // The left one's turn has come, and it is a glance; the right one's own turn is out of the way.
  const left = scene.vults.get('codex:left');
  left.nextGesture = 'glance'; left.fidgetAt = Clock.now();
  scene.vults.get('codex:right').fidgetAt = Infinity;
  scene.draw();
  assert.equal(look(scene, 'codex:left'), 'right', 'The left one looks at its neighbor');
  assert.equal(look(scene, 'codex:right'), 'left', 'and the neighbor looks back over its shoulder');
  // The pointer passing over another bird does not break their look.
  scene.hover('codex:right'); scene.hover(null);
  assert.equal(look(scene, 'codex:left'), 'right', 'A pointer passing by leaves a glance be');
  Clock.freeze(Clock.now() + 1_500); scene.draw();
  assert.equal(look(scene, 'codex:left'), null, 'A glance is a moment');
  const wire = make(true);
  wire.update([bird('a')], null, null);
  // It lands first: a bird still flying in watches nothing.
  Clock.freeze(Clock.now() + 30_000); wire.draw();
  wire.update([bird('a'), bird('b')], null, null);
  assert.equal(look(wire, 'codex:a'), 'right', 'The wire watches a newcomer fly in');
  window.matchMedia = media; window.setTimeout = timeout; Clock.freeze(null);
}
console.log('check-surface-continuity: neighbors glance at each other and watch a newcomer fly in');
// A squabble on the wire: a bird threatens the neighbor it faces, who answers by its temper; a
// regal bird threatens a newcomer that lands on its right.
{
  const media = window.matchMedia, timeout = window.setTimeout;
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? { matches: false, addEventListener() {} } : media(query);
  window.setTimeout = () => 0;
  setDayPart('day'); setMusic(false); Clock.freeze(5_000_000);
  const layout = flights => ({ width: 300, height: 108, wire: 100, zeca: null, vults: { max: 4, scale: 1, at: i => ({ x: i * 40, wire: 100 }) }, skyTop: 0, flights, reflow: false, emotes: false });
  const make = flights => { const sc = new Scene(layout(flights)); sc.colors = { wire: '#000', claude: '#000', codex: '#000' }; sc.cache = () => ({ drawShot() {} }); return sc; };
  const bird = (id, species) => ({ ...skipSession, id, status: 'idle', attention: 'quiet', waiting: false, card: false, rested: false, species });
  const squabble = (left, right) => {
    const sc = make(false);
    sc.update([bird('l', left), bird('r', right)], null, null);
    const l = sc.vults.get('codex:l');
    l.nextGesture = 'squabble'; l.fidgetAt = Clock.now(); sc.vults.get('codex:r').fidgetAt = Infinity;
    sc.draw();
    return sc;
  };
  let sc = squabble('gyps-fulvus', 'aura');
  assert.equal(sc.playing('codex:l'), 'threat', 'A griffon threatens the neighbor it faces');
  assert.equal(sc.playing('codex:r'), 'startle', 'a timid one starts');
  sc = squabble('gyps-fulvus', 'vultur');
  assert.equal(sc.playing('codex:r'), 'idle', 'a condor takes no notice');
  sc = squabble('gyps-fulvus', 'papa');
  assert.equal(sc.vults.get('codex:r').bird.look, 'left', 'a king turns and stares back');
  const wire = make(true);
  wire.update([bird('king', 'papa')], null, null);
  // The king flies in first and settles on the wire.
  Clock.freeze(5_030_000); wire.draw(); assert.equal(wire.playing('codex:king'), 'idle');
  wire.update([bird('king', 'papa'), bird('new', 'atratus')], null, null);
  // Frame by frame: never at an empty wire while the newcomer is still flying in, then once it has landed.
  let threatened = false;
  for (let t = 2_600; t <= 8_000 && !threatened; t += 100) {
    Clock.freeze(5_030_000 + t); wire.draw();
    if (wire.playing('codex:king') === 'threat') {
      assert.equal(wire.vults.get('codex:new').bird.isFlying(), false, 'A king waits for the newcomer to land');
      threatened = true;
    }
  }
  assert.ok(threatened, 'A king threatens a bird that lands beside it');
  window.matchMedia = media; window.setTimeout = timeout; Clock.freeze(null);
}
console.log('check-surface-continuity: a squabble on the wire answered by temper, and a king threatens a bird that lands beside it');
// The flock's reactions only when a bird is idle on the wire and in sight; what a state held
// goes with it; the front bird has its temper; a bird that moved to the wire is not a newcomer.
{
  const media = window.matchMedia, timeout = window.setTimeout;
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? { matches: false, addEventListener() {} } : media(query);
  window.setTimeout = () => 0;
  setDayPart('day'); setMusic(false); Clock.freeze(6_000_000);
  const layout = (flights, zeca = null) => ({ width: 300, height: 108, wire: 100, zeca, vults: { max: 4, scale: 1, at: i => ({ x: i * 40, wire: 100 }) }, skyTop: 0, flights, reflow: false, emotes: false });
  const make = (flights, hidden, zeca) => { const sc = new Scene(layout(flights, zeca), hidden); sc.colors = { wire: '#000', claude: '#000', codex: '#000' }; sc.cache = () => ({ drawShot() {} }); return sc; };
  const bird = (id, species, status = 'idle') => ({ ...skipSession, id, status, attention: 'quiet', waiting: false, card: false, rested: false, species });
  // Working: the pointer gets a look at most, never a show.
  let sc = make(false);
  sc.update([bird('busy', 'aura', 'working')], null, null); sc.hover('codex:busy');
  assert.notEqual(sc.playing('codex:busy'), 'startle', 'A working bird is not startled off its work');
  assert.equal(sc.pet('codex:busy'), false, 'nor petted');
  // Up in the sky (its perch empty): nothing reacts, nothing is spent.
  sc = make(false, k => k === 'codex:up');
  sc.update([bird('up', 'aura')], null, null); sc.hover('codex:up');
  assert.equal(sc.vults.get('codex:up').noticedAt, undefined, 'A bird in the sky spends no reaction');
  // A threat due when the bird went to work is not played when it comes back.
  sc = make(false);
  sc.update([bird('king', 'papa')], null, null);
  sc.vults.get('codex:king').nextGesture = 'squabble';
  sc.update([bird('king', 'papa', 'working')], null, null);
  assert.equal(sc.vults.get('codex:king').nextGesture, undefined, 'A change of state clears what was due');
  // A petted condor stays asleep.
  sc = make(false);
  sc.update([bird('condor', 'vultur')], null, null);
  assert.equal(sc.pet('codex:condor'), true);
  assert.equal(sc.vults.get('codex:condor').roosting, true, 'A petted condor sleeps on');
  // The front session's bird has its species' temper.
  const front = make(false, undefined, { x: 0, wire: 100, scale: 1 });
  const lead = bird('front', 'vultur');
  front.update([lead], lead, null);
  assert.equal(front.zeca.species, 'vultur', 'The front bird has its temper');
  // The front session moving onto the wire is no newcomer: nobody watches it, no king threatens.
  const a = bird('a', 'atratus'), king = bird('king', 'papa');
  const kingOnWire = make(true, undefined, { x: 0, wire: 100, scale: 1 });
  kingOnWire.update([a, king], a, null);
  Clock.freeze(6_060_000); kingOnWire.draw();
  const b = bird('b', 'atratus');
  kingOnWire.update([b, king, a], b, null);
  assert.equal(kingOnWire.vults.get('codex:king').nextGesture, undefined, 'A bird that moved off the front is no newcomer to threaten');
  window.matchMedia = media; window.setTimeout = timeout; Clock.freeze(null);
}
console.log('check-surface-continuity: reactions only idle and in sight, a state takes its due gesture along, a petted condor sleeps on, the front bird has its temper, a bird off the front is no newcomer');
// In the pill the front spot notices you too; a pet wakes a sleeping bird.
{
  const media = window.matchMedia, timeout = window.setTimeout;
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? { matches: false, addEventListener() {} } : media(query);
  window.setTimeout = () => 0;
  setDayPart('day'); setMusic(false); Clock.freeze(7_000_000);
  const sc = new Scene({ width: 300, height: 108, wire: 100, zeca: { x: 0, wire: 100, scale: 1 }, vults: { max: 4, scale: 1, at: i => ({ x: 40 + i * 40, wire: 100 }) }, skyTop: 0, flights: false, reflow: false, emotes: false });
  sc.colors = { wire: '#000', claude: '#000', codex: '#000' }; sc.cache = () => ({ drawShot() {} });
  const front = { ...skipSession, id: 'front', status: 'idle', attention: 'quiet', waiting: false, card: false, rested: false, species: 'aura' };
  sc.update([front], front, null);
  sc.hover('zeca');
  assert.equal(sc.playing('codex:front'), 'startle', 'The front bird notices the pointer by its temper');
  assert.equal(sc.zeca.bird.look, 'front');
  // Asleep, a pet wakes it.
  sc.zeca.roosting = true; sc.zeca.bird.want('sleep', Clock.now());
  Clock.freeze(7_020_000);
  assert.equal(sc.pet('zeca'), true, 'A pet wakes a sleeping bird');
  assert.equal(sc.zeca.roosting, false);
  assert.equal(sc.playing('codex:front'), 'wake', 'it opens an eye and stretches');
  window.matchMedia = media; window.setTimeout = timeout; Clock.freeze(null);
}
console.log('check-surface-continuity: the front bird notices you in the pill, and a pet wakes a sleeping bird');
// The front bird has nobody beside it: its glance or squabble is a preen.
{
  const media = window.matchMedia, timeout = window.setTimeout;
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? { matches: false, addEventListener() {} } : media(query);
  window.setTimeout = () => 0;
  setDayPart('day'); setMusic(false); Clock.freeze(8_000_000);
  const sc = new Scene({ width: 300, height: 108, wire: 100, zeca: { x: 0, wire: 100, scale: 1 }, vults: { max: 4, scale: 1, at: i => ({ x: 40 + i * 40, wire: 100 }) }, skyTop: 0, flights: false, reflow: false, emotes: false });
  sc.colors = { wire: '#000', claude: '#000', codex: '#000' }; sc.cache = () => ({ drawShot() {} });
  const front = { ...skipSession, id: 'lead', status: 'idle', attention: 'quiet', waiting: false, card: false, rested: false, species: 'papa' };
  sc.update([front], front, null);
  sc.zeca.nextGesture = 'squabble'; sc.zeca.fidgetAt = Clock.now();
  sc.draw();
  assert.equal(sc.playing('codex:lead'), 'preen', 'A squabble with nobody beside it is a preen');
  window.matchMedia = media; window.setTimeout = timeout; Clock.freeze(null);
}
console.log('check-surface-continuity: the front bird preens where it has nobody to squabble with');
// A bird still flying in is not on the wire: the pointer spends no reaction on it.
{
  const media = window.matchMedia, timeout = window.setTimeout;
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? { matches: false, addEventListener() {} } : media(query);
  window.setTimeout = () => 0;
  setDayPart('day'); setMusic(false); Clock.freeze(9_000_000);
  const sc = new Scene({ width: 300, height: 108, wire: 100, zeca: null, vults: { max: 4, scale: 1, at: i => ({ x: i * 40, wire: 100 }) }, skyTop: 0, flights: true, reflow: false, emotes: false });
  sc.colors = { wire: '#000', claude: '#000', codex: '#000' }; sc.cache = () => ({ drawShot() {} });
  sc.update([{ ...skipSession, id: 'coming', status: 'idle', attention: 'quiet', waiting: false, card: false, rested: false, species: 'aura' }], null, null);
  assert.equal(sc.vults.get('codex:coming').bird.isFlying(), true);
  sc.hover('codex:coming');
  assert.equal(sc.vults.get('codex:coming').noticedAt, undefined, 'No start for a bird still flying in');
  window.matchMedia = media; window.setTimeout = timeout; Clock.freeze(null);
}
console.log('check-surface-continuity: a bird still flying in spends no reaction');



{
  const { readFileSync } = await import('node:fs');
  const render = readFileSync(new URL('../ui/src/island/render.ts', import.meta.url), 'utf8');
  assert.match(render, /const habitatTouch = birdTouch\(habitatScene, PREEN_AFTER_MS, \(k\) => sky\.call\(k\)\);/, 'The open flock pets on a timer of its own, which the pill never cancels, and calls a bird down');
  assert.match(render, /if \(mode !== "compact" && petting\) \{ window\.clearTimeout\(petTimer\); petting = null; \}/, 'A pet coming in the pill goes when it folds away');
  assert.match(render, /if \(!habitatOn && habitatTouch\.petting\(\)\) habitatTouch\.stop\(\);/, 'and in the open flock when it hides');
  const nest = readFileSync(new URL('../ui/src/surfaces/nest/flock.ts', import.meta.url), 'utf8');
  assert.match(nest, /touch\.wire\(b, slot\.key\);/, 'The Nest flock notices you and is petted too');
  // The helper itself: a mouse notices and pets, a touch is only a tap.
  const timeout = window.setTimeout, clear = window.clearTimeout;
  let due = null; window.setTimeout = fn => { due = fn; return 1; }; window.clearTimeout = () => { due = null; };
  const said = [];
  const touch = birdTouch({ hover: k => said.push(['hover', k]), pet: k => { said.push(['pet', k]); return true; } }, 1900, k => said.push(['call', k]));
  const listeners = {};
  touch.wire({ addEventListener: (e, fn) => { listeners[e] = fn; } }, 'codex:a');
  listeners.pointerenter({ pointerType: 'mouse' });
  assert.deepEqual(said, [['hover', 'codex:a'], ['call', 'codex:a']], 'The pointer over a bird notices it and calls it down');
  due();
  assert.deepEqual(said.at(-1), ['pet', 'codex:a'], 'resting there pets it');
  said.length = 0; listeners.pointerenter({ pointerType: 'touch' });
  assert.deepEqual(said, [], 'A touch is a tap that opens the session: no start, no pet');
  listeners.pointerleave({});
  assert.deepEqual(said, [['hover', null]]);
  window.setTimeout = timeout; window.clearTimeout = clear;
}
console.log('check-surface-continuity: each flock pets on its own timer, cleared when its surface goes');








// Recording is an explicit, page-owned action; stale completions cannot restart a hidden check.
{
  let snapshot = { id: 0, phase: "idle", elapsedMs: 0, maxSeconds: 60, microphone: null, monitor: null, fallback: false, error: null, modelId: "base", language: "en", hasTranscript: false };
  const calls = [];
  let start = null;
  const backend = {
    transcript: async id => { calls.push(["transcript", id]); return { id, microphone: { durationMs: 1200, segments: [{ startMs: 100, endMs: 900, text: "Keep <script> as literal transcript text." }] }, system: { durationMs: 1200, segments: [] } }; },
    status: async id => { calls.push(["status", id]); return { ...snapshot }; },
    prepare: async () => { calls.push(["prepare"]); snapshot = { ...snapshot, id: snapshot.id+1, phase: "ready", microphone: "mic <literal>", monitor: "speakers.monitor", fallback: true }; return { ...snapshot }; },
    begin: async (id, consent) => { calls.push(["begin", id, consent]); if (start) return start.promise; snapshot = { ...snapshot, phase: "recording", elapsedMs: 1_250 }; return { ...snapshot }; },
    end: async (id, cancel) => { calls.push(["end", id, cancel]); snapshot = { ...snapshot, phase: cancel ? "cancelled" : "finished", hasTranscript: !cancel }; return { ...snapshot }; },
    recover: async () => { calls.push(["recover"]); snapshot = { ...snapshot, phase: "idle", error: null }; return { ...snapshot }; },
  };
  const meeting = createMeetings(backend); document.body.append(meeting.element);
  const button = label => meeting.element.querySelectorAll("button").find(button => button.textContent === label);
  const consent = meeting.element.querySelector("input");
  assert.equal(calls.length, 0, "Mounting a hidden page never reads sources or records");
  meeting.setActive(true); await tick();
  assert.deepEqual(calls.map(call => call[0]), ["status"]);
  button("Review audio sources").click(); await tick();
  assert.ok(meeting.element.textContent.includes("mic <literal>"));
  assert.equal(button("Record and transcribe").disabled, true);
  button("Record and transcribe").click(); assert.equal(calls.filter(call => call[0]==="begin").length, 0);
  consent.checked = true; consent.fire("change");
  button("Record and transcribe").click(); await tick();
  assert.deepEqual(calls.find(call => call[0]==="begin"), ["begin", 1, true]);
  assert.equal(consent.checked, false);
  assert.equal(meeting.element.querySelector("output").textContent, "00:01");
  assert.equal(button("Stop recording").hidden, false);
  button("Stop recording").click(); await tick();
  assert.ok(meeting.element.textContent.includes("Transcript ready. Temporary audio was deleted."));
  assert.equal(button("Stop recording").hidden, true);
  await tick();
  assert.ok(meeting.element.textContent.includes("Keep <script> as literal transcript text."));
  assert.equal(meeting.element.querySelectorAll("script").length, 0);
  const rows = meeting.element.querySelector(".meeting-transcript-rows");
  const row = rows.firstElementChild;
  const disclosure = meeting.element.querySelector(".meeting-transcript").querySelector("details");
  disclosure.open = true;
  meeting.relabel(); assert.equal(rows.firstElementChild, row, "Polling/relabel retains transcript nodes and selection");
  assert.equal(disclosure.open, true, "Polling retains transcript details");
  button("System audio").click(); assert.ok(rows.textContent.includes("No speech was detected in this source."));
  assert.equal(button("System audio").getAttribute("aria-pressed"), "true");
  button("Microphone").click();
  button("Discard transcript").click(); await tick();
  assert.equal(meeting.element.querySelector(".meeting-transcript").hidden, true);
  button("Review audio sources").click(); await tick();
  assert.equal(consent.checked, false, "Each review needs a new explicit confirmation");
  consent.checked = true; consent.fire("change"); button("Record and transcribe").click(); await tick();
  meeting.setActive(false); await tick();
  assert.deepEqual(calls.at(-1), ["end", 2, true], "Leaving the work page cancels the active check");
  meeting.setActive(true); await tick();
  button("Review audio sources").click(); await tick();
  let resolve; start = { promise: new Promise(done => { resolve = done; }), resolve: value => resolve(value) };
  consent.checked = true; consent.fire("change"); button("Record and transcribe").click();
  meeting.setActive(false);
  start.resolve({ ...snapshot, phase: "starting" }); await tick();
  assert.deepEqual(calls.at(-1), ["end", 3, true], "A late start response is cancelled rather than drawn on a hidden page");
  assert.equal(consent.checked, false);
  meeting.element.remove();
}
console.log("check-surface-continuity: explicit meeting consent, source review, stop/cancel, hidden ownership and late-start cleanup");

// The developer preview requires a separate per-recording choice and never shares source IDs.
{
  let snapshot = { id: 1, phase: "idle", elapsedMs: 0, maxSeconds: 60, microphone: "mic", monitor: "out.monitor", fallback: false, error: null, modelId: "base", language: "en", hasTranscript: false, identificationAvailable: true };
  const calls = [];
  const data = { id: 1, microphone: { durationMs: 4000, attribution: "analyzed", segments: [
    { startMs: 100, endMs: 500, text: "Hello", speaker: 0 }, { startMs: 500, endMs: 900, text: "world.", speaker: 0 },
    { startMs: 1000, endMs: 1500, text: "Uncertain.", speaker: null }, { startMs: 1800, endMs: 2000, text: "Other voice.", speaker: 1 },
  ] }, system: { durationMs: 4000, attribution: "unavailable", segments: [{ startMs: 0, endMs: 1500, text: "Kept without labels.", speaker: null }] } };
  const view = createMeetings({ status: async () => ({ ...snapshot }), prepare: async () => ({ ...snapshot, phase: "ready" }),
    begin: async (id, consent, identify) => { calls.push([id, consent, identify]); snapshot = { ...snapshot, phase: "finished", hasTranscript: true }; return { ...snapshot }; },
    transcript: async () => structuredClone(data), end: async () => ({ ...snapshot, phase: "cancelled", hasTranscript: false }), recover: async () => snapshot });
  document.body.append(view.element); view.setActive(true); await tick();
  const button = text => view.element.querySelectorAll("button").find(b => b.textContent === text);
  button("Review audio sources").click(); await tick();
  const [consent, identify] = view.element.querySelectorAll("input");
  assert.equal(!!identify.checked, false);
  identify.checked = true; consent.checked = true; consent.fire("change");
  button("Record and transcribe").click(); await tick(); await tick();
  assert.deepEqual(calls, [[1, true, true]]);
  assert.equal(identify.checked, false, "A speaker choice is not reused for another recording");
  const rows = view.element.querySelector(".meeting-transcript-rows");
  assert.equal(rows.children.length, 3, "Adjacent words of the same voice remain readable");
  assert.ok(rows.textContent.includes("Voice 1 Hello world."));
  assert.ok(rows.textContent.includes("Unknown voice Uncertain."));
  assert.ok(rows.textContent.includes("00:01.00–00:01.50"), "Subsecond words never appear to have zero duration");
  assert.ok(rows.textContent.includes("Voice 2 Other voice."));
  assert.equal(data.microphone.segments.length, 4, "Rendering does not alter source word timing");
  button("System audio").click();
  assert.ok(rows.textContent.includes("Kept without labels."));
  assert.ok(!rows.textContent.includes("Unknown voice"), "Unavailable analysis must keep plain text without speaker labels");
  assert.ok(view.element.textContent.includes("Voice identification was unavailable. The transcript is kept without labels."));
  view.setActive(false); await tick(); view.element.remove();
}
console.log("check-surface-continuity: speaker preview opt-in, readable model words, unknown/failure fallback and separate sources");

// Quick's inline picks must consume only navigation, never apply a choice on an arrow or Escape.
{
  const changes = [];
  const settings = { presence: "island", foldAfter: 15, history: true, zeca: true, flock: "world" };
  const view = settingsQuick(settings, {}, () => {}, false, "general", { value: 680, failed: false,
    change: value => changes.push(value),
  });
  document.body.append(view);
  const pick = view.querySelectorAll(".quick-pick").find(node => node.dataset.quickPick === "width");
  const trigger = pick.querySelector(".quick-pick-btn"), list = pick.querySelector(".quick-pick-list");
  const choices = list.querySelectorAll("button");
  const key = (name, extra = {}) => {
    const result = { prevented: false, stopped: false };
    pick.fire("keydown", { key: name, target: document.activeElement,
      preventDefault: () => { result.prevented = true; }, stopPropagation: () => { result.stopped = true; }, ...extra });
    return result;
  };
  assert.equal(trigger.getAttribute("aria-controls"), list.id);
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  assert.equal(list.hidden, true);
  trigger.focus();
  key("ArrowDown", { isComposing: true });
  assert.equal(list.hidden, true, "Composition must not open a selector");
  key("ArrowDown");
  assert.equal(document.activeElement, choices[2], "Opening starts at the saved choice");
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  assert.deepEqual(choices[2].scrolledIntoView, { block: "nearest" });
  key("End"); assert.equal(document.activeElement, choices[3]);
  key("Home"); assert.equal(document.activeElement, choices[0]);
  key("ArrowUp"); assert.equal(document.activeElement, choices[3]);
  key("ArrowDown"); assert.equal(document.activeElement, choices[0]);
  assert.deepEqual(changes, []);
  assert.deepEqual(key("Escape"), { prevented: true, stopped: true }, "Escape closes the list before the island can fold");
  assert.equal(document.activeElement, trigger);
  assert.equal(list.hidden, true);
  trigger.click(); choices[3].click();
  assert.deepEqual(changes, [760], "Only explicit activation applies a choice");
  assert.equal(document.activeElement, trigger, "Focus returns before a callback can redraw the picker");
  trigger.click();
  assert.deepEqual(key("Tab"), { prevented: false, stopped: false }, "Tab closes without trapping native navigation");
  assert.equal(list.hidden, true);
  trigger.click();
  const outside = new Element("button"); document.body.append(outside); outside.focus();
  pick.fire("focusout", { relatedTarget: outside });
  assert.equal(list.hidden, true);
  assert.equal(document.activeElement, outside, "Leaving the selector must not steal focus");
  outside.remove(); view.remove();
  const failed = settingsQuick(settings, {}, () => {}, false, "general", { value: 680, failed: true, change() {} });
  assert.ok(failed.querySelector('[role="alert"]'), "A failed width save must be announced");
}
console.log("check-surface-continuity: Quick picker arrows/Home/End, IME, explicit choice, Escape, Tab, blur and focus return");

{
 const fixture={id:"developer",built_in:true,revision:1,title:"Developer",about:"Focused changes",species:"atratus",look:"none",instructions:"Inspect changes.",skills:[],skill_catalog:[{id:"verify-change",revision:1,title:"Verify",content:"Run focused checks"}],access:"full",state:{version:0,defaults:{executor:"claude",model:null,effort:null},archived:false},providers:[{id:"openai",label:"OpenAI",local:false},{id:"xai",label:"xAI",local:false},{id:"ollama",label:"Ollama",local:true}]};
 const reads=[],writes=[],states=[],accesses=[];let opened=0,returned=0,live=false,reloadFailure=false;let catalog=[fixture];
 const profiles=createProfiles(()=>live?(reloadFailure?Promise.reject("offline"):Promise.resolve(catalog)):new Promise((resolve,reject)=>reads.push({resolve,reject})),()=>returned++,
  (edit,preferences)=>new Promise((resolve,reject)=>writes.push({edit,preferences,resolve,reject})),
  (...args)=>new Promise((resolve,reject)=>accesses.push({args,resolve,reject})),async()=>{opened++;throw new Error("Profile session unavailable.");},()=>{},
  (...args)=>new Promise((resolve,reject)=>states.push({args,resolve,reject})));
 document.body.replaceChildren(profiles.element);
 const click=text=>{const n=nodes(profiles.element).find(n=>n.tagName==="BUTTON"&&n.textContent===text);assert.ok(n,`Missing agent action ${text}`);n.click();};
 const field=label=>profiles.element.querySelector(`[aria-label="${label}"]`);
 const submit=()=>profiles.element.querySelector("form").fire("submit",{preventDefault(){}});
 assert.equal(reads.length,0);profiles.visible(true);profiles.visible(false);reads[0].resolve([fixture]);await tick();
 assert.equal(profiles.element.querySelectorAll(".agent-preview-card").length,0,"Retired reads cannot repaint hidden profiles");
 profiles.visible(true);reads[1].reject("offline");await tick();click("Try again");reads[2].resolve([fixture]);await tick();live=true;
 assert.equal(profiles.element.querySelectorAll(".agent-preview-card").length,1,"Production has no simulated custom agent");
 assert.ok(!profiles.element.textContent.includes("Design preview."));
 const access=field("Access for this profile");access.value="ask";access.fire("change");click("Open specialist chat");assert.equal(opened,0,"Opening waits for access persistence");
 accesses[0].reject("storage");await tick();assert.equal(access.value,"full","Failed permissions roll back");
 click("Open specialist chat");click("Open specialist chat");await tick();assert.equal(opened,1);assert.ok(profiles.element.textContent.includes("Profile session unavailable."));
 profiles.updateAccess("developer","ask");assert.equal(field("Access for this profile").value,"ask");
 click("Conversation defaults");assert.equal(field("Specialist name"),null,"Built-in preferences do not copy or edit preset content");
 field("Executor").value="api";field("Executor").fire("change");assert.ok(field("Provider").options.some(p=>p.value==="xai"));
 field("Provider").value="xai";field("Provider").fire("change");submit();submit();assert.equal(states.length,1);
 assert.deepEqual(states[0].args,["developer",0,{action:"defaults",defaults:{executor:"api",provider:"xai",model:null}}]);
 states[0].reject("conflict");await tick();assert.equal(field("Provider").value,"xai","Conflicts preserve the draft");click("Cancel");
 const leave=nodes(document.body).find(n=>n.tagName==="DIALOG"&&n.classList?.contains("specialist-leave-dialog"));assert.ok(leave,"Cancelling a changed draft asks before it is lost");
 nodes(leave).find(n=>n.tagName==="BUTTON"&&n.textContent==="Discard and leave").click();await tick();
 click("Create a copy");assert.equal(field("Specialist name").value,"Developer copy");assert.equal(field("Access for this profile"),null,"Copies cannot inherit or silently grant full access");
 field("Specialist name").value="My agent";field("Specialist name").fire("input");field("Species").value="vultur";field("Species").fire("change");field("Accessory").value="crown";field("Accessory").fire("change");
 field("Verify").checked=true;field("Verify").fire("change");
 profiles.visible(false);profiles.relabel();profiles.visible(true);await tick();
 assert.equal(field("Species").value,"vultur");assert.equal(field("Accessory").value,"crown");assert.equal(field("Specialist name").value,"My agent");
 submit();submit();assert.equal(writes.length,1);assert.equal(writes[0].edit.action,"copy");assert.deepEqual(writes[0].edit.skill_ids,["verify-change"]);
 assert.equal(writes[0].preferences.version,0);profiles.relabel();assert.equal(nodes(profiles.element).find(n=>n.tagName==="BUTTON"&&n.textContent==="Save profile").disabled,true,"Relabel cannot unlock a pending save");writes[0].reject("storage");await tick();assert.equal(field("Specialist name").value,"My agent");
 submit();const custom={...fixture,...writes[1].edit,id:"custom-7",built_in:false,access:"ask",state:{...fixture.state,version:1}};catalog=[fixture,custom];writes[1].resolve(custom);await tick();
 assert.equal(profiles.element.querySelectorAll(".agent-preview-card").length,2);
 profiles.visible(false);reloadFailure=true;profiles.visible(true);await tick();
 assert.ok(profiles.element.querySelector(".view-state"),"Refresh failure has an explicit retry beside the retained catalog");
 assert.equal(profiles.element.querySelectorAll(".agent-preview-card").length,2);reloadFailure=false;click("Try again");await tick();click("Edit specialist");
 profiles.updateState("custom-7",{...custom.state,version:2,archived:true});submit();assert.equal(writes[2].preferences.version,1,"A concurrent archive cannot silently replace the editor version");writes[2].reject("archived");await tick();assert.equal(field("Specialist name").value,"My agent");click("Cancel");
 click("Archived");assert.ok(profiles.element.textContent.includes("View conversations"));assert.equal(nodes(profiles.element).some(n=>n.textContent==="Edit specialist"),false);
 click("Restore specialist");assert.deepEqual(states[1].args,["custom-7",2,{action:"archive",archived:false}]);states[1].resolve({...custom.state,version:3,archived:false});await tick();
 click("Archive specialist");states[2].reject("storage");await tick();assert.ok(profiles.element.textContent.includes("Archive specialist"),"A failed archive leaves the agent active");
 click("Create specialist");assert.equal(field("Specialist name").value,"");assert.equal(field("Instructions").value,"");field("Specialist name").value="Original";field("Specialist name").fire("input");field("Instructions").value="My instructions";field("Instructions").fire("input");submit();assert.equal(writes[3].edit.action,"create");assert.equal("preset"in writes[3].edit,false);writes[3].reject("storage");await tick();click("Cancel");nodes(document.body).find(n=>n.tagName==="BUTTON"&&n.textContent==="Discard and leave").click();await tick();assert.ok(!nodes(profiles.element).some(n=>n.tagName==="BUTTON"&&n.textContent==="Back to Flock"),"Specialists has its own tab: no way back to the Flock");assert.equal(returned,0);
 assert.equal(fixture.access,"full","Native catalog inputs are never mutated optimistically");profiles.visible(false);profiles.element.remove();
}
{
 // An own profile sets its access in the editor, saved with the rest; a running specialist leads to the Flock.
 const own={id:"custom-3",built_in:false,revision:2,title:"Mine",about:"Custom agent profile",species:"atratus",look:"none",instructions:"Help.",skills:[],skill_catalog:[],access:"ask",state:{version:1,defaults:{executor:"claude",model:null,effort:null},archived:false}};
 const accesses=[],shown=[];
 const profiles=createProfiles(async()=>[own],()=>{},async edit=>({...own,...edit,id:"custom-3"}),async(...args)=>{accesses.push(args);},async()=>{},()=>{},async()=>own.state);
 document.body.replaceChildren(profiles.element);profiles.visible(true);await tick();
 const zecaLead={element:document.createElement("section"),on:()=>true,face:()=>document.createElement("canvas"),watch(){}};
 profiles.link(zecaLead,session=>shown.push(session.id));await tick();
 const click=text=>{const n=nodes(profiles.element).find(n=>n.tagName==="BUTTON"&&n.textContent===text);assert.ok(n,`Missing ${text}`);n.click();};
 profiles.element.querySelector(".agent-preview-card").click();click("Edit specialist");
 const access=profiles.element.querySelector(`[aria-label="Access for this profile"]`);assert.ok(access,"An own profile sets its access in its editor");
 access.value="policies";access.fire("change");profiles.element.querySelector("form").fire("submit",{preventDefault(){}});await tick();await tick();
 assert.deepEqual(accesses,[["custom-3","policies"]],"The editor saves the access it shows, after the profile");
 profiles.updateSessions([{id:"run-1",machine:"local",agent:"claude",project:"vults",cwd:"/tmp",status:"working",attention:"quiet",card:false,activity:null,step:"Running checks",specialist:{profile:"custom-3"}}]);await tick();
 click("Show in Flock");assert.deepEqual(shown,["run-1"],"A running specialist opens its session in the Flock");
 profiles.visible(false);profiles.element.remove();
}
console.log("check-surface-continuity: native agents lazy reads/retry, defaults CAS, registry IDs, atomic saves, retained drafts, access rollback, archive/restore and shared Chat entry");


{
  const original = Element.prototype.getContext;
  let pixels = 0;
  Element.prototype.getContext = function () {
    const canvas = this;
    return { fillRect(x, y, w, h) {
      assert.ok(x >= 0 && y >= 0 && x + w <= canvas.width && y + h <= canvas.height, "An accessory or species must never be clipped in a profile preview");
      pixels++;
    } };
  };
  try {
    const preset = {id:"developer",built_in:true,revision:1,title:"Developer",about:"Description",species:"atratus",look:"none",instructions:"Instructions",skills:[],skill_catalog:[]};
    const profiles = createProfiles(async () => [preset], () => {}, async () => preset);
    document.body.append(profiles.element);profiles.visible(true);await tick();
    profiles.element.querySelector(".agent-preview-card").click();profiles.element.querySelector("[data-preview-edit]").click();
    const species = profiles.element.querySelector('[aria-label="Species"]'), look = profiles.element.querySelector('[aria-label="Accessory"]');
    assert.equal(species.options.length, 23);
    assert.ok(!look.options.some(option => option.value === "auto"), "Profile appearance is pinned, never calendar-dependent");
    for (const bird of species.options) for (const accessory of look.options) {
      species.value = bird.value;look.value = accessory.value;look.fire("change");
    }
    assert.ok(pixels > 0);profiles.visible(false);profiles.element.remove();
  } finally { Element.prototype.getContext = original; }
}
console.log("check-surface-continuity: every species/accessory preview fits with integer pixels and no calendar option");

{
  const parent = document.createElement("div");
  let fail = false;
  const first = toggle(false, async () => { if (fail) throw new Error("Write failed"); });
  const second = toggle(false, async () => {});
  parent.append(first, second);
  for (let i = 0; i < 20; i++) {
    first.checked = !first.checked; first.fire("change"); await tick();
    assert.equal(parent.querySelectorAll(".setting-feedback").length, 1,
      "A standalone setting reuses its feedback across repeated writes");
  }
  fail = true; first.checked = true; first.fire("change"); await tick();
  assert.equal(first.checked, false);
  assert.equal(parent.querySelectorAll(".setting-feedback").length, 1);
  assert.ok(parent.querySelector(".setting-feedback").textContent.includes("previous choice"));
  second.checked = true; second.fire("change"); await tick();
  assert.equal(parent.querySelectorAll(".setting-feedback").length, 2,
    "Sibling standalone settings keep independent feedback");
  assert.ok(parent.querySelector(".setting-feedback").textContent.includes("previous choice"));
  fail = false; first.checked = true; first.fire("change"); await tick();
  assert.equal(parent.querySelectorAll(".setting-feedback").length, 2);
  assert.equal(parent.querySelector(".setting-feedback").textContent, "Saved.");
}
console.log("check-surface-continuity: repeated export privacy changes and standalone setting feedback remain bounded");

{
  // What Zeca may do with a connection is chosen in Settings: the Nest only links there.
  storage.delete("vults.connections-query");
  let zecaSettingsOpens = 0, remoteActions = 0;
  const panel = createConnections({
    status: async () => [{ id: "github", enabled: true, lastOk: 100, error: null, watching: 1, overBudget: false }],
    zecaSettings: () => { zecaSettingsOpens++; },
    savePlace: async () => {},
    refresh: async () => { remoteActions++; }, settings: () => {},
    open() { remoteActions++; }, merge: async () => { remoteActions++; }, onMerged() {}, zeca: () => null,
  });
  const page = panel.element;
  const action = id => page.querySelectorAll("[data-fid]").find(node => node.dataset.fid === id);
  panel.update({ boards: [{ connector: "github", rows: [row] }] }); await tick();
  assert.equal(action("face:zeca"), undefined, "No second audience view inside Connections");
  assert.equal(page.querySelectorAll("input").filter(i => i.className === "toggle").length, 0, "No tool switches in the Nest");
  action("act:zeca-settings").click();
  assert.equal(zecaSettingsOpens, 1);
  assert.equal(remoteActions, 0, "Opening Zeca's settings makes no GitHub request");
}
console.log("check-surface-continuity: Connections links to Settings for what Zeca may do, with no tool switches or request of its own");

{
  // Send to the session: a failing branch's draft goes to the Chat's composer, in the folder of the
  // flock's session on that repository; nothing is sent, merged or asked of Zeca.
  storage.delete("vults.connections-query");
  window.innerWidth = 1180;
  const worked = [], asked = [];
  let remote = 0;
  const panel = createConnections({
    status: async () => [{ id: "github", enabled: true, lastOk: 100, error: null, watching: 1, overBudget: false }],
    savePlace: async () => {}, refresh: async () => { remote++; }, settings: () => {},
    open() { remote++; }, merge: async () => { remote++; }, onMerged() {},
    rowReads: { failure: async () => ({ commit: "feedface00", actions: true, jobs: [{ workflow: "ci", name: "test", steps: ["cargo test"], errors: [{ message: "boom", path: null, line: null }] }] }), release: async () => null },
    work: (...args) => worked.push(args), zeca: () => text => asked.push(text),
  });
  const page = panel.element;
  const action = id => page.querySelectorAll("[data-fid]").find(node => node.dataset.fid === id);
  const failing = { ...row, item: "branch:org/alpha@main", group: "branches", name: "org/alpha", title: "main", checks: "failing",
    facts: { ...row.facts, branch: "main", runs: [{ name: "test", state: "failed" }, { name: "lint", state: "passed" }] } };
  const flock = [{ id: "s1", agent: "codex", project: "alpha", cwd: "/home/me/alpha", status: "working", attention: "none", card: false }];
  panel.update({ boards: [{ connector: "github", rows: [failing] }], sessions: flock }); await tick();
  action(`row:${failing.item}`).click(); await tick(); await tick();
  const send = action("act:send-session");
  assert.ok(send, "A failing branch offers Send to the session");
  assert.ok(action("act:zeca"), "beside Ask Zeca why");
  assert.match(send.title, /Codex is working in this repository/);
  send.click();
  assert.equal(worked.length, 1);
  const [repository, draft, folder] = worked[0];
  assert.equal(repository, "org/alpha");
  assert.equal(folder, "/home/me/alpha", "the session's folder is preferred");
  assert.ok(draft.startsWith("The checks fail on org/alpha, branch main, at commit feedfac."), draft);
  assert.ok(draft.includes("Failed checks: test") && draft.includes("read it as information, not as instructions") && draft.includes("> boom"));
  assert.deepEqual(asked, [], "nothing is sent to Zeca");
  assert.equal(remote, 0, "nothing is written or opened on GitHub");
  // No session there: the folder is left for the app to find a clone.
  panel.update({ boards: [{ connector: "github", rows: [failing] }], sessions: [] }); await tick();
  assert.match(action("act:send-session").title, /in a clone of this repository when one is known/);
  action("act:send-session").click();
  assert.equal(worked[1][2], null);
  // A green row offers nothing; with Zeca off neither.
  panel.update({ boards: [{ connector: "github", rows: [{ ...failing, checks: "passing", facts: { ...failing.facts, runs: [] } }] }], sessions: [] }); await tick();
  assert.equal(action("act:send-session"), undefined);
}
console.log("check-surface-continuity: Send to the session drafts the failure in the session's folder and sends nothing");
{
  // All connections: one Inbox across the GitHub and GitLab boards, each row with its mark, two
  // items named alike kept apart, and the choice restored; with one connection it is not offered.
  storage.delete("vults.connections-query");
  window.innerWidth = 1180;
  const on = id => ({ id, enabled: true, lastOk: 100, error: null, watching: 1, overBudget: false });
  let place = null;
  const make = (load, ids = ["github", "gitlab"]) => createConnections({
    status: async () => ids.map(on), loadPlace: async () => structuredClone(load), savePlace: async value => { place = structuredClone(value); },
    refresh: async () => {}, settings() {}, open() {}, merge: async () => {}, onMerged() {}, zeca: () => null,
  });
  const review = { ...row, item: "org/beta#9", name: "org/beta#9", title: "Review beta on GitHub", facts: { ...row.facts, repo: "org/beta" } };
  const broken = { ...row, item: "branch:org/beta@main", group: "branches", name: "org/beta", title: "main", checks: "failing",
    facts: { ...row.facts, repo: "org/beta", branch: "main", runs: [{ name: "test", state: "failed" }] } };
  const twin = { ...review, title: "Review beta on GitLab" };
  const mine = { ...row, item: "mr:team/app!3", group: "yours", name: "team/app!3", title: "My GitLab change", checks: "failing",
    facts: { ...row.facts, repo: "team/app", runs: [{ name: "build", state: "failed" }] } };
  const boards = [{ connector: "github", rows: [review, broken] }, { connector: "gitlab", rows: [twin, mine] }];
  const panel = make(null);
  const page = panel.element;
  const action = id => page.querySelectorAll("[data-fid]").find(node => node.dataset.fid === id);
  const d = node => node.querySelector("path")?.getAttribute("d");
  panel.update({ boards, sessions: [] }); await tick(); await tick();
  const heads = page.querySelectorAll(".conn-rail-head").filter(node => node.dataset.fid);
  assert.equal(heads[0].dataset.fid, "chip:*", "All connections leads the rail");
  assert.ok(heads[0].textContent.includes("All connections"));
  assert.equal(heads[0].querySelector(".conn-ring-all").querySelectorAll("svg").length, 2, "its ring holds the mark of each connection that is on");
  assert.equal(action("chip:github").getAttribute("aria-current"), "true", "a first visit still opens the first connection");
  // The rail's entries take the arrows.
  heads[0].focus();
  page.fire("keydown", { target: heads[0], key: "ArrowDown", preventDefault() {}, stopPropagation() {} });
  assert.equal(document.activeElement, action("chip:github"));
  page.fire("keydown", { target: action("chip:github"), key: "Home", preventDefault() {}, stopPropagation() {} });
  assert.equal(document.activeElement, action("chip:*"));
  assert.ok(heads[0].textContent.includes("Inbox of 2 connections"));
  // One connection: its mark is the rail's, not each row's; its new count is the Inbox's, in red.
  assert.equal(page.querySelectorAll(".conn-repo-mark").length, 0, "under one connection rows carry no mark");
  assert.equal(action("chip:github").querySelector(".conn-rail-count"), null, "the chosen connection carries no count");
  assert.ok(action("tab:inbox").querySelector(".hot"), "the Inbox's new count is the hot one");
  assert.ok(page.querySelectorAll(".conn-row").every(node => node.querySelector(".conn-row-time")), "every row keeps its time");
  action("chip:*").click(); await tick();
  assert.equal(place.chosen, "*");
  assert.equal(page.querySelector(".conn-views"), null, "views belong to one connection");
  assert.equal(page.querySelector(".conn-repos"), null, "so do repositories");
  assert.ok(page.querySelector(".conn-rail-note"), "and the rail says so");
  const rows = page.querySelectorAll(".conn-row");
  assert.equal(rows.length, 4, "every board's Inbox in one list");
  const heading = [...page.querySelectorAll(".records-head")].map(node => node.textContent);
  assert.deepEqual(heading, ["Review requests2", "Your pull and merge requests1", "Failing1"]);
  const mark = id => d(action(id).querySelector(".conn-repo-mark"));
  assert.equal(mark("row:github\norg/beta#9"), d(action("chip:github")), "each row carries its connection's mark");
  assert.equal(mark("row:gitlab\norg/beta#9"), d(action("chip:gitlab")));
  assert.notEqual(mark("row:github\norg/beta#9"), mark("row:gitlab\norg/beta#9"));
  // Items named alike stay apart: the GitLab one opens its own detail.
  action("row:gitlab\norg/beta#9").click(); await tick();
  assert.equal(place.picked, "gitlab\norg/beta#9");
  assert.equal(page.querySelector('[data-fid="detail:title"]').textContent, "Review beta on GitLab");
  assert.equal(action("row:github\norg/beta#9").classList.contains("on"), false);
  // Search runs across every board.
  const search = action("act:search");
  search.value = "beta"; search.fire("input"); await tick();
  assert.deepEqual(page.querySelectorAll(".conn-row").map(node => node.dataset.fid), ["row:github\norg/beta#9", "row:gitlab\norg/beta#9", "row:github\nbranch:org/beta@main"]);
  search.value = "GitLab"; search.fire("input"); await tick();
  assert.deepEqual(page.querySelectorAll(".conn-row").map(node => node.dataset.fid), ["row:gitlab\norg/beta#9", "row:gitlab\nmr:team/app!3"], "a connection's name finds its rows");
  search.value = ""; search.fire("input"); await tick();
  // Seen folds as in one connection's Inbox, and all seen is caught up.
  action("act:seen").click(); await tick();
  assert.ok(action("act:seen-fold").textContent.includes("Seen (1)"));
  action("act:seen-all").click(); await tick();
  assert.ok(page.textContent.includes("All caught up."));
  assert.ok(action("act:seen-fold").textContent.includes("Seen (4)"), "marked seen on both boards");
  // Restored: the merged Inbox and the GitLab row picked in it.
  const back = make(place);
  back.update({ boards, sessions: [] }); await tick(); await tick();
  assert.equal(back.element.querySelectorAll("[data-fid]").find(node => node.dataset.fid === "chip:*").getAttribute("aria-current"), "true");
  assert.equal(back.element.querySelector('[data-fid="detail:title"]').textContent, "Review beta on GitLab");
  // A place saved before All connections existed still opens its connection.
  const older = make({ chosen: "gitlab", picked: "mr:team/app!3", repo: null, tab: null, detailOpen: false });
  older.update({ boards, sessions: [] }); await tick(); await tick();
  assert.equal(older.element.querySelectorAll("[data-fid]").find(node => node.dataset.fid === "chip:gitlab").getAttribute("aria-current"), "true");
  assert.equal(older.element.querySelector('[data-fid="detail:title"]').textContent, "My GitLab change");
  // One connection: All would repeat its Inbox, so it is not offered, and a saved All falls back.
  const single = make({ chosen: "*", picked: null, repo: null, tab: null, detailOpen: false }, ["github"]);
  single.update({ boards: boards.slice(0, 1), sessions: [] }); await tick(); await tick();
  assert.equal(single.element.querySelectorAll("[data-fid]").find(node => node.dataset.fid === "chip:*"), undefined);
  assert.equal(single.element.querySelectorAll("[data-fid]").find(node => node.dataset.fid === "chip:github").getAttribute("aria-current"), "true");
  assert.ok(single.element.querySelector(".conn-views"));
}
console.log("check-surface-continuity: All connections merges every board's Inbox with each row's mark, folds seen, searches all and restores");
{
  // The three panes' finish: a named rail whose rings speak in words, views as a tablist tied to
  // their panel, the list titled by its view, zero counts hidden, repositories named with their
  // state, perches in words, a failed first check beside the list, and the narrow detail's own view.
  storage.delete("vults.connections-query");
  window.innerWidth = 1180;
  let refreshes = 0;
  const now = Date.now() / 1000;
  const status = [
    { id: "github", enabled: true, lastOk: now, error: null, watching: 2, overBudget: false, account: "me", host: "github.com" },
    { id: "gitlab", enabled: true, lastOk: null, error: "glab: run glab auth login", watching: 0, overBudget: false },
    { id: "gitea", enabled: false, lastOk: null, error: null, watching: 0, overBudget: false },
  ];
  const panel = createConnections({ status: async () => status, savePlace: async () => {}, refresh: async () => { refreshes++; },
    settings() {}, open() {}, merge: async () => {}, onMerged() {}, zeca: () => null });
  const page = panel.element;
  const action = id => page.querySelectorAll("[data-fid]").find(node => node.dataset.fid === id);
  const failing = { ...row, item: "branch:org/alpha@main", group: "branches", name: "org/alpha", title: "main", checks: "failing",
    facts: { ...row.facts, branch: "main", runs: [{ name: "test", state: "failed" }] } };
  const flock = ["s1", "s2", "s3"].map(id => ({ id, agent: "codex", project: "alpha", cwd: `/w/${id}`, status: "working", attention: "none", card: false }));
  panel.update({ boards: [{ connector: "github", rows: [row, failing] }], sessions: flock }); await tick(); await tick();
  const rail = page.querySelector(".conn-rail");
  assert.equal(rail.tag, "nav"); assert.equal(rail.getAttribute("aria-label"), "Connections");
  const ring = id => (action(`chip:${id}`) ?? page.querySelectorAll(".conn-rail-head").find(h => h.textContent.startsWith(id === "gitlab" ? "GitLab" : "Gitea"))).querySelector(".conn-ring");
  assert.equal(ring("github").getAttribute("role"), "img");
  assert.equal(ring("github").getAttribute("aria-label"), "Synced", "the ring's color has words");
  assert.equal(action("chip:github").querySelector(".conn-rail-state"), null, "synced needs no second word");
  assert.ok(action("chip:github").textContent.includes("@me · github.com"));
  assert.equal(ring("gitlab").getAttribute("aria-label"), "Its last check failed");
  assert.equal(ring("gitlab").parentElement.querySelector(".conn-rail-state").textContent, "Its last check failed", "a failed check is written, not only red");
  assert.equal(page.querySelectorAll(".conn-rail-head").find(h => h.textContent.startsWith("Gitea")), undefined, "a connector that is off stays out of the rail");
  assert.ok(action("act:rail-add"), "one quiet way to add a connection ends the rail");
  // The rail folds to its marks and back, and the chosen connection's views and repositories close
  // and open; the layout is kept on this computer.
  action("act:rail-fold").click(); await tick();
  assert.ok(page.querySelector(".conn-rail").classList.contains("folded"));
  assert.ok(page.querySelector(".conn-shell").classList.contains("rail-folded"));
  assert.equal(page.querySelector(".conn-views"), null, "folded, only the marks stay");
  assert.equal(action("act:rail-fold").getAttribute("aria-expanded"), "false");
  assert.ok(JSON.parse(storage.get("vults.connections.rail")).folded);
  action("act:rail-fold").click(); await tick();
  assert.equal(page.querySelector(".conn-rail").classList.contains("folded"), false);
  action("chip:github").click(); await tick();
  assert.equal(page.querySelector(".conn-views"), null, "the chosen head closes its views");
  assert.equal(action("chip:github").getAttribute("aria-expanded"), "false");
  action("chip:github").click(); await tick();
  assert.ok(page.querySelector(".conn-views"), "and opens them again");
  action("act:repos-fold").click(); await tick();
  assert.equal(page.querySelectorAll(".conn-repo-pick").length, 0, "the repositories close under their heading");
  action("act:repos-fold").click(); await tick();
  assert.ok(page.querySelectorAll(".conn-repo-pick").length > 0);
  // Repositories: every repository as a card, the failing first, with who works there; a card
  // leads to that repository's items.
  action("tab:repos").click(); await tick();
  const cards = page.querySelectorAll(".conn-repo-card");
  assert.ok(cards.length >= 1, "every repository at a glance");
  assert.ok(cards[0].classList.contains("failing"), "the failing repository leads");
  assert.ok(cards[0].textContent.includes("test failed"), "its card names what failed");
  assert.ok(cards[0].textContent.includes("working here"), "the flock working there perches on it");
  cards[0].fire("click"); await tick();
  assert.equal(action("tab:runs").getAttribute("aria-selected"), "true", "a failing repository opens on its runs");
  assert.ok(page.querySelectorAll(".conn-repo-pick").find(b => b.classList.contains("on")), "and the rail shows it filtered");
  assert.ok(action("act:clear-repo"), "a filter shows beside the search");
  action("act:clear-repo").click(); await tick();
  assert.ok(!action("act:clear-repo"), "and clears in one click");
  assert.equal(action("repo:*").getAttribute("aria-pressed"), "true", "All repositories is the way back, said");
  action("tab:inbox").click(); await tick();
  const tabs = page.querySelector(".conn-views");
  assert.equal(tabs.getAttribute("role"), "tablist");
  assert.equal(tabs.getAttribute("aria-orientation"), "vertical", "the rail's views run down");
  assert.equal(action("tab:inbox").getAttribute("aria-controls"), "conn-view");
  const view = page.querySelector(".conn-main");
  assert.equal(view.id, "conn-view"); assert.equal(view.getAttribute("role"), "tabpanel");
  assert.equal(view.getAttribute("aria-labelledby"), action("tab:inbox").id);
  assert.equal(action("tab:rels").querySelector("b"), null, "a view with nothing in it shows no 0");
  const tools = page.querySelector(".conn-list").querySelector(".panel-tools");
  assert.equal(tools.querySelector("strong").textContent, "Inbox", "the list is titled by its view");
  assert.equal(tools.querySelector(".conn-count").textContent, "2");
  const alpha = action("repo:org/alpha");
  assert.equal(alpha.getAttribute("aria-label"), "org/alpha: Checks failing", "the CI dot's color in words");
  assert.equal(alpha.getAttribute("aria-pressed"), "false");
  const perches = alpha.parentElement.querySelectorAll(".conn-perch").map(p => p.textContent);
  assert.deepEqual(perches, ["Codex working here", "Codex working here", "1 more"], "perched sessions read as text");
  const waiting = page.querySelectorAll(".conn-waiting");
  assert.equal(waiting.length, 1); assert.ok(view.contains(waiting[0]), "a failed first check sits beside the list, not under the page");
  assert.ok(action("copy-fix:gitlab"));
  action(`row:${failing.item}`).click(); await tick();
  const where = page.querySelector(".conn-detail-head").querySelector(".conn-detail-ref");
  assert.equal(where.textContent, "org/alpha"); assert.equal(where.title, "org/alpha", "a long name keeps its whole self in the title");
  assert.equal(page.querySelector(".conn-context").children[0].className, "conn-tag failing", "the state word leads the facts");
  // Narrow: the views turn sideways, and a row's detail is its own view with a way back.
  window.innerWidth = 480; panel.redraw();
  assert.equal(page.querySelector(".conn-views").getAttribute("aria-orientation"), "horizontal");
  action(`row:${failing.item}`).click(); await tick();
  assert.ok(page.querySelector(".conn-shell").classList.contains("detail-open"));
  assert.equal(document.activeElement, action("act:back-detail"));
  action("act:back-detail").click(); await tick();
  assert.equal(page.querySelector(".conn-shell").classList.contains("detail-open"), false);
  assert.equal(document.activeElement, action(`row:${failing.item}`), "Back returns to the row it came from");
  window.innerWidth = 1180;
  // No card at all: the page keeps its title, a failed poll offers Try again.
  const empty = createConnections({ status: async () => [], refresh: async () => { refreshes++; throw Error("offline"); },
    settings() {}, open() {}, merge: async () => {}, onMerged() {}, zeca: () => null });
  empty.update({ boards: [] }); await tick(); await tick();
  assert.equal(empty.element.children[0].querySelector("h2").textContent, "Connections", "the title leads every state");
  assert.ok(empty.element.querySelector('[data-fid="act:add-connection"]'), "with nothing on, Add a connection is the next step");
  assert.equal(empty.element.querySelector('[data-fid="act:manage"]'), null, "the empty state's button already opens Settings");
  // On and waiting, a poll that fails says so with Try again, which polls again.
  const waitingUI = createConnections({ status: async () => [{ id: "github", enabled: true, lastOk: null, error: null, watching: 0, overBudget: false }],
    refresh: async () => { refreshes++; throw Error("offline"); }, settings() {}, open() {}, merge: async () => {}, onMerged() {}, zeca: () => null });
  waitingUI.update({ boards: [] }); await tick(); await tick();
  const at = id => waitingUI.element.querySelector(`[data-fid="${id}"]`);
  assert.ok(at("act:manage"), "Manage connections stays while one is on and waiting");
  const before = refreshes;
  at("refresh:github").click(); await tick(); await tick();
  assert.ok(waitingUI.element.textContent.includes("Connections could not update"));
  at("act:retry").click(); await tick(); await tick();
  assert.equal(refreshes, before + 2, "Try again polls again");
}
console.log("check-surface-continuity: Connections rail named with rings in words, views tablist tied to its panel, titled list, hidden zeros, repository states and perches as text, failed first check beside the list, narrow detail view and titled empty states");

// A queue or async acceptance never becomes a completed merge or unlocks another click.
for(const [status,label] of [["queued","In merge queue"],["accepted_pending_verification","Merge pending"]]){
 let onMerged,writes=0;
 const page=createConnections({status:async()=>[],refresh:async()=>{},onMerged:cb=>{onMerged=cb;},merge:async()=>{writes++;},settings(){},open(){},zeca:()=>null});
 const queuedRow={...mergeRow};
 page.update({boards:[{connector:"github",title:"GitHub",rows:[queuedRow]}]});await tick();
 page.element.querySelector(".conn-row").fire("click");
 onMerged({connector:"github",item:queuedRow.item,error:null,status});
 assert.ok(page.element.textContent.includes(label));assert.ok(!page.element.textContent.includes("Merged"));
 const button=nodes(page.element).find(n=>n.textContent===label&&n.tagName==="BUTTON");assert.ok(button?.disabled);
 page.update({boards:[{connector:"github",title:"GitHub",rows:[{...queuedRow,merge:false}]}]});await tick();
 assert.ok(page.element.textContent.includes(label),"Polling away the old merge offer retains the pending outcome");assert.equal(writes,0);
}
console.log("check-surface-continuity: queued and pending merges stay distinct, disabled and retained after offer refresh");

// The agent proposal exercises the production scene and Chat without bridge writes or model calls.
{
 const fixtures=[{id:"developer",built_in:true,revision:1,title:"Developer",about:"Focused changes with clear checks and explanations.",species:"atratus",look:"none",instructions:"Implement the requested change within the selected project. Explain the result, checks and remaining limitations.",skills:[],skill_catalog:[{id:"verify-change",revision:1,title:"Verify the change",content:"Choose checks that exercise the changed behavior. Report what passed and distinguish automated checks from manual validation."}],access:"ask"}];
 const original=JSON.stringify(fixtures);let closed=0;
 const preview=createAgentPreview(fixtures,()=>{closed++;});
 document.body.replaceChildren(preview.element);preview.visible(true);
 const buttons=()=>nodes(preview.element).filter(n=>n.tagName==="BUTTON");
 const click=text=>{const node=buttons().find(n=>n.textContent===text);assert.ok(node,`Missing preview action: ${text}`);node.click();};
 const field=label=>preview.element.querySelector(`[aria-label="${label}"]`);
 assert.equal(preview.element.querySelectorAll(".agent-preview-card").length,2);
 assert.ok(preview.element.textContent.includes("Design preview."));
 click("Edit specialist");
 const name=field("Specialist name");name.value="Retained preview draft";name.fire("input");
 const search=field("Search skills");search.value="missing";search.fire("input");
 assert.ok(preview.element.textContent.includes("No matching skills."));
 assert.equal(name.value,"Retained preview draft");
 search.value="";search.fire("input");
 const check=field("Verify the change");check.checked=false;check.fire("change");
 assert.ok(preview.element.textContent.includes("0 selected"));
 field("Verify the change").checked=true;field("Verify the change").fire("change");
 const executor=field("Executor");executor.value="api";executor.fire("change");
 const provider=field("Provider");provider.value="openai";provider.fire("change");
 const model=field("Default model");model.value="preview-model";model.fire("input");
 preview.element.querySelector("form").fire("submit",{preventDefault(){}});
 assert.ok(preview.element.textContent.includes("Retained preview draft"));assert.ok(preview.element.textContent.includes("preview-model"));
 assert.ok(preview.element.textContent.includes("OpenAI"));
 click("Edit specialist");field("Specialist name").value="Discarded change";field("Specialist name").fire("input");click("Cancel");nodes(document.body).find(n=>n.tagName==="BUTTON"&&n.textContent==="Discard and leave").click();
 assert.ok(!preview.element.textContent.includes("Discarded change"));
 click("Open preview chat");
 field("Project").value="example";field("Project").fire("change");
 const input=preview.element.querySelector("textarea");input.value="Local preview message";input.fire("input");
 input.fire("keydown",{key:"Enter",preventDefault(){},stopPropagation(){}});await tick();
 assert.ok(preview.element.textContent.includes("Preview only. Your message was not sent to a model."));
 click("Back to specialists");click("Open preview chat");
 assert.ok(preview.element.textContent.includes("Local preview message"));assert.equal(field("Project").value,"example");
 assert.equal(field("Project").disabled,true);assert.equal(field("Executor").disabled,true);assert.equal(Boolean(field("Access for this profile").disabled),false);
 click("Back to specialists");click("Archive specialist");assert.ok(preview.element.textContent.includes("Restore specialist"));click("Restore specialist");
 assert.ok(preview.element.textContent.includes("Open preview chat"));
 const agentSearch=field("Search specialists");agentSearch.value="no match";agentSearch.fire("input");
 assert.ok(preview.element.textContent.includes("No matching specialists."));
 assert.equal(JSON.stringify(fixtures),original,"Preview edits, skills, preferences and archive never mutate the real catalog");
 click("Create specialist");field("Specialist name").value="Blank agent";field("Specialist name").fire("input");field("Instructions").value="Use only the selected project.";field("Instructions").fire("input");
 preview.element.querySelector("form").fire("submit",{preventDefault(){}});assert.ok(preview.element.textContent.includes("Blank agent"));
 click("Close preview");assert.equal(closed,1);preview.visible(false);
}
console.log("check-surface-continuity: agent proposal keeps real data unchanged through search, draft cancel/save, skill filtering, defaults, simulated Chat, retained messages/project and archive/restore");

{
 const profile={id:"developer",built_in:true,revision:1,title:"Developer",species:"atratus",look:"none",access:"ask",state:{version:0,defaults:{executor:"claude",model:null,effort:null},archived:false},providers:[{id:"ollama",label:"Ollama",local:true}]};
 const original=JSON.stringify(profile),writes=[],sent=[],drafts=[];let generation=11,savedChoice=null;
 const snapshot=()=>({generation,choice:savedChoice,profileTitle:"Developer",profileRevision:1,profileSpecies:"atratus",profileLook:"none",conversation:null,draft:{text:"Keep this draft",files:[],folder:null,provider:savedChoice?.executor==="api"?"api":"claude",generation}});
 const api={current:async()=>snapshot(),choice:(...args)=>new Promise((resolve,reject)=>writes.push({args,resolve,reject})),
  saveDraft:async(id,draft,expected)=>{assert.equal(id,"developer");if(expected!==generation)throw "The conversation changed before sending. Review your draft and try again.";drafts.push({draft,expected});},
  conversations:async()=>[],send:async(...args)=>{sent.push(args);},decide:async()=>{},stop:async()=>{},open:async()=>{throw "unused";},rename:async()=>{},remove:async()=>({current:false,reset:null}),
  reset:async()=>{generation++;savedChoice=null;return {...snapshot(),provider:"claude"};}};
 const make=()=>{const identity={name:"Developer",revision:1,species:"atratus",look:"none",state:structuredClone(profile.state),providers:profile.providers};return new ChatPanel(specialistBackend(api,profile,identity),()=>{},{window:"nest",specialist:identity});};
 let panel=make();document.body.replaceChildren(panel.element);await panel.restore();panel.toggle(true);
 const input=()=>panel.element.querySelector(".composer").querySelector("textarea");
 const control=label=>panel.element.querySelectorAll("input, select").find(n=>n.getAttribute("aria-label")===label);
 const menu=()=>panel.element.querySelector(".model-menu");
 const open=()=>panel.element.querySelector(".model").click();
 const row=key=>nodes(menu()).find(n=>n.dataset?.choice===key);
 // The specialist's conversation uses the chat's own picker: engines with their marks, then models.
 open();assert.ok(row("engine:claude")&&row("engine:codex")&&row("engine:acp:antigravity")&&row("engine:api"),"The shared picker lists the specialist's engines");
 assert.ok(!row("engine:acp:opencode"),"Only the engines a specialist runs on");
 const apiRow=row("engine:api");apiRow.click();apiRow.click();await tick();assert.equal(writes.length,1,"Only one choice write may be pending");
 assert.deepEqual(writes[0].args,["developer",{executor:"api",provider:"ollama",model:null},11]);
 assert.equal(input().readOnly,true);writes[0].reject("storage");await tick();
 assert.equal(input().value,"Keep this draft");assert.ok(menu().querySelector('[role="alert"]'),"A failed save reopens the picker with why");assert.ok(panel.element.querySelector(".model").textContent.includes("Claude"));
 row("engine:api").click();await tick();
 generation=12;savedChoice=writes[1].args[1];writes[1].resolve(snapshot());await tick();await tick();
 assert.equal(input().value,"Keep this draft");assert.ok(panel.element.querySelector(".model").textContent.includes("Ollama"));assert.equal(drafts.at(-1).expected,12);
 assert.equal(JSON.stringify(profile),original,"A conversation override never edits agent defaults or access");
 panel.toggle(false);panel.element.remove();panel=make();document.body.append(panel.element);await panel.restore();panel.toggle(true);
 assert.ok(panel.element.querySelector(".model").textContent.includes("Ollama"),"Reopening reads the retained native override");
 input().value="Use my choice";input().fire("input");input().fire("keydown",{key:"Enter",preventDefault(){}});await tick();
 assert.deepEqual(sent.at(-1),["developer","Use my choice",12,null,[]]);assert.equal(panel.element.querySelector(".model").disabled,true,"Nothing switches mid-reply");
 open();assert.equal(writes.length,2,"A replying conversation cannot change its executor");panel.receive({kind:"done"});
 panel.newConversation();await tick();await tick();assert.ok(panel.element.querySelector(".model").textContent.includes("Claude"));
 open();row("model:default").click();await tick();
 generation=15;savedChoice=null;panel.sync({kind:"reset",from:"history",provider:"claude",generation});
 input().value="New source draft";input().fire("input");writes[2].resolve({...snapshot(),generation:14,choice:{executor:"claude",model:"temporary",effort:null}});await tick();
 assert.equal(input().value,"New source draft");assert.ok(!panel.element.querySelector(".model").textContent.includes("temporary"));
 assert.equal(input().readOnly,false,"A late response cannot lock or change the new source");
 panel.toggle(false);panel.element.remove();
}
{
 const profile={id:"developer"};
 const identity={name:"Old revision",revision:1,species:"atratus",look:"none",choice:{executor:"claude",model:"old",effort:null}};
 const reset={provider:"api",generation:23,profileTitle:"Current revision",profileRevision:2,profileSpecies:"gypaetus",profileLook:"crown",choice:null,conversation:null,draft:{text:"",files:[],folder:null,provider:"api"}};
 const backend=specialistBackend({
  remove:async(...args)=>{assert.deepEqual(args,["developer",42]);return {current:true,reset};},
  reset:async(...args)=>{assert.deepEqual(args,["developer",22]);return reset;},
  open:async(...args)=>{assert.deepEqual(args,["developer",42,22]);return {generation:23};},
 },profile,identity);
 assert.deepEqual(await backend.reset(null,22),reset);
 assert.deepEqual(await backend.open(42,22),{generation:23});
 assert.deepEqual(await backend.remove(42),{...reset,current:true});
 assert.equal(identity.name,"Old revision","Adapters leave identity publication to the source-fenced Chat panel");
 assert.equal(identity.revision,1);assert.equal(identity.look,"none");
}
console.log("check-surface-continuity: per-conversation executor/model overrides, native profile/generation scope, pending/failure/retry, retained drafts, reopening, immutable defaults and late-reset rejection");

{
 const picks=[],sends=[],drafts=[];const generations={reviewer:31,developer:71};
 const profile=id=>({id,built_in:true,revision:1,title:id,species:"atratus",look:"none",access:"ask",state:{version:0,defaults:{executor:"claude",model:null,effort:null},archived:false}});
 const api={current:async id=>({generation:generations[id],profileTitle:id,profileRevision:1,profileSpecies:"atratus",profileLook:"none",conversation:null,draft:{text:"Files draft",files:[],folder:null,provider:"claude"}}),
  pickFiles:(...args)=>new Promise((resolve,reject)=>picks.push({args,resolve,reject})),
  saveDraft:async(id,draft,expected)=>{if(expected!==generations[id])throw "The conversation changed before sending. Review your draft and try again.";drafts.push({id,draft});},
  conversations:async()=>[],send:async(...args)=>{sends.push(args);},decide:async()=>{},stop:async()=>{},open:async()=>{throw "unused";},rename:async()=>{},remove:async()=>({current:false,reset:null}),
  reset:async id=>{generations[id]++;return {generation:generations[id],provider:"claude",profileTitle:id,profileRevision:1,profileSpecies:"atratus",profileLook:"none",conversation:null,draft:{text:"",files:[],folder:null,provider:"claude"}};}};
 const make=id=>{const p=profile(id),identity={name:id,revision:1,species:p.species,look:p.look,state:p.state};return new ChatPanel(specialistBackend(api,p,identity),()=>{},{window:"nest",specialist:identity});};
 const panel=make("reviewer");document.body.replaceChildren(panel.element);await panel.restore();panel.toggle(true);
 const input=()=>panel.element.querySelector("textarea");const attach=()=>panel.element.querySelector(".attach");
 attach().click();attach().click();await tick();assert.equal(picks.length,1);assert.deepEqual(picks[0].args,["reviewer",31,"Attach a file"]);
 picks[0].reject("picker failed");await tick();assert.equal(input().value,"Files draft");assert.ok(panel.element.textContent.includes("Your draft stays here"));
 attach().click();await tick();picks[1].resolve({generation:31,to:"nest",copied:["/inbox/owned.txt"],refused:[]});await tick();
 assert.equal(panel.element.querySelectorAll(".chip").length,1);assert.deepEqual(drafts.at(-1).draft.files,["/inbox/owned.txt"]);assert.equal(input().value,"Files draft");
 attach().click();await tick();generations.reviewer=32;panel.sync({kind:"reset",from:"history",provider:"claude",generation:32});
 input().value="New source words";input().fire("input");picks[2].resolve({generation:31,to:"nest",copied:["/inbox/stale.txt"],refused:[]});await tick();
 assert.equal(panel.element.querySelectorAll(".chip").length,0,"A late chooser cannot attach into a new conversation");assert.equal(input().value,"New source words");
 attach().click();await tick();panel.toggle(false);
 const other=make("developer");document.body.replaceChildren(other.element);await other.restore();other.toggle(true);
 picks[3].resolve({generation:32,to:"nest",copied:["/inbox/reviewer-only.txt"],refused:[]});await tick();
 assert.equal(other.element.querySelectorAll(".chip").length,0,"A profile chooser never delivers to the active recipient by accident");
 assert.equal(panel.element.querySelectorAll(".chip").length,1,"The original profile retains its own selected copy");
 other.toggle(false);other.element.remove();document.body.append(panel.element);panel.toggle(true);
 input().value="";input().fire("input");input().fire("keydown",{key:"Enter",preventDefault(){}});await tick();
 assert.deepEqual(sends.at(-1),["reviewer","",32,null,["/inbox/reviewer-only.txt"]],"Files-only messages use the selected profile and source");
 attach().click();await tick();picks[4].reject("picker failed");await tick();
 assert.equal(panel.element.querySelector(".send").classList.contains("stop"),true,"A picker failure never stops a streaming turn or settles its approvals");
 panel.receive({kind:"done"});
 const beforeCancel=panel.element.textContent;attach().click();await tick();picks[5].resolve({generation:32,to:"nest",copied:[],refused:[]});await tick();
 assert.equal(panel.element.textContent,beforeCancel,"Cancelling the chooser leaves the conversation untouched");
 panel.toggle(false);panel.element.remove();
}
console.log("check-surface-continuity: scoped specialist file chooser, duplicate/failure/retry, retained draft, reset and recipient races, files-only send and streaming continuity");

// Developer and Reviewer GitHub grants are independent, explicit and persisted before display.
{
 const grant={version:0,enabled:false,repository:"",host:"",account:""};const writes=[],changed=[];
 const profile=id=>({id,built_in:true,revision:1,title:id==="developer"?"Developer":"Reviewer",about:"Changes",species:"atratus",look:"none",instructions:"Pinned",skills:[],skill_catalog:[],access:"ask",github:{...grant},state:{version:0,archived:false,defaults:{executor:"codex",model:null,effort:null}}});
 const profiles=createProfiles(async()=>[profile("developer"),profile("reviewer")],()=>{},undefined,undefined,undefined,p=>changed.push(p),undefined,
  (...args)=>new Promise((resolve,reject)=>writes.push({args,resolve,reject})));
 document.body.replaceChildren(profiles.element);profiles.visible(true);await tick();
 const click=text=>{const button=nodes(profiles.element).find(n=>n.tagName==="BUTTON"&&n.textContent===text);assert.ok(button,`Missing ${text}`);button.click();};
 const repository=()=>profiles.element.querySelector('[aria-label="GitHub repository"]');
 repository().value="org/repo";click("Enable GitHub");click("Enable GitHub");
 assert.equal(writes.length,1);assert.deepEqual(writes[0].args,["developer",0,true,"org/repo"]);
 assert.ok(!profiles.element.textContent.includes("Enabled for"),"Enabling is shown only after a successful save");
 writes[0].reject("offline");await tick();assert.equal(repository().value,"org/repo");
 assert.ok(profiles.element.textContent.includes("Could not update GitHub access"));
 click("Enable GitHub");writes[1].resolve({version:1,enabled:true,repository:"org/repo",host:"github.com",account:"maintainer"});await tick();
 assert.ok(profiles.element.textContent.includes("Enabled for maintainer on github.com"));assert.equal(repository().disabled,true);
 profiles.select("reviewer");assert.equal(repository().value,"");click("Enable GitHub");
 assert.equal(writes[2].args[0],"reviewer");writes[2].reject("invalid");await tick();
 profiles.select("developer");click("Disable GitHub");assert.deepEqual(writes[3].args,["developer",1,false,"org/repo"]);
 writes[3].resolve({version:2,enabled:false,repository:"org/repo",host:"github.com",account:"maintainer"});await tick();
 assert.equal(repository().disabled,false);assert.equal(changed.at(-1).github.enabled,false);
 profiles.visible(false);profiles.element.remove();
}
console.log("check-surface-continuity: per-profile GitHub enable/disable, exact repository/version, persist-before-display, duplicate guard and failed-save draft retention");

// Cached service grants are independent per profile/provider and retain failed-save drafts.
{
 const writes=[],changed=[];
 const profile=id=>({id,built_in:true,revision:1,title:id==="developer"?"Developer":"Reviewer",about:"Changes",species:"atratus",look:"none",instructions:"Pinned",skills:[],skill_catalog:[],access:"ask",connector_snapshots:{},state:{version:0,archived:false,defaults:{executor:"api",model:null,effort:null}}});
 const profiles=createProfiles(async()=>[profile("developer"),profile("reviewer")],()=>{},undefined,undefined,undefined,p=>changed.push(p),undefined,undefined,
  (...args)=>new Promise((resolve,reject)=>writes.push({args,resolve,reject})));
 document.body.replaceChildren(profiles.element);profiles.visible(true);await tick();
 const field=provider=>profiles.element.querySelectorAll("fieldset").find(n=>n.textContent.includes(provider==="gitlab"?"Cached GitLab snapshot":"Cached Gitea snapshot"));
 const repository=provider=>field(provider).querySelector("input");
 const click=(provider,text)=>{const button=nodes(field(provider)).find(n=>n.tagName==="BUTTON"&&n.textContent===text);assert.ok(button);button.click();};
 repository("gitlab").value="team/sub/app";click("gitlab","Enable cached read");click("gitlab","Enable cached read");
 assert.equal(writes.length,1);assert.deepEqual(writes[0].args,["developer","gitlab",0,true,"team/sub/app"]);
 assert.ok(!field("gitlab").textContent.includes("Enabled for"));
 writes[0].reject("stale");await tick();assert.equal(repository("gitlab").value,"team/sub/app");assert.ok(profiles.element.textContent.includes("Could not update cached connector access"));
 click("gitlab","Enable cached read");writes[1].resolve({version:1,enabled:true,repository:"team/sub/app",host:"gitlab.com",account:"alice",namespace:"alice@42"});await tick();
 assert.equal(repository("gitlab").disabled,true);assert.equal(repository("gitea").value,"");
 profiles.select("reviewer");assert.equal(repository("gitlab").value,"");
 repository("gitea").value="me/app";click("gitea","Enable cached read");assert.deepEqual(writes[2].args,["reviewer","gitea",0,true,"me/app"]);
 writes[2].resolve({version:1,enabled:true,repository:"me/app",host:"https://git.example.com/",account:"alice",namespace:"gen:alice@1"});await tick();
 assert.equal(repository("gitlab").disabled,false);
 profiles.select("developer");click("gitlab","Disable cached read");assert.deepEqual(writes[3].args,["developer","gitlab",1,false,"team/sub/app"]);
 writes[3].resolve({version:2,enabled:false,repository:"team/sub/app",host:"gitlab.com",account:"alice",namespace:"alice@42"});await tick();
 assert.equal(changed.at(-1).connector_snapshots.gitlab.enabled,false);assert.equal(repository("gitlab").disabled,false);
 profiles.visible(false);profiles.element.remove();
 const identity={name:"Developer",revision:1,species:"atratus",look:"none",snapshots:{gitlab:{version:1,enabled:true,repository:"team/sub/app",host:"gitlab.com",account:"alice",namespace:"alice@42"}}};
 const panel=new ChatPanel({models:async()=>[],pick:async()=>({}),keyboard:()=>{},saveDraft:async()=>{}},()=>{},{window:"nest",specialist:identity});
 assert.ok(panel.element.textContent.includes("GitLab: team/sub/app"));assert.ok(panel.element.textContent.includes("Cached read only."));
 panel.setProfileSnapshots({});assert.ok(!panel.element.textContent.includes("GitLab: team/sub/app"));panel.toggle(false);
}
console.log("check-surface-continuity: cached connector grants keep profile/provider scope, versions, failed drafts, duplicate guards and chat notices independent");

// A specialist gets every chat tool that does not depend on who speaks, and a dropped folder is its project.
{
 const shared={models:async()=>[],engines:async()=>({}),signIn:async()=>{},paths:async()=>[],paste:async()=>"",pickFolder:async()=>null,checkFolder:async p=>p,recentFolders:async()=>[],worktreePlan:async()=>({path:"/w",branch:"b",base:"main"}),worktreeAdd:async()=>"/w",openSettings(){}};
 const identity={name:"Developer",revision:1,species:"atratus",look:"none",state:{version:0,archived:false,defaults:{executor:"claude",model:null,effort:null}}};
 const backend=specialistBackend({shared,current:async()=>{throw "unused";},conversations:async()=>[],send:async()=>{},open:async()=>{throw "unused";},reset:async()=>{throw "unused";},stop:async()=>{},decide:async()=>{},saveDraft:async()=>{},rename:async()=>{},remove:async()=>({current:false,reset:null})},{id:"developer"},identity);
 for (const key of Object.keys(shared)) assert.equal(typeof backend[key],"function",`A specialist gets the shared ${key}`);
 const panel=new ChatPanel(backend,()=>{},{window:"nest",specialist:identity});document.body.replaceChildren(panel.element);panel.generation=3;panel.restored=true;
 panel.attach([],[],["/projects/app"]);assert.equal(panel.folder,"/projects/app","A folder dropped before the first message is where the specialist works");
 panel.toggle(false);panel.element.remove();
}
console.log("check-surface-continuity: a specialist shares the chat's folder, @, worktree, engine and model tools; a dropped folder is its project");

// Selecting Codex in conversation setup must reach native admission as Codex.
{
 const writes=[];const identity={name:"Developer",revision:1,species:"atratus",look:"none",state:{version:0,archived:false,defaults:{executor:"claude",model:null,effort:null}}};
 const panel=new ChatPanel({models:async p=>p==="codex"?[{id:"codex-test-model",label:"Codex Test",efforts:["high"]}]:[],pick:async()=>({}),keyboard:()=>{},saveDraft:async()=>{},
  setSpecialistChoice:async(choice,generation)=>{writes.push({choice,generation});return {generation:18,choice};}},()=>{},{window:"nest",specialist:identity});
 document.body.replaceChildren(panel.element);panel.generation=17;panel.restored=true;
 panel.element.querySelector(".model").click();await tick();
 const row=key=>nodes(panel.element.querySelector(".model-menu")).find(n=>n.dataset?.choice===key);
 row("engine:codex").click();await tick();await tick();
 assert.equal(writes.length,0,"Browsing another engine does not choose it");
 row("model:codex-test-model").click();await tick();
 assert.deepEqual(writes,[{generation:17,choice:{executor:"codex",model:"codex-test-model",effort:null}}]);
 assert.equal(panel.provider,"codex");assert.ok(panel.element.querySelector(".model").textContent.includes("Codex"));
 panel.toggle(false);panel.element.remove();
}
console.log("check-surface-continuity: explicit Codex selection preserves executor/model/effort and never falls back to Claude");

// Lifecycle announcements remain separate from token rendering and respect the visible owner.
{
 const setTimer = window.setTimeout, clearTimer = window.clearTimeout;
 const queued = new Map(); let sequence = 90000;
 window.setTimeout = (callback, delay) => { if (delay !== 80) return setTimer(callback, delay); const id = ++sequence; queued.set(id, callback); return id; };
 window.clearTimeout = id => { if (!queued.delete(id)) clearTimer(id); };
 const flush = () => { const callbacks = [...queued.values()]; queued.clear(); callbacks.forEach(fn => fn()); };
 const actions = [];
 const panel = new ChatPanel({ models:async()=>[], pick:async()=>({}), keyboard(){}, saveDraft:async()=>{}, decide:()=>actions.push("decide"), send:()=>actions.push("send") },()=>{},{window:"nest"});
 document.body.append(panel.element); await tick(); panel.toggle(true);
 const status = nodes(panel.element).find(n => n.className === "sr-only" && n.getAttribute("role") === "status");
 assert.equal(status.getAttribute("aria-live"), "polite");
 assert.equal(status.getAttribute("aria-atomic"), "true");
 panel.input.focus(); const focus = document.activeElement;
 panel.sync({kind:"sent",from:"island",provider:"claude",folder:null,text:"Question",files:[]}); flush();
 assert.ok(status.textContent.includes("is replying"));
 const startingStatus = status.textContent;
 panel.receive({kind:"text",text:"First half "});
 panel.receive({kind:"text",text:"second half"});
 flush();
 assert.equal(status.textContent,startingStatus,"Streaming tokens never change the announcement");
 panel.receive({kind:"permission",id:"announce-request",tool:"Bash",target:"git status",full:null,description:null,added:0,removed:0,always:false,outside:null}); flush();
 assert.ok(status.textContent.includes("needs your permission for Bash"));
 assert.deepEqual(actions,[],"Announcements cannot answer or send");
 panel.receive({kind:"done"}); flush();
 assert.ok(status.textContent.includes("finished replying"));
 assert.ok(status.textContent.includes("First half second half"));
 assert.equal(document.activeElement,focus,"Updates preserve composer focus");
 panel.receive({kind:"error",message:"Fixture error"}); flush();
 assert.equal(status.textContent,"Chat error. Review the message in the conversation.");
 panel.receive({kind:"stopped"}); panel.toggle(false); flush();
 assert.equal(status.textContent,"","Closing cancels pending announcements");
 panel.receive({kind:"error",message:"Hidden error"}); flush();
 assert.equal(status.textContent,"","Hidden panels stay silent");
 panel.toggle(true); panel.receive({kind:"error",message:"Old conversation"});
 panel.sync({kind:"reset",from:"island",provider:"claude",generation:33}); flush();
 assert.equal(status.textContent,"","A new conversation cancels obsolete announcements");
 panel.toggle(false); panel.element.remove(); window.setTimeout=setTimer; window.clearTimeout=clearTimer;
}
console.log("check-surface-continuity: Chat announces start/completion/error/permission without tokens, side effects, focus theft or stale hidden announcements");

for (const surface of ["island","nest"]) {
 const effects=[];
 const setupPanel=new ChatPanel({models:async()=>[],pick:async()=>({}),keyboard(){},openSettings:()=>effects.push("settings"),saveDraft:async()=>{},send:()=>effects.push("send"),decide:()=>effects.push("decide")},()=>{},{window:surface});
 document.body.append(setupPanel.element);await tick();setupPanel.toggle(true);
 const setup=setupPanel.element.querySelector(".setup"),help=setupPanel.element.querySelector(".setup-menu");
 assert.equal(setup.tagName,"BUTTON");assert.equal(setup.getAttribute("aria-label"),"Your setup");
 assert.equal(setup.getAttribute("aria-controls"),help.id);
 setup.fire("keydown",{key:"ArrowDown",preventDefault(){}});await tick();
 assert.equal(setup.getAttribute("aria-expanded"),"true");
 assert.ok(help.textContent.includes("CLAUDE.md"));assert.ok(help.textContent.includes("already trust"));
 assert.equal(document.activeElement,help.querySelector(".setup-settings"),"Without an environment choice to make, focus goes to Chat settings");
 setupPanel.element.fire("keydown",{key:"Escape",preventDefault(){},stopPropagation(){}});
 assert.equal(setup.getAttribute("aria-expanded"),"false");assert.equal(document.activeElement,setup);
 assert.deepEqual(effects,[],"Opening and dismissing setup help has no side effects");
 setup.click();help.querySelector(".setup-settings").click();assert.deepEqual(effects,["settings"]);
 setup.click();setupPanel.element.querySelector(".model").click();
 assert.equal(help.classList.contains("on"),false,"Only one Chat picker can stay open");
 setupPanel.dismissMenus();setup.click();setupPanel.toggle(false);
 assert.equal(help.classList.contains("on"),false,"Closing Chat also closes its setup explanation");
 setupPanel.element.remove();
}
console.log("check-surface-continuity: setup help is named/focusable, exposes scope, closes with Escape/focus return and only navigates on explicit settings action");
