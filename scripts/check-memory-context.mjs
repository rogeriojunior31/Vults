// The deep memory's context at each prompt, per agent (MEM-44): the production card with a small
// DOM stub, without a browser server. With Lab memory-context on each agent gets its own switch,
// saved under its own key; with the share Lab off the card shows no config edit, and with the
// context Lab off no switch. An agent whose config takes no `vults-memory` (Kimi Code) is only its
// switch.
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
  parentElement = null;
  isConnected = false;
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return this.text + this.children.map(node => node.textContent ?? "").join(""); }
  append(...nodes) {
    for (const n of nodes.filter(n => n != null)) {
      const node = typeof n === "string" ? Object.assign(new Element("#text"), { text: n }) : n;
      node.parentElement = this;
      this.children.push(node);
    }
  }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.text = ""; this.children = []; this.append(...nodes); }
  addEventListener(event, listener) { (this.listeners[event] ??= []).push(listener); }
  dispatchEvent(event) { for (const l of this.listeners[event.type] ?? []) l(event); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  setAttributeNS(_ns, name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  matches(selector) { return selector.split(",").some(s => s.trim() === this.tag || (s.trim() === ".row" && this.className.split(" ").includes("row"))); }
  closest(selector) { let n = this; while (n && !n.matches(selector)) n = n.parentElement; return n; }
  querySelector(selector) { return all(this).slice(1).find(n => selector.startsWith("[data-setting=") ? `[data-setting="${n.dataset.setting}"]` === selector : n.matches(selector)) ?? null; }
  querySelectorAll(selector) { return all(this).slice(1).filter(n => n.matches(selector)); }
  focus() {}
  get classList() {
    const el = this;
    const list = () => el.className.split(" ").filter(Boolean);
    return {
      add: (...c) => { el.className = [...list(), ...c].join(" "); },
      remove: (...c) => { el.className = list().filter(x => !c.includes(x)).join(" "); },
      toggle: (c, on) => { el.className = (on ?? !list().includes(c)) ? [...list().filter(x => x !== c), c].join(" ") : list().filter(x => x !== c).join(" "); },
      contains: c => list().includes(c),
    };
  }
  click() { for (const l of this.listeners.click ?? []) l(); this.onclick?.(); }
}
const all = element => [element, ...element.children.flatMap(all)];
globalThis.Event = class { constructor(type) { this.type = type; } };
globalThis.document = { createElementNS: (_ns, tag) => new Element(tag), createElement: tag => new Element(tag), activeElement: null, body: new Element("body") };
const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false,
  lib: { entry: `${root}src/surfaces/settings/memory-agents.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { createMemoryAgents } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function card(context) {
  const saved = [];
  let fail = false;
  const card = createMemoryAgents({
    status: async () => ["claude", "codex", "opencode", "kimi"].map(agent => ({ agent, path: `/home/u/${agent}.json`, mcp: agent !== "kimi", installed: false, error: null, context, contextAtStart: agent !== "opencode" })),
    preview: async () => ({ diff: "+ vults-memory", fingerprint: "f" }),
    apply: async () => null,
    context: async (agent, on) => { if (fail) throw new Error("disk full"); saved.push([agent, on]); },
  });
  return { card, saved, failNext: () => { fail = true; } };
}
const switches = element => all(element).filter(n => n.tag === "input" && n.className === "toggle");
const texts = element => all(element).map(n => n.text).filter(Boolean);

// The context Lab on, the share Lab off: a switch for each agent and no config edit.
{
  const { card: c, saved, failNext } = card(true);
  const element = c.show(false);
  await tick(); await tick();
  const [claude, codex] = switches(element);
  assert.ok(claude && codex, "a switch for each agent");
  assert.equal(claude.checked, true);
  assert.equal(claude.dataset.setting, "memory-context-claude");
  assert.equal(codex.dataset.setting, "memory-context-codex", "each switch saves under its own key");
  assert.ok(!texts(element).some(t => t.startsWith("Review setup")), "no config edit without the share Lab");
  assert.ok(texts(element).includes("The deep memory for each agent"));
  codex.checked = false;
  codex.dispatchEvent(new Event("change"));
  await tick(); await tick();
  assert.deepEqual(saved, [["codex", false]], "only Codex changes");
  failNext();
  claude.checked = false;
  claude.dispatchEvent(new Event("change"));
  await tick(); await tick();
  assert.equal(claude.checked, true, "a failed save puts the switch back");
}

// Both Labs on: the config edit and the switch, one heading.
{
  const { card: c } = card(false);
  const element = c.show(true);
  await tick(); await tick();
  assert.equal(switches(element).length, 4);
  assert.ok(switches(element).every(s => !s.checked), "an agent turned off reads off");
  assert.ok(texts(element).includes("Add the deep memory to your agents"));
  assert.equal(texts(element).filter(t => t === "Review setup…").length, 3, "none for Kimi Code: no entry to write");
  assert.equal(texts(element).filter(t => t === "Not installed").length, 3);
  assert.ok(!texts(element).includes("/home/u/kimi.json"), "its row is only its switch");
  // What each is told follows the app's word, not its name: a session's start or only a prompt.
  assert.equal(texts(element).filter(t => t.startsWith("Given the project's items when a session starts")).length, 3);
  assert.equal(texts(element).filter(t => t === "Given the items a prompt is about as it is sent.").length, 1);
}

// The context Lab off: the config edit only.
{
  const { card: c } = card(null);
  const element = c.show(true);
  await tick(); await tick();
  assert.equal(switches(element).length, 0, "no switch without the Lab");
}

console.log("check-memory-context: ok");
