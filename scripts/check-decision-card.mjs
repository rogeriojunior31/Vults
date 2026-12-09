// Deterministic verification of the unified Decision Card owner (ui/src/cards/):
// 1. Pre-approval diff hunks render collapsed before clicking Allow on Island, Nest Flock, and Chat.
// 2. Change plan... (revisePlan) works in both Quick Island and Nest Flock.
// 3. Destructive cards make Deny primary, keep .allow-by-click on Allow, and omit Always.
// 4. 1-9 option hotkeys select question choices in Nest Flock and ignore typing in input/textarea.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

class Element {
  children = [];
  listeners = {};
  attributes = {};
  dataset = {};
  style = { setProperty() {} };
  className = "";
  title = "";
  value = "";
  hidden = false;
  disabled = false;
  open = false;
  scrollTop = 0;
  maxLength = 0;
  parentElement = null;
  constructor(tag) {
    this.tag = tag;
    this.tagName = tag.toUpperCase();
  }
  classList = {
    contains: (name) => this.className.split(/\s+/).includes(name),
    add: (name) => {
      if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim();
    },
    remove: (name) => {
      this.className = this.className.split(/\s+/).filter((v) => v && v !== name).join(" ");
    },
    toggle: (name, force = !this.classList.contains(name)) => {
      this.classList[force ? "add" : "remove"](name);
      return force;
    },
  };
  set textContent(text) {
    this.replaceChildren();
    this.text = text;
  }
  get textContent() {
    return (this.text ?? "") + this.children.map((node) => node.textContent).join("");
  }
  append(...children) {
    for (const node of children) {
      if (!node) continue;
      node.remove();
      node.parentElement = this;
      this.children.push(node);
    }
  }
  prepend(...children) {
    this.append(...children);
    this.children = [...children.filter(Boolean), ...this.children.filter((node) => !children.includes(node))];
  }
  replaceChildren(...children) {
    this.text = "";
    for (const node of this.children) node.parentElement = null;
    this.children = [];
    this.append(...children);
  }
  remove() {
    if (this.parentElement) {
      this.parentElement.children = this.parentElement.children.filter((node) => node !== this);
    }
    this.parentElement = null;
  }
  get childNodes() {
    return this.children;
  }
  get isConnected() {
    return this === document.body || !!this.parentElement?.isConnected;
  }
  get offsetParent() {
    return this.isConnected && !this.hidden && this.parentElement?.offsetParent !== null ? (this.parentElement ?? this) : null;
  }
  addEventListener(event, fn) {
    (this.listeners[event] ??= []).push(fn);
  }
  removeEventListener(event, fn) {
    this.listeners[event] = (this.listeners[event] ?? []).filter((f) => f !== fn);
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  hasAttribute(name) {
    return name === "hidden" ? this.hidden : name in this.attributes;
  }
  toggleAttribute(name, force) {
    if (force) this.setAttribute(name, "");
    else this.removeAttribute(name);
  }
  focus() {
    document.activeElement = this;
  }
  click() {
    if (this.disabled) return;
    if (typeof this.onclick === "function") this.onclick();
    for (const fn of this.listeners.click ?? []) fn({ target: this });
  }
  matches(selector) {
    if (selector.includes(",")) return selector.split(",").some((s) => this.matches(s.trim()));
    const parts = selector.trim().split(/\s+/);
    if (parts.length > 1) {
      if (!this.matches(parts.at(-1))) return false;
      let cur = this.parentElement;
      for (let i = parts.length - 2; i >= 0; i--) {
        while (cur && !cur.matches(parts[i])) cur = cur.parentElement;
        if (!cur) return false;
        cur = cur.parentElement;
      }
      return true;
    }
    let rest = selector.trim();
    const attrMatch = rest.match(/\[([^=\]]+)(?:="([^"]*)")?\]/);
    if (attrMatch) {
      const attrName = attrMatch[1];
      const val = attrName.startsWith("data-")
        ? this.dataset[attrName.slice(5).replace(/-([a-z])/g, (_, l) => l.toUpperCase())]
        : this.getAttribute(attrName);
      if (attrMatch[2] !== undefined ? val !== attrMatch[2] : val == null) return false;
      rest = rest.replace(attrMatch[0], "");
    }
    if (!rest) return true;
    const [tagPart, ...clsParts] = rest.split(".");
    if (tagPart && this.tag !== tagPart) return false;
    return clsParts.every((c) => this.classList.contains(c));
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  closest(selector) {
    return this.matches(selector) ? this : (this.parentElement?.closest(selector) ?? null);
  }
  getContext() {
    return { clearRect() {}, fillRect() {} };
  }
  toDataURL() {
    return "data:image/png;base64,";
  }
  after(...children) {
    const parent = this.parentElement;
    if (!parent) return;
    for (const node of children) node?.remove?.();
    parent.children.splice(parent.children.indexOf(this) + 1, 0, ...children.filter(Boolean));
    for (const node of children) if (node) node.parentElement = parent;
  }
  insertBefore(node, reference) {
    node.remove();
    node.parentElement = this;
    const index = this.children.indexOf(reference);
    this.children.splice(index < 0 ? this.children.length : index, 0, node);
  }
  contains(node) {
    return nodes(this).includes(node);
  }
  get options() {
    return this.children.filter((node) => node.tagName === "OPTION");
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  get lastElementChild() {
    return this.children.at(-1) ?? null;
  }
  showModal() {
    this.returnFocus = document.activeElement;
    this.open = true;
  }
  close() {
    this.open = false;
    this.returnFocus?.focus();
  }
  setSelectionRange() {}
  scrollTo() {}
  attachShadow() {
    const shadow = new Element("shadow");
    shadow.parentElement = this;
    this.shadowRoot = shadow;
    return shadow;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 480, height: 240 };
  }
  scrollIntoView() {}
}

const nodes = (el) => [el, ...el.children.flatMap(nodes)];
const windowListeners = {};
const storage = new Map();
let now = 1000;
Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => now } });
globalThis.document = {
  hidden: false,
  activeElement: null,
  body: new Element("body"),
  createElement: (tag) => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: (text) => {
    const n = new Element("text");
    n.textContent = text;
    return n;
  },
  createDocumentFragment: () => new Element("fragment"),
  addEventListener() {},
  querySelector: (s) => document.body.querySelector(s),
};
globalThis.window = {
  innerWidth: 1080,
  innerHeight: 720,
  setTimeout: () => 0,
  clearTimeout() {},
  setInterval: () => 0,
  clearInterval() {},
  addEventListener: (event, fn) => (windowListeners[event] ??= []).push(fn),
  removeEventListener: (event, fn) => {
    windowListeners[event] = (windowListeners[event] ?? []).filter((f) => f !== fn);
  },
  matchMedia: () => ({ matches: true, addEventListener() {} }),
};
globalThis.matchMedia = window.matchMedia;
globalThis.localStorage = {
  getItem: (k) => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, v),
};
globalThis.ResizeObserver = class {
  observe() {}
};
globalThis.CSS = { escape: (v) => v };
globalThis.HTMLElement = globalThis.Node = Element;
globalThis.getComputedStyle = () => ({ lineHeight: "20", borderTopWidth: "1", borderBottomWidth: "1" });
globalThis.devicePixelRatio = 1;

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const source = (p) => JSON.stringify(`${root}src/${p}`.replaceAll("\\", "/"));
const bundles = await build({
  configFile: false,
  root,
  logLevel: "silent",
  plugins: [
    {
      name: "decision-card-entry",
      resolveId: (id) => (id.endsWith("decision-card-entry") ? "\0decision-card-entry" : null),
      load: (id) =>
        id === "\0decision-card-entry"
          ? `
        export { focusCard } from ${source("island/views.ts")};
        export { createFlock } from ${source("surfaces/nest/flock.ts")};
        export { createNest } from ${source("surfaces/nest/render.ts")};
        export { handleOptionHotkey, renderChatAskCard } from ${source("cards/decision-card.ts")};
        export { renderDiffPreview } from ${source("cards/diff-preview.ts")};
      `
          : null,
    },
  ],
  build: { write: false, minify: false, lib: { entry: "decision-card-entry", formats: ["es"] } },
});
const chunk = bundles[0].output.find((part) => part.type === "chunk");
const tmpBundle = path.join(os.tmpdir(), `vults-check-decision-card-${process.pid}.mjs`);
fs.writeFileSync(tmpBundle, chunk.code);
let mod;
try {
  mod = await import(pathToFileURL(tmpBundle).href);
} finally {
  fs.rmSync(tmpBundle, { force: true });
}
const { focusCard, createFlock, createNest, handleOptionHotkey, renderChatAskCard } = mod;
const tick = () => new Promise((resolve) => setImmediate(resolve));

