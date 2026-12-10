// A session is its agent, its id and its machine: a WSL distro's session never meets a local one
// with the same id, its commands name its machine, and its rows and cards say where it runs.
// Production renderers and the real bridge wrappers, with no browser server.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  value = ""; className = ""; title = ""; isConnected = true; offsetParent = {};
  classes = new Set();
  classList = { add: cls => this.classes.add(cls), remove: cls => this.classes.delete(cls),
    toggle: (cls, on) => on ? this.classes.add(cls) : this.classes.delete(cls), contains: cls => this.classes.has(cls) };
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  append(...nodes) { this.children.push(...nodes); }
  prepend(...nodes) { this.children.unshift(...nodes); }
  replaceChildren(...nodes) { this.text = ""; this.children = nodes; }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = value; }
  contains(node) { return nodes(this).includes(node); }
  querySelectorAll(selector) { return nodes(this).filter(node => selector.startsWith(".") ? node.className.split(" ").includes(selector.slice(1)) : node.id === selector.slice(1)); }
  querySelector(selector) { const fid = selector.match(/^\[data-fid="([^"]+)"\]/)?.[1]; return fid ? nodes(this).find(node => node.dataset.fid === fid) : this.querySelectorAll(selector)[0]; }
  focus() { document.activeElement = this; }
  select() {}
  getContext() { return {}; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 600, bottom: 400, width: 600, height: 400 }; }
  offsetWidth = 200; offsetHeight = 200;
}
const nodes = element => [element, ...element.children.flatMap(nodes)];
globalThis.document = { createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag), createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; }, body: new Element("body"), addEventListener() {}, hidden: false };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }), setTimeout: () => 0, clearTimeout() {} };
globalThis.matchMedia = window.matchMedia;
globalThis.ResizeObserver = class { observe() {} };
globalThis.CSS = { escape: value => value };
// Every command the bridge sends, as Tauri would get it.
const invoked = [];
globalThis.machineTestInvoke = (command, args) => { invoked.push([command, args]); return Promise.resolve(null); };

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const source = path => JSON.stringify(`${root}src/${path}`.replaceAll("\\", "/"));
const bundles = await build({ configFile: false, root, logLevel: "silent",
  plugins: [{ name: "machine-entry", enforce: "pre",
    resolveId: id => id.endsWith("machine-entry") ? "\0machine-entry" : id.startsWith("@tauri-apps/") ? "\0machine-tauri" : null,
    load: id => id === "\0machine-entry" ? `
      export { Bridge } from ${source("bridge.ts")};
      export { sessionKey, askKey, sameSession, askedBy } from ${source("session-key.ts")};
      export { createFlock } from ${source("surfaces/nest/flock.ts")};
      export { focusCard, menuCard } from ${source("island/views.ts")};
      export { pick } from ${source("surfaces/widget/render.ts")};
      export { serverFailure } from ${source("machine-errors.ts")};
      export { machineLabel, isLocal } from ${source("session-key.ts")};`
      : id === "\0machine-tauri" ? `
      export const invoke = (...args) => globalThis.machineTestInvoke(...args);
      export const listen = async () => () => {};
      export const emitTo = async () => {};
      export const getCurrentWindow = () => ({ label: "test", listen: async () => () => {}, onCloseRequested: async () => () => {} });` : null }],
  build: { write: false, minify: false, lib: { entry: "machine-entry", formats: ["es"] } },
});
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { Bridge, sessionKey, askKey, sameSession, askedBy, createFlock, focusCard, menuCard, pick, serverFailure, machineLabel, isLocal } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const tick = () => new Promise(resolve => setImmediate(resolve));

// The same agent and the same id, on this computer and in a distro.
const base = { id: "one", agent: "claude", project: "Alpha", cwd: "/work/alpha", status: "working", attention: "info", card: false, raise: true,
  activity: null, step: "Editing", steps: [], step_count: 1, subagents: 0, note: null, editor: null, species: "black", bird_chosen: false };
const local = { ...base, machine: "local" };
const distro = { ...base, machine: "wsl:Ubuntu", machine_name: "Ubuntu", cwd: "/home/dev/alpha", raise: false };
// A fixture written before machines existed is this computer's.
const older = { ...base };

