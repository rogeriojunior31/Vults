// The thread: edits show their diff, the status line says what runs, ↑/↓ walk earlier messages, Ctrl+F finds, nodes are kept.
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
  after(...nodes) { const p = this.parentElement; const i = p.children.indexOf(this); for (const n of nodes) n.parentElement = p; p.children.splice(i + 1, 0, ...nodes); }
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
const replies = [], decisions = [], sent = [];
const panel = new ChatPanel({
  models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {},
  send: async text => { sent.push(text); },
  decide: async (id, answer) => { decisions.push([id, answer]); },
  reply: async (id, text) => { replies.push([id, text]); },
}, () => {});
await tick();
panel.toggle(true);
const input = nodes(panel.element).find(node => node.tag === "textarea");
const buttons = () => nodes(panel.element).filter(node => node.tag === "button");
const press = (key, extra = {}) => input.listeners.keydown({ key, preventDefault() {}, stopPropagation() {}, ...extra });
const send = async text => { input.value = text; input.listeners.input({}); press("Enter"); await tick(); await tick(); };
const byClass = name => nodes(panel.element).filter(node => node.classList.contains(name));

// A turn that edits a file: its row names the file, counts the lines, and shows the change.
await send("Rename the field");
panel.receive({ kind: "activity", event: { type: "start", id: "e1", tool: "Bash", detail: "cargo test --workspace" } });
panel.paint();
assert.ok(panel.element.textContent.includes("Running cargo test --workspace…"), "the status line says what runs now");
// The status line is one node for the turn: a repaint keeps the log's children (and a selection).
const kids = () => nodes(panel.element).find(n => n.classList.contains("log")).children.slice();
const before1 = kids(); panel.paint(); const after1 = kids();
assert.ok(before1.length === after1.length && before1.every((n, i) => n === after1[i]), "a repaint mid-turn keeps every node");
// An end for a tool no stretch holds is dropped, not a new empty stretch.
const stretches1 = nodes(panel.element).filter(n => n.classList.contains("chat-activity")).length;
panel.receive({ kind: "activity", event: { type: "end", id: "nobody", ok: true } }); panel.paint();
assert.equal(nodes(panel.element).filter(n => n.classList.contains("chat-activity")).length, stretches1);
panel.receive({ kind: "activity", event: { type: "end", id: "e1", ok: true } });
panel.receive({ kind: "activity", event: { type: "start", id: "e2", tool: "Edit", detail: "/w/src/lib.rs" } });
panel.receive({ kind: "activity", event: { type: "diff", id: "e2", diff: "@@ /w/src/lib.rs\n keep\n-old name\n+new name\n+one more" } });
panel.paint();
assert.ok(panel.element.textContent.includes("Editing lib.rs…"), "an edit names its file");
const diff = byClass("activity-diff").find(d => !d.hidden);
assert.ok(diff && !diff.hidden, "the change shows");
assert.equal(byClass("d-add").filter(n => n.tag === "span" && n.classList.contains("d-line")).length, 2);
assert.equal(byClass("d-del").filter(n => n.classList.contains("d-line")).length, 1);
assert.ok(byClass("tool-counts").some(n => n.textContent === "+2−1"), "the row counts what changed");
panel.receive({ kind: "activity", event: { type: "end", id: "e2", ok: true } });
panel.receive({ kind: "text", text: "Done: ~~old~~ new, see https://example.com/x.\n\n- [x] renamed\n- [ ] docs" });
panel.receive({ kind: "done" });
await tick();
assert.ok(byClass("activity-took").length === 1, "the turn's activity says how long it ran");
assert.ok(nodes(panel.element).some(n => n.tag === "s" && n.textContent === "old"), "~~ strikes through");
assert.ok(byClass("chat-link").some(n => n.textContent === "https://example.com/x" && n.dataset.href === "https://example.com/x" && !n.href), "a bare address is a link without the period, and no href: the chat opens it");
panel.receive({ kind: "text", text: "Read [the docs](https://docs.example.com/a), not [this](javascript:alert(1)); see `src/main.ts:12` and `obj.method`." });
panel.receive({ kind: "done" });
await tick();
const named = byClass("chat-link").find(n => n.dataset.href === "https://docs.example.com/a");
assert.ok(named && byClass("link-host").some(n => n.textContent === "docs.example.com"), "a named link shows its host beside its words");
assert.ok(!byClass("chat-link").some(n => /javascript/.test(n.dataset.href ?? "")), "only a web address becomes a link");
assert.ok(byClass("file-ref").some(n => n.dataset.path === "src/main.ts" && n.dataset.line === "12"), "a named file and its line open in the editor");
assert.ok(!byClass("file-ref").some(n => n.textContent.includes("obj.method")), "a method is code, not a file");
assert.ok(byClass("task").length === 2 && byClass("done").length >= 1, "task lists get their boxes");

