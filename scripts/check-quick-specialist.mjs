// Quick's recipient (UX8-QS): the island talks to Zeca or a specialist profile through the Nest's
// own specialist commands and ChatPanel, one owner per profile; a card waiting in the shown chat
// keeps the island until it is answered. A specialist's run on the wire wears its profile. No browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  scrollIntoView() {}
  getBoundingClientRect() { return { left: 0, top: 0, bottom: 200, width: 480, height: 200 }; }
  getContext() { return { clearRect() {}, fillRect() {} }; }
  toDataURL() { return "data:image/png;base64,"; }
}
const documentEvents = {};
globalThis.document = { hidden: false, body: new Element("body"),
  createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; },
  createDocumentFragment: () => new Element("fragment"),
  querySelector: selector => document.body.querySelector(selector),
  addEventListener: (event, fn) => (documentEvents[event] ??= []).push(fn),
};
globalThis.window = { innerWidth: 480, innerHeight: 640,
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  addEventListener() {}, removeEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
};
globalThis.matchMedia = window.matchMedia;
globalThis.devicePixelRatio = 1;
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
let now = 1000;
Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => now } });
globalThis.ResizeObserver = class { observe() {} };
globalThis.CSS = { escape: value => value };
globalThis.HTMLElement = globalThis.Node = Element;
globalThis.getComputedStyle = () => ({ lineHeight: "20", borderTopWidth: "1", borderBottomWidth: "1" });

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const source = path => JSON.stringify(`${root}src/${path}`.replaceAll("\\", "/"));
const bundles = await build({ configFile: false, root, logLevel: "silent",
  plugins: [{ name: "quick-specialist-entry", resolveId: id => id.endsWith("quick-specialist-entry") ? "\0quick-specialist-entry" : null,
    load: id => id === "\0quick-specialist-entry" ? `
      export { quickRecipients } from ${source("island/recipient.ts")};
      export { ChatPanel } from ${source("island/chat.ts")};
      export { sessionName } from ${source("island/views.ts")};
      export { assignSpecies, speciesOf } from ${source("island/flock.ts")};
      export { speciesSet } from ${source("character/flock/index.ts")};
      export { dress } from ${source("character/looks.ts")};` : null }],
  build: { write: false, minify: false, lib: { entry: "quick-specialist-entry", formats: ["es"] } },
});
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { quickRecipients, ChatPanel, sessionName, assignSpecies, speciesOf, speciesSet, dress } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const tick = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise(resolve => setImmediate(resolve)); };

// Zeca's chat, as the island builds it: nothing of it may run while a specialist is shown.
const zecaCalls = [];
let zecaDraft = { text: "For Zeca", files: [], folder: null, provider: "claude" };
const companion = new ChatPanel({
  current: async () => null, draft: async () => ({ ...zecaDraft, generation: 1 }),
  saveDraft: async value => { zecaCalls.push(["saveDraft", value.text]); zecaDraft = value; },
  models: async () => [], pick: async () => ({}), setPick: async () => {}, conversations: async () => [], keyboard() {},
  ...Object.fromEntries(["send", "reset", "open", "decide", "stop"].map(name => [name, async () => { zecaCalls.push([name]); }])),
}, () => {});

// The Nest's specialist commands, by profile: the very ones Quick must use.
const reviewer = { id: "custom-3", built_in: false, revision: 2, title: "Reviewer", about: "", species: "gypaetus", look: "crown",
  instructions: "Review.", skills: [], skill_catalog: [], access: "ask" };
const calls = [];
let specialistDraft = { text: "Profile draft", files: [], folder: null, provider: "claude", mentions: [] };
const api = {
  current: async id => { calls.push(["current", id]); return { generation: 5, profileTitle: "Reviewer", profileRevision: 2, profileSpecies: "gypaetus", profileLook: "crown", conversation: null, draft: specialistDraft }; },
  saveDraft: async (id, value, generation) => { calls.push(["saveDraft", id, value.text, generation]); specialistDraft = value; },
  send: async (...args) => { calls.push(["send", ...args]); },
  decide: async (...args) => { calls.push(["decide", ...args]); },
  conversations: async id => { calls.push(["conversations", id]); return []; },
  ...Object.fromEntries(["open", "reset", "stop", "rename", "remove"].map(name => [name, async (...args) => { calls.push([name, ...args]); }])),
};
let profileReads = 0;
const swaps = [];
const host = new Element("main"); document.body.replaceChildren(host); host.append(companion.element);
const recipients = quickRecipients({
  companion,
  profiles: async () => { profileReads++; return [reviewer]; },
  api,
  setAccess: async (id, access) => calls.push(["access", id, access]),
  panel: (backend, identity) => new ChatPanel(backend, () => {}, { window: "island", specialist: identity }),
  swap: (previous, next) => { swaps.push([previous, next]); previous.toggle(false); host.replaceChildren(next.element); next.toggle(true); },
  zecaOn: () => true,
});
await companion.restore();
companion.toggle(true);
const picker = recipients.element.querySelector("select");
assert.equal(picker.getAttribute("aria-label"), "Recipient");
assert.ok(companion.element.querySelector(".chat-head").contains(recipients.element), "Quick's header names who it talks to");
assert.deepEqual(picker.options.map(o => o.value), ["zeca"], "Zeca until the profiles are read");
assert.equal(recipients.active(), companion);

