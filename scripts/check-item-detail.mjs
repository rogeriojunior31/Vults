// Check the Nest's reading of a GitHub issue or pull request (C2) without a browser server: the
// board key it reads, the item's parts, untrusted text drawn as text, *Load older* and a failed read.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const nodes = node => [node, ...node.children.flatMap(nodes)];
class Element {
  children = []; listeners = {}; attributes = {}; dataset = {};
  style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
  className = ""; value = ""; disabled = false;
  constructor(tag) { this.tagName = tag.toUpperCase(); }
  classList = {
    contains: name => this.className.split(" ").includes(name),
    add: name => { if (!this.classList.contains(name)) this.className += ` ${name}`; },
    remove: name => { this.className = this.className.split(" ").filter(v => v !== name).join(" "); },
    toggle: (name, on = !this.classList.contains(name)) => this.classList[on ? "add" : "remove"](name),
  };
  set textContent(text) { this.children = []; this.text = text; }
  get textContent() { return (this.text ?? "") + this.children.map(n => n.textContent).join(""); }
  append(...children) { for (const n of children) { if (n === null || n === undefined) continue; const c = typeof n === "string" ? Object.assign(new Element("#text"), { text: n }) : n; if (c.tagName === "#FRAGMENT") { this.append(...c.children); continue; } c.parentElement = this; this.children.push(c); } }
  appendChild(n) { this.append(n); return n; }
  replaceChildren(...children) { this.text = ""; this.children = []; this.append(...children); }
  matches(selector) { return selector.split(",").some(s => { s = s.trim(); return s.startsWith(".") ? this.classList.contains(s.slice(1)) : this.tagName === s.toUpperCase(); }); }
  querySelectorAll(selector) { return nodes(this).slice(1).filter(n => n.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name]; }
  hasAttribute(name) { return name in this.attributes; }
  removeAttribute(name) { delete this.attributes[name]; }
  click() { if (!this.disabled) this.listeners.click?.({ target: this }); }
  set innerHTML(_) { throw new Error("innerHTML must never be used for an item's text"); }
}
globalThis.document = {
  createElement: tag => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: text => Object.assign(new Element("#text"), { text }),
  createDocumentFragment: () => new Element("#fragment"),
};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {} };
Object.defineProperty(globalThis, "navigator", { value: { language: "en-US", languages: ["en-US"] }, configurable: true });

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/surfaces/nest/connections-detail.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { itemRef, createItemDetail } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);

assert.deepEqual(itemRef("pr:me/app#12"), { repository: "me/app", number: 12 });
assert.deepEqual(itemRef("issue:me/app#3"), { repository: "me/app", number: 3 });
for (const bad of ["branch:me/app", "pr:me/app#0", "pr:me/app#012", "pr:-x/app#1", "pr:me#1", "run:me/app#1"])
  assert.equal(itemRef(bad), null, `${bad} is not an item to read`);

const tick = () => new Promise(r => setImmediate(r));
const item = (over = {}) => ({
  kind: "issue", repository: "me/app", number: 7, title: "Crash", url: "u", state: "open", draft: false,
  author: "ana", createdAt: "2026-11-01T00:00:00Z", updatedAt: null,
  body: { text: "<script>alert(1)</script> **bold**", cut: true },
  labels: [{ name: "bug", color: "d73a4a" }, { name: "odd", color: null }], assignees: ["bia"],
  reactions: [{ content: "THUMBS_UP", count: 3 }],
  linked: [{ number: 9, title: "Fix it", url: "u9", state: "open", repository: "me/app" }],
  timeline: { total: 3, older: "c1", events: [{ kind: "comment", at: "2026-11-02T00:00:00Z", actor: "caio", body: { text: "same here", cut: false } }] },
  ...over,
});
const reads = [];
let fail = false;
const read = (repository, number, before) => {
  reads.push([repository, number, before]);
  if (fail) return Promise.reject("no access");
  return Promise.resolve(before
    ? item({ timeline: { total: 3, older: null, events: [{ kind: "closed", at: "2026-10-30T00:00:00Z", actor: "ana" }] } })
    : item());
};
let draws = 0;
const pane = createItemDetail(read, () => { draws++; }, e => e);

assert.equal(pane.view("branch:me/app"), null, "a branch row has no item to read");
let view = pane.view("pr:me/app#7");
assert.match(view.textContent, /Reading it on GitHub/);
await tick();
view = pane.view("pr:me/app#7");
assert.equal(reads.length, 1, "the item is read once, then kept");
const text = view.textContent;
assert.match(text, /Open/); assert.match(text, /ana opened it/);
assert.deepEqual(view.querySelectorAll(".item-label").map(n => n.textContent), ["bug", "odd"]);
assert.equal(view.querySelectorAll(".item-label")[0].style.props["--label"], "#d73a4a");
assert.equal(view.querySelectorAll(".item-label")[1].style.props["--label"], undefined, "no color, the neutral chip");
assert.match(text, /Assigned to bia/);
assert.ok(!nodes(view).some(n => n.tagName === "SCRIPT"), "an item's HTML is text, never markup");
assert.match(text, /<script>alert\(1\)<\/script>/, "the tag reads as the author wrote it");
assert.match(text, /Cut here/);
assert.match(text, /👍 3/);
assert.match(text, /Fix it/);
assert.match(text, /caio commented/);

const older = view.querySelectorAll("button").find(b => b.textContent === "Load older activity");
older.click(); await tick();
assert.deepEqual(reads.at(-1), ["me/app", 7, "c1"], "Load older asks for the page before");
view = pane.view("pr:me/app#7");
const kinds = view.querySelectorAll(".item-event").map(n => n.className.split(" ")[1]);
assert.deepEqual(kinds, ["closed", "comment"], "older activity goes above, newest stays last");
assert.ok(!view.querySelectorAll("button").some(b => b.textContent === "Load older activity"), "no older page, no button");

fail = true;
pane.forget();
pane.view("pr:me/app#8"); await tick();
view = pane.view("pr:me/app#8");
assert.match(view.textContent, /Could not read it: no access/);
fail = false;
view.querySelectorAll("button").find(b => b.textContent === "Try again").click(); await tick();
assert.match(pane.view("pr:me/app#8").textContent, /ana opened it/, "Try again reads it anew");
console.log("check-item-detail: board keys, item parts, untrusted text as text, Load older, failure and retry");