// A repaint keeps every message's node: nothing is drawn again.
const before = byClass("msg").filter(n => n.classList.contains("zeca"))[0];
panel.paint();
assert.equal(byClass("msg").filter(n => n.classList.contains("zeca"))[0], before, "the reply's node is kept");

// ↑ walks back through what was sent, ↓ comes forward to an empty composer.
await send("Second question");
panel.receive({ kind: "text", text: "ok" }); panel.receive({ kind: "done" }); await tick();
press("ArrowUp"); assert.equal(input.value, "Second question");
press("ArrowUp"); assert.equal(input.value, "Rename the field");
press("ArrowUp"); assert.equal(input.value, "Rename the field", "the oldest stays");
press("ArrowDown"); assert.equal(input.value, "Second question");
press("ArrowDown"); assert.equal(input.value, "", "past the newest, an empty composer");
// A recalled message of several lines: ↑ moves the caret until it is on the first line.
await send("line one\nline two");
panel.receive({ kind: "text", text: "ok" }); panel.receive({ kind: "done" }); await tick();
press("ArrowUp"); assert.equal(input.value, "line one\nline two");
input.selectionStart = input.selectionEnd = input.value.length;
let moved = false;
input.listeners.keydown({ key: "ArrowUp", preventDefault() { moved = true; }, stopPropagation() {} });
assert.ok(!moved && input.value === "line one\nline two", "on the last line, ↑ moves the caret");
input.selectionStart = input.selectionEnd = 0;
press("ArrowUp"); assert.equal(input.value, "Second question", "on the first line, ↑ goes back");
press("ArrowDown"); press("ArrowDown"); assert.equal(input.value, "");

// The last message offers Edit and send again; it puts the words back.
const edit = nodes(panel.element).find(n => n.tag === "button" && n.textContent === "Edit and send again");
assert.ok(edit, "the last message can be edited");
edit.click();
assert.equal(input.value, "line one\nline two");
input.value = ""; input.listeners.input({});

// Ctrl+F finds in the conversation and steps through the matches.
panel.element.listeners.keydown({ key: "f", ctrlKey: true, preventDefault() {}, stopPropagation() {} });
const find = nodes(panel.element).find(n => n.classList.contains("find-input"));
assert.ok(byClass("chat-find")[0].classList.contains("on"), "the find bar opens");
find.value = "question"; find.listeners.input({});
assert.equal(byClass("find-count")[0].textContent, "1 of 1");
find.value = "name"; find.listeners.input({});
const count = byClass("find-count")[0].textContent;
assert.ok(/^1 of [2-9]$/.test(count), `matches counted (${count})`);
find.listeners.keydown({ key: "Enter", shiftKey: false, preventDefault() {}, stopPropagation() {} });
assert.ok(byClass("find-count")[0].textContent.startsWith("2 of"), "Enter goes to the next match");
assert.equal(byClass("found-current").length, 1);
find.value = "zzz"; find.listeners.input({});
assert.equal(byClass("find-count")[0].textContent, "No matches");
find.listeners.keydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
assert.ok(!byClass("chat-find")[0].classList.contains("on"), "Escape closes it");
// Activity after words is a stretch of its own, below them: the turn reads in the order it ran.
await send("Look and fix");
panel.receive({ kind: "activity", event: { type: "start", id: "s1", tool: "Read", detail: "/w/a.rs" } });
panel.receive({ kind: "text", text: "Found the bug." });
panel.receive({ kind: "activity", event: { type: "start", id: "s2", tool: "Edit", detail: "/w/a.rs" } });
panel.receive({ kind: "text", text: "Fixed it." });
panel.receive({ kind: "done" });
await tick();
const order = byClass("chat-activity").length;
const log = nodes(panel.element).find(n => n.className === "log" || n.classList.contains("log"));
const tail = log.children.slice(-4).map(n => n.classList.contains("chat-activity") ? "activity" : n.textContent.includes("Found") ? "found" : n.textContent.includes("Fixed") ? "fixed" : "?");
assert.deepEqual(tail, ["activity", "found", "activity", "fixed"], `in order (${tail})`);
assert.ok(order >= 3);

