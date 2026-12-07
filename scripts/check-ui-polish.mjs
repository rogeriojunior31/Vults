// Verifies UI polish packs #3 and #4: Room empty-state Zeca perch, prompt arrows,
// Settings search disclosure opening + scroll + highlight pulse, and reduced-motion guards.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const nodes = (node) => [node, ...node.children.flatMap(nodes)];
class Element {
  children = [];
  listeners = {};
  attributes = {};
  dataset = {};
  className = "";
  value = "";
  hidden = false;
  open = false;
  disabled = false;
  scrollTop = 0;
  style = { setProperty(k, v) { this[k] = v; } };
  constructor(tag) {
    this.tag = tag;
    this.tagName = tag.toUpperCase();
  }
  classList = {
    contains: (name) => this.className.split(/\s+/).filter(Boolean).includes(name),
    add: (name) => {
      if (!this.classList.contains(name)) this.className = this.className ? `${this.className} ${name}` : name;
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
    this.text = text;
    this.children = [];
  }
  get textContent() {
    return (this.text ?? "") + this.children.map((n) => n.textContent).join("");
  }
  get childNodes() {
    return this.children;
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  get lastElementChild() {
    return this.children.at(-1) ?? null;
  }
  get isConnected() {
    return this === document.body || !!this.parentElement?.isConnected;
  }
  get offsetParent() {
    return this.isConnected && !this.hidden && this.parentElement?.offsetParent !== null ? this.parentElement ?? this : null;
  }
  get offsetWidth() {
    globalThis.__reflowCount = (globalThis.__reflowCount ?? 0) + 1;
    return 100;
  }
  append(...kids) {
    for (const n of kids) {
      n.remove();
      n.parentElement = this;
      this.children.push(n);
    }
  }
  prepend(...kids) {
    this.append(...kids);
    this.children = [...kids, ...this.children.filter((n) => !kids.includes(n))];
  }
  replaceChildren(...kids) {
    this.text = "";
    for (const n of this.children) n.parentElement = null;
    this.children = [];
    this.append(...kids);
  }
  remove() {
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((n) => n !== this);
    this.parentElement = null;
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
          ? this.dataset[attr[1].slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())]
          : this.getAttribute(attr[1]);
        if (attr[2] !== undefined ? val !== attr[2] : val === undefined) return false;
      }
      const plain = s.replace(/\[[^\]]*\]/g, "");
      if (!plain) return true;
      const [tag, ...classes] = plain.split(".");
      return (!tag || this.tagName === tag.toUpperCase()) && classes.every((c) => this.classList.contains(c));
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
  setAttribute(name, value) {
    this.attributes[name] = String(value);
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
  addEventListener(event, fn) {
    (this.listeners[event] ??= []).push(fn);
  }
  removeEventListener(event, fn) {
    this.listeners[event] = (this.listeners[event] ?? []).filter((f) => f !== fn);
  }
  fire(event, payload = {}) {
    for (const fn of this.listeners[event] ?? []) fn({ target: this, preventDefault() {}, stopPropagation() {}, ...payload });
  }
  click() {
    if (!this.disabled) this.fire("click");
  }
  focus(options) {
    this.lastFocusOptions = options;
    document.activeElement = this;
  }
  setSelectionRange() {}
  scrollTo() {}
  scrollIntoView(options) {
    this.scrolledIntoView = options;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 480, height: 200 };
  }
  getContext() {
    return {
      clearRect() { globalThis.__canvasDraws = (globalThis.__canvasDraws ?? 0) + 1; },
      fillRect() {},
    };
  }
  toDataURL() {
    return "data:image/png;base64,";
  }
}

