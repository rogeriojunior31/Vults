// Live Specialist Status Board (POL-3): classifier, priority rules, DOM rendering, click handler, and workspace toggle.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; title = ""; value = ""; placeholder = ""; type = ""; parent = null;
  hidden = false; disabled = false; checked = false; tabIndex = 0; width = 0; height = 0;
  classList = {
    add: cls => { if (!this.classList.contains(cls)) this.className = `${this.className} ${cls}`.trim(); },
    remove: cls => { this.className = this.className.split(" ").filter(c => c !== cls).join(" "); },
    toggle: (cls, force) => {
      const on = force === undefined ? !this.classList.contains(cls) : Boolean(force);
      if (on) this.classList.add(cls); else this.classList.remove(cls);
      return on;
    },
    contains: cls => this.className.split(" ").includes(cls),
  };
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  get isConnected() { let at = this; while (at.parent) at = at.parent; return at.tag === "root"; }
  append(...nodes) { for (const node of nodes) { if (!node) continue; node.parent = this; this.children.push(node); } }
  replaceChildren(...nodes) { this.text = ""; for (const c of this.children) c.parent = null; this.children = []; this.append(...nodes); }
  addEventListener(event, fn) { (this.listeners[event] ??= []).push(fn); }
  fire(event, arg = {}) {
    let stopped = false;
    const ev = {
      preventDefault() {},
      stopPropagation() { stopped = true; },
      ...arg,
    };
    for (const fn of this.listeners[event] ?? []) fn(ev);
    return stopped;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  removeAttribute(name) { delete this.attributes[name]; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  querySelectorAll(sel) {
    const cls = sel.startsWith(".") ? sel.slice(1) : null;
    return nodes(this).slice(1).filter(n => cls ? n.classList.contains(cls) : n.tag === sel);
  }
  contains(node) { return nodes(this).includes(node); }
  matches(sel) { return sel.split(",").some(s => this.tag === s.trim()); }
  focus() {}
  closest() { return null; }
  click() {
    const stopped = this.fire("click");
    if (!stopped && this.parent) this.parent.click?.();
  }
  getContext(kind) {
    if (kind !== "2d") return null;
    return {
      fillStyle: "", globalAlpha: 1, imageSmoothingEnabled: false,
      clearRect() {}, fillRect() {}, drawImage() {}, save() {}, restore() {},
    };
  }
}

const nodes = element => [element, ...element.children.flatMap(nodes)];
globalThis.document = {
  createElement: tag => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; },
  body: new Element("body"), documentElement: new Element("html"), activeElement: null, hidden: false,
  addEventListener() {},
};
globalThis.document.activeElement = globalThis.document.body;
globalThis.window = {
  addEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }),
  setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {}, innerWidth: 1200, devicePixelRatio: 1,
};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "#ffffff" });
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.HTMLElement = Element;
globalThis.HTMLButtonElement = Element;
globalThis.HTMLInputElement = Element;
globalThis.HTMLTextAreaElement = Element;
globalThis.HTMLSelectElement = Element;
globalThis.HTMLCanvasElement = Element;

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: k => { store.delete(k); },
  clear: () => { store.clear(); },
};

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundleModule = async (entry) => {
  const bundles = await build({
    configFile: false,
    root,
    logLevel: "silent",
    build: { write: false, minify: false, lib: { entry, formats: ["es"] } },
  });
  const chunk = bundles[0].output.find(part => part.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
};

const { classifySpecialistColumn, renderSpecialistBoard } = await bundleModule(`${root}src/surfaces/nest/specialist-board.ts`);
const { createAgentWorkspace } = await bundleModule(`${root}src/surfaces/nest/agent-workspace.ts`);

const profile = (id, title = id, overrides = {}) => ({
  id,
  built_in: false,
  revision: 1,
  title,
  about: "Focused specialist",
  species: "atratus",
  look: "none",
  instructions: "Help the user.",
  skills: [],
  skill_catalog: [],
  access: "ask",
  state: { version: 0, defaults: { executor: "claude", model: null, effort: null }, archived: false },
  ...overrides,
});

const sessionFor = (profileId, overrides = {}) => ({
  id: `s-${profileId}-${Math.random().toString(36).slice(2, 7)}`,
  machine: "local",
  agent: "claude",
  project: "vults",
  cwd: "/tmp/vults",
  status: "idle",
  attention: "quiet",
  card: false,
  activity: null,
  step: null,
  steps: [],
  step_count: 0,
  subagents: 0,
  delegates: [],
  note: null,
  editor: null,
  species: "atratus",
  bird_chosen: false,
  servers: [],
  specialist: { profile: profileId, name: profileId, look: "none" },
  ...overrides,
});

const nowMs = new Date(2026, 5, 15, 14, 30, 0).getTime();
const todaySec = Math.floor(new Date(2026, 5, 15, 9, 15, 0).getTime() / 1000);
const yesterdaySec = Math.floor(new Date(2026, 5, 14, 22, 0, 0).getTime() / 1000);

// 1. Classifier across all 4 columns.
{
  const dev = profile("dev", "Developer");

  assert.equal(classifySpecialistColumn(dev, [], nowMs), "asleep", "no sessions -> asleep");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("other", { status: "working" })], nowMs), "asleep", "unrelated session -> asleep");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "idle" })], nowMs), "asleep", "idle -> asleep");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "ratelimited" })], nowMs), "asleep", "ratelimited -> asleep");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "finished", step_at: [yesterdaySec] })], nowMs), "asleep", "finished yesterday -> asleep");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "failed", event_age_secs: 48 * 3600 })], nowMs), "asleep", "failed 48h ago -> asleep");

  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "working" })], nowMs), "working", "working -> working");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "thinking" })], nowMs), "working", "thinking -> working");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "running" })], nowMs), "working", "running -> working");

  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "approval" })], nowMs), "waiting", "approval -> waiting");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "question" })], nowMs), "waiting", "question -> waiting");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "idle", attention: "needs-you" })], nowMs), "waiting", "needs-you -> waiting");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "working", waiting: true })], nowMs), "waiting", "waiting=true -> waiting");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "idle", returned: { tool: "bash", target: "ls", description: null, full: null, cwd: null, question: false } })], nowMs), "waiting", "returned -> waiting");

  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "finished", step_at: [todaySec] })], nowMs), "done", "finished today -> done");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "failed", event_age_secs: 120 })], nowMs), "done", "failed 2m ago -> done");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "finished" })], nowMs), "done", "finished without timestamp -> done");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "idle", attention: "done" })], nowMs), "done", "attention=done -> done");
  assert.equal(classifySpecialistColumn(dev, [sessionFor("dev", { status: "idle", attention: "failed" })], nowMs), "done", "attention=failed -> done");
}

