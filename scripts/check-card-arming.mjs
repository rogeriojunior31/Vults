// A permission card ignores clicks and keys in its first moments (rule 2), on every surface,
// with no browser server: Quick Island, Nest Flock (incl. destructive Allow and plan revision),
// question cards and their 1-9 keys, the Chat ask card, and the keyboard allow/deny paths.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; title = ""; value = ""; hidden = false; disabled = false; parentElement = null;
  classList = {
    add: cls => { if (!this.classList.contains(cls)) this.className = `${this.className} ${cls}`.trim(); },
    remove: cls => { this.className = this.className.split(" ").filter(c => c && c !== cls).join(" "); },
    toggle() {}, contains: cls => this.className.split(" ").includes(cls),
  };
  constructor(tag) { this.tag = tag; this.tagName = tag.toUpperCase(); }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  append(...nodes) { for (const node of nodes) if (node) { node.parentElement = this; this.children.push(node); } }
  replaceChildren(...nodes) { this.text = ""; this.children = []; this.append(...nodes); }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  click() { if (!this.disabled) this.listeners.click?.({ target: this }); }
  focus() { document.activeElement = this; }
  get offsetParent() { return this; }
  matches(selector) {
    if (selector.includes(",")) return selector.split(",").some(s => this.matches(s.trim()));
    const parts = selector.trim().split(/\s+/);
    if (parts.length > 1) {
      if (!this.matches(parts.at(-1))) return false;
      let cur = this.parentElement;
      for (let i = parts.length - 2; i >= 0; i--) {
        while (cur && !cur.matches(parts[i])) cur = cur.parentElement;
        if (!cur) return false;
        cur = cur.parentElement;
      }
      return true;
    }
    const one = parts[0];
    if (one === "[hidden]") return this.hidden;
    if (one === "[contenteditable]") return "contenteditable" in this.attributes;
    if (one === "[data-arm-request]") return this.dataset.armRequest !== undefined;
    const [tag, ...classes] = one.split(".");
    return (!tag || this.tag === tag) && classes.every(c => this.classList.contains(c));
  }
  querySelectorAll(selector) { return nodes(this).slice(1).filter(node => node.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { return this.matches(selector) ? this : (this.parentElement?.closest(selector) ?? null); }
}
const nodes = element => [element, ...element.children.flatMap(nodes)];
globalThis.document = { createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag), createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; }, body: new Element("body"), addEventListener() {}, activeElement: null };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }), setTimeout: () => 0, clearTimeout() {} };
globalThis.matchMedia = window.matchMedia;
let now = 1000;
Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => now } });

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const source = p => JSON.stringify(`${root}src/${p}`.replaceAll("\\", "/"));
const bundles = await build({ configFile: false, root, logLevel: "silent", plugins: [{
  name: "arming-entry",
  resolveId: id => (id.endsWith("arming-entry") ? "\0arming-entry" : null),
  load: id => id === "\0arming-entry" ? `
    export { focusCard } from ${source("island/views.ts")};
    export { renderNestDecision, questionBody, handleOptionHotkey, renderChatAskCard, isArmed } from ${source("cards/decision-card.ts")};
  ` : null,
}], build: { write: false, minify: false, lib: { entry: "arming-entry", formats: ["es"] } } });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { focusCard, renderNestDecision, questionBody, handleOptionHotkey, renderChatAskCard, isArmed } =
  await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);

const button = (card, text) => nodes(card).find(node => node.tag === "button" && node.textContent.includes(text) && !node.textContent.includes("Always") && !node.textContent.includes("accept"));
const decided = [];
const actions = { keys: {}, decide: (request, d) => decided.push([request, d]), decideAlways: request => decided.push([request, "always"]),
  decidePlan: request => decided.push([request, "plan"]), revisePlan: (request, text) => decided.push([request, text]),
  answer: (request, answers) => decided.push([request, answers]), release() {}, skip() {}, review() {}, keyboard() {}, relayout() {}, jump() {}, dismiss() {}, hush() {}, openChat() {} };