let reducedMotion = false;
const intervals = [];
const documentEvents = {};
globalThis.document = {
  hidden: false,
  body: new Element("body"),
  documentElement: new Element("html"),
  createElement: (tag) => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: (text) => {
    const n = new Element("text");
    n.textContent = text;
    return n;
  },
  createDocumentFragment: () => new Element("fragment"),
  addEventListener: (name, fn) => (documentEvents[name] ??= []).push(fn),
  removeEventListener: (name, fn) => {
    documentEvents[name] = (documentEvents[name] ?? []).filter((f) => f !== fn);
  },
  dispatchEvent: (event) => {
    for (const fn of documentEvents[event.type] ?? []) fn(event);
  },
};
globalThis.window = {
  matchMedia: (query) => ({
    get matches() {
      return query.includes("prefers-reduced-motion") ? reducedMotion : false;
    },
    addEventListener() {},
    removeEventListener() {},
  }),
  setTimeout: () => 1,
  clearTimeout() {},
  setInterval: (fn, ms) => {
    intervals.push({ fn, ms });
    return intervals.length;
  },
  clearInterval() {},
  addEventListener() {},
  removeEventListener() {},
};
globalThis.matchMedia = window.matchMedia;
globalThis.requestAnimationFrame = () => 0;
globalThis.getComputedStyle = () => ({
  lineHeight: "20",
  borderTopWidth: "1",
  borderBottomWidth: "1",
  getPropertyValue: (prop) => (prop === "--wire" ? "#3a3a40" : ""),
});

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const source = (p) => JSON.stringify(`${root}src/${p}`.replaceAll("\\", "/"));
const bundle = await build({
  configFile: false,
  root,
  logLevel: "silent",
  plugins: [
    {
      name: "ui-polish-entry",
      resolveId: (id) => (id.endsWith("ui-polish-entry") ? "\0ui-polish-entry" : null),
      load: (id) =>
        id === "\0ui-polish-entry"
          ? `
        export { ChatPanel } from ${source("island/chat.ts")};
        export { revealSearchTarget } from ${source("surfaces/settings/search.ts")};
        export { disclosure, row } from ${source("surfaces/settings/pieces.ts")};
        export { el } from ${source("dom.ts")};
      `
          : null,
    },
  ],
  build: { write: false, minify: false, lib: { entry: "ui-polish-entry", formats: ["es"] } },
});
const chunk = bundle[0].output.find((part) => part.type === "chunk");
const { ChatPanel, revealSearchTarget, disclosure, row, el } = await import(
  `data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`
);
const tick = () => new Promise((resolve) => setImmediate(resolve));

// 1. Settings search scroll + disclosure open + 1.2s highlight pulse restart
const main = el("main", { class: "page" });
const hiddenInput = el("input");
hiddenInput.type = "checkbox";
const innerRow = row("Hidden preference", "Lives inside a closed disclosure.", hiddenInput, "More details here.");
const outerDisclosure = disclosure("Advanced group", innerRow);
outerDisclosure.open = false;
const rowMore = innerRow.querySelector("details.row-more");
rowMore.open = false;
main.append(outerDisclosure);
document.body.append(main);

globalThis.__reflowCount = 0;
const landed = revealSearchTarget(main, { place: "general", title: "Hidden preference" });
assert.equal(landed, true, "Search target resolves row inside closed disclosure");
assert.equal(outerDisclosure.open, true, "Landing on a nested row opens its ancestor settings-disclosure");
assert.deepEqual(innerRow.scrolledIntoView, { block: "center", behavior: "smooth" }, "Smoothly scrolls target row into center");
assert.equal(innerRow.classList.contains("row-search-pulse"), true, "Applies .row-search-pulse");
assert.equal(document.activeElement, hiddenInput, "Focuses the target control");
assert.deepEqual(hiddenInput.lastFocusOptions, { preventScroll: true }, "Focuses without overriding center scroll");

const reflowsBefore = globalThis.__reflowCount;
revealSearchTarget(main, { place: "general", title: "Hidden preference" });
assert.ok(globalThis.__reflowCount > reflowsBefore, "Triggering search pulse twice forces reflow to restart animation");
assert.equal(innerRow.classList.contains("row-search-pulse"), true);

const rowMoreTarget = row("With extra help", "Summary description.", el("input"), "Extra body");
rowMoreTarget.querySelector("details.row-more").open = false;
main.append(rowMoreTarget);
rowMoreTarget.querySelector("details.row-more").dataset.setting = "With extra help more";
reducedMotion = true;
revealSearchTarget(main, { place: "general", title: "With extra help", key: "With extra help more" });
assert.equal(rowMoreTarget.querySelector("details.row-more").open, true, "Opens enclosing .row-more when targeted");
assert.deepEqual(rowMoreTarget.scrolledIntoView, { block: "center", behavior: "instant" }, "Uses instant scroll under reduced motion");
// With motion off no animation ends: a timer clears the highlight instead.
{
  const timers = [];
  const realTimeout = window.setTimeout;
  window.setTimeout = (fn, ms) => { timers.push([fn, ms]); return 1; };
  revealSearchTarget(main, { place: "general", title: "Hidden preference" });
  assert.equal(innerRow.classList.contains("row-search-pulse"), true);
  for (const [fn] of timers) fn();
  assert.equal(innerRow.classList.contains("row-search-pulse"), false, "the highlight clears under reduced motion");
  window.setTimeout = realTimeout;
}
reducedMotion = false;

// 2. Room empty-state greeting Zeca perch + suggested prompt arrows
const roomSends = [];
const room = new ChatPanel(
  {
    models: async () => [],
    pick: async () => ({}),
    saveDraft: async () => {},
    keyboard() {},
    send: async (text) => roomSends.push(text),
  },
  () => {},
  { window: "nest" },
);
document.body.append(room.element);
await tick();
room.toggle(true);