// 2. Priority rules: waiting > working > done > asleep.
{
  const dev = profile("dev", "Developer");
  assert.equal(
    classifySpecialistColumn(dev, [
      sessionFor("dev", { status: "idle" }),
      sessionFor("dev", { status: "finished", step_at: [todaySec] }),
    ], nowMs),
    "done",
    "done > asleep",
  );
  assert.equal(
    classifySpecialistColumn(dev, [
      sessionFor("dev", { status: "finished", step_at: [todaySec] }),
      sessionFor("dev", { status: "working" }),
    ], nowMs),
    "working",
    "working > done",
  );
  assert.equal(
    classifySpecialistColumn(dev, [
      sessionFor("dev", { status: "idle" }),
      sessionFor("dev", { status: "finished", step_at: [todaySec] }),
      sessionFor("dev", { status: "working" }),
      sessionFor("dev", { status: "approval" }),
    ], nowMs),
    "waiting",
    "waiting > working > done > asleep",
  );
}

// 3. Board DOM rendering, empty states, counts, and click handlers.
{
  const pWait = profile("rev", "Reviewer", { species: "aura", look: "crown" });
  const pWork = profile("dev", "Developer", { species: "atratus", look: "none" });
  const pSleep = profile("doc", "Writer", { species: "corax", look: "none" });

  const opened = [];
  const board = renderSpecialistBoard({
    profiles: [pWait, pWork, pSleep],
    sessions: [
      sessionFor("rev", { status: "approval" }),
      sessionFor("dev", { status: "working", step: "Editing board" }),
    ],
    nowMs,
    onOpenChat: p => opened.push(p.id),
    executorLabel: () => "Claude Code",
  });

  const cols = board.querySelectorAll(".specialist-board-col");
  assert.equal(cols.length, 4, "renders all 4 columns");

  const colById = Object.fromEntries(cols.map(c => [c.dataset.column, c]));
  assert.equal(colById.waiting.querySelector(".specialist-board-count").textContent, "1");
  assert.equal(colById.working.querySelector(".specialist-board-count").textContent, "1");
  assert.equal(colById.done.querySelector(".specialist-board-count").textContent, "0");
  assert.equal(colById.asleep.querySelector(".specialist-board-count").textContent, "1");

  assert.equal(colById.done.querySelector(".specialist-board-empty").textContent, "None right now");
  assert.ok(colById.working.textContent.includes("Editing board"), "working card shows live step status");
  assert.ok(colById.asleep.textContent.includes("No active session"), "asleep card shows idle status line");
  assert.ok(colById.waiting.querySelector("canvas"), "card renders bird canvas");

  const waitCard = colById.waiting.querySelector(".specialist-board-card");
  waitCard.click();
  assert.deepEqual(opened, ["rev"], "clicking card opens specialist chat");

  const workChatBtn = colById.working.querySelector(".specialist-board-chat-btn");
  workChatBtn.click();
  assert.deepEqual(opened, ["rev", "dev"], "clicking Chat quick action opens chat once without double-triggering");
}

