// The deep memory's items in the Nest's Memory (MEM-25): the production renderer with a small DOM
// stub, without a browser server. Grouped by project, a drop or restore per item, none on a
// replaced one, the outside note, and nothing at all with the deep memory off.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = [];
  listeners = {};
  className = "";
  text = "";
  style = {};
  dataset = {};
  attributes = {};
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return this.text + this.children.map(node => node.textContent ?? "").join(""); }
  set innerHTML(html) { this.text = ""; this.html = html; }
  append(...nodes) { this.children.push(...nodes.filter(n => n != null).map(n => typeof n === "string" ? Object.assign(new Element("#text"), { text: n }) : n)); }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.text = ""; this.children = []; this.append(...nodes); }
  addEventListener(event, listener) { this.listeners[event] = listener; }
  setAttribute(name, value) { this.attributes[name] = value; }
  setAttributeNS(_ns, name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  get classList() { const el = this; return { add: (...c) => { el.className = [el.className, ...c].filter(Boolean).join(" "); }, contains: c => el.className.split(" ").includes(c) }; }
  click() { this.listeners.click?.(); this.onclick?.(); }
}
globalThis.document = { createElementNS: (_ns, tag) => new Element(tag), createElement: tag => new Element(tag) };
const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false,
  lib: { entry: `${root}src/surfaces/nest/memory-items.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { itemsPart } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const nodes = element => [element, ...element.children.flatMap(nodes)];
const has = (element, cls) => nodes(element).filter(node => (node.className ?? "").split(" ").includes(cls));

const set = [];
const part = {
  action: (id, text, run) => { const b = new Element("button"); b.dataset.fid = id; b.text = text; b.listeners.click = run; return b; },
  keep: (_key, details, open = false) => { details.open = open; return details; },
  set: (id, restore) => set.push([id, restore]),
};
const item = (id, over) => ({ id, kind: "fact", status: "active", root: "/w/app", text: `Item ${id}`, agent: "claude",
  sources: 1, sinceMs: 0, untilMs: null, reason: "", outside: false, uses: 0, usedMs: null, usedBy: null, ...over });

assert.equal(itemsPart(null, part), null, "the deep memory off shows nothing");

const empty = itemsPart([], part);
assert.ok(empty.textContent.includes("Nothing yet."), "an empty list says how items come");

const section = itemsPart([
  item(1, { kind: "decision", sources: 3, uses: 4, usedMs: 0, usedBy: "codex" }),
  item(2, { status: "dropped", reason: "dropped by you" }),
  item(3, { status: "superseded", reason: "nextest dropped" }),
  item(4, { root: null, kind: "preference", uses: 1, usedMs: 0, usedBy: "zeca" }),
  item(5, { root: "C:\\Users\\me\\site", outside: true, kind: "pitfall" }),
], part);

const groups = has(section, "memory-items-group");
assert.equal(groups.length, 3, "one group per project, the user's own apart");
const heads = groups.map(g => g.children[0].textContent);
assert.deepEqual(heads, ["app1", "About you1", "site1"], "a group reads its folder's name and its active count");
assert.equal(groups[0].children[0].title, "/w/app", "the full path is the group's title");
assert.equal(groups[0].open, false, "with several groups none opens by itself");
assert.equal(has(section, "memory-count")[0].textContent, "3", "the heading counts active items");

const buttons = nodes(section).filter(n => n.tag === "button");
assert.deepEqual(buttons.map(b => [b.dataset.fid, b.text]), [
  ["item:1", "Drop"], ["item:2", "Restore"], ["item:4", "Drop"], ["item:5", "Drop"],
], "active items drop, a dropped one restores, a replaced one has no button");
buttons[0].click();
buttons[1].click();
assert.deepEqual(set, [[1, false], [2, true]]);

assert.ok(section.textContent.includes("Claude Code, "), "the source names the agent");
assert.ok(section.textContent.includes("said 3 times"), "an item said again says how often");
assert.ok(section.textContent.includes("Dropped by you."), "the user's own drop reads as such");
assert.ok(section.textContent.includes("nextest dropped"), "a replaced item keeps its reason");
assert.equal(has(section, "memory-item-outside").length, 1, "only the outside item carries the note");
assert.equal(has(section, "closed").length, 2, "closed items are dimmed");
assert.ok(has(section, "kind-pitfall").length === 1 && section.textContent.includes("Pitfall"));

const given = has(section, "memory-item-given").map(n => n.textContent);
assert.equal(given.length, 2, "only an item given to someone says so");
assert.ok(given[0].startsWith("Given 4 times, last to Codex, "), "uses name the last agent");
assert.ok(given[1].startsWith("Given once, to Zeca's chat, "), "Zeca's chat is named as such");
assert.equal(has(section, "memory-items-unused").length, 0, "with every shareable item given, no count");
const unused = itemsPart([item(7), item(8), item(9, { outside: true }), item(10, { status: "done" })], part);
assert.ok(has(unused, "memory-items-unused")[0].textContent.startsWith("2 items were never given"),
  "the active, shareable items no one was given are counted");

console.log("check-memory-items: ok");