const diffFixture = {
  files: [
    {
      path: "/work/app/src/auth.rs",
      added: 1,
      removed: 1,
      hunks: [{ old_start: 10, new_start: 10, lines: [" fn check() {", "-    false", "+    true", " }"] }],
    },
  ],
  cut: false,
};
const session = {
  agent: "claude",
  id: "s1",
  status: "approval",
  cwd: "/work/app",
  project: "app",
  attention: "needs-you",
  steps: [],
  step_count: 0,
  subagents: 0,
  card: true,
};

// 1. Pre-approval diff hunks on Quick Island, Nest Flock, and Chat Ask Card.
{
  const calls = [];
  let relayouts = 0;
  const actions = {
    keys: {},
    decide: (req, d) => calls.push(["decide", req, d]),
    decideAlways: (req) => calls.push(["always", req]),
    decidePlan: (req) => calls.push(["plan", req]),
    revisePlan: (req, text) => calls.push(["revise", req, text]),
    answer() {},
    release() {},
    skip() {},
    review() {},
    keyboard: (on) => calls.push(["kbd", on]),
    relayout: () => {
      relayouts++;
    },
    jump() {},
    dismiss() {},
    hush() {},
    openChat() {},
  };
  const approval = {
    request: "r-diff",
    agent: "claude",
    session: "s1",
    tool: "Edit",
    target: "Edit · /work/app/src/auth.rs",
    added: 1,
    removed: 1,
    diff: diffFixture,
    queue: 1,
    questions: [],
    cwd: "/work/app",
  };
  const card = focusCard(session, approval, { steps: [] }, new Element("div"), actions, false);
  const preview = card.querySelector(".ask-diff-preview");
  assert.ok(preview, "Quick Island approval renders collapsible pre-approval diff preview");
  assert.equal(preview.open, false, "Pre-approval diff preview starts collapsed");
  assert.ok(preview.textContent.includes("/work/app/src/auth.rs"), "Preview shows file path");
  assert.ok(preview.textContent.includes("false") && preview.textContent.includes("true"), "Preview shows -/+ hunk lines");
  preview.open = true;
  for (const fn of preview.listeners.toggle ?? []) fn();
  assert.equal(relayouts, 1, "Toggling diff preview triggers Island relayout");

  now += 700;
  nodes(card).find((n) => n.tag === "button" && n.textContent.includes("Allow") && !n.textContent.includes("Always")).click();
  assert.deepEqual(calls, [["decide", "r-diff", "allow"]]);
}