// The key: unchanged on this computer, its own in a distro.
assert.equal(sessionKey(local), "claude:one", "A local session keeps the key it always had");
assert.equal(sessionKey(older), "claude:one", "A session with no machine is this computer's");
assert.notEqual(sessionKey(distro), sessionKey(local), "The distro's session has its own key");
assert.ok(sessionKey(distro).includes("wsl:Ubuntu"));
assert.equal(sameSession(local, { agent: "claude", id: "one", machine: "local" }), true);
assert.equal(sameSession(distro, { agent: "claude", id: "one", machine: "local" }), false, "A reference to the local session is not the distro's");
assert.equal(sameSession(distro, { agent: "claude", id: "one", machine: "wsl:Ubuntu" }), true);
const localAsk = { request: "r-local", agent: "claude", session: "one", machine: "local", tool: "Bash", target: "git status", queue: 1, questions: [], cwd: "/work/alpha" };
const distroAsk = { ...localAsk, request: "r-distro", machine: "wsl:Ubuntu", machine_name: "Ubuntu", cwd: "/home/dev/alpha" };
assert.equal(askKey(localAsk), "claude:one");
assert.equal(askedBy(distroAsk, distro), true);
assert.equal(askedBy(distroAsk, local), false, "A distro's card is not the local session's");
assert.equal(askedBy(localAsk, distro), false);
// The widget picks the session in front by the same key.
assert.equal(pick({ sessions: [local, distro], front: { agent: "claude", id: "one", machine: "wsl:Ubuntu" }, approval: null, alerts: [] }).front, distro);
assert.equal(pick({ sessions: [local, distro], front: { agent: "claude", id: "one", machine: "local" }, approval: null, alerts: [] }).front, local);

// The Nest's Flock: two rows, two keys, and the distro's row says where it runs.
const asked = [];
const backend = {
  ...Object.fromEntries(["review", "decide", "decideAlways", "answer", "release", "ask"].map(name => [name, () => {}])),
  // As the Nest wires them: the session in hand goes to the bridge whole.
  focus: s => void Bridge.sessionFocus(s), jump: s => void Bridge.sessionJump(s), hush: (s, hush) => void Bridge.sessionHush(s, hush),
  openFolder: s => void Bridge.sessionOpenFolder(s), projectPref: (s, pref, on) => void Bridge.sessionProjectPref(s, pref, on),
  diff: (s, step) => Bridge.stepDiff(s, step), workspaceDiff: s => { asked.push(sessionKey(s)); return Bridge.workspaceDiff(s).then(() => ({ files: [] })); },
  usage: async () => [], loadPlace: async () => ({ query: "", onlyNeeds: false, detail: "session" }), savePlace: async () => {},
};
const flock = createFlock(backend);
flock.update({ sessions: [local, distro], alerts: [], approval: null, front: { agent: "claude", id: "one", machine: "local" } });
await tick();
const rows = nodes(flock.element).filter(node => node.dataset.fid?.startsWith("roost:"));
assert.deepEqual(rows.map(row => row.dataset.fid).sort(), ["roost:claude:one", `roost:${sessionKey(distro)}`].sort(), "Two sessions with one agent and one id are two rows with two keys");
const rowOf = s => rows.find(row => row.dataset.fid === `roost:${sessionKey(s)}`);
assert.ok(rowOf(distro).textContent.includes("Ubuntu"), "The distro's row names its distro");
assert.ok(rowOf(distro).title.includes("Runs in the WSL distro Ubuntu."), "and says so in a sentence");
assert.ok(!rowOf(local).textContent.includes("Ubuntu") && !rowOf(local).title.includes("WSL"), "A local row says nothing new");
assert.equal(nodes(rowOf(local)).filter(node => node.className.split(" ").includes("machine")).length, 0);

