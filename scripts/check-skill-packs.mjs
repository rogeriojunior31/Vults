// Skill packs (SPEC-7c): the dialog offers Install, Update or Remove by what the library has, one
// action at a time, Remove on a second click, an update's diff before Apply update, and a failure
// in words. No desktop, no server.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; value = ""; hidden = false; parentElement = null;
  classList = {
    add: cls => { if (!this.classList.contains(cls)) this.className = `${this.className} ${cls}`.trim(); },
    remove: cls => { this.className = this.className.split(" ").filter(c => c && c !== cls).join(" "); },
    toggle() {}, contains: cls => this.className.split(" ").includes(cls),
  };
  constructor(tag) { this.tag = tag; this.tagName = tag.toUpperCase(); }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  append(...nodes) { for (const node of nodes) if (node) { node.parentElement = this; this.children.push(node); } }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.text = ""; this.children = []; this.append(...nodes); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(n => n !== this); }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  click() { if (!("disabled" in this.attributes)) this.listeners.click?.({ target: this, stopPropagation() {} }); }
  focus() { document.activeElement = this; }
  querySelectorAll(selector) { return nodes(this).slice(1).filter(node => node.tag === selector); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
const nodes = element => [element, ...element.children.flatMap(nodes)];
globalThis.document = { createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; },
  body: new Element("body"), addEventListener() {}, removeEventListener() {}, activeElement: null };
globalThis.window = globalThis;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const out = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/surfaces/nest/skill-packs.ts`, formats: ["es"] } } });
const { openSkillPacks } = await import(`data:text/javascript;base64,${Buffer.from(out[0].output.find(p => p.type === "chunk").code).toString("base64")}`);

const pack = (id, installed) => ({ id, title: id, author: "Someone", home: `https://github.com/o/${id}/tree/${"a".repeat(40)}`, license: "MIT",
  commit: "a".repeat(40), skills: ["one", "two"], installed: installed && { id, commit: installed, license: "MIT License text", notice: "", installed_at: 1 } });
const packs = [pack("fresh", null), pack("current", "a".repeat(40)), pack("old", "b".repeat(40))];
const calls = []; let settle;
const backend = {
  installPack: id => { calls.push(["install", id]); return new Promise((ok, no) => { settle = { ok, no }; }); },
  removePack: id => { calls.push(["remove", id]); return new Promise((ok, no) => { settle = { ok, no }; }); },
  previewPack: id => { calls.push(["preview", id]); return new Promise((ok, no) => { settle = { ok, no }; }); },
};
const changed = [];
openSkillPacks({ backend, packs, onChanged: lib => changed.push(lib) });
const dialog = () => document.body;
const rows = () => nodes(dialog()).filter(n => n.tag === "li");
const buttons = row => nodes(row).filter(n => n.tag === "button").map(b => b.textContent);
const press = (row, label) => nodes(row).find(n => n.tag === "button" && n.textContent === label).click();
const tick = () => new Promise(r => setTimeout(r, 0));

assert.deepEqual(rows().map(buttons), [["Install"], ["Remove"], ["Update", "Remove"]], "each pack offers what fits what the library has");
assert.match(rows()[2].textContent, /Update available/);
assert.match(rows()[1].textContent, /Installed/);
assert.match(rows()[0].textContent, /By Someone · MIT · version aaaaaaa/);
assert.match(rows()[0].textContent, /2 skills: one, two/);
assert.match(rows()[1].textContent, /Read its license/, "an installed pack shows the license kept with it");
assert.doesNotMatch(rows()[0].textContent, /Read its license/);

// One action at a time: while a pack installs, every other button waits.
press(rows()[0], "Install");
assert.deepEqual(calls, [["install", "fresh"]]);
assert.ok(nodes(dialog()).filter(n => n.tag === "li").flatMap(r => nodes(r).filter(n => n.tag === "button")).every(b => "disabled" in b.attributes));
assert.match(rows()[0].textContent, /Installing\.\.\./);
settle.ok({ skills: [], packs: [pack("fresh", "a".repeat(40)), packs[1], packs[2]] });
await tick();
assert.equal(changed.length, 1, "the editor hears of the new library");
assert.deepEqual(rows().map(buttons)[0], ["Remove"]);

// Remove asks for a second click.
press(rows()[1], "Remove");
assert.equal(calls.length, 1, "one click only arms it");
press(rows()[1], "Click again to remove");
assert.deepEqual(calls.at(-1), ["remove", "current"]);
settle.no("mismatch");
await tick();
assert.match(dialog().textContent, /did not match the pinned version, so nothing was installed/);
assert.equal(changed.length, 1, "a failure changes nothing");
press(rows()[2], "Update");
assert.deepEqual(calls.at(-1), ["preview", "old"], "Update first shows what changes");
settle.no("budget");
await tick();
assert.match(dialog().textContent, /download limit for skill packs is reached/);

// The update's diff, then Apply update or Cancel; nothing is applied before the click.
const now = [pack("fresh", "a".repeat(40)), packs[1], packs[2]];
const preview = { id: "old", commit: "a".repeat(40), files: [
  { path: "old-one/SKILL.md", status: "changed", diff: "--- old-one/SKILL.md\n+++ old-one/SKILL.md\n@@ -1 +1 @@\n-Red.\n+Red, then green.\n" },
  { path: "old-two/SKILL.md", status: "added", diff: "--- old-two/SKILL.md\n+++ old-two/SKILL.md\n@@ -0,0 +1 @@\n+New.\n" }] };
press(rows()[2], "Update");
settle.ok({ skills: [], packs: now, preview });
await tick();
assert.match(rows()[2].textContent, /What changes in version aaaaaaa/);
assert.match(rows()[2].textContent, /old-one\/SKILL\.md/);
assert.match(rows()[2].textContent, /Red, then green\./, "the diff itself is shown");
assert.deepEqual(buttons(rows()[2]).filter(b => b !== "Remove"), ["Apply update", "Cancel"], "Update waits for the click that applies it");
press(rows()[2], "Cancel");
assert.deepEqual(buttons(rows()[2]), ["Update", "Remove"], "Cancel applies nothing");
assert.equal(calls.filter(c => c[0] === "install").length, 1);
press(rows()[2], "Update");
settle.ok({ skills: [], packs: now, preview });
await tick();
press(rows()[2], "Apply update");
assert.deepEqual(calls.at(-1), ["install", "old"], "Apply update installs what was shown");
settle.ok({ skills: [], packs: [now[0], now[1], pack("old", "a".repeat(40))] });
await tick();
assert.doesNotMatch(rows()[2].textContent, /What changes/, "once applied the diff goes");
assert.deepEqual(buttons(rows()[2]), ["Remove"]);

console.log("check-skill-packs: ok");