const session = { agent: "claude", id: "s1", status: "approval", cwd: "/work/api", project: "api", attention: "needs-you" };
const approval = { request: "r1", agent: "claude", session: "s1", tool: "Bash", target: "rm -rf build", queue: 1, questions: [], cwd: "/work/api" };
const ticker = { steps: [] };

// Quick Island: clicks.
let card = focusCard(session, approval, ticker, new Element("div"), actions, false);
now += 100;
button(card, "Allow").listeners.click();
assert.deepEqual(decided, [], "a click 100 ms after the card appeared is not an answer");
// A redraw is not a new card: the window runs from the first time this request was shown.
now += 400;
card = focusCard(session, approval, ticker, new Element("div"), actions, false);
now += 150;
button(card, "Allow").listeners.click();
assert.deepEqual(decided, [["r1", "allow"]], "past 600 ms the click answers");
button(card, "Allow").listeners.click();
assert.equal(decided.length, 1, "one card, one answer");
// The next request has its own window.
const next = { ...approval, request: "r2" };
card = focusCard(session, next, ticker, new Element("div"), actions, false);
button(card, "Allow").listeners.click();
assert.equal(decided.length, 1);
now += 601;
button(card, "Allow").listeners.click();
assert.deepEqual(decided.at(-1), ["r2", "allow"]);

// Nest Flock: the destructive Allow (click only) and the plan revision wait their window too,
// and an island card seen earlier does not arm the Nest's.
const nest = (permission, sent = { at: null }, repaint = () => {}) => {
  const host = new Element("div");
  host.append(...renderNestDecision({ s: session, permission, at: "act", keys: {}, policyOpen: new Set(), diffOpen: new Set(),
    getPolicyRequest: () => permission.request, setPolicyRequest() {}, isSent: r => sent.at === r, markSent: r => { sent.at = r; },
    copyCommand: () => new Element("button"), onDecide: (r, d) => decided.push([r, d]), onDecideAlways: r => decided.push([r, "always"]),
    onDecidePlan: r => decided.push([r, "plan"]), onRevisePlan: (r, text) => decided.push([r, text]), onRepaint: repaint }).filter(Boolean));
  return host;
};
decided.length = 0;
const destructive = { ...approval, request: "r3", why: "destructive" };
now += 10_000;
card = nest(destructive);
now += 100;
button(card, "Allow").listeners.click();
assert.deepEqual(decided, [], "Nest: a destructive Allow 100 ms after the card appeared is not an answer");
now += 550;
button(card, "Allow").listeners.click();
assert.deepEqual(decided, [["r3", "allow"]], "Nest: past 600 ms the click answers");
const r1Nest = nest(approval);
button(r1Nest, "Deny").listeners.click();
assert.equal(decided.length, 1, "Nest: a request first seen on the island gets its own window in the Nest");

const plan = { ...approval, request: "r4", tool: "ExitPlanMode", target: "Plan", cut: true };
let planCard = nest(plan, { at: null }, () => { planCard = nest(plan); });
button(planCard, "Change plan").listeners.click();
const revise = planCard.querySelector("textarea");
revise.value = "Split step 2";
revise.onkeydown({ key: "Enter", ctrlKey: true });
assert.equal(decided.length, 1, "Nest: a plan revision in the card's first 600 ms is not sent");
now += 700;
revise.onkeydown({ key: "Enter", ctrlKey: true });
assert.deepEqual(decided.at(-1), ["r4", "Split step 2"], "Nest: past 600 ms the revision is sent");

// Question cards: a click or a 1-9 key in the first 600 ms picks nothing.
decided.length = 0;
const question = { ...approval, request: "q1", questions: [{ question: "Which?", header: "", multi: false, options: [{ label: "Alpha" }, { label: "Beta" }] }] };
const page = new Element("div");
page.append(...questionBody(session, question, actions, "nest"));
const key = k => ({ key: k, target: page, ctrlKey: false, altKey: false, metaKey: false, isComposing: false, defaultPrevented: false, preventDefault() {} });
assert.equal(handleOptionHotkey(key("2"), page), true, "an early digit is swallowed");
button(page, "Alpha").listeners.click();
assert.deepEqual(decided, [], "a digit or click in the question's first 600 ms picks nothing");
now += 700;
assert.equal(handleOptionHotkey(key("2"), page), true);
assert.deepEqual(decided, [["q1", ["Beta"]]], "past 600 ms the digit picks");