// A command fired from the distro's row carries its machine; the local row's names this computer.
invoked.length = 0;
rowOf(distro).listeners.click();
assert.deepEqual(invoked.at(-1), ["session_focus", { agent: "claude", id: "one", machine: "wsl:Ubuntu" }], "Focus from the distro's row names the distro");
rowOf(local).listeners.click();
assert.deepEqual(invoked.at(-1), ["session_focus", { agent: "claude", id: "one", machine: "local" }]);
// Every wrapper that names a session sends the machine with it.
invoked.length = 0;
Bridge.sessionJump(distro); Bridge.sessionOpenFolder(distro); Bridge.sessionOpenFile(distro, 4, 0);
Bridge.sessionProjectPref(distro, "mute", true); Bridge.sessionProjectBird(distro, null); Bridge.sessionHush(distro, "keep");
Bridge.stepDiff(distro, 4); Bridge.workspaceDiff(distro); Bridge.sessionFocus(distro); Bridge.sessionRename(distro, "Mine");
assert.deepEqual(invoked.map(([command]) => command), ["session_jump", "session_open_folder", "session_open_file", "session_project_pref",
  "session_project_bird", "session_hush", "step_diff", "workspace_diff", "session_focus", "session_rename"]);
for (const [command, args] of invoked) {
  assert.equal(args.machine, "wsl:Ubuntu", `${command} carries the machine`);
  assert.equal(args.agent, "claude"); assert.equal(args.id, "one");
}
assert.deepEqual(invoked[2][1], { agent: "claude", id: "one", machine: "wsl:Ubuntu", step: 4, file: 0 });
invoked.length = 0;
Bridge.sessionJump(older); Bridge.sessionFocus(null);
assert.deepEqual(invoked, [["session_jump", { agent: "claude", id: "one", machine: "local" }], ["session_focus", { agent: null, id: null, machine: null }]],
  "No machine means this computer; no session gives the choice back");

// The island's cards: the distro's name on the card, where a command will run on the permission card.
const jumped = [];
const actions = { keys: {}, decide() {}, decideAlways() {}, answer() {}, release() {}, skip() {}, review() {}, keyboard() {}, relayout() {},
  jump: (...args) => jumped.push(args), dismiss() {}, hush() {}, openChat() {} };
const ticker = { steps: [], sync() {} };
const words = card => nodes(card).map(node => node.text ?? "").join("\n");
const chip = card => nodes(card).find(node => node.className.split(" ").includes("machine"));
const finished = s => focusCard({ ...s, status: "finished", attention: "done" }, null, ticker, new Element("div"), actions, false);
assert.equal(chip(finished(distro))?.textContent, "Ubuntu", "The distro's card shows its distro's name");
assert.equal(chip(finished(distro)).title, "Runs in the WSL distro Ubuntu.");
assert.equal(chip(finished(local)), undefined, "A local card shows none");
assert.equal(chip(finished(older)), undefined);
const open = card => nodes(card).find(node => node.tag === "button" && node.textContent.includes("Open terminal"));
assert.equal(open(finished(distro)), undefined, "A distro's terminal cannot be opened from here: no button pretends to");
assert.ok(words(finished(distro)).includes("Vults cannot bring the terminal of a session in a WSL distro forward"), "and a sentence says so");
assert.notEqual(open(finished(local)).disabled, true);
open(finished(local)).listeners.click();
assert.deepEqual(jumped, [["claude", "one", "local"]], "The island's jump passes the machine last");
const permission = (s, ask) => focusCard({ ...s, status: "approval", attention: "needs-you", card: true }, ask, ticker, new Element("div"), actions, false);
assert.ok(words(permission(distro, distroAsk)).includes("Runs in the WSL distro Ubuntu."), "The permission card says where the command will run");
assert.ok(!words(permission(local, localAsk)).includes("WSL"), "A local permission card says nothing new");

// Its terminal cannot be brought forward: the menu has no such item and says so. Its folder and its
// changed file open, through the distro's bridge, and the action names the distro's session.
const opened = [];
const menu = (s, changes = []) => menuCard({ ...s, diffs: [], changes }, new Element("div"), { editor: false, focused: false },
  { jump() {}, openFolder(of) { opened.push(["folder", of.machine]); }, openFile(of, step) { opened.push(["file", of.machine, step]); },
    activity() {}, bird() {}, diff() {}, focus() {}, projectPref() {}, close() {} });