// The side pane's Changes: each file the agent changed, with its counts and diffs.
const changes = panel.changes();
const lib = changes.find(c => c.path.endsWith("lib.rs"));
assert.ok(lib && lib.added === 2 && lib.removed === 1 && lib.diffs.length === 1, `changes (${JSON.stringify(changes)})`);
input.value = "look at"; input.setSelectionRange(7, 7);
panel.reference("src/my file.rs");
assert.equal(input.value, 'look at @"src/my file.rs" ', "a path goes in as @ puts it");
input.value = ""; input.listeners.input({});

// Each message says when it was said.
assert.ok(byClass("msg-time").length >= 2, "messages carry their time");

// Code is colored: keywords, strings, comments; plain past its limit.
panel.receive({ kind: "text", text: "\n\n```rust\nfn main() { let s = \"hi\"; } // done\n```" });
panel.paint();
assert.ok(byClass("tok-keyword").some(n => n.textContent === "fn"), "a keyword is colored");
assert.ok(byClass("tok-string").some(n => n.textContent === '"hi"'), "a string is colored");
assert.ok(byClass("tok-comment").some(n => n.textContent === "// done"), "a comment is colored");

// The agent's plan: a checklist in the activity, its step on the status line, its progress on the closed line.
await send("Plan it");
panel.receive({ kind: "activity", event: { type: "plan", steps: [{ text: "Read the code", status: "completed" }, { text: "Fix the bug", status: "in_progress" }, { text: "Run the tests", status: "pending" }] } });
panel.paint();
assert.equal(byClass("plan-step").length >= 3, true);
assert.ok(panel.element.textContent.includes("Fix the bug…"), "the status line says the step it is on");
assert.ok(panel.element.textContent.includes("Plan 1 of 3"));
panel.receive({ kind: "done" }); await tick();

// The context meter: hidden until the engine says, a share once it gives the window too.
const meter = byClass("context-meter")[0];
assert.ok(meter.hidden, "no meter before the engine says");
panel.receive({ kind: "context", used: 42000, window: null });
assert.ok(!meter.hidden && meter.textContent === "42K of context", "tokens alone");
panel.receive({ kind: "context", used: null, window: 200000 });
assert.equal(meter.textContent, "21% of context");
panel.receive({ kind: "context", used: 170000, window: null });
assert.ok(meter.classList.contains("full"), "past 80% it warns");
// Text after a code block is part of the reply: a fence's closing line never swallows what follows.
panel.messages = [{ who: "zeca", text: "Before.\n\n```ts\nconst a = 1;\n```\n\n- after one\n- after two\n\n```\nsecond\n```\nEnd." }];
panel.paint();
for (const words of ["Before.", "const a = 1;", "after one", "after two", "second", "End."])
  assert.ok(panel.element.textContent.includes(words), `"${words}" is shown`);