picker.fire("focus"); await tick();
assert.equal(profileReads, 1, "the profiles are read when the picker is used");
assert.deepEqual(picker.options.map(o => o.value), ["zeca", "custom-3"]);

// Picking a specialist: Zeca's draft is kept first, then the profile's own chat is shown.
picker.value = "custom-3"; picker.fire("change"); await tick(8);
const specialist = recipients.active();
assert.notEqual(specialist, companion, "a specialist's chat is its own panel");
assert.equal(recipients.profile(), "custom-3");
assert.deepEqual(zecaCalls.filter(c => c[0] === "saveDraft").at(-1), ["saveDraft", "For Zeca"], "Zeca's draft is saved before the switch");
assert.deepEqual(calls[0], ["current", "custom-3"], "the profile's conversation is read by the Nest's command");
assert.equal(swaps.length, 1);
assert.ok(specialist.element.querySelector(".chat-head").contains(recipients.element), "the picker moves to the shown chat");
assert.equal(picker.value, "custom-3");
const input = specialist.element.querySelector("textarea");
assert.equal(input.value, "Profile draft", "the profile's draft, from its one owner");
assert.equal(input.getAttribute("aria-label"), "Message Reviewer…");

// Sending goes to that profile, with its generation: the same command the Nest sends with.
input.value = "Review this change"; input.fire("input");
input.fire("keydown", { key: "Enter", preventDefault() {}, stopPropagation() {} }); await tick();
assert.deepEqual(calls.find(c => c[0] === "send"), ["send", "custom-3", "Review this change", 5, null, []]);
assert.ok(!zecaCalls.some(c => c[0] === "send"), "Zeca's chat sends nothing");

// Its stream reaches its own panel only.
const card = id => ({ kind: "permission", id, tool: "Bash", target: "Bash · rm -rf build", description: null, full: null, added: 0, removed: 0, always: false, outside: null });
recipients.receive("custom-9", card("other"));
assert.equal(specialist.hasWaitingApproval(), false, "another profile's card is not this one's");
recipients.receive("custom-3", card("p1"));
await tick();
assert.equal(specialist.hasWaitingApproval(), true);
assert.equal(companion.hasWaitingApproval(), false);

// The card keeps the island: no recipient change hides it.
assert.equal(await recipients.select(null), false);
assert.equal(recipients.active(), specialist);
assert.equal(picker.value, "custom-3", "the picker shows who still waits on you");
assert.equal(recipients.note.textContent, "Answer the card first; the recipient changes after it.");
assert.equal(recipients.note.hidden, false);
assert.equal(swaps.length, 1);

// Answered (a human's own key on the visible card), the recipient may change.
assert.equal(specialist.answerWaiting(false), true, "a key in the card's first 600 ms is taken");
await tick();
assert.equal(calls.find(c => c[0] === "decide"), undefined, "and answers nothing (rule 2)");
now += 700;
assert.equal(specialist.answerWaiting(false), true);
await tick();
assert.deepEqual(calls.find(c => c[0] === "decide"), ["decide", "custom-3", "p1", "deny"], "the card is answered through the profile's own command");
assert.equal(await recipients.select(null), true);
assert.equal(recipients.active(), companion);
assert.equal(recipients.note.hidden, true);
assert.ok(companion.element.querySelector(".chat-head").contains(recipients.element));

// Back to the profile: the same panel, never a second owner of its conversation.
assert.equal(await recipients.select("custom-3"), true);
assert.equal(recipients.active(), specialist, "one panel per profile");
assert.equal(calls.filter(c => c[0] === "current").length, 1, "its conversation is not read again");
assert.deepEqual(recipients.all(), [companion, specialist]);