{
  const flockBackend = {
    loadPlace: async () => null,
    focus() {},
    jump() {},
    review() {},
    decide() {},
    decideAlways() {},
    decidePlan() {},
    revisePlan() {},
    answer() {},
    release() {},
    skip() {},
    diff: async () => null,
    usage: async () => [],
    hush() {},
    openFolder() {},
    projectPref() {},
  };
  const flock = createFlock(flockBackend);
  const approval = {
    request: "r-nest-diff",
    agent: "claude",
    session: "s1",
    tool: "Edit",
    target: "Edit · /work/app/src/auth.rs",
    added: 1,
    removed: 1,
    diff: diffFixture,
    queue: 1,
    questions: [],
    cwd: "/work/app",
  };
  flock.update({ sessions: [session], alerts: [], approval, waiting: [approval] });
  await tick();
  const preview = flock.element.querySelector(".ask-diff-preview");
  assert.ok(preview, "Nest Flock renders pre-approval diff preview");
  assert.equal(preview.open, false);
  assert.ok(preview.textContent.includes("/work/app/src/auth.rs") && preview.textContent.includes("true"));
  preview.open = true;
  for (const fn of preview.listeners.toggle ?? []) fn();
  flock.update({ sessions: [session], alerts: [], approval, waiting: [approval] });
  await tick();
  assert.equal(flock.element.querySelector(".ask-diff-preview").open, true, "Nest Flock retains open diff preview across redraws");
}

{
  const chatCard = renderChatAskCard(
    {
      tool: "Write",
      target: "Write · /work/app/new.ts",
      added: 1,
      removed: 0,
      diff: diffFixture,
      contextLabel: "Folder",
      contextValue: "/work/app",
      headingLabel: "Write",
    },
    { keys: {}, onAnswer() {}, onPickOption() {} },
  );
  assert.ok(chatCard.querySelector(".ask-diff-preview"), "Shared Chat ask card renders pre-approval diff preview");
}