// t3code's Copy thread: the open conversation as Markdown, from the Conversations menu.
let copied = null;
Object.defineProperty(globalThis.navigator, "clipboard", { value: { writeText: async text => { copied = text; } }, configurable: true });
panel.messages = [{ who: "you", text: "Fix the build", files: [] }, { who: "note", text: "Switched engine" }, { who: "zeca", text: "Done: **cargo** passes." }];
panel.saved = [{ id: 1, title: "Build fix", label: "Claude", current: true }];
panel.historyOpen = true; panel.paintHistory();
const copyAll = nodes(panel.element).find(n => n.classList.contains("saved-copy"));
assert.ok(copyAll, "the Conversations menu offers Copy as Markdown");
copyAll.click(); await tick(); await tick();
assert.ok(copied.startsWith("# Build fix\n\n**You**\n\nFix the build\n\n**"), "title, then who said each turn");
assert.ok(copied.includes("Done: **cargo** passes.") && !copied.includes("Switched engine"), "replies as written; notes stay out");
panel.messages = []; panel.paintHistory();
assert.ok(!nodes(panel.element).some(n => n.classList.contains("saved-copy")), "nothing to copy, no button");
panel.historyOpen = false;
// t3code's fallback: an empty conversation leaves an engine at its limit for the one chosen in
// Settings, says so, and a started one never switches by itself.
{
  const resets = [];
  const spare = new ChatPanel({
    models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {},
    send: async () => {}, reset: async provider => { resets.push(provider); return provider; },
  }, () => {});
  await tick();
  spare.toggle(true);
  spare.provider = "claude"; spare.started = false;
  spare.engines = { claude: "signed-in", codex: "signed-in" };
  const later = Math.floor(Date.now() / 1000) + 3600;
  spare.setFallback("codex");
  spare.setUsage([{ agent: "claude", minutes: 300, used_percent: 100, resets_at: later }]);
  await tick(); await tick(); await tick();
  assert.deepEqual(resets, ["codex"], "an empty conversation starts with the fallback");
  assert.equal(spare.provider, "codex");
  assert.ok(spare.messages.some(m => m.who === "note" && m.text.startsWith("Claude Code is at its limit until")), "and says why");
  spare.provider = "claude"; spare.started = true;
  spare.setUsage([{ agent: "claude", minutes: 300, used_percent: 100, resets_at: later }]);
  await tick(); await tick();
  assert.deepEqual(resets, ["codex"], "a started conversation never switches by itself");
  spare.started = false;
  spare.setUsage([{ agent: "claude", minutes: 10080, used_percent: 100, resets_at: later, scope: "Opus" }]);
  await tick(); await tick();
  assert.deepEqual(resets, ["codex"], "a model's own weekly row is not the plan's limit");
  spare.setFallback(null);
  spare.setUsage([{ agent: "claude", minutes: 300, used_percent: 100, resets_at: later }]);
  await tick(); await tick();
  assert.deepEqual(resets, ["codex"], "no fallback chosen, no switch");
}
// A specialist's empty conversation falls back too, as its own choice (never a reset), and learns
// the fallback and the plan windows from any panel of the window, even one made before it.
{
  const choices = [];
  const zeca = new ChatPanel({ models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {}, send: async () => {}, reset: async p => p }, () => {});
  const spec = new ChatPanel({
    models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {}, send: async () => {},
    reset: async () => { throw new Error("a specialist falls back through its choice"); },
    setSpecialistChoice: async choice => { choices.push(choice); return { generation: 2, choice }; },
  }, () => {}, { window: "nest", specialist: { name: "Developer", choice: null, state: { defaults: { executor: "claude", model: null, effort: null } }, providers: [] } });
  await tick();
  spec.toggle(true); spec.started = false;
  spec.engines = { claude: "signed-in", codex: "signed-in" };
  zeca.setFallback("codex");
  zeca.setUsage([{ agent: "claude", minutes: 300, used_percent: 100, resets_at: Math.floor(Date.now() / 1000) + 3600 }]);
  for (let i = 0; i < 6; i++) await tick();
  assert.equal(choices.length, 1, "one choice saved, not one per usage read");
  assert.equal(choices[0].executor, "codex", "the specialist's empty conversation starts with the fallback");
  assert.equal(spec.provider, "codex");
  assert.ok(spec.messages.some(m => m.who === "note" && m.text.startsWith("Claude Code is at its limit until")), "and says why");
  zeca.setFallback(null); zeca.setUsage([]);
}
// Quick shows a long table's first six rows and hands the whole of it to the Nest.
{
  let opened = 0;
  const quick = new ChatPanel({ models: async () => [], pick: async () => ({}), keyboard() {}, openNest: () => { opened++; } }, () => {}, { window: "island" });
  await tick();
  quick.messages = [{ who: "zeca", text: "| # | Repo |\n|---|---|\n| 1 | repo1 |\n| 2 | repo2 |\n| 3 | repo3 |\n| 4 | repo4 |\n| 5 | repo5 |\n| 6 | repo6 |\n| 7 | repo7 |\n| 8 | repo8 |\n| 9 | repo9 |\n| 10 | repo10 |\n" }];
  quick.paint();
  const bodyRows = nodes(quick.element).filter(n => n.tag === "tr" && n.parentElement?.tag === "tbody");
  assert.equal(bodyRows.filter(r => !r.hidden).length, 6, "six rows show in Quick");
  const more = nodes(quick.element).find(n => n.className?.includes?.("table-more"));
  assert.ok(more && more.textContent.includes("See all 10 rows in the Nest"), "the rest is offered in the Nest");
  more.click(); assert.equal(opened, 1);
}
// An engine's empty thinking leaves no activity line once the turn ends: it is not saved either.
{
  const quiet = new ChatPanel({ models: async () => [], pick: async () => ({}), keyboard() {}, send: async () => {} }, () => {});
  await tick();
  quiet.messages = [{ who: "you", text: "e dit", files: [] }];
  quiet.busy = true;
  quiet.receive({ kind: "activity", event: { type: "reasoning", text: "" } });
  quiet.receive({ kind: "text", text: "What did you mean?" });
  quiet.receive({ kind: "done" });
  quiet.paint();
  const line = nodes(quiet.element).find(n => n.className?.includes?.("chat-activity"));
  assert.ok(!line || line.hidden, "an empty stretch shows nothing once ended");
}
// A background subagent: the turn waits on it, and its own steps sit inside its row.
await send("Look around the repo");
panel.receive({ kind: "activity", event: { type: "start", id: "a1", tool: "Agent", detail: "scan" } });
panel.receive({ kind: "activity", event: { type: "start", id: "task:a1", tool: "Agent", detail: "scan the repo" } });
panel.receive({ kind: "activity", event: { type: "end", id: "a1", ok: true } });
panel.receive({ kind: "activity", event: { type: "start", id: "sub:a1:r1", tool: "Read", detail: "/w/src/main.rs" } });
panel.paint();
assert.ok(byClass("activity-headline").some(n => n.textContent === "Waiting on a subagent…"), "the turn says it waits on its subagent");
const inside = byClass("activity-children").find(n => !n.hidden);
assert.ok(inside && nodes(inside).some(n => n.classList.contains("tool-target") && n.textContent.includes("main.rs")), "the subagent's step is inside its row");
assert.ok(byClass("activity-took").some(n => n.textContent === "2 tools"), "its steps are not the turn's own tools");
panel.receive({ kind: "activity", event: { type: "end", id: "sub:a1:r1", ok: true } });
panel.receive({ kind: "activity", event: { type: "end", id: "task:a1", ok: true } });
panel.receive({ kind: "text", text: "Found it." });
panel.receive({ kind: "done" });
await tick();

