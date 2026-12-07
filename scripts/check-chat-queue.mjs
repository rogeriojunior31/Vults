// Messages written while a turn runs wait in a queue: they go when it ends well, and come back to the draft after Stop or an error.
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
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name]; }
  toggleAttribute() {}
  focus() { document.activeElement = this; }
  blur() { if (document.activeElement === this) { document.activeElement = null; this.listeners.blur?.({ target: this }); } }
  scrollTo() {}
  getBoundingClientRect() { return { height: 200 }; }
  getContext() { return { clearRect() {}, fillRect() {} }; }
  toDataURL() { return "data:image/png;base64,"; }
}
const documentEvents = {};
globalThis.document = { body: new Element("body"), dispatchEvent() {}, addEventListener: (event, fn) => (documentEvents[event] ??= []).push(fn), createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag),
  createDocumentFragment: () => new Element("fragment"),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; } };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.setTimeout = globalThis.setInterval = () => 0;
globalThis.requestAnimationFrame = () => 0;
globalThis.getComputedStyle = () => ({ lineHeight: "20", borderTopWidth: "1", borderBottomWidth: "1" });
const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/island/chat.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { ChatPanel } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const nodes = element => [element, ...element.children.flatMap(nodes)];
const tick = () => new Promise(resolve => setImmediate(resolve));
const sent = [], steered = [];
let steerOutcome = "steered";
const panel = new ChatPanel({
  models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {},
  send: async (text) => { sent.push(text); },
  steer: async (text) => { steered.push(text); return steerOutcome; },
}, () => {});
await tick();
panel.toggle(true);
const input = nodes(panel.element).find(node => node.tag === "textarea");
const queue = () => nodes(panel.element).find(node => node.className === "chat-queue");
const type = async text => { input.value = text; input.listeners.input?.({}); input.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} }); await tick(); await tick(); };

await type("First question");
assert.deepEqual(sent, ["First question"], "an idle chat sends at once");
await type("Second, written while Zeca works");
assert.deepEqual(sent, ["First question"], "while a turn runs, Enter queues instead of sending");
assert.equal(input.value, "", "the queued words leave the draft");
assert.equal(queue().hidden, false);
assert.ok(queue().textContent.includes("Second, written while Zeca works"), "the queue shows what waits");
await type("Third");
assert.equal(nodes(queue()).filter(n => n.className === "queue-item").length, 2, "each queued message is its own row");
// Removing one keeps the others.
nodes(queue()).filter(n => n.className === "queue-remove")[1].click();
assert.equal(nodes(queue()).filter(n => n.className === "queue-item").length, 1);

panel.receive({ kind: "done" });
await tick(); await tick();
assert.deepEqual(sent, ["First question", "Second, written while Zeca works"], "a turn that ended well sends the next one");
assert.equal(queue().hidden, true, "nothing waits any more");

// Send now (X7): a queued message goes into the reply running now; the engine taking it is what
// moves it out of the queue, and its words show where the engine read them.
await type("Send me now");
const now = () => nodes(queue()).find(n => n.className === "queue-now");
steerOutcome = "refused";
now().click(); await tick(); await tick();
assert.deepEqual(steered, ["Send me now"]);
assert.equal(nodes(queue()).filter(n => n.className === "queue-item").length, 1, "an engine that can't take it keeps it queued");
steerOutcome = "steered";
now().click(); await tick(); await tick();
assert.equal(queue().hidden, true, "taken, it leaves the queue");
panel.receive({ kind: "text", text: "Before" });
panel.receive({ kind: "steered", text: "Send me now" });
panel.receive({ kind: "text", text: "After" });
panel.paint();
const said = nodes(panel.element).filter(n => n.classList?.contains("msg")).map(n => n.textContent);
assert.ok(said.findIndex(t => t.includes("Send me now")) > said.findIndex(t => t.includes("Before")) && said.findIndex(t => t.includes("After")) > said.findIndex(t => t.includes("Send me now")), "the reply splits where the engine read the message");

await type("Fourth, queued");
panel.receive({ kind: "stopped" });
await tick(); await tick();
assert.deepEqual(sent.length, 2, "Stop never sends the queue on its own");
assert.equal(input.value, "Fourth, queued", "after Stop the queued words come back into the draft");
assert.equal(queue().hidden, true);
// Sent now but Stop came before the engine read it: it is not lost, it comes back to the draft.
input.value = "";
await type("A new turn");
await type("Read me before you stop");
now().click(); await tick(); await tick();
assert.equal(queue().hidden, true, "taken by the engine, it leaves the queue");
panel.receive({ kind: "stopped" });
for (let i = 0; i < 6; i++) await tick();
assert.equal(input.value, "Read me before you stop", "a message sent now and never read comes back after Stop");
input.value = "";
// The queue lives with the saved draft: leaving and coming back keeps it, and with Quick and the
// Room both open the next message goes from one of them only.
{
  let saved = { text: "", files: [], folder: null, provider: null };
  const twoSent = [];
  const backend = () => ({
    models: async () => [], pick: async () => ({}), keyboard() {},
    draft: async () => ({ ...saved, generation: 0 }),
    saveDraft: async draft => { saved = structuredClone(draft); },
    takeQueued: async () => saved.queued?.length ? saved.queued.shift() : null,
    send: async text => { twoSent.push(text); },
  });
  const quick = new ChatPanel(backend(), () => {});
  await tick(); quick.toggle(true); await tick();
  const quickInput = nodes(quick.element).find(node => node.tag === "textarea");
  const say = async (text) => { quickInput.value = text; quickInput.listeners.input?.({}); quickInput.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} }); await tick(); await tick(); };
  await say("Start");
  await say("Then this, queued");
  assert.deepEqual(saved.queued?.map(q => q.text), ["Then this, queued"], "the queue is saved with the draft");
  // Leave and come back: a new window reads the draft and shows the queue.
  const room = new ChatPanel(backend(), () => {}, { window: "nest" });
  await tick(); room.toggle(true); await tick(); await tick();
  const roomQueue = nodes(room.element).find(node => node.className === "chat-queue");
  assert.ok(roomQueue && !roomQueue.hidden && roomQueue.textContent.includes("Then this, queued"), "coming back, the queue is still there");
  // The turn ends in both windows: the queued message goes once.
  room.busy = true;
  quick.receive({ kind: "done" }); room.receive({ kind: "done" });
  for (let i = 0; i < 8; i++) await tick();
  assert.deepEqual(twoSent.filter(t => t === "Then this, queued"), ["Then this, queued"], "only one window sends it");
}
console.log("check-chat-queue: messages queue while a turn runs, go in order after it ends well, can be removed, and return to the draft after Stop; the queue is kept with the draft and goes once with both windows open; Send now puts one into the reply running now, and gives it back when the reply stops before reading it");