{
  // Several questions read one at a time, the first unanswered shown; the arrows move between them.
  const model = {
    tool: "AskUserQuestion", target: "", contextLabel: "Folder", contextValue: "/work/app", headingLabel: "Question", armKey: "q-steps",
    questions: [{ question: "Which database?", options: ["Postgres", "SQLite"] }, { question: "Which port?", options: ["5432", "8080"] }],
    picks: ["Postgres", ""],
  };
  const card = renderChatAskCard(model, { keys: {}, onAnswer() {}, onPickOption() {} });
  const items = card.querySelectorAll(".ask-question");
  assert.deepEqual(items.map(q => q.hidden), [true, false], "the first unanswered question is the one shown");
  assert.equal(card.querySelector(".ask-step-count").textContent, "Question 2 of 2");
  card.querySelectorAll(".ask-step")[0].click();
  assert.deepEqual(items.map(q => q.hidden), [false, true], "back shows the answered one, its pick kept");
  const unanswered = renderChatAskCard({ ...model, questions: [model.questions[0]], picks: [] }, { keys: {}, onAnswer() {}, onPickOption() {} });
  assert.equal(unanswered.querySelector(".ask-steps"), null, "one question has no steps");
}

// 2. Change plan... (revisePlan) in both Quick Island and Nest Flock.
{
  const calls = [];
  const actions = {
    keys: {},
    decide: (req, d) => calls.push(["decide", req, d]),
    decideAlways: (req) => calls.push(["always", req]),
    decidePlan: (req) => calls.push(["plan", req]),
    revisePlan: (req, text) => calls.push(["revise", req, text]),
    answer() {},
    release() {},
    skip() {},
    review() {},
    keyboard: (on) => calls.push(["kbd", on]),
    relayout() {},
    jump() {},
    dismiss() {},
    hush() {},
    openChat() {},
  };
  const planApproval = {
    request: "r-plan-island",
    agent: "claude",
    session: "s1",
    tool: "ExitPlanMode",
    target: "ExitPlanMode · Plan",
    full: "1. Edit auth.rs",
    cut: true,
    added: 0,
    removed: 0,
    queue: 1,
    questions: [],
    cwd: "/work/app",
  };
  const host = new Element("div");
  const card = focusCard(session, planApproval, { steps: [] }, new Element("div"), actions, false);
  host.append(card);
  const body = card.querySelector(".focus-body");
  nodes(body).find((n) => n.tag === "button" && n.textContent.includes("Change plan…")).click();
  assert.deepEqual(calls.at(-1), ["kbd", true]);
  const textarea = body.querySelector("textarea.plan-revise");
  assert.ok(textarea, "Island Change plan… opens revision textarea");
  textarea.value = "Keep auth.rs untouched";
  textarea.oninput();
  now += 700;
  textarea.onkeydown({ key: "Enter", ctrlKey: true });
  assert.deepEqual(calls.slice(-2), [["kbd", false], ["revise", "r-plan-island", "Keep auth.rs untouched"]]);
}

{
  const nestRevise = [];
  const flock = createFlock({
    loadPlace: async () => null,
    focus() {},
    jump() {},
    review() {},
    decide() {},
    decideAlways() {},
    decidePlan() {},
    revisePlan: (req, text) => nestRevise.push([req, text]),
    answer() {},
    release() {},
    skip() {},
    diff: async () => null,
    usage: async () => [],
    hush() {},
    openFolder() {},
    projectPref() {},
  });
  const planApproval = {
    request: "r-plan-nest",
    agent: "claude",
    session: "s1",
    tool: "ExitPlanMode",
    target: "ExitPlanMode · Plan",
    full: "1. Edit auth.rs",
    cut: true,
    added: 0,
    removed: 0,
    queue: 1,
    questions: [],
    cwd: "/work/app",
  };
  flock.update({ sessions: [session], alerts: [], approval: planApproval, waiting: [planApproval] });
  await tick();
  const changeBtn = flock.element.querySelector('[data-fid="act:revise"]');
  assert.ok(changeBtn && changeBtn.textContent.includes("Change plan…"), "Nest Flock shows Change plan… on ExitPlanMode");
  changeBtn.click();
  const textarea = flock.element.querySelector("textarea.plan-revise");
  assert.ok(textarea, "Nest Flock Change plan… opens revision textarea");
  textarea.value = "Split step 2";
  textarea.oninput();
  // Redrawing while typing preserves the revision textarea and draft.
  flock.update({ sessions: [session], alerts: [], approval: planApproval, waiting: [planApproval] });
  await tick();
  assert.equal(flock.element.querySelector("textarea.plan-revise").value, "Split step 2");
  now += 700; // past the card's first 600 ms (rule 2)
  flock.element.querySelector('[data-fid="act:revise-send"]').click();
  assert.deepEqual(nestRevise, [["r-plan-nest", "Split step 2"]]);
}

