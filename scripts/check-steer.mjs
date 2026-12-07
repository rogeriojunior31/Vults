// Verifies CHAT-4: double-Enter within 1.5 s to steer queued messages, >1.5 s ignored, non-empty draft ignored,
// Refused re-queuing, and Indeterminate NEVER re-queuing (plus capability matrix steer flags).
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const nodes = element => [element, ...element.children.flatMap(nodes)];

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
globalThis.document = {
  body: new Element("body"), dispatchEvent() {}, addEventListener() {},
  createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag),
  createDocumentFragment: () => new Element("fragment"),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; },
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.setTimeout = globalThis.setInterval = () => 0;
globalThis.clearTimeout = globalThis.clearInterval = () => {};
globalThis.requestAnimationFrame = () => 0;
globalThis.getComputedStyle = () => ({ lineHeight: "20", borderTopWidth: "1", borderBottomWidth: "1" });

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const buildModule = async (entry) => {
  const bundles = await build({
    configFile: false, root, logLevel: "silent",
    build: { write: false, minify: false, lib: { entry: `${root}${entry}`, formats: ["es"] } },
  });
  const chunk = bundles[0].output.find(part => part.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
};

const { createSteerController, DOUBLE_ENTER_WINDOW_MS } = await buildModule("src/chat/steer-controller.ts");
const { chatCaps } = await buildModule("src/capabilities.gen.ts");
const { ChatPanel } = await buildModule("src/island/chat.ts");

// 1. Capabilities check: Claude and Codex support steer; ACP and API stay false.
assert.equal(chatCaps("claude").steer, true);
assert.equal(chatCaps("codex").steer, true);
assert.equal(chatCaps("acp:opencode").steer, false);
assert.equal(chatCaps("api").steer, false);

// 2. Unit tests on createSteerController.
{
  let queued = [];
  let busy = true;
  let canSteer = true;
  let outcome = "steered";
  const steered = [];
  const indeterminateNotes = [];
  const refusedNotes = [];
  let fakeNow = 10_000;

  const ctrl = createSteerController({
    getQueued: () => queued,
    setQueued: (items) => { queued = items; },
    isBusy: () => busy,
    canSteer: () => canSteer,
    getGeneration: () => 7,
    steer: async (text) => { steered.push(text); return outcome; },
    onQueueChanged: () => {},
    onIndeterminate: (msg) => indeterminateNotes.push(msg),
    onRefused: (msg) => refusedNotes.push(msg),
    now: () => fakeNow,
  });

  // Non-empty draft never triggers double-Enter.
  const first = { text: "Check logs", files: [], mentions: [] };
  queued.push(first);
  ctrl.noteEnqueued(first, fakeNow);
  fakeNow += 500;
  assert.equal(await ctrl.tryDoubleEnter("still typing", false, fakeNow), null);
  assert.equal(await ctrl.tryDoubleEnter(" ", false, fakeNow), null);
  assert.equal(steered.length, 0);

  // Past 1,500 ms is ignored.
  fakeNow = 10_000 + DOUBLE_ENTER_WINDOW_MS + 1;
  assert.equal(await ctrl.tryDoubleEnter("", false, fakeNow), null);
  assert.equal(steered.length, 0);

  // Within 1,500 ms with empty draft triggers steer; Refused restores item to queued.
  outcome = "refused";
  const second = { text: "Focus on unit tests", files: [], mentions: [] };
  queued.push(second);
  fakeNow = 20_000;
  ctrl.noteEnqueued(second, fakeNow);
  fakeNow += 1_500;
  assert.equal(await ctrl.tryDoubleEnter("", false, fakeNow), "refused");
  assert.deepEqual(steered, ["Focus on unit tests"]);
  assert.deepEqual(queued.map(q => q.text), ["Check logs", "Focus on unit tests"], "Refused restores item cleanly at original slot");
  assert.equal(refusedNotes.length, 1);

  // Indeterminate MUST NEVER re-queue the item!
  outcome = "indeterminate";
  fakeNow = 30_000;
  ctrl.noteEnqueued(second, fakeNow);
  fakeNow += 300;
  assert.equal(await ctrl.tryDoubleEnter("", false, fakeNow), "indeterminate");
  assert.deepEqual(queued.map(q => q.text), ["Check logs"], "Indeterminate never re-queues");
  assert.equal(indeterminateNotes.length, 1);
  assert.equal(indeterminateNotes[0], "Sent as the reply ended; check whether it was answered before sending again.");

  // Steered outcome where event arrives before RPC resolves does not duplicate on turn end.
  const third = { text: "Wrap up", files: [], mentions: [] };
  queued.push(third);
  let resolveSteer;
  const raceCtrl = createSteerController({
    getQueued: () => queued,
    setQueued: (items) => { queued = items; },
    isBusy: () => busy,
    canSteer: () => true,
    getGeneration: () => 1,
    steer: () => new Promise(res => { resolveSteer = res; }),
    onQueueChanged: () => {},
    onIndeterminate: () => {},
    onRefused: () => {},
  });
  const p = raceCtrl.steerAt(1);
  assert.deepEqual(queued.map(q => q.text), ["Check logs"]);
  raceCtrl.handleSteeredEvent("Wrap up");
  resolveSteer("steered");
  assert.equal(await p, "steered");
  assert.equal(raceCtrl.handleTurnEnded("done"), false, "already-confirmed steer does not return to queue");
}

// 3. ChatPanel integration check (Codex double-Enter, hint chip, Refused re-queue, Indeterminate never re-queues).
{
  let fakePerfNow = 1_000;
  const origPerfNow = performance.now.bind(performance);
  performance.now = () => fakePerfNow;
  try {
    const tick = () => new Promise(resolve => setImmediate(resolve));
    const sent = [], steered = [];
    let steerOutcome = "steered";
    const panel = new ChatPanel({
      models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {},
      send: async (text) => { sent.push(text); },
      steer: async (text) => { steered.push(text); return steerOutcome; },
      reset: async (p) => p ?? "codex",
    }, () => {});
    await tick();
    panel.toggle(true);
    // Switch to Codex to verify Codex steer capability is live in ChatPanel.
    panel.sync({ from: "other", kind: "reset", generation: 1, provider: "codex" });
    const input = nodes(panel.element).find(node => node.tag === "textarea");
    const queue = () => nodes(panel.element).find(node => node.className === "chat-queue");
    const pressEnter = async () => {
      input.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} });
      await tick(); await tick();
    };

    fakePerfNow = 1_000;
    input.value = "Start task";
    input.listeners.input?.({});
    await pressEnter();
    assert.deepEqual(sent, ["Start task"]);

    // Queue a message while busy -> hint shows on chip.
    input.value = "Steer via double-Enter";
    input.listeners.input?.({});
    await pressEnter();
    assert.equal(queue().hidden, false);
    assert.ok(queue().textContent.includes("Press Enter again to send into this reply"), "subtle double-Enter hint appears when steer cap is true");

    // Second Enter within 1.5 s on empty composer steers it!
    fakePerfNow = 1_900;
    await pressEnter();
    assert.deepEqual(steered, ["Steer via double-Enter"]);
    assert.equal(queue().hidden, true, "steered item leaves queue");
    panel.receive({ kind: "steered", text: "Steer via double-Enter" });

    // Second Enter after >1.5 s does NOT steer.
    fakePerfNow = 3_000;
    input.value = "Too slow";
    input.listeners.input?.({});
    await pressEnter();
    fakePerfNow = 4_600;
    await pressEnter();
    assert.deepEqual(steered, ["Steer via double-Enter"], ">1.5 s Enter does not steer");
    assert.equal(nodes(queue()).filter(n => n.className === "queue-item").length, 1);

    // Refused re-queues cleanly; Indeterminate NEVER re-queues and shows status note.
    steerOutcome = "refused";
    fakePerfNow = 5_000;
    input.value = "Will be refused";
    input.listeners.input?.({});
    await pressEnter();
    fakePerfNow = 5_400;
    await pressEnter();
    assert.equal(nodes(queue()).filter(n => n.className === "queue-item").length, 2, "Refused item stays in queue");

    steerOutcome = "indeterminate";
    fakePerfNow = 6_000;
    input.value = "May have raced";
    input.listeners.input?.({});
    await pressEnter();
    fakePerfNow = 6_500;
    await pressEnter();
    assert.equal(nodes(queue()).filter(n => n.className === "queue-item").length, 2, "Indeterminate item is NEVER restored to queue");
    assert.ok(!queue().textContent.includes("May have raced"), "Indeterminate item is gone from queue");
    const notes = nodes(panel.element).filter(n => n.classList?.contains("msg") && n.classList?.contains("note")).map(n => n.textContent);
    assert.ok(notes.some(t => t.includes("Sent as the reply ended; check whether it was answered before sending again.")), "calm indeterminate notice is rendered");
  } finally {
    performance.now = origPerfNow;
  }
}

console.log("check-steer: ok");
