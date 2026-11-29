// Check the Nest Chat's workspace bar (W1-W3) without a browser server: hidden outside a repository,
// the repository and branch, the worktree list with its counts and *Chat here*, Escape, *Open in*
// with the last editor used, and a changed file opened at the first line its diff touches.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const nodes = node => [node, ...node.children.flatMap(nodes)];
class Element {
  children = []; listeners = {}; attributes = {}; dataset = {};
  style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
  className = ""; value = ""; disabled = false; hidden = false;
  constructor(tag) { this.tagName = tag.toUpperCase(); }
  classList = {
    contains: name => this.className.split(" ").includes(name),
    add: name => { if (!this.classList.contains(name)) this.className += ` ${name}`; },
    remove: name => { this.className = this.className.split(" ").filter(v => v !== name).join(" "); },
    toggle: (name, on = !this.classList.contains(name)) => this.classList[on ? "add" : "remove"](name),
  };
  set textContent(text) { this.children = []; this.text = text; }
  get textContent() { return (this.text ?? "") + this.children.map(n => n.textContent).join(""); }
  append(...children) { for (const n of children) { if (n === null || n === undefined) continue; const c = typeof n === "string" ? Object.assign(new Element("#text"), { text: n }) : n; c.parentElement = this; this.children.push(c); } }
  appendChild(n) { this.append(n); return n; }
  replaceChildren(...children) { this.text = ""; this.children = []; this.append(...children); }
  matches(selector) { return selector.split(",").some(s => { s = s.trim(); return s.startsWith(".") ? this.classList.contains(s.slice(1)) : this.tagName === s.toUpperCase(); }); }
  querySelectorAll(selector) { return nodes(this).slice(1).filter(n => n.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  contains(n) { return nodes(this).includes(n); }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name]; }
  focus() { globalThis.document.activeElement = this; }
  click() { if (!this.disabled) this.listeners.click?.({ target: this }); }
  key(key) { let stopped = false; for (let n = this; n && !stopped; n = n.parentElement) n.listeners.keydown?.({ key, stopPropagation: () => { stopped = true; } }); }
  set innerHTML(_) { throw new Error("innerHTML must never be used here"); }
}
globalThis.document = {
  createElement: tag => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  addEventListener() {},
  activeElement: null,
};
globalThis.window = globalThis;
const stored = new Map();
globalThis.localStorage = { getItem: k => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) };
Object.defineProperty(globalThis, "navigator", { value: { language: "en-US", languages: ["en-US"], platform: "Win32" }, configurable: true });
// The app's reason for a failed open goes to the console for the logs; keep the check's output clean.
console.warn = () => {};

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const load = async entry => {
  const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
    write: false, minify: false, lib: { entry: `${root}src/surfaces/nest/${entry}`, formats: ["es"] },
  } });
  const chunk = bundles[0].output.find(part => part.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
};
const { createWorkspaceBar } = await load("workspace-bar.ts");
const { createOpenIn } = await load("open-in.ts");
const { firstLine } = await load("workspace.ts");
const tick = () => new Promise(r => setImmediate(r));

// W1: nothing outside a repository; the repository and branch inside one, the worktree marked.
let folder = null;
let repo = null;
const asked = [];
const here = [];
const bar = createWorkspaceBar({
  read: f => { asked.push(f); return Promise.resolve(repo); },
  worktrees: () => Promise.resolve([
    { path: "C:\\src\\app", branch: "main", current: false, changes: 0 },
    { path: "C:\\src\\app-fix", branch: "fix/a", current: true, changes: 3 },
    { path: "C:\\src\\app-old", branch: null, current: false, changes: null },
  ]),
}, { folder: () => folder, chatHere: p => here.push(p) });
bar.refresh();
await tick();
assert.equal(bar.element.hidden, true, "no folder, no bar");
assert.deepEqual(asked, [], "no folder is not read");
folder = "C:\\src\\app-fix";
repo = { name: "me/app", github: "me/app", branch: "fix/a", worktree: true, root: folder };
bar.refresh();
await tick();
assert.equal(bar.element.hidden, false);
assert.match(bar.element.textContent, /me\/app.*fix\/a.*worktree/);
bar.refresh();
assert.equal(asked.length, 1, "a fresh read is not asked again");

// W2: the list, its counts and *Chat here*; the current one is not offered.
let chip = bar.element.querySelector(".workspace-branch");
chip.click();
await tick();
const rows = bar.element.querySelectorAll(".workspace-tree");
assert.equal(rows.length, 3);
assert.match(rows[0].textContent, /main.*app · No changes.*Chat here/);
assert.match(rows[1].textContent, /fix\/a.*app-fix · 3 changes.*This conversation/);
assert.equal(rows[1].querySelector("button"), null, "the conversation's own worktree has no Chat here");
assert.match(rows[2].textContent, /Detached HEAD.*app-old/);
assert.doesNotMatch(rows[2].textContent, /changes/, "an uncounted tree says no count");
rows[0].querySelector("button").click();
assert.deepEqual(here, ["C:\\src\\app"]);
assert.equal(bar.element.querySelector(".workspace-pop"), null, "Chat here closes the list");
bar.element.querySelector(".workspace-branch").click();
await tick();
bar.element.querySelector(".workspace-tree").key("Escape");
assert.equal(bar.element.querySelector(".workspace-pop"), null, "Escape closes the list");
assert.ok(document.activeElement?.classList.contains("workspace-branch"), "and returns to the chip");

// W1: another folder outside a repository hides the bar again.
folder = "C:\\notes"; repo = null;
bar.refresh();
await tick();
assert.equal(bar.element.hidden, true);

// W3: Open in, the first editor found by default, then the last one used.
const opened = [];
let refuse = false;
const openIn = createOpenIn({
  found: () => Promise.resolve([{ id: "zed", name: "Zed" }, { id: "cursor", name: "Cursor" }]),
  open: (id, path, line) => { opened.push([id, path, line]); return refuse ? Promise.reject("gone") : Promise.resolve(); },
});
const button = openIn.button(() => "C:\\src\\app");
await tick();
assert.match(button.querySelector(".open-in-main").textContent, /Open in Zed/);
button.querySelector(".open-in-caret").click();
await tick();
assert.deepEqual(button.querySelectorAll(".open-in-item").map(b => b.textContent), ["Zed", "Cursor", "File Explorer"]);
button.querySelectorAll(".open-in-item")[1].click();
await tick();
assert.deepEqual(opened.at(-1), ["cursor", "C:\\src\\app", null]);
assert.match(button.querySelector(".open-in-main").textContent, /Open in Cursor/, "the last one used is the default");
refuse = true;
button.querySelector(".open-in-main").click();
await tick(); await tick();
assert.match(button.textContent, /Could not open it in Cursor\./, "a failure is said in the app's words");
refuse = false;
await openIn.openFile("C:\\src\\app\\a.rs", 12);
assert.deepEqual(opened.at(-1), ["cursor", "C:\\src\\app\\a.rs", 12]);

// Changes: a file opens at the first new-side line its diff touches.
assert.equal(firstLine(["@@ -10,3 +12,4 @@\n a\n+b"]), 12);
assert.equal(firstLine(["no hunk", "@@ -0,0 +1 @@\n+x"]), 1);
assert.equal(firstLine(["+x"]), null);

console.log("check-workspace-bar: hidden outside a repository, branch and worktree, worktrees with counts and Chat here, Escape, Open in remembers the editor, a file at its first changed line");