// 3. Destructive cards keep Deny primary, .allow-by-click on Allow, and omit Always.
{
  const destructiveApproval = {
    request: "r-destr",
    agent: "claude",
    session: "s1",
    tool: "Bash",
    target: "Bash · rm -rf build",
    why: "destructive",
    added: 0,
    removed: 0,
    queue: 1,
    questions: [],
    cwd: "/work/app",
  };
  const noopActions = {
    keys: {},
    decide() {},
    decideAlways() {},
    decidePlan() {},
    revisePlan() {},
    answer() {},
    release() {},
    skip() {},
    review() {},
    keyboard() {},
    relayout() {},
    jump() {},
    dismiss() {},
    hush() {},
    openChat() {},
  };
  const islandCard = focusCard(session, destructiveApproval, { steps: [] }, new Element("div"), noopActions, false);
  const islandButtons = nodes(islandCard).filter((n) => n.tag === "button");
  const islandDeny = islandButtons.find((b) => b.textContent.includes("Deny"));
  const islandAllow = islandButtons.find((b) => b.textContent.includes("Allow"));
  assert.ok(islandDeny.classList.contains("primary"), "Island destructive Deny is primary");
  assert.ok(islandAllow.classList.contains("allow-by-click"), "Island destructive Allow keeps .allow-by-click");
  assert.ok(!islandButtons.some((b) => b.textContent.includes("Always")), "Island destructive card omits Always");

  const flock = createFlock({
    loadPlace: async () => null,
    focus() {},
    jump() {},
    review() {},
    decide() {},
    decideAlways() {},
    decidePlan() {},
    revisePlan() {},
    answer() {},
    release() {},
    skip() {},
    diff: async () => null,
    usage: async () => [],
    hush() {},
    openFolder() {},
    projectPref() {},
  });
  flock.update({ sessions: [session], alerts: [], approval: destructiveApproval, waiting: [destructiveApproval] });
  await tick();
  const nestDeny = flock.element.querySelector('[data-fid="act:deny"]');
  const nestAllow = flock.element.querySelector('[data-fid="act:allow"]');
  assert.ok(nestDeny.classList.contains("primary"), "Nest Flock destructive Deny is primary");
  assert.ok(nestAllow.classList.contains("allow-by-click"), "Nest Flock destructive Allow keeps .allow-by-click");
  assert.equal(flock.element.querySelector(".decision-policy"), null, "Nest Flock destructive card omits Always");
}