// The island shows the active chat where Zeca's was, and a card from the core still comes first.
const render = readFileSync(new URL("../ui/src/island/render.ts", import.meta.url), "utf8");
assert.match(render, /let chat = companionChat;/, "the island's chat is the recipient's");
assert.match(render, /const chatShown = chat\.isOpen\(\) && !pending;/, "a waiting card takes the island's place whoever the chat talks to");
assert.match(render, /get chat\(\) \{ return chat; \}/);
const main = readFileSync(new URL("../ui/src/island/main.ts", import.meta.url), "utf8");
assert.match(main, /Bridge\.onChat\(\(d\) => island\.companion\.receive\(d\)\)/, "Zeca's stream stays Zeca's");
assert.match(main, /Bridge\.onSpecialistChat\(\(e\) => island\.receiveSpecialist\(e\.profile, e\.delta\)\)/);
assert.match(main, /dictation\.context\(view, island\.chats\(\)\.some\(chat => chat\.hasWaitingApproval\(\)\)\)/);

// A drop goes to the chat shown when it was dropped, and to no other (the app tags it).
assert.equal(recipients.takes("custom-3"), true, "dropped while this specialist was shown");
assert.equal(recipients.takes(null), false, "dropped for Zeca: never handed to a specialist");
assert.equal(recipients.takes("custom-9"), false, "dropped for another profile");
assert.equal(recipients.takes(undefined), true, "a refusal the page said itself goes to whoever shows");
assert.match(render, /dropped: \(d\) => \{\s*\/\/[^\n]*\n\s*if \(recipients\.takes\(d\.recipient\)\) chat\.attach\(d\.copied, d\.refused, d\.folders\);/);
assert.match(main, /Bridge\.onFiles\(\(d\) => \(d\.to === "island" \|\| !nestShown\) && island\.dropped\(d\)\)/);

// With Zeca off his chat is off, and Quick's chat tab stays for the specialists (only them listed).
const offCalls = [];
let offDraft = { text: "", files: [], folder: null, provider: "claude", mentions: [] };
const offApi = {
  ...api,
  current: async id => { offCalls.push(["current", id]); return { generation: 7, profileTitle: "Writer", profileRevision: 1, profileSpecies: "gypaetus", profileLook: "crown", conversation: null, draft: offDraft }; },
  saveDraft: async (id, value) => { offDraft = value; },
  send: async (...args) => { offCalls.push(["send", ...args]); },
};
const writer = { ...reviewer, id: "custom-5", title: "Writer" };
const archived = { ...reviewer, id: "custom-6", title: "Old", state: { archived: true, version: 1 } };
const offCompanion = new ChatPanel({ current: async () => null, draft: async () => ({ text: "", files: [], folder: null, provider: "claude", generation: 1 }),
  saveDraft: async () => {}, models: async () => [], pick: async () => ({}), setPick: async () => {}, conversations: async () => [], keyboard() {},
  ...Object.fromEntries(["send", "reset", "open", "decide", "stop"].map(name => [name, async () => { throw new Error("Zeca's chat is off"); }])) }, () => {});
offCompanion.setEnabled(false);
const offHost = new Element("main"); offHost.append(offCompanion.element);
const off = quickRecipients({
  companion: offCompanion, profiles: async () => [archived, writer], api: offApi,
  panel: (backend, identity) => new ChatPanel(backend, () => {}, { window: "island", specialist: identity }),
  swap: (_previous, next) => { offHost.replaceChildren(next.element); next.toggle(true); },
  zecaOn: () => false,
});
assert.equal(off.available(), false, "no tab before the profiles are read");
await off.load();
assert.equal(off.available(), true, "a specialist to talk to: the Chat tab shows");
assert.equal(await off.ready(), true, "opening the chat with Zeca off shows a specialist");
assert.equal(off.profile(), "custom-5", "the first one not archived");
const offPicker = off.element.querySelector("select");
assert.deepEqual(offPicker.options.map(o => o.value), ["custom-5"], "the picker lists only specialists");
assert.equal(await off.select(null), false, "Zeca's own chat stays off");
assert.equal(off.profile(), "custom-5");
assert.match(render, /\.\.\.\(zecaShown\(\) \|\| recipients\.available\(\)\s*\? \[\s*tab\("chat", "chat", t\("Chat"\), \(\) => \{[^}]*openChat\(\);/, "the tab is there while a specialist is");

// A file dropped on the island while this specialist is shown is its explicit attachment, sent
// with its own command (the app checks it is an inbox copy, as for its paperclip).
const writerPanel = off.active();
writerPanel.attach(["/inbox/notes.txt"], [{ name: "src", reason: "folder" }], []);
const writerInput = writerPanel.element.querySelector("textarea");
writerInput.value = "Use these notes"; writerInput.fire("input");
writerInput.fire("keydown", { key: "Enter", preventDefault() {}, stopPropagation() {} }); await tick();
assert.deepEqual(offCalls.find(c => c[0] === "send"), ["send", "custom-5", "Use these notes", 7, null, ["/inbox/notes.txt"]]);
assert.ok(writerPanel.element.textContent.includes("src"), "a dropped folder is named as refused, never given to it");

// A hand-off (X11) ends while the user had words in this specialist's composer: the `opened`
// sync that brings the conversation back keeps them, and only that one does.
const handPanel = await (async () => {
  const r = quickRecipients({ companion: offCompanion, profiles: async () => [writer], api: { ...offApi, current: async () => ({ generation: 8, profileTitle: "Writer", profileRevision: 1, profileSpecies: "gypaetus", profileLook: "crown", conversation: null, draft: { text: "", files: [], folder: null, provider: "claude", mentions: [] } }) },
    panel: (backend, identity) => new ChatPanel(backend, () => {}, { window: "island", specialist: identity }), swap: () => {}, zecaOn: () => false });
  await r.ready();
  return r.active();
})();
const handInput = handPanel.element.querySelector("textarea");
handInput.value = "Half a thought"; handInput.fire("input");
const conversation = { generation: 9, busy: false, partial: "", waiting: [], provider: "claude", label: "Claude", folder: null, started: true,
  model: null, effort: null, lines: [{ who: "you", text: "Earlier", files: [] }, { who: "zeca", text: "Done before.", files: [] }] };
const kept = { text: "Half a thought", files: ["/inbox/a.png"], folder: null, provider: "claude", mentions: [] };
handPanel.sync({ kind: "opened", from: "app", conversation, draft: kept });
await tick();
assert.equal(handInput.value, "Half a thought", "the draft survives the hand-off's opened sync");
assert.ok(handPanel.element.textContent.includes("a.png"), "and its attachment");
handPanel.sync({ kind: "opened", from: "nest", conversation: { ...conversation, generation: 10 } });
await tick();
assert.equal(handInput.value, "", "any other open starts clean");

// S8: a specialist's bird opens its chat (Quick on the island, the Nest's there), never Jump or
// Rename; dismissing its ended run tells the app; each window says what its chat shows.
assert.match(render, /const tapBird = \(s: SessionView, tap = true\) => \{\s*const profile = s\.specialist\?\.profile;\s*if \(!profile\) return pick\(s, tap\);/);
assert.match(render, /void recipients\.select\(profile\)\.finally\(\(\) => chat\.toggle\(true\)\);/);
assert.match(render, /class: `habitat-bird [^`]*`, onclick: \(\) => tapBird\(s\) \}/, "the open island's bird");
assert.match(render, /if \(s\?\.specialist\) return tapBird\(s\);\s*if \(s\) pick\(s, false\);/, "Mini's bird");
assert.match(render, /function toSession\(s: SessionView\): void \{\s*if \(s\.specialist\) return tapBird\(s\);/, "its tag when it failed");
assert.match(render, /if \(s\.specialist\) actions\.specialistSeen\?\.\(s\.specialist\.profile\);/);
assert.match(render, /raw = view;\s*Sound\.setHushed\(!!view\.dnd\);\s*tellShown\(\);/);
const nestFlock = readFileSync(new URL("../ui/src/surfaces/nest/flock.ts", import.meta.url), "utf8");
assert.match(nestFlock, /onclick: \(\) => \{\s*if \(s\.specialist && on\.openSpecialist\) \{ on\.openSpecialist\(s\); return; \}\s*on\.focus\(s\);/);
const nest = readFileSync(new URL("../ui/src/surfaces/nest/render.ts", import.meta.url), "utf8");
assert.match(nest, /openSpecialist: \(s\) => \{ if \(s\.specialist\) void openProfileChat\(s\.specialist\.profile\); \}/);
assert.match(nest, /paintPortrait\(\);\s*tellShown\(\);\s*\}/, "the Nest says when its chat comes in or out of view");

// A specialist's run on the wire (UX8-PROJ): its profile names it and dresses its bird.
const run = { id: "vults-specialist/custom-3", agent: "claude", machine: "local", project: "vults", named: null, roost: "vults",
  species: "gypaetus", specialist: { profile: "custom-3", name: "Reviewer", look: "crown" } };
assert.equal(sessionName(run), "Reviewer");
assignSpecies([run, { ...run, id: "plain", specialist: null }]);
assert.equal(speciesOf("claude:vults-specialist/custom-3"), dress(speciesSet("gypaetus"), "crown"), "the run wears its profile's look");
assert.equal(speciesOf("claude:plain"), speciesSet("gypaetus"), "any other bird wears none");
console.log("check-quick-specialist: Quick picks Zeca or a profile through the Nest's commands, keeps one owner, lets a card keep the island, dresses the run's bird, opens its chat from it, offers specialists with Zeca off, routes drops to the chat shown and keeps a draft through a hand-off");
