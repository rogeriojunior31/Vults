// The chat's @ menu offers the conversation folder's files and folders, and picking one puts its path in the draft as plain text.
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
const asked = [], pastes = [], skillsAsked = [];
// A folder inside a WSL distro, as Windows names it, and why one could not be checked: the
// app's own sentence (app/src/machines/workspace.rs), which the catalogs carry.
const DISTRO = "\\\\wsl.localhost\\Ubuntu\\home\\dev\\app";
const NOT_CONNECTED = "This folder is in a WSL distro that is not connected. Turn the distro on in Settings → Machines, then try again.";
let picking = async () => "/work/picked";
const panel = new ChatPanel({
  models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {},
  paste: async (name, bytes) => { pastes.push([name, bytes.length]); return `/inbox/${name}`; },
  paths: async (folder, query) => { asked.push([folder, query]); return [{ path: "src/auth", dir: true }, { path: "src/auth token.rs", dir: false }]; },
  checkFolder: async path => {
    if (path === "/nowhere") throw "That folder doesn't exist.";
    if (path.startsWith("\\\\wsl$\\Off\\")) throw NOT_CONNECTED;
    // The app answers with the one spelling the distro gives for the folder.
    if (path.toLowerCase().startsWith("\\\\wsl$\\ubuntu\\")) return `\\\\wsl.localhost\\Ubuntu\\${path.slice(14).replace(/\\$/, "")}`;
    return path.replace(/\/$/, "");
  },
  recentFolders: async () => ["/work/site", "/work/api"],
  skills: async folder => (skillsAsked.push(folder), [{ name: "review", about: "Review the change" }, { name: "remember", about: "a skill named as a command" }]),
  pickFolder: () => picking(),
}, () => {});
await tick();
panel.toggle(true);
panel.folder = "/work/api";
const input = nodes(panel.element).find(node => node.tag === "textarea");
const menu = () => nodes(panel.element).find(node => node.className.split(" ").includes("mention-menu"));
const typeAt = async text => { input.value = text; input.selectionStart = input.selectionEnd = text.length; input.listeners.input({}); await tick(); await tick(); };

await typeAt("Look at @");
assert.deepEqual(asked.at(-1), ["/work/api", ""], "a bare @ already asks for the folder's top level");
assert.ok(nodes(menu()).filter(node => node.tag === "button")[0].className.includes("has-mark"), "a path row shows its file or folder mark");
await typeAt("Look at @aut");
assert.deepEqual(asked.at(-1), ["/work/api", "aut"], "the folder is asked for what follows @");
const rows = nodes(menu()).filter(node => node.tag === "button");
assert.ok(rows[0].textContent.includes("Folder: src/auth"), "a folder row");
assert.ok(rows[1].textContent.includes("File: src/auth token.rs"), "a file row");
rows[1].listeners.click();
assert.equal(input.value, 'Look at @"src/auth token.rs" ', "a path with a space goes in quoted, as plain text");
assert.equal(panel.mentions.length, 0, "a path is not a flock reference");