const item = (card, text) => nodes(card).find(node => node.tag === "button" && node.textContent === text);
assert.equal(item(menu(distro), "Open terminal"), undefined, "No dead Open terminal for a distro's session");
assert.ok(nodes(menu(distro)).some(node => (node.text ?? node.textContent ?? "").includes("Vults cannot bring the terminal of a session in a WSL distro forward")), "A sentence says why");
assert.ok(!("disabled" in item(menu(distro), "Open folder").attributes), "Open folder is on for a distro's session");
item(menu(distro), "Open folder").listeners.click();
const edited = [{ step: 4, text: "Edit main.rs", files: 1 }];
const file = item(menu(distro, edited), "Show its file in the folder");
assert.ok(file && !("disabled" in file.attributes), "and so is its changed file");
file.listeners.click();
assert.deepEqual(opened, [["folder", "wsl:Ubuntu"], ["file", "wsl:Ubuntu", 4]], "Both name the distro's session");
assert.ok(!("disabled" in item(menu(local), "Open terminal").attributes));
assert.ok(!("disabled" in item(menu(local), "Open folder").attributes));
assert.ok(!("disabled" in item(menu(distro), "Mute this project").attributes), "What the core can do for it stays on");
// The Nest's row menu offers the folder of a distro's session too.
invoked.length = 0;
Bridge.sessionOpenFolder(distro);
assert.deepEqual(invoked.at(-1), ["session_open_folder", { agent: "claude", id: "one", machine: "wsl:Ubuntu" }]);

// The repository's changes are read where the folder is: asked for the distro's session with its
// machine, as for the local one; a distro that cannot be asked says so in its own sentence.
const changes = createFlock({ ...backend, loadPlace: async () => ({ query: "", onlyNeeds: false, detail: "diff" }) });
const showing = s => ({ sessions: [local, distro], alerts: [], approval: null, front: { agent: s.agent, id: s.id, machine: s.machine }, focus: { agent: s.agent, id: s.id, machine: s.machine } });
asked.length = 0; invoked.length = 0;
changes.update(showing(distro)); await tick(); changes.update(showing(distro)); await tick();
assert.deepEqual(asked, [sessionKey(distro)], "The workspace diff is asked for a distro's session");
assert.deepEqual(invoked.find(([command]) => command === "workspace_diff"), ["workspace_diff", { agent: "claude", id: "one", machine: "wsl:Ubuntu" }], "naming its machine");
changes.update(showing(local)); await tick(); changes.update(showing(local)); await tick();
assert.deepEqual(asked, [sessionKey(distro), "claude:one"], "and still is for the local one");
const NOT_CONNECTED = "This folder is in a WSL distro that is not connected. Turn the distro on in Settings → Machines, then try again.";
const off = createFlock({ ...backend, workspaceDiff: () => Promise.reject(NOT_CONNECTED), loadPlace: async () => ({ query: "", onlyNeeds: false, detail: "diff" }) });
off.update(showing(distro)); await tick(); off.update(showing(distro)); await tick();
assert.ok(words(off.element).includes(NOT_CONNECTED), "A distro that is not connected says so, whole");
assert.ok(!words(off.element).includes("Check the session folder"), "instead of the folder's generic line");
// Rename from the Nest's menu: the field stays through the focus leaving the removed button and
// through a new view, and Enter sends the name with the session's machine.
{
  // As the Nest wires it (ui/src/surfaces/nest/main.ts).
  const named = createFlock({ ...backend, rename: (s, name) => void Bridge.sessionRename(s, name) });
  named.update({ sessions: [local, distro], alerts: [], approval: null, front: null });
  await tick();
  const row = nodes(named.element).find(node => node.dataset.fid === `roost:${sessionKey(distro)}`);
  row.listeners.contextmenu({ preventDefault() {}, clientX: 10, clientY: 10 });
  const menuOf = () => nodes(named.element).find(node => node.className.split(" ").includes("nest-menu"));
  const rename = nodes(menuOf()).find(node => node.tag === "button" && node.textContent === "Rename");
  assert.ok(rename, "The Nest's menu offers Rename");
  rename.listeners.click();
  const field = nodes(menuOf()).find(node => node.tag === "input");
  assert.ok(field && document.activeElement === field, "Rename turns the menu into a focused field");
  menuOf().listeners.focusout({ relatedTarget: null });
  named.update({ sessions: [local, distro], alerts: [], approval: null, front: null });
  assert.ok(!menuOf().hidden && nodes(menuOf()).includes(field), "The field stays through the button's focus loss and a new view");
  field.value = "Login fix";
  invoked.length = 0;
  field.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(invoked, [["session_rename", { agent: "claude", id: "one", machine: "wsl:Ubuntu", name: "Login fix" }]], "Enter sends the name with the machine");
  assert.ok(menuOf().hidden, "and closes the menu");
}

