// When Zeca speaks unasked (K1), the debrief in Quick's news (K2) and a card's risk line (K3), on
// the production renderers, with no browser server.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; title = "";
  classList = { add: cls => { this.className = `${this.className} ${cls}`.trim(); }, remove() {}, toggle() {}, contains: cls => this.className.split(" ").includes(cls) };
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  append(...nodes) { this.children.push(...nodes.filter(Boolean)); }
  replaceChildren(...nodes) { this.text = ""; this.children = nodes; }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = value; }
}
const nodes = element => [element, ...element.children.flatMap(nodes)];
const byClass = (root, cls) => nodes(root).filter(n => n.className.split(" ").includes(cls));
globalThis.document = { createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag), createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; }, body: new Element("body"), addEventListener() {} };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }), setTimeout: () => 0, clearTimeout() {} };
globalThis.matchMedia = window.matchMedia;
Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => 0 } });

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const load = async entry => {
  const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
    write: false, minify: false, lib: { entry: `${root}src/island/${entry}`, formats: ["es"] },
  } });
  const chunk = bundles[0].output.find(part => part.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
};
const { speaks, debriefBox, DebriefOnce } = await load("debrief.ts");
const { focusCard } = await load("views.ts");

// K1: the island follows the core's `speak`; only a line the core let speak comes forward.
assert.equal(speaks({ speak: true }), true);
assert.equal(speaks({ speak: false }), false, "over the hour's budget, in full screen or held: it waits");
assert.equal(speaks({}), true, "a view from before K1 speaks as it always did");
assert.equal(speaks(null), false, "no line, nothing to say");

// K2: the debrief in Quick's news, the held lines then the night, said as Zeca's reading.
let dismissed = 0;
const box = debriefBox({ seq: 3, lines: ["While you were away: 2 finished.", "Last week: 41 turns."], night: "Finished M7; M8 is open." }, () => dismissed++);
assert.ok(box.className.includes("debrief"));
const texts = byClass(box, "digest-text").map(n => n.textContent);
assert.deepEqual(texts, ["While you were away: 2 finished.", "Last week: 41 turns.", "Finished M7; M8 is open."]);
assert.ok(box.textContent.includes("Zeca's reading of the last days' summaries:"), "the night is said as his reading");
nodes(box).find(n => n.tag === "button").listeners.click();
assert.equal(dismissed, 1, "× reads it");
const plain = debriefBox({ seq: 4, lines: ["While you were away: 1 failed."], night: null }, () => {});
assert.ok(!plain.textContent.includes("reading"), "no night, no label");
// Shown once: Quick folding after showing it reads it; one never shown is not read.
const once = new DebriefOnce();
const d = { seq: 7, lines: [], night: "x" };
assert.equal(once.step(d, false), false, "not shown yet: kept for when Quick opens");
assert.equal(once.step(d, true), false, "on screen");
assert.equal(once.step(d, true), false, "still on screen");
assert.equal(once.step(d, false), true, "folded after showing it: read");
assert.equal(once.step(d, false), false, "read once");
assert.equal(once.step(null, false), false);

// K3: a card's risk line and its out-of-project warning; neither answers.
const decided = [];
const actions = { keys: {}, decide: (request, a) => decided.push([request, a]), decideAlways() {}, answer() {}, release() {}, skip() {}, review() {}, keyboard() {}, relayout() {}, jump() {}, dismiss() {}, hush() {}, openChat() {} };
const session = { agent: "codex", id: "s1", status: "approval", cwd: "/home/me/site", project: "site", attention: "needs-you" };
const base = { request: "r1", agent: "codex", session: "s1", tool: "Bash", target: "Bash · make", queue: 1, questions: [], cwd: "/tmp/build" };
const card = ask => focusCard(session, { ...base, ...ask }, { steps: [] }, new Element("div"), actions, false);
let c = card({ risk: "runs", risk_line: "It runs a command on this computer, which may change files.", outside: "/tmp/build" });
assert.deepEqual(byClass(c, "ask-risk").map(n => n.textContent), ["It runs a command on this computer, which may change files."]);
const warn = byClass(c, "ask-outside");
assert.equal(warn.length, 1);
assert.equal(warn[0].textContent, "Outside the project folder: /tmp/build");
assert.equal(warn[0].title, "/tmp/build", "the whole path stays in the title");
c = card({ risk: "reads", risk_line: "It only reads; nothing changes.", outside: null });
assert.equal(byClass(c, "ask-outside").length, 0, "inside the project, or not known: no warning");
assert.equal(byClass(c, "ask-risk").length, 1);
c = card({ why: "destructive", risk: "destructive", risk_line: "It can't be undone: it deletes or overwrites for good." });
assert.equal(byClass(c, "ask-risk").length, 0, "the destructive line already says the worst");
assert.equal(byClass(c, "ask-why").length, 1);
c = card({});
assert.equal(byClass(c, "ask-risk").length + byClass(c, "ask-outside").length, 0, "an older view shows neither");
assert.deepEqual(decided, [], "the lines answer nothing");
console.log("check-zeca-speech: lines speak only when the core lets them; the debrief shows once in Quick's news; a card says its risk and warns outside the project");