// No folder (the chat's own empty one): nothing is asked.
panel.folder = null;
const before = asked.length;
await typeAt("@src");
assert.equal(asked.length, before);
// One folder dropped on a chat that hasn't started is where it works.
panel.attach([], [], ["/work/dropped"]);
assert.equal(panel.folder, "/work/dropped", "a single folder dropped first sets the place");
assert.equal(input.value, "@src", "and goes nowhere in the draft");
// The place menu: recent folders, a typed path checked, the chooser.
const place = panel.place;
place.listeners.click({});
await tick(); await tick();
const placeMenu = () => nodes(panel.element).filter(n => n.tag === "button" && n.className.includes("menu-item"));
assert.ok(placeMenu().some(b => b.textContent.includes("site")), `a recent folder is offered (${placeMenu().map(b => b.textContent)})`);
const field = nodes(panel.element).find(n => n.className === "place-input");
field.value = "/nowhere"; field.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} });
await tick(); await tick();
assert.ok(panel.element.textContent.includes("That folder doesn't exist."), "a wrong path says so");
field.value = "/work/typed/"; field.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} });
await tick(); await tick();
assert.equal(panel.folder, "/work/typed", "a typed path, checked, is the place");
place.listeners.click({}); await tick();
placeMenu().find(b => b.textContent.includes("Choose a folder")).listeners.click({});
await tick(); await tick();
assert.equal(panel.folder, "/work/picked", "the chooser's folder is the place");
// A folder inside a WSL distro (docs/dev/wsl.md, D4 and D5): typed the old way, it becomes the
// distro's one spelling; `@` then asks for its files by that folder, and the app searches in the
// distro. A distro that is not connected says so in its sentence, typed or picked.
place.listeners.click({}); await tick();
const typed = nodes(panel.element).find(n => n.className === "place-input");
typed.value = "\\\\wsl$\\ubuntu\\home\\dev\\app\\"; typed.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} });
await tick(); await tick();
assert.equal(panel.folder, DISTRO, "a typed distro folder is the place, as the distro spells it");
await typeAt("Look at @aut");
assert.deepEqual(asked.at(-1), [DISTRO, "aut"], "@ asks for the distro folder's files");
input.value = "";
place.listeners.click({}); await tick();
const again = nodes(panel.element).find(n => n.className === "place-input");
again.value = "\\\\wsl$\\Off\\home\\dev"; again.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} });
await tick(); await tick();
assert.ok(panel.element.textContent.includes(NOT_CONNECTED), "a distro that is not connected says so");
assert.equal(panel.folder, DISTRO, "and the place stays where it was");
again.listeners.input({});
assert.ok(!panel.element.textContent.includes(NOT_CONNECTED), "typing again clears it");
picking = async () => { throw NOT_CONNECTED; };
placeMenu().find(b => b.textContent.includes("Choose a folder")).listeners.click({});
await tick(); await tick();
assert.ok(panel.element.textContent.includes(NOT_CONNECTED), "a picked folder of that distro says the same");
assert.equal(panel.folder, DISTRO);
picking = async () => "/work/picked";
// A project's Chat here: the chat that hasn't started works there.
assert.equal(panel.workIn("/work/roost"), true);
assert.equal(panel.folder, "/work/roost");
panel.folder = null;
input.value = "";
// Once a conversation has words, a folder dropped on the chat goes into the draft by its path, never copied.
panel.messages.push({ who: "you", text: "hi", files: [] });
input.value = "Review";
panel.attach([], [], ["/work/api/src", "C:\Users\me\My Repo"]);
assert.equal(input.value, 'Review @/work/api/src @"C:\Users\me\My Repo" ');
assert.equal(panel.files.length, 0, "a folder is not an attachment");
// "/" at the start lists the chat's commands; picking one puts it in the draft.
await typeAt("/re");
const commands = nodes(menu()).filter(node => node.tag === "button");
assert.deepEqual(commands.map(b => nodes(b).find(node => node.tag === "strong").textContent), ["/remember", "/review"], "the commands, then your Claude Code skills, that match");
assert.equal(skillsAsked.at(-1), panel.folder, "skills are read for the conversation's folder");
commands[0].listeners.click();
assert.equal(input.value, "/remember ", "the command waits for its words");
await typeAt("/");
assert.equal(nodes(menu()).filter(node => node.tag === "button").length, 5, "all four commands and the one skill; a skill never shadows a command");
panel.setNative(false);
await typeAt("/");
assert.equal(nodes(menu()).filter(node => node.tag === "button").length, 4, "without your setup, no skills");
panel.setNative(true);
await typeAt("Say /re");
assert.ok(!menu().className.split(" ").includes("on") || !nodes(menu()).some(n => n.tag === "button" && n.textContent.startsWith("/")), "a / mid-sentence is just text");
// A long paste becomes an attached file; a short one stays text in the draft.
let prevented = false;
input.listeners.paste({ clipboardData: { files: [], getData: () => "x".repeat(40 * 1024) }, preventDefault() { prevented = true; } });
await tick(); await tick();
assert.ok(prevented, "the long text does not land in the draft");
assert.deepEqual(pastes.at(-1), ["pasted.txt", 40 * 1024]);
assert.ok(panel.files.includes("/inbox/pasted.txt"), "it is attached");
prevented = false;
input.listeners.paste({ clipboardData: { files: [], getData: () => "short" }, preventDefault() { prevented = true; } });
assert.equal(prevented, false, "a short paste is left to the draft");
// A pasted image is attached too.
input.listeners.paste({ clipboardData: { files: [{ type: "image/png", name: "shot.png", arrayBuffer: async () => new ArrayBuffer(3) }], getData: () => "" }, preventDefault() {} });
await tick(); await tick(); await tick();
assert.deepEqual(pastes.at(-1), ["shot.png", 3]);
// A specialist's "/" offers what is its own (/new); Zeca's memory and another session's context stay his.
{
  const spec = new ChatPanel({ models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {}, paths: async () => [] },
    () => {}, { specialist: { name: "Reviewer", revision: 1, species: "gypaetus", look: "none" } });
  await tick(); spec.toggle(true);
  const specInput = nodes(spec.element).find(node => node.tag === "textarea");
  specInput.value = "/"; specInput.selectionStart = specInput.selectionEnd = 1; specInput.listeners.input({}); await tick(); await tick();
  const specMenu = nodes(spec.element).find(node => node.className.split(" ").includes("mention-menu"));
  assert.deepEqual(nodes(specMenu).filter(n => n.tag === "button").map(b => nodes(b).find(node => node.tag === "strong").textContent), ["/new"], "a specialist lists /new, never /remember, /forget or /continue");
}
console.log("check-chat-paths: a specialist's / lists only its own commands");
console.log("check-chat-paths: @ lists the conversation folder's files and folders and puts the chosen path in the draft; a folder dropped first sets the place, later it goes in by its path; the place menu offers recent folders, a checked typed path and the chooser; / lists the chat's commands and, with your setup, your Claude Code skills; long pastes and images attach; a folder inside a WSL distro is the place by its one spelling, @ asks for its files, and a distro that is not connected says so");
