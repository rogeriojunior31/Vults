// Verifies CHAT-5: /btw ephemeral side-question interception, card & fork promotion,
// per-device chatTextSize (Small/Medium/Large + cross-window sync), and rich Markdown tables (>8 rows).
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const nodes = (node) => [node, ...node.children.flatMap(nodes)];

class Element {
  children = [];
  listeners = {};
  attributes = {};
  dataset = {};
  className = "";
  style = { setProperty(name, value) { this[name] = value; } };
  value = "";
  disabled = false;
  hidden = false;
  open = false;
  isConnected = true;
  classList = {
    contains: (name) => this.className.split(" ").filter(Boolean).includes(name),
    add: (name) => {
      if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim();
    },
    remove: (name) => {
      this.className = this.className.split(" ").filter((v) => v && v !== name).join(" ");
    },
    toggle: (name, on = !this.classList.contains(name)) => this.classList[on ? "add" : "remove"](name),
  };
  constructor(tag) {
    this.tag = tag;
    this.tagName = tag.toUpperCase();
  }
  set textContent(text) {
    this.text = text;
    this.children = [];
  }
  get textContent() {
    return (this.text ?? "") + this.children.map((node) => node.textContent).join("");
  }
  get childNodes() {
    return this.children;
  }
  contains(node) {
    return nodes(this).includes(node);
  }
  matches(selector) {
    return selector.split(",").some((part) => {
      const s = part.trim();
      const attr = s.match(/\[([^=\]]+)(?:="([^"]*)")?\]/);
      if (attr) {
        const val = attr[1].startsWith("data-")
          ? this.dataset[attr[1].slice(5).replace(/-([a-z])/g, (_, l) => l.toUpperCase())]
          : this.attributes[attr[1]];
        if (attr[2] !== undefined ? val !== attr[2] : val === undefined) return false;
      }
      const plain = s.replace(/\[[^\]]*\]/g, "");
      if (!plain) return true;
      const [tag, ...classes] = plain.split(".");
      return (!tag || this.tag === tag) && classes.every((c) => this.classList.contains(c));
    });
  }
  querySelectorAll(selector) {
    return nodes(this).slice(1).filter((n) => n.matches(selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  closest(selector) {
    return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null;
  }
  append(...kids) {
    for (const node of kids) {
      if (!node) continue;
      node.parentElement = this;
      this.children.push(node);
    }
  }
  prepend(...kids) {
    for (const node of kids) if (node) node.parentElement = this;
    this.children.unshift(...kids.filter(Boolean));
  }
  replaceChildren(...kids) {
    this.text = "";
    this.children = [];
    this.append(...kids);
  }
  after(...kids) {
    const p = this.parentElement;
    if (!p) return;
    const i = p.children.indexOf(this);
    for (const n of kids) if (n) n.parentElement = p;
    p.children.splice(i + 1, 0, ...kids.filter(Boolean));
  }
  replaceWith(node) {
    if (!this.parentElement) return;
    const i = this.parentElement.children.indexOf(this);
    this.parentElement.children.splice(i, 1, node);
    node.parentElement = this.parentElement;
  }
  remove() {
    if (this.parentElement) {
      this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
      this.parentElement = null;
    }
  }
  addEventListener(event, fn) {
    (this.listeners[event] ??= []).push(fn);
  }
  removeEventListener(event, fn) {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter((f) => f !== fn);
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return name in this.attributes ? this.attributes[name] : null;
  }
  hasAttribute(name) {
    return name in this.attributes;
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  toggleAttribute(name, force) {
    const has = this.hasAttribute(name);
    const next = force === undefined ? !has : Boolean(force);
    if (next) this.setAttribute(name, "");
    else this.removeAttribute(name);
    return next;
  }
  dispatchEvent(event) {
    this.fire(event.type, event);
    return true;
  }
  fire(event, payload = {}) {
    let stopped = false;
    const ev = {
      type: event,
      target: this,
      preventDefault() {},
      stopPropagation() { stopped = true; },
      ...payload,
    };
    for (const fn of this.listeners[event] ?? []) fn(ev);
    if (!stopped && this.parentElement) this.parentElement.fire(event, ev);
  }
  click() {
    if (!this.disabled) this.fire("click");
  }
  setSelectionRange(start, end) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }
  focus() {
    document.activeElement = this;
  }
  blur() {}
  scrollTo() {}
  getBoundingClientRect() {
    return { height: 200 };
  }
  getContext() {
    return { clearRect() {}, fillRect() {} };
  }
  toDataURL() {
    return "data:image/png;base64,";
  }
}

const documentEvents = {};
const windowEvents = {};
const storage = new Map();
const channels = new Map();

class MockBroadcastChannel {
  listeners = [];
  constructor(name) {
    this.name = name;
    if (!channels.has(name)) channels.set(name, new Set());
    channels.get(name).add(this);
  }
  addEventListener(type, fn) {
    if (type === "message") this.listeners.push(fn);
  }
  removeEventListener(type, fn) {
    this.listeners = this.listeners.filter((f) => f !== fn);
  }
  postMessage(data) {
    for (const peer of channels.get(this.name) ?? []) {
      if (peer === this) continue;
      for (const fn of peer.listeners) fn({ data });
    }
  }
  close() {
    channels.get(this.name)?.delete(this);
  }
}

globalThis.document = {
  body: new Element("body"),
  documentElement: new Element("html"),
  dispatchEvent() {},
  addEventListener: (event, fn) => { (documentEvents[event] ??= []).push(fn); },
  removeEventListener: (event, fn) => {
    documentEvents[event] = (documentEvents[event] ?? []).filter((f) => f !== fn);
  },
  createElement: (tag) => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createDocumentFragment: () => new Element("fragment"),
  createTextNode: (text) => {
    const node = new Element("text");
    node.textContent = text;
    return node;
  },
};
globalThis.localStorage = {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
};
globalThis.BroadcastChannel = MockBroadcastChannel;
globalThis.window = globalThis;
globalThis.addEventListener = (event, fn) => { (windowEvents[event] ??= []).push(fn); };
globalThis.removeEventListener = (event, fn) => {
  windowEvents[event] = (windowEvents[event] ?? []).filter((f) => f !== fn);
};
globalThis.setTimeout = () => 0;
globalThis.clearTimeout = () => {};
globalThis.setInterval = () => 0;
globalThis.clearInterval = () => {};
globalThis.requestAnimationFrame = () => 0;
globalThis.getComputedStyle = () => ({ lineHeight: "20", borderTopWidth: "1", borderBottomWidth: "1" });
let clipboardText = "";
Object.defineProperty(globalThis.navigator, "clipboard", {
  configurable: true,
  value: {
    writeText: async (text) => { clipboardText = text; },
  },
});

const root = fileURLToPath(new URL("../ui/", import.meta.url));
async function loadModule(entry) {
  const bundles = await build({
    configFile: false,
    root,
    logLevel: "silent",
    build: { write: false, minify: false, lib: { entry: `${root}${entry}`, formats: ["es"] } },
  });
  const chunk = bundles[0].output.find((part) => part.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
}

const { ChatPanel } = await loadModule("src/island/chat.ts");
const { renderFull } = await loadModule("src/island/markdown.ts");
const {
  CHAT_TEXT_SIZE_KEY,
  DEFAULT_CHAT_TEXT_SIZE,
  readChatTextSize,
  saveChatTextSize,
  watchChatTextSize,
} = await loadModule("src/chat/text-size.ts");
const { escapeCsvCell } = await loadModule("src/chat/rich-table.ts");
const { appearancePage } = await loadModule("src/surfaces/settings/pages/appearance.ts");

const tick = () => new Promise((resolve) => setImmediate(resolve));
const byClass = (rootEl, name) => nodes(rootEl).filter((node) => node.classList.contains(name));

// 1. /btw side question interception, card rendering, busy compatibility, and fork promotion.
{
  const sends = [];
  const btwCalls = [];
  const forkCalls = [];
  let resolveBtw;
  const panel = new ChatPanel({
    models: async () => [],
    pick: async () => ({}),
    setPick: async () => {},
    saveDraft: async () => {},
    keyboard() {},
    send: async (text) => { sends.push(text); },
    decide: () => {},
    stop: () => {},
    reset: async (p) => p,
    conversations: async () => [],
    open: async () => { throw new Error("unused"); },
    rename: async () => {},
    remove: async () => false,
    btw: (question, folder, generation) => {
      btwCalls.push({ question, folder, generation });
      return new Promise((resolve) => { resolveBtw = resolve; });
    },
    btwFork: async (question, answer, folder, generation) => {
      forkCalls.push({ question, answer, folder, generation });
      return {
        generation: (generation ?? 0) + 1,
        busy: false,
        partial: "",
        waiting: [],
        provider: "claude",
        label: "Claude Code",
        folder,
        started: true,
        model: "sonnet",
        effort: null,
        lines: [
          { who: "you", text: "Existing turn", files: [], ms: 1 },
          { who: "zeca", text: "Existing answer", files: [], ms: 2 },
          { who: "you", text: question, files: [], ms: 3 },
          { who: "zeca", text: answer, files: [], ms: 4 },
        ],
      };
    },
  }, () => {}, { window: "nest", render: renderFull });

  panel.load({
    generation: 5,
    busy: false,
    partial: "",
    waiting: [],
    provider: "claude",
    label: "Claude Code",
    folder: "/proj",
    started: true,
    model: "sonnet",
    effort: null,
    lines: [
      { who: "you", text: "Existing turn", files: [], ms: 1 },
      { who: "zeca", text: "Existing answer", files: [], ms: 2 },
    ],
  });
  await tick();

  const input = panel.element.querySelector("textarea");
  const sendBtn = byClass(panel.element, "send")[0];
  input.value = "/btw what does `borrow` mean?";
  sendBtn.click();
  await tick();

  assert.equal(sends.length, 0, "/btw must never call main send()");
  assert.equal(input.value, "", "/btw clears composer after intercepting");
  assert.equal(btwCalls.length, 1);
  assert.deepEqual(btwCalls[0], { question: "what does `borrow` mean?", folder: "/proj", generation: 5 });

  const card = byClass(panel.element, "btw-card")[0];
  assert.ok(card && !card.hidden, "btw card becomes visible in loading state");
  assert.ok(card.textContent.includes("Thinking without tools"), "loading state shows calm indicator");
  assert.equal(byClass(panel.element, "msg").length, 2, "main transcript has no /btw entry");

  resolveBtw({
    question: "what does `borrow` mean?",
    answer: "A **shared** or *exclusive* reference in Rust.",
    engineLabel: "Claude Code",
    generation: 5,
  });
  await tick();

  assert.ok(card.textContent.includes("A shared or exclusive reference in Rust."), "Markdown answer renders inside card");
  const forkBtn = card.querySelectorAll("button").find((b) => b.textContent.includes("Fork into conversation"));
  assert.ok(forkBtn, "Fork into conversation button is shown");
  forkBtn.click();
  await tick();

  assert.equal(forkCalls.length, 1);
  assert.equal(forkCalls[0].question, "what does `borrow` mean?");
  assert.ok(card.hidden, "card dismisses after fork");
  assert.ok(panel.element.textContent.includes("forked from your side question"), "fork note renders in opened conversation");

  // Also test /btw while a turn is busy in specialist mode and empty /btw validation.
  const specBtwCalls = [];
  const specPanel = new ChatPanel({
    models: async () => [],
    pick: async () => ({}),
    setPick: async () => {},
    saveDraft: async () => {},
    keyboard() {},
    send: async () => { sends.push("spec-main"); },
    decide: () => {},
    stop: () => {},
    reset: async (p) => p,
    conversations: async () => [],
    open: async () => { throw new Error("unused"); },
    rename: async () => {},
    remove: async () => false,
    btw: async (question) => {
      specBtwCalls.push(question);
      return { question, answer: "Specialist side answer", engineLabel: "Claude Code", generation: 2 };
    },
  }, () => {}, {
    window: "nest",
    render: renderFull,
    specialist: { name: "Reviewer", revision: 1, species: "urubu", look: "auto" },
  });
  specPanel.load({
    generation: 2,
    busy: true,
    partial: "Working...",
    waiting: [],
    provider: "claude",
    label: "Claude Code",
    folder: "/proj",
    started: true,
    model: "sonnet",
    effort: null,
    lines: [{ who: "you", text: "Review PR", files: [], ms: 1 }],
  });
  await tick();
  const specInput = specPanel.element.querySelector("textarea");
  specInput.value = "/btw quick note";
  specInput.fire("keydown", { key: "Enter" });
  await tick();
  assert.equal(sends.length, 0, "busy specialist /btw does not send or queue");
  assert.deepEqual(specBtwCalls, ["quick note"]);
  const specCard = byClass(specPanel.element, "btw-card")[0];
  assert.ok(!specCard.hidden && specCard.textContent.includes("Specialist side answer"));
  const dismissBtn = specCard.querySelectorAll("button").find((b) => b.textContent.includes("Dismiss") && !b.classList.contains("btw-close"));
  dismissBtn.click();
  assert.ok(specCard.hidden, "Dismiss hides the card");

  // Empty /btw shows validation message without sending.
  specInput.value = "/btw   ";
  specInput.fire("keydown", { key: "Enter" });
  await tick();
  assert.equal(sends.length, 0);
  assert.ok(!specCard.hidden && specCard.textContent.includes("Ask a question after /btw."));
  console.log("check-btw-tables: /btw intercepts cleanly (Zeca + Specialist + busy), renders Markdown, dismisses, and forks");
}

// 2. Per-device chatTextSize: Small / Medium / Large persistence, sync, and reset.
{
  storage.clear();
  assert.equal(readChatTextSize(), DEFAULT_CHAT_TEXT_SIZE);
  const seen = [];
  const dispose = watchChatTextSize((size) => seen.push(size));
  assert.equal(document.documentElement.dataset.chatTextSize, "medium");

  saveChatTextSize("large");
  assert.equal(storage.get(CHAT_TEXT_SIZE_KEY), "large");
  assert.equal(document.documentElement.dataset.chatTextSize, "large");

  // Simulate another window writing Small via StorageEvent.
  storage.set(CHAT_TEXT_SIZE_KEY, "small");
  for (const fn of windowEvents.storage ?? []) {
    fn({ key: CHAT_TEXT_SIZE_KEY, newValue: "small" });
  }
  assert.equal(document.documentElement.dataset.chatTextSize, "small");
  assert.ok(seen.includes("small"));

  // Simulate another window resetting to Medium via BroadcastChannel.
  const other = new MockBroadcastChannel("vults-ui-prefs");
  other.postMessage({ type: "chat-text-size", size: "medium" });
  other.close();
  assert.equal(document.documentElement.dataset.chatTextSize, "medium");

  dispose();

  // Appearance page segmented control + per-row reset.
  let repainted = 0;
  const renderAppearance = () => {
    const container = document.createElement("div");
    container.append(...appearancePage({
      state: { theme: "dark", themeSaving: false, themeNote: null, language: null },
      render: () => { repainted++; },
      choosePage: () => {},
    }));
    return container;
  };
  saveChatTextSize("medium");
  let page = renderAppearance();
  let rowEl = page.querySelectorAll(".row").find((r) => r.textContent.includes("Chat text size"));
  assert.ok(rowEl, "Appearance page includes Chat text size row");
  let segButtons = byClass(rowEl, "segmented")[0].children;
  assert.deepEqual(segButtons.map((b) => [b.textContent, b.getAttribute("aria-pressed")]), [["Small", "false"], ["Medium", "true"], ["Large", "false"]]);
  let resetBtn = byClass(rowEl, "reset-default")[0];
  assert.equal(resetBtn.hidden, true, "Reset hidden at default Medium");

  segButtons[2].click();
  await tick();
  assert.equal(document.documentElement.dataset.chatTextSize, "large");
  assert.equal(storage.get(CHAT_TEXT_SIZE_KEY), "large");
  assert.ok(repainted > 0);

  page = renderAppearance();
  rowEl = page.querySelectorAll(".row").find((r) => r.textContent.includes("Chat text size"));
  resetBtn = byClass(rowEl, "reset-default")[0];
  assert.equal(resetBtn.hidden, false, "Reset shown when Large is active");
  resetBtn.click();
  await tick();
  assert.equal(document.documentElement.dataset.chatTextSize, "medium");
  assert.equal(storage.get(CHAT_TEXT_SIZE_KEY), "medium");
  console.log("check-btw-tables: chatTextSize Small/Medium/Large applies dataset, persists in localStorage, syncs across windows, and resets via Appearance");
}

// 3. Markdown tables: <=8 rows remain plain; >8 rows get search, sort, and RFC-4180 CSV export.
{
  const smallRows = Array.from({ length: 8 }, (_, i) => `| Row ${i + 1} | ${i + 1} |`).join("\n");
  const smallMd = `| Name | Count |\n| --- | --- |\n${smallRows}`;
  const smallFrag = renderFull(smallMd);
  assert.equal(byClass(smallFrag, "rich-table-wrap").length, 0, "<= 8 rows must stay plain table");
  assert.equal(smallFrag.querySelectorAll("table").length, 1);
  assert.equal(smallFrag.querySelectorAll("th").every((th) => th.getAttribute("aria-sort") === null), true);

  const largeMd = [
    "| Item | Amount | Change | Notes |",
    "| --- | --- | --- | --- |",
    "| Gamma | $1,200.50 | 12.5% | =SUM(A1) |",
    "| alpha | $99.00 | -2.5% | plain, comma |",
    "| Beta | $2,000 | +4.0% | \"quoted\" text |",
    "| Delta | $450.25 | 0% | @alert |",
    "| Epsilon | ($50.00) | -10% | -1+1 |",
    "| Zeta | $12.00 | 3.1% | +cmd |",
    "| Eta | $300 | 1.0% | -42 |",
    "| Theta | $75 | 8.2% | normal |",
    "| Iota | $500 | 2.0% | extra |",
  ].join("\n");
  const frag = renderFull(largeMd);
  const wrap = byClass(frag, "rich-table-wrap")[0];
  assert.ok(wrap, "> 8 rows wraps in .rich-table-wrap");

  const filter = byClass(wrap, "rich-table-filter")[0];
  const count = byClass(wrap, "rich-table-count")[0];
  const empty = byClass(wrap, "rich-table-empty")[0];
  const tbody = wrap.querySelector("tbody");
  const headRow = wrap.querySelector("thead").children[0];
  const headers = headRow.children;

  assert.equal(count.textContent, "9 / 9");
  assert.equal(empty.hidden, true);

  // Case-insensitive filtering + empty state.
  filter.value = "ALPHA";
  filter.fire("input");
  assert.equal(count.textContent, "1 / 9");
  assert.equal(tbody.children.filter((r) => !r.hidden).length, 1);

  filter.value = "no-such-row";
  filter.fire("input");
  assert.equal(count.textContent, "0 / 9");
  assert.equal(empty.hidden, false);

  filter.value = "";
  filter.fire("input");
  assert.equal(count.textContent, "9 / 9");
  assert.equal(empty.hidden, true);

  // Column sort: numeric/currency ascending -> descending -> original order.
  const amountTh = headers[1];
  const rowNames = () => tbody.children.map((r) => r.children[0].textContent);
  const originalOrder = rowNames();

  amountTh.click();
  assert.equal(amountTh.getAttribute("aria-sort"), "ascending");
  assert.deepEqual(rowNames().slice(0, 3), ["Epsilon", "Zeta", "Theta"]);
  assert.equal(rowNames().at(-1), "Beta");

  amountTh.click();
  assert.equal(amountTh.getAttribute("aria-sort"), "descending");
  assert.deepEqual(rowNames().slice(0, 3), ["Beta", "Gamma", "Iota"]);

  amountTh.click();
  assert.equal(amountTh.getAttribute("aria-sort"), "none");
  assert.deepEqual(rowNames(), originalOrder);

  // Text column sort (case-insensitive localeCompare).
  headers[0].click();
  assert.equal(headers[0].getAttribute("aria-sort"), "ascending");
  assert.equal(rowNames()[0], "alpha");
  headers[0].click();
  headers[0].click();
  assert.deepEqual(rowNames(), originalOrder);

  // RFC-4180 CSV export + formula injection neutralization.
  assert.equal(escapeCsvCell("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(escapeCsvCell("+cmd"), "'+cmd");
  assert.equal(escapeCsvCell("-1+1"), "'-1+1");
  assert.equal(escapeCsvCell("@alert"), "'@alert");
  assert.equal(escapeCsvCell("-42"), "-42");
  assert.equal(escapeCsvCell('a, "b"'), '"a, ""b"""');

  const exportBtn = byClass(wrap, "rich-table-export")[0];
  exportBtn.click();
  await tick();
  const csvLines = clipboardText.split("\r\n");
  assert.equal(csvLines.length, 10, "header + 9 body rows");
  assert.equal(csvLines[0], "Item,Amount,Change,Notes");
  assert.ok(csvLines[1].endsWith(",'=SUM(A1)"));
  assert.ok(csvLines[2].endsWith(',"plain, comma"'));
  assert.ok(csvLines[3].endsWith(',"""quoted"" text"'));
  assert.ok(csvLines[7].endsWith(",-42"));
  assert.ok(exportBtn.textContent.includes("Exported CSV"));
  console.log("check-btw-tables: <=8 row pass-through, >8 row filter/sort (aria-sort), and RFC-4180 CSV export verified");
}
