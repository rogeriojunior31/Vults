// Check the Chat's *Resume when it resets* offer (T7) without a browser server: shown only for the
// conversation the app says stopped at its limit, never without a reset time, one click to wait,
// Cancel to stop waiting, and the same state in the island and the Nest.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = [];
  listeners = {};
  attributes = {};
  dataset = {};
  className = "";
  style = { setProperty(name, value) { this[name] = value; } };
  value = "";
  classList = {
    contains: name => this.className.split(" ").includes(name),
    add: name => { if (!this.classList.contains(name)) this.className += ` ${name}`; },
    remove: name => { this.className = this.className.split(" ").filter(value => value !== name).join(" "); },
    toggle: (name, on = !this.classList.contains(name)) => this.classList[on ? "add" : "remove"](name),
  };
  constructor(tag) { this.tag = tag; this.tagName = tag.toUpperCase(); }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  get childNodes() { return this.children; }
  get isConnected() { return true; }
  contains(node) { return nodes(this).includes(node); }
  matches(selector) { return selector.split(",").some(value => value.trim().startsWith(".") ? this.classList.contains(value.trim().slice(1)) : this.tag === value.trim()); }
  querySelectorAll(selector) { return nodes(this).slice(1).filter(node => node.matches(selector)); }
  click() { if (!this.disabled) this.listeners.click?.({ target: this }); }
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  append(...nodes) { for (const node of nodes) node.parentElement = this; this.children.push(...nodes); }
  prepend(...nodes) { for (const node of nodes) node.parentElement = this; this.children.unshift(...nodes); }
  replaceChildren(...nodes) { this.text = ""; this.children = []; this.append(...nodes); }
  replaceWith(node) { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1, node); node.parentElement = this.parentElement; }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  removeEventListener() {}
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name]; }
  removeAttribute(name) { delete this.attributes[name]; }
  toggleAttribute() {}
  focus() { document.activeElement = this; }
  blur() { if (document.activeElement === this) document.activeElement = null; }
  scrollTo() {}
  getBoundingClientRect() { return { height: 200 }; }
  getContext() { return { clearRect() {}, fillRect() {} }; }
  toDataURL() { return "data:image/png;base64,"; }
}
globalThis.document = { body: new Element("body"), dispatchEvent() {}, addEventListener() {}, createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag),
  createDocumentFragment: () => new Element("fragment"),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; } };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.setTimeout = globalThis.setInterval = () => 0;
globalThis.clearTimeout = globalThis.clearInterval = () => {};
globalThis.requestAnimationFrame = () => 0;
globalThis.getComputedStyle = () => ({ lineHeight: "20", borderTopWidth: "1", borderBottomWidth: "1" });
const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/island/chat.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { ChatPanel } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const nodes = element => [element, ...element.children.flatMap(nodes)];
const tick = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)); };
const offer = panel => nodes(panel.element).find(n => n.classList.contains("resume-offer")) ?? null;
const button = (panel, text) => nodes(offer(panel) ?? new Element("x")).find(n => n.tag === "button" && n.textContent === text) ?? null;

// The app's side, shared by both windows as the app is: one wait per conversation.
const RESET = Math.floor(Date.UTC(2026, 11, 2, 18, 0) / 1000);
const app = { view: null, waits: 0, cancels: 0, sends: 0, refuse: null };
const backend = () => ({
  models: async () => [], pick: async () => ({}),
  send: async () => { app.sends++; },
  resumeState: async () => app.view,
  resumeWait: async () => {
    if (app.refuse) throw app.refuse;
    app.waits++;
    if (!app.view.waiting) app.view = { ...app.view, waiting: true };
    return app.view;
  },
  resumeCancel: async () => { app.cancels++; app.view = { ...app.view, waiting: false }; },
});
const stopped = () => ({ provider: "claude", label: "Claude Code", folder: "/work", started: true, model: null, effort: null,
  lines: [{ who: "you", text: "Fix the build", files: [] }, { who: "error", text: "Claude AI usage limit reached" }],
  busy: false, partial: null, waiting: [], generation: 1 });
const island = new ChatPanel(backend(), () => {}, { window: "island" });
island.load(stopped());
await tick();
// No limit: no offer.
island.refreshResume();
await tick();
assert.equal(offer(island), null, "No offer without a limit the app reported");

// A limit with no reset time: said, and nothing to click.
app.view = { conversation: 7, at: null, waiting: false };
island.refreshResume();
await tick();
assert.ok(offer(island), "A limit without a reset is said");
assert.ok(offer(island).textContent.includes("did not say when it resets"));
assert.equal(nodes(offer(island)).filter(n => n.tag === "button").length, 0, "Never a guessed resume: no button without a reset time");

// A limit with its reset: one click waits for it, and nothing is sent now.
app.view = { conversation: 7, at: RESET, waiting: false };
island.refreshResume();
await tick();
const resume = button(island, "Resume when it resets");
assert.ok(resume, "The offer has its button");
resume.click();
await tick();
assert.equal(app.waits, 1);
assert.equal(app.sends, 0, "Waiting sends nothing until the reset");
assert.ok(offer(island).textContent.includes("Vults sends continue here when the limit resets"), "The wait is said");
const cancel = button(island, "Cancel");
assert.ok(cancel, "A wait can be cancelled");
assert.equal(cancel.attributes["aria-label"], "Cancel the resume");
assert.equal(button(island, "Resume when it resets"), null, "Only one wait: no second offer while it waits");

// The Nest opens the same conversation (the handoff): it shows the same wait.
const nest = new ChatPanel(backend(), () => {}, { window: "nest" });
nest.load(stopped());
await tick();
nest.refreshResume();
await tick();
assert.ok(button(nest, "Cancel"), "The wait survives the island/Nest handoff");

// Cancel from the Nest: the island hears it (chat-resume) and offers again.
button(nest, "Cancel").click();
await tick();
assert.equal(app.cancels, 1);
island.refreshResume();
await tick();
assert.ok(button(island, "Resume when it resets"), "Cancelled, the offer is back");

// The app refuses (the reset passed): its reason is said, nothing waits.
app.refuse = "That limit has reset already: send your message now.";
button(island, "Resume when it resets").click();
await tick();
assert.ok(offer(island).textContent.includes("That limit has reset already"));
assert.equal(app.waits, 1);
app.refuse = null;

// The conversation went on (or the Lab is off): the offer goes.
app.view = { conversation: 7, at: RESET, waiting: false, gone: true };
island.refreshResume();
await tick();
assert.equal(offer(island), null, "Gone when the app says so");
app.view = null;
nest.refreshResume();
await tick();
assert.equal(offer(nest), null);
assert.equal(app.sends, 0);
console.log("check-resume-offer: ok (no offer without a limit, none guessed without a reset, one wait, cancel, island/Nest handoff, refusal said)");