// 4. 1-9 option hotkeys work in Nest Flock and ignore typing in input/textarea.
{
  const answers = [];
  const dummyChat = {
    current: async () => ({ provider: "claude", label: "Claude", folder: "/work/app", started: true, model: "s", effort: null, lines: [], busy: false, partial: "", waiting: [] }),
    draft: async () => ({ text: "", files: [], folder: "/work/app", provider: "claude" }),
    prepareZeca: async () => {},
    saveDraft: async () => {},
    models: async () => [],
    pick: async () => ({}),
    conversations: async () => [],
    keyboard() {},
    voice: { start: async () => {}, stop: async () => "", cancel() {} },
    send: async () => {},
    reset: async () => {},
    open: async () => {},
    decide() {},
    stop() {},
  };
  const page = new Element("main");
  document.body.replaceChildren(page);
  document.activeElement = null;
  windowListeners.keydown = [];

  const nest = createNest(
    page,
    {
      chat: dummyChat,
      dictation: {
        meetings: { status: async () => ({ id: 1, phase: "idle", hasTranscript: false, elapsedMs: 0 }), archive: { list: async () => ({ epoch: 0, rows: [] }) } },
        commandCheck: async () => ({ status: "idle", actions: [] }),
        conversation: { start: async () => ({}), status: async () => ({}), control: async () => {}, copy: async () => {} },
        statistics: async () => ({ period: "7d", usage: { count: 0, words: 0, secs: 0, saved_minutes: null, wpm: null }, days: [], apps: [], apps_complete: true }),
        words: async () => ({ words: [], replacements: [], snippets: [] }),
        change: async () => {},
        trySentence: async () => ({ text: "", cancelled: false, segments: [] }),
        load: async () => ({ retention: "30", rows: [], today: null }),
        remove: async () => {},
        clear: async () => {},
        again: async () => {},
      },
      roosts: { query: async () => "", load: async () => [], week: async () => null },
      memory: { load: async () => ({ on: false, facts: [], proposals: [] }) },
      records: { query: async () => "", history: async () => ({ on: true, turns: [] }), audit: async () => [], usage: async () => ({ windows: [], days: [], roosts: [], budget: null, subscription: false }), traces: async () => [] },
      spend: async () => ({ usd: 0, tokens: 0, budget: null, subscription: false }),
      week: { activity: async () => ({ history: false, today: "2026-12-03", weeks: [], week: { monday: "2026-12-01", sunday: "2026-12-07", turns: 0, headline: "", projects: [], days: [0, 0, 0, 0, 0, 0, 0] }, grid: [] }) },
      flock: {
        loadPlace: async () => null,
        focus() {},
        jump() {},
        review() {},
        decide() {},
        decideAlways() {},
        decidePlan() {},
        revisePlan() {},
        answer: (req, ans) => answers.push([req, ans]),
        release() {},
        skip() {},
        diff: async () => null,
        usage: async () => [],
        hush() {},
        openFolder() {},
        projectPref() {},
      },
      connections: { loadPlace: async () => null, status: async () => [], refresh: async () => {}, onMerged() {}, open() {}, merge() {}, settings() {} },
      settings() {},
      setZeca() {},
      island() {},
      sound() {},
      media() {},
      endDnd() {},
      look() {},
      size() {},
    },
    true,
  );
  const qSession = { ...session, status: "question" };
  const qApproval = {
    request: "r-q",
    agent: "claude",
    session: "s1",
    tool: "AskUserQuestion",
    target: "Pick one",
    added: 0,
    removed: 0,
    queue: 1,
    questions: [
      {
        question: "Which target?",
        header: "Target",
        multi: false,
        options: [
          { label: "Alpha", description: "" },
          { label: "Beta", description: "" },
          { label: "Gamma", description: "" },
        ],
      },
    ],
  };
  nest.view({ sessions: [qSession], alerts: [], approval: qApproval, waiting: [qApproval] });
  await tick();

  // Pressing "2" while typing inside input/textarea is ignored.
  const searchInput = page.querySelector("input.nest-search");
  searchInput.focus();
  let prevented = false;
  for (const fn of windowListeners.keydown) {
    fn({ key: "2", target: searchInput, ctrlKey: false, altKey: false, metaKey: false, isComposing: false, defaultPrevented: false, preventDefault() { prevented = true; } });
  }
  assert.deepEqual(answers, [], "1-9 hotkey is ignored while typing in an input");

  const fakeTextarea = new Element("textarea");
  assert.equal(handleOptionHotkey({ key: "1", target: fakeTextarea, ctrlKey: false, altKey: false, metaKey: false }, page), false, "1-9 hotkey is ignored while typing in a textarea");
  assert.equal(handleOptionHotkey({ key: "1", target: page, ctrlKey: true, altKey: false, metaKey: false }, page), false, "Ctrl+1 does not trigger option hotkey");

  // Pressing "2" outside editable elements selects option 2 ("Beta") in Nest Flock, once the
  // card's first 600 ms are over (rule 2).
  now += 700;
  document.activeElement = null;
  for (const fn of windowListeners.keydown) {
    fn({ key: "2", target: page, ctrlKey: false, altKey: false, metaKey: false, isComposing: false, defaultPrevented: false, preventDefault() { prevented = true; } });
  }
  assert.equal(prevented, true);
  assert.deepEqual(answers, [["r-q", ["Beta"]]], "Pressing 2 in Nest Flock picks option 2");
}

console.log("check-decision-card: ok (pre-approval diffs, Change plan... in Island & Nest Flock, destructive posture, 1-9 option hotkeys)");