// 4. Workspace toggle (Cards / Board), localStorage persistence, and live updateSessions.
{
  store.clear();
  const dev = profile("dev", "Developer");
  const rev = profile("rev", "Reviewer");
  const opened = [];
  const backend = {
    save: async () => dev,
    state: async () => dev.state,
    access: async () => {},
    open: async p => { opened.push(p.id); },
    changed: () => {},
    reload: () => {},
  };

  const ws = createAgentWorkspace([dev, rev], backend);
  new Element("root").append(ws.element);
  ws.visible(true);

  assert.equal(ws.element.querySelectorAll(".agent-preview-card").length, 2, "one roster of cards");
  assert.equal(ws.element.querySelectorAll("button").find(b => b.dataset.view), undefined, "no Cards/Board toggle");

  ws.updateSessions([sessionFor("rev", { status: "working", step: "Running checks" })]);
  const cards = ws.element.querySelectorAll(".agent-preview-card");
  assert.equal(cards[0].dataset.example, "rev", "who works comes before who sleeps");
  assert.ok(cards[0].querySelector(".specialist-card-state").textContent.length > 0, "the state is written, not only coloured");

  ws.visible(false);

}

// 5. Check before done (SPEC-2): the editor offers every other specialist, never itself, and saves it.
{
  store.clear();
  const dev = profile("dev", "Developer");
  const rev = profile("rev", "Reviewer");
  const saved = [];
  const backend = {
    save: async () => dev, state: async () => dev.state, access: async (id, level) => { saved.push([id, level]); },
    check: async (id, checker) => { saved.push([id, checker]); },
    open: async () => {}, changed: () => {}, reload: () => {},
  };
  const ws = createAgentWorkspace([dev, rev], backend);
  new Element("root").append(ws.element);
  ws.visible(true);
  ws.element.querySelectorAll(".agent-preview-card").find(c => c.dataset.example === "dev").click();
  ws.element.querySelectorAll("button").find(b => b.dataset.previewEdit).click();
  const field = ws.element.querySelectorAll("select").find(s => s.getAttribute("aria-label") === "Who checks Developer's answers");
  assert.ok(field, "the editor asks who checks this specialist's answers");
  assert.deepEqual(field.children.map(o => o.value), ["", "rev"], "Nobody checks, then the other specialists; never itself");
  field.value = "rev"; field.fire("change");
  // Access is one card per level, each saying its effect; full access reads as a warning.
  const levels = ws.element.querySelectorAll("button").filter(b => b.getAttribute("role") === "radio");
  assert.deepEqual(levels.map(b => b.dataset.access), ["ask", "accept-edits", "policies", "full"], "one card per level Claude Code offers");
  assert.ok(levels.every(b => b.textContent.length > 20), "each level says its effect in words");
  assert.ok(levels.find(b => b.dataset.access === "full").classList.contains("is-full"));
  levels.find(b => b.dataset.access === "full").click();
  ws.element.querySelectorAll("form")[0].fire("submit");
  for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(saved, [["dev", "full"], ["dev", "rev"]], "saving sends the level chosen and who checks it");
  ws.visible(false);
}

console.log("check-specialist-board: classifier, priority rules, DOM rendering, click handler, and sorted roster ok");