// A distro session's local server: the click names the session's machine, and when Windows
// cannot reach the server the card says which of the two it is, in a sentence.
const serverOpens = [];
let serverAnswer = null;
const openServer = (url, s) => {
  serverOpens.push([url, isLocal(s.machine) ? null : s.machine]);
  return (serverAnswer ? Promise.reject(new Error(serverAnswer)) : Promise.resolve()).then(() => null, e => serverFailure(e, machineLabel(s)));
};
const serving = createFlock({ ...backend, openServer, loadPlace: async () => ({ query: "", onlyNeeds: false, detail: "session" }) });
const withServer = s => ({ sessions: [{ ...local, servers: ["http://localhost:3000"] }, { ...distro, servers: ["http://localhost:5173"] }], alerts: [], approval: null,
  front: { agent: s.agent, id: s.id, machine: s.machine }, focus: { agent: s.agent, id: s.id, machine: s.machine } });
const serverButton = () => nodes(serving.element).find(node => node.tag === "button" && node.className.split(" ").includes("card-server"));
const serverNote = () => nodes(serving.element).find(node => node.className.split(" ").includes("card-servers-note"));
serving.update(withServer(distro)); await tick(); serving.update(withServer(distro)); await tick();
assert.ok(serverButton().title.includes("It runs in the WSL distro Ubuntu: it opens when Windows can reach it at localhost."), "The distro's server says where it runs before the click");
assert.equal(serverNote().hidden, true);
serverButton().listeners.click(); await tick(); await tick();
assert.deepEqual(serverOpens, [["http://localhost:5173", "wsl:Ubuntu"]], "The click names the distro");
assert.equal(serverNote().hidden, true, "A server that opened says nothing");
for (const [code, said] of [
  ["server:not_forwarded", "This server runs inside the WSL distro Ubuntu, and Windows cannot reach it at localhost."],
  ["server:stopped", "Nothing answers at that address in the WSL distro Ubuntu any more: the server has stopped."],
  ["server:unknown", "the WSL distro Ubuntu could not be asked whether the server still runs."],
]) {
  serverAnswer = code;
  serverButton().listeners.click(); await tick(); await tick();
  assert.equal(serverNote().hidden, false, code);
  assert.ok(serverNote().textContent.includes(said), `${code} is said in a sentence`);
  assert.equal(serverNote().attributes.role, "status");
}
serverAnswer = null;
serverButton().listeners.click(); await tick(); await tick();
assert.equal(serverNote().hidden, true, "The next click that opens clears the sentence");
serving.update(withServer(local)); await tick(); serving.update(withServer(local)); await tick();
assert.equal(serverButton().title, "Open http://localhost:3000 in the browser", "A local server's button says nothing new");
serverOpens.length = 0;
serverButton().listeners.click(); await tick();
assert.deepEqual(serverOpens, [["http://localhost:3000", null]], "and its click names no machine");
invoked.length = 0;
Bridge.openLocalServer("http://localhost:5173", "wsl:Ubuntu"); Bridge.openLocalServer("http://localhost:3000");
assert.deepEqual(invoked, [["open_local_server", { url: "http://localhost:5173", machine: "wsl:Ubuntu", system: false }], ["open_local_server", { url: "http://localhost:3000", machine: null, system: false }]]);

console.log("check-session-machine: local keys unchanged, a distro's session has its own row, key, name and machine in every command; its folder, its file and its repository's changes are reached through its machine");