// The Chat ask card: Allow and its options, scoped to the first unanswered question.
const chatAnswers = [];
const chatActions = { keys: {}, onAnswer: a => chatAnswers.push(a), onPickOption: (q, o) => chatAnswers.push([q, o]) };
const chatCard = renderChatAskCard({ tool: "Bash", target: "ls", always: true, contextLabel: "Folder", contextValue: "/w", headingLabel: "Bash", armKey: "c1" }, chatActions);
button(chatCard, "Allow").listeners.click();
assert.deepEqual(chatAnswers, [], "Chat: an early Allow is not an answer");
now += 700;
button(chatCard, "Allow").listeners.click();
assert.deepEqual(chatAnswers, ["allow"]);
chatAnswers.length = 0;
const chatQuestions = { tool: "AskUserQuestion", target: "", contextLabel: "Folder", contextValue: "/w", headingLabel: "Ask", armKey: "c2",
  questions: [{ question: "One?", options: ["A", "B"] }, { question: "Two?", options: ["C", "D"] }], picks: ["A", ""] };
const chatPage = new Element("div");
chatPage.append(renderChatAskCard(chatQuestions, chatActions));
const chatKey = k => ({ ...key(k), target: chatPage });
handleOptionHotkey(chatKey("2"), chatPage);
assert.deepEqual(chatAnswers, [], "Chat: an early digit picks nothing");
now += 700;
handleOptionHotkey(chatKey("2"), chatPage);
assert.deepEqual(chatAnswers, [[1, "D"]], "Chat: a digit picks in the first unanswered question, not across questions");

// The same cards say when a subagent asked (not part of arming, but the same card owner).
assert.ok(nest({ ...approval, request: "sa1", from_subagent: "Explore" }).textContent.includes("Explore needs approval"), "Nest names the subagent that asked");
assert.ok(focusCard(session, { ...approval, request: "sa2", from_subagent: "" }, ticker, new Element("div"), actions, false).textContent.includes("A subagent needs approval"), "the island says an unnamed subagent asked");
assert.ok(!nest({ ...approval, request: "sa3", from_subagent: null }).textContent.includes("needs approval"), "the main agent's request says nothing more");

// Keyboard allow/deny paths outside the cards check the same window.
assert.equal(isArmed("fresh-request", "nest"), false, "a request never shown is not armed");
const read = p => fs.readFileSync(new URL(`../ui/src/${p}`, import.meta.url), "utf8");
assert.match(read("island/render.ts"), /const \{ request \} = cardOnScreen;\s*if \(!isArmed\(request\)\) return;/, "island Y/N shortcut is armed");
assert.match(read("island/render.ts"), /\(k === "y" \|\| k === "n"\) && cardOnScreen && cardOnScreen\.questions\.length === 0 && isArmed\(cardOnScreen\.request\)/, "island y/n keys are armed");
assert.match(read("surfaces/nest/flock.ts"), /if \(!isArmed\(ask\.request, "nest"\)\) return true;/, "Nest keyboard decide is armed");
const chat = read("island/chat.ts");
assert.match(chat, /answerWaiting[\s\S]{0,1200}if \(!isArmed\(waiting\.id, "chat"\)\) return true;/, "Chat answerWaiting is armed");
assert.match(chat, /private answer\(m: Ask[\s\S]{0,400}!isArmed\(m\.id, "chat"\)/, "Chat answer() is armed");
assert.match(chat, /private pickOption\([\s\S]{0,300}!isArmed\(m\.id, "chat"\)/, "Chat pickOption() is armed");
assert.match(chat, /handleOptionHotkey\(event, this\.log\)/, "Chat wires 1-9 keys");
console.log("check-card-arming: clicks and keys in a card's first 600 ms are ignored on the island, the Nest, questions and the Chat, across redraws, per request");