// R7: while Zeca replies, another conversation can be opened (his goes on behind it); with
// messages queued for after the reply, it waits.
await send("Keep working on it");
assert.ok(panel.isBusy() && panel.canLeave(), "a reply going on does not hold the chat");
await send("And then this");
assert.equal(panel.canLeave(), false, "queued messages keep the conversation until they go");
panel.receive({ kind: "done" });
await tick();

// Section 4, step 8: a send into a checkout another conversation's turn works in waits, with its
// words back in the composer, and offers a worktree; the folder menu says where one goes before
// the click that makes it.
{
  const SHARED = "Another conversation is working in this checkout. Wait for its reply to end, or continue in a new worktree.";
  const made = [];
  const wt = new ChatPanel({
    models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {},
    send: async () => { throw SHARED; },
    worktreePlan: async folder => ({ path: `${folder}-ab12cd`, branch: "vults/ab12cd", base: "main" }),
    worktreeAdd: async (folder, path, branch) => { made.push([folder, path, branch]); return path; },
  }, () => {});
  await tick();
  wt.toggle(true);
  wt.folder = "/w/app";
  const box = () => nodes(wt.element).find(n => n.classList.contains("place-worktree"));
  const field = nodes(wt.element).find(n => n.tag === "textarea");
  field.value = "Fix the login"; field.listeners.input({});
  field.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} });
  await tick(); await tick();
  assert.equal(field.value, "Fix the login", "the message goes back to the composer");
  assert.ok(!wt.messages.some(m => m.who === "you") && !wt.isBusy(), "nothing was sent, no turn runs");
  const held = nodes(wt.element).find(n => n.classList.contains("note-act"));
  assert.ok(held && held.textContent.includes("Wait for its reply to end"), "the note says why");
  nodes(held).find(n => n.tag === "button" && n.textContent === "Continue in a new worktree").click();
  await tick();
  assert.ok(box().textContent.includes("Creates the folder /w/app-ab12cd on a new branch vults/ab12cd, from main."), box().textContent);
  assert.deepEqual(made, [], "nothing is made before the click");
  nodes(box()).find(n => n.classList.contains("place-worktree-make")).click();
  await tick(); await tick();
  assert.deepEqual(made, [["/w/app", "/w/app-ab12cd", "vults/ab12cd"]]);
  assert.equal(wt.workFolder(), "/w/app-ab12cd", "the conversation works in the new worktree");
  assert.equal(box(), undefined, "the offer is gone");
  assert.equal(field.value, "Fix the login", "the words wait to be sent there");
  // From the folder menu: shown, then cancelled, and nothing is made.
  const start = nodes(wt.element).find(n => n.classList.contains("place-worktree-start"));
  assert.ok(start && start.textContent === "In a new worktree…", "the folder menu offers one");
  start.click(); await tick();
  assert.ok(box().textContent.includes("vults/ab12cd"));
  nodes(box()).find(n => n.classList.contains("place-worktree-cancel")).click();
  assert.equal(box(), undefined);
  assert.equal(made.length, 1, "cancel makes nothing");
}

