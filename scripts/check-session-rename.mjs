// A session is renamed from its bird's menu on the island: Rename asks the island for the
// keyboard, the field takes what is typed, Enter sends it and gives the keyboard back. No browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";

let focused = null;
class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; title = ""; value = ""; placeholder = ""; type = ""; maxLength = -1; parent = null;
  classList = { add: cls => { this.className = `${this.className} ${cls}`.trim(); }, remove() {}, toggle() {}, contains: cls => this.className.split(" ").includes(cls) };
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  get isConnected() { let at = this; while (at.parent) at = at.parent; return at.tag === "root"; }
  append(...nodes) { for (const node of nodes) node.parent = this; this.children.push(...nodes); }
  replaceChildren(...nodes) { this.text = ""; this.children = []; this.append(...nodes); }
  replaceWith(node) { const list = this.parent.children; list[list.indexOf(this)] = node; node.parent = this.parent; this.parent = null; }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name]; }
  focus() { focused = this; }
  select() {}
  after(node) { const list = this.parent.children; list.splice(list.indexOf(this) + 1, 0, node); node.parent = this.parent; }
  remove() { const list = this.parent?.children; if (list) list.splice(list.indexOf(this), 1); this.parent = null; }
}
const nodes = element => [element, ...element.children.flatMap(nodes)];
const windowListeners = {};
globalThis.document = { createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag), createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; }, body: new Element("body"), documentElement: new Element("html") };
globalThis.window = { addEventListener: (event, fn) => { windowListeners[event] = fn; }, matchMedia: () => ({ matches: true, addEventListener() {} }), setTimeout: () => 0, clearTimeout() {} };
globalThis.matchMedia = window.matchMedia;

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/island/views.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { menuCard, sessionName } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);

const session = { agent: "claude", id: "s1", machine: "local", status: "working", cwd: "/work/api", project: "api",
  roost: "api", title: "Fix the login", named: null, steps: [], changes: [], raise: true };
const said = [];
const actions = { jump() {}, openFolder() {}, openFile() {}, activity() {}, diff() {}, focus() {}, projectPref() {}, bird() {}, close() {},
  rename: (s, name) => said.push(["rename", s.id, name]), renaming: on => said.push(["keyboard", on]) };

const host = new Element("root");
const card = menuCard(session, new Element("div"), { editor: false, focused: false }, actions);
host.append(card);
const rename = nodes(card).find(node => node.tag === "button" && node.textContent === "Rename");
assert.ok(rename, "the menu offers Rename");
rename.listeners.click();
assert.deepEqual(said, [["keyboard", true]], "Rename asks the island for the keyboard first");
const field = nodes(card).find(node => node.tag === "input");
assert.ok(field && field.isConnected, "the menu became a field for the name");
assert.equal(focused, field, "the field has the focus");
assert.equal(field.placeholder, "Fix the login", "empty, it shows the name the agent gave");
// The island gets the keys a moment later: the field takes them back.
focused = null;
windowListeners.focus();
assert.equal(focused, field, "the field is focused again when the window takes the keyboard");
field.value = "Login fix";
let stopped = false;
field.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() { stopped = true; } });
assert.ok(stopped, "Enter stays in the field");
assert.deepEqual(said.slice(1), [["keyboard", false], ["rename", "s1", "Login fix"]], "Enter gives the keyboard back and sends the name");

// The user's name comes first wherever a short name fits; a worktree's folder never names it.
assert.equal(sessionName({ ...session, named: "Mine" }), "Mine");
assert.equal(sessionName({ ...session, project: "agent-a18df", roost: "Vults" }), "Vults");
assert.equal(sessionName({ ...session, project: "agent-a18df", roost: "rogeriojunior31/Vults" }), "Vults", "a GitHub roost goes by its repository");

// The island releases the keyboard when the menu closes any other way.
const render = readFileSync(new URL("../ui/src/island/render.ts", import.meta.url), "utf8");
assert.match(render, /renaming: \(on\) => \{ renamingMenu = on; holdKeys\("rename", on\); \}/, "renaming holds the island's keyboard");
assert.match(render, /if \(!menu && renamingMenu\) \{ renamingMenu = false; holdKeys\("rename", false\); \}/, "a menu closed elsewhere gives the keyboard back");
// The Nest's title: a double-click renames the conversation in place; Alt+Up/Down step through Recent.
const titleBundle = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/surfaces/nest/chat-title.ts`, formats: ["es"] },
} });
const titleCode = titleBundle[0].output.find(part => part.type === "chunk").code;
const { renameOnTitle, stepConversation } = await import(`data:text/javascript;base64,${Buffer.from(titleCode).toString("base64")}`);
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const rows = [
  { id: 1, title: "Old", updatedMs: 10, current: false },
  { id: 2, title: "Pinned", updatedMs: 5, current: false, pinned: true },
  { id: 3, title: "Shown", updatedMs: 20, current: true },
  { id: 4, title: "Gone", updatedMs: 30, current: false, archived: true },
];
const calls = [];
const fakeChat = { conversations: async () => rows, renameConversation: async (id, name) => { calls.push(["rename", id, name]); return true; }, openConversation: id => calls.push(["open", id]) };
const bar = new Element("root");
const heading = new Element("h2");
heading.textContent = "Shown";
bar.append(heading);
let refreshed = 0;
renameOnTitle(heading, () => fakeChat, () => { refreshed++; });
heading.listeners.dblclick();
await tick();
const titleField = bar.children.find(node => node.tag === "input");
assert.ok(titleField && heading.hidden, "a double-click puts a field in place of the title");
assert.equal(titleField.value, "Shown", "the field starts with the current name");
assert.equal(focused, titleField, "the field has the focus");
titleField.value = "  Better name ";
titleField.listeners.keydown({ key: "Enter", preventDefault() {} });
await tick();
assert.deepEqual(calls, [["rename", 3, "Better name"]], "Enter renames the current conversation, trimmed");
assert.ok(!heading.hidden && !bar.children.includes(titleField) && refreshed === 1, "the title comes back and is read again");
heading.listeners.keydown({ key: "F2", preventDefault() {} });
await tick();
const again = bar.children.find(node => node.tag === "input");
again.value = "Not this";
again.listeners.keydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
assert.equal(calls.length, 1, "Escape keeps the old name");
await stepConversation(fakeChat, -1);
await stepConversation(fakeChat, 1);
assert.deepEqual(calls.slice(1), [["open", 2], ["open", 1]], "up opens the one above in Recent (pinned first), down the one below; archived ones are skipped");
console.log("check-session-rename: Rename takes the keyboard, the field keeps the focus, Enter sends the name and gives the keys back; the Nest's title renames in place and Alt+Up/Down step through Recent");
