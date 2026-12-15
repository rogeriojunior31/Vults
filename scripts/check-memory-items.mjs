// The deep memory's items in the Nest's Memory (MEM-25): the production renderer with a small DOM
// stub, without a browser server. Grouped by project; edit, pin and drop on an active item, restore
// on a dropped one, none on a replaced one; the source read when opened, with an agent's words
// after outside content hidden; the user's own items; nothing at all with the deep memory off.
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
globalThis.document = { createElementNS: (_ns, tag) => new Element(tag), createElement: tag => new Element(tag), querySelector: () => null };
globalThis.CSS = { escape: s => s };
const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false,
  lib: { entry: `${root}src/surfaces/nest/memory-items.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { itemsPart } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const nodes = element => [element, ...element.children.flatMap(nodes)];
const has = (element, cls) => nodes(element).filter(node => (node.className ?? "").split(" ").includes(cls));

const { itemsState } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const set = [], edits = [], pins = [], adds = [], asked = [];
let repaints = 0;
let answer = null;
const part = {
  action: (id, text, run) => { const b = new Element("button"); b.dataset.fid = id; b.text = text; b.listeners.click = run; return b; },
  keep: (_key, details, open = false) => { details.open = open; return details; },
  set: (id, restore) => set.push([id, restore]),
  edit: (id, text) => edits.push([id, text]),
  pin: (id, pinned) => pins.push([id, pinned]),
  add: (machine, root, kind, text) => adds.push([machine, root, kind, text]),
  source: id => { asked.push(id); return Promise.resolve(answer); },
  state: itemsState(),
  repaint: () => { repaints += 1; },
};
const item = (id, over) => ({ id, machine: "local", origin: "observed", pinned: false, kind: "fact", status: "active", root: "/w/app",
  text: `Item ${id}`, agent: "claude", sources: 1, sinceMs: 0, untilMs: null, reason: "", outside: false, uses: 0, usedMs: null,
  usedBy: null, ...over });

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

const buttons = nodes(section).filter(n => n.tag === "button" && n.dataset.fid.startsWith("item"));
assert.deepEqual(buttons.map(b => [b.dataset.fid, b.text]), [
  ["item-add-save", "Add"],
  ["item-edit:1", "Edit"], ["item-pin:1", "Pin"], ["item:1", "Drop"],
  ["item:2", "Restore"],
  ["item-edit:4", "Edit"], ["item-pin:4", "Pin"], ["item:4", "Drop"],
  ["item-edit:5", "Edit"], ["item-pin:5", "Pin"], ["item:5", "Drop"],
], "active items edit, pin and drop, a dropped one restores, a replaced one has no button");
assert.ok(has(section, "memory-item-id").some(n => n.textContent === "#1"), "each item shows its number, as the sleep names it");
const button = (root, fid) => nodes(root).find(n => n.tag === "button" && n.dataset.fid === fid);
button(section, "item:1").click();
button(section, "item:2").click();
assert.deepEqual(set, [[1, false], [2, true]]);
button(section, "item-pin:1").click();
assert.deepEqual(pins, [[1, true]], "Pin pins");

// Edit: the editor holds the text across a repaint; Save sends it trimmed, Cancel nothing.
button(section, "item-edit:1").click();
assert.equal(part.state.editing.get(1), "Item 1");
assert.ok(repaints > 0, "editing repaints");
const editing = itemsPart([item(1)], part);
const box = nodes(editing).find(n => n.tag === "textarea" && n.dataset.fid === "item-text:1");
assert.equal(box.value, "Item 1", "the editor starts from the item's text");
assert.equal(button(editing, "item-edit:1"), undefined, "no Edit while editing");
box.value = "  Item one, fixed  ";
box.listeners.input();
button(itemsPart([item(1)], part), "item-save:1").click();
assert.deepEqual(edits, [[1, "Item one, fixed"]]);
assert.equal(part.state.editing.has(1), false, "saving closes the editor");
button(section, "item-edit:1").click();
button(itemsPart([item(1)], part), "item-cancel:1").click();
assert.equal(edits.length, 1, "Cancel sends nothing");

// Pinned and the user's own.
const mine = itemsPart([item(11, { pinned: true, origin: "user", sources: 0 })], part);
assert.equal(button(mine, "item-pin:11").text, "Unpin");
assert.ok(mine.textContent.includes("Pinned") && mine.textContent.includes("By you"), "badges say pinned and by you");
assert.ok(mine.textContent.includes("Written by you, "), "the user's own item says who wrote it");
assert.equal(has(mine, "memory-item-from").length, 0, "with no session there is no source to read");

// The source, read once when its disclosure opens; an agent's words after outside content hidden.
answer = { agent: "codex", root: "/w/app", machineName: null, lines: [
  { user: true, text: "Which runner?", ms: 1, outside: false },
  { user: false, text: "", ms: 2, outside: true },
] };
const from = has(itemsPart([item(12)], part), "memory-item-from")[0];
assert.ok(from.textContent.includes("Where it came from"));
from.open = true;
from.listeners.toggle();
await Promise.resolve(); await Promise.resolve();
assert.deepEqual(asked, [12]);
from.listeners.toggle();
assert.deepEqual(asked, [12], "read once");
const read = has(itemsPart([item(12)], part), "memory-item-lines")[0];
assert.ok(read.textContent.includes("YouWhich runner?"), "the user's words, labelled");
assert.ok(read.textContent.includes("Hidden: said after the session took in outside content."), "outside words never shown");
part.state.sources.set(13, null);
assert.ok(itemsPart([item(13)], part).textContent.includes("no longer kept"), "a pruned source says so");

// The user's own item: about them or a project the list shows; empty text adds nothing.
const form = itemsPart([item(1), item(14, { root: "/w/site", machine: "wsl:arch" })], part);
const where = nodes(form).find(n => n.dataset.fid === "item-add-where");
assert.deepEqual(where.children.map(o => [o.value, o.text]), [["", "About you"], ["/w/app", "app"], ["/w/site", "site"]]);
button(form, "item-add-save").click();
assert.equal(adds.length, 0, "no text, no item");
where.value = "/w/site";
where.listeners.change();
const kind = nodes(form).find(n => n.dataset.fid === "item-add-kind");
kind.value = "pitfall";
kind.listeners.change();
const text = nodes(form).find(n => n.dataset.fid === "item-add-text");
text.value = " Never run the migrations by hand. ";
text.listeners.input();
button(form, "item-add-save").click();
assert.deepEqual(adds, [["wsl:arch", "/w/site", "pitfall", "Never run the migrations by hand."]], "the place's machine and folder go with it");
assert.equal(part.state.adding.text, "", "the form empties once sent");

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