// Section 4, step 5: *Continue in a new conversation* opens one whose first line links back by
// title and sends nothing; a conversation reopened with another engine says which went on with it.
{
  const calls = [], opens = [], sends = [];
  const link = JSON.stringify({ id: 7, title: "Old title" });
  const next = { generation: 2, busy: false, partial: "", waiting: [], provider: "claude", label: "Claude", folder: "/w", started: false, model: null, effort: null,
    lines: [{ who: "continued", text: link, files: [] }] };
  const handed = { ...next, started: true, provider: "codex", label: "Codex", handedFrom: "Claude",
    lines: [{ who: "you", text: "Hi", files: [] }, { who: "zeca", text: "Hello", files: [] }] };
  const go = new ChatPanel({
    models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {},
    send: async text => { sends.push(text); },
    continueNew: async generation => { calls.push(generation); return next; },
    open: async id => { opens.push(id); return id === 9 ? handed : next; },
  }, () => {});
  await tick();
  go.toggle(true);
  go.started = true;
  go.messages = [{ who: "you", text: "A long one", files: [] }, { who: "zeca", text: "Yes.", at: 1 }];
  go.saved = [{ id: 7, title: "Renamed since", label: "Claude", current: true }];
  go.historyOpen = true; go.paintHistory();
  const offer = nodes(go.element).find(n => n.classList.contains("saved-continue"));
  assert.ok(offer && offer.textContent === "Continue in a new conversation", "the Conversations menu offers it");
  offer.click(); await tick(); await tick();
  assert.equal(calls.length, 1);
  assert.deepEqual(sends, [], "nothing is sent until the user sends");
  const note = nodes(go.element).find(n => n.classList.contains("note-link"));
  assert.ok(note && note.textContent.includes("This conversation continues an earlier one."), "a note line links back");
  const back = nodes(note).find(n => n.classList.contains("msg-link"));
  assert.equal(back.textContent, "Renamed since", "by the title it has now");
  back.click(); await tick(); await tick();
  assert.deepEqual(opens, [7], "the link opens the earlier conversation");
  // Not offered before the conversation started.
  go.started = false; go.historyOpen = true; go.paintHistory();
  assert.ok(!nodes(go.element).some(n => n.classList.contains("saved-continue")), "nothing to continue yet");
  // Reopened, its engine gone: the note says who goes on with it.
  go.saved = [{ id: 9, title: "Engine gone", label: "Claude", current: false }];
  go.historyOpen = true; go.paintHistory();
  nodes(go.element).find(n => n.dataset?.choice === "conversation:9" || (n.classList.contains("saved-open") && n.textContent.includes("Engine gone"))).click();
  await tick(); await tick(); await tick();
  assert.ok(go.messages.some(m => m.who === "note" && m.text === "Claude is not available here, so Codex goes on with this conversation, with what was said so far."), JSON.stringify(go.messages));
}

// Handoff v2: switching to another engine says who goes on; switching back to the engine's own
// session with nothing said since says nothing, the conversation is just where it was.
{
  const base = { generation: 3, busy: false, partial: "", waiting: [], label: "", folder: "/w", started: true, model: null, effort: null,
    lines: [{ who: "you", text: "Hi", files: [] }, { who: "zeca", text: "Hello", files: [] }] };
  let same = false;
  const sw = new ChatPanel({
    models: async () => [], pick: async () => ({}), saveDraft: async () => {}, keyboard() {},
    switchEngine: async (provider) => ({ ...base, provider, sameSession: same }),
  }, () => {});
  await tick();
  sw.toggle(true);
  sw.started = true;
  const notes = () => sw.messages.filter(m => m.who === "note").map(m => m.text);
  await sw.switchEngine("codex");
  assert.deepEqual(notes(), ["Codex continues this conversation from here, with what was said so far."]);
  same = true;
  await sw.switchEngine("claude");
  assert.deepEqual(notes(), [], "back to its own session with nothing new: no note");
}

console.log("check-chat-thread: the context meter follows the engine; edits show their diff and counts, the status line says what runs, turns say how long they ran, nodes are kept, ↑/↓ walk earlier messages, Edit puts the last back, Ctrl+F finds and steps, a subagent's steps sit in its row while the turn waits on it, a reply going on lets another conversation open; a send into a busy checkout waits and offers a new worktree, made only on a click; Continue in a new conversation links back and sends nothing; a reopening with another engine says so");