const roomPerch = room.element.querySelector(".empty-greeting-perch");
assert.ok(roomPerch, "Room empty state renders Zeca perch in greeting");
assert.equal(roomPerch.hidden, false, "Room empty-state Zeca perch is visible when Zeca is on");
const roomCanvas = roomPerch.querySelector("canvas.empty-greeting-canvas");
assert.ok(roomCanvas && roomCanvas.width === 88 && roomCanvas.height === 84, "Pixel-art canvas uses exact 2x integer dimensions");

// Hidden by CSS (display: none where the composer's Zeca stands in), the perch stops its timer.
{
  const perchTick = intervals.findLast((i) => i.ms === 120);
  assert.ok(perchTick, "the shown perch animates on a timer");
  const cleared = [];
  window.clearInterval = (id) => cleared.push(id);
  roomPerch.getClientRects = () => [];
  perchTick.fn();
  assert.ok(cleared.length > 0, "a perch hidden by CSS stops its 120 ms timer");
  delete roomPerch.getClientRects;
  window.clearInterval = () => {};
}
const drawsBeforeClick = globalThis.__canvasDraws ?? 0;
roomPerch.click();
assert.equal(roomPerch.querySelector(".empty-greeting-perch-inner").classList.contains("hopping"), true, "Click triggers friendly hop on inner wrapper");
assert.ok((globalThis.__canvasDraws ?? 0) > drawsBeforeClick, "Click repaints sprite reaction");
assert.equal(document.activeElement, room.element.querySelector("textarea"), "Clicking perch keeps composer ready");

const roomSuggestions = room.element.querySelector(".suggestions")?.querySelectorAll("button") ?? [];
assert.ok(roomSuggestions.length > 0, "Room empty state renders suggested prompt pills");
for (const btn of roomSuggestions) {
  assert.equal(btn.className, "suggestion");
  assert.equal(btn.lastElementChild?.tagName.toLowerCase(), "svg", "Each Room suggested prompt has a trailing arrowRight icon");
}
const promptText = roomSuggestions[0].textContent;
roomSuggestions[0].click();
assert.equal(room.element.querySelector("textarea").value, promptText, "Clicking suggestion fills composer draft");
assert.equal(roomSends.length, 0, "Clicking suggestion never auto-sends");

room.setEnabled(false);
assert.equal(roomPerch.hidden, true, "Room empty-state Zeca perch hides when Zeca is off and no specialist is active");

// Quick (compact) must remain untouched: no empty-greeting-perch, no suggestions
const quick = new ChatPanel(
  { models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {} },
  () => {},
  { window: "island" },
);
document.body.append(quick.element);
await tick();
quick.toggle(true);
assert.equal(quick.element.querySelector(".empty-greeting-perch"), null, "Quick compact mode renders no Room empty perch");
assert.equal(quick.element.querySelector(".suggestions")?.querySelectorAll("button").length ?? 0, 0, "Quick compact mode renders no suggestions");

// 3. Reduced motion & body.still guards in code and CSS
const intervalsBeforeStill = intervals.length;
document.body.classList.add("still");
const stillRoom = new ChatPanel(
  { models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {} },
  () => {},
  { window: "nest" },
);
document.body.append(stillRoom.element);
await tick();
stillRoom.toggle(true);
const stillPerch = stillRoom.element.querySelector(".empty-greeting-perch");
stillPerch.click();
assert.equal(stillPerch.querySelector(".empty-greeting-perch-inner").classList.contains("hopping"), false, "body.still suppresses hop reaction");
assert.equal(intervals.length, intervalsBeforeStill, "body.still avoids starting sprite animation intervals");

for (const rel of ["ui/src/chat/chat-polish.css", "ui/src/surfaces/nest/transitions.css", "ui/src/surfaces/settings/rows-v2.css"]) {
  const css = readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
  assert.ok(css.includes("@media (prefers-reduced-motion: reduce)"), `${rel} respects prefers-reduced-motion`);
  assert.ok(css.includes("body.still"), `${rel} respects body.still`);
}
const transitionsCss = readFileSync(new URL("../ui/src/surfaces/nest/transitions.css", import.meta.url), "utf8");
assert.ok(!/opacity:\s*0\s*;/.test(transitionsCss), "transitions.css never hides tab content at opacity 0");

room.destroy();
stillRoom.destroy();
quick.destroy();
console.log("check-ui-polish: ok (Room empty perch, prompt arrows, Settings disclosure/scroll/pulse, Quick untouched, reduced-motion)");
