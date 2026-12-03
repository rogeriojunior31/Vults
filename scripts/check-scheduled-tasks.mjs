// Settings' scheduled tasks (Lab `scheduled-tasks`): the list loads, fails with Try again, is
// empty, then lists tasks with their schedule in words, last result, switch, Run now and Delete
// (asked first); the form keeps what was typed when an add is refused. No browser.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; title = ""; value = ""; placeholder = ""; type = ""; maxLength = -1; parent = null;
  hidden = false; disabled = false; checked = false; tabIndex = 0;
  classList = {
    add: cls => { if (!this.classList.contains(cls)) this.className = `${this.className} ${cls}`.trim(); },
    remove: cls => { this.className = this.className.split(" ").filter(c => c !== cls).join(" "); },
    toggle() {}, contains: cls => this.className.split(" ").includes(cls),
  };
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  get isConnected() { let at = this; while (at.parent) at = at.parent; return at.tag === "root"; }
  append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
  replaceChildren(...nodes) { this.text = ""; for (const c of this.children) c.parent = null; this.children = []; this.append(...nodes); }
  addEventListener(event, fn) { (this.listeners[event] ??= []).push(fn); }
  fire(event, arg = {}) { for (const fn of this.listeners[event] ?? []) fn(arg); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  focus() {}
  closest() { return null; }
}
const nodes = element => [element, ...element.children.flatMap(nodes)];
globalThis.document = {
  createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; },
  body: new Element("body"), documentElement: new Element("html"),
};
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }), setTimeout, clearTimeout };

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/surfaces/settings/routines.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { routinesSection, scheduleWords, outcomeWords } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const text = node => node.textContent;
const find = (host, tag, words) => nodes(host).find(n => n.tag === tag && text(n) === words);
const said = [];
let reply = Promise.reject(new Error("offline"));
const task = {
  id: 7, name: "Daily review", profile: "custom-1", prompt: "Review.", folder: null, schedule: "daily 18:00",
  enabled: true, fullAccess: false, cardWaitMin: 15, nextMs: Date.UTC(2026, 11, 2, 21), lastMs: null,
  lastOutcome: "timed-out", lastDetail: null, running: false,
};
const specialists = [{ id: "custom-1", title: "Reviewer" }];
let addReply = () => Promise.reject("That specialist is unavailable.");
const api = {
  list: () => { said.push(["list"]); return reply; },
  add: t => { said.push(["add", t]); return addReply(); },
  enable: (id, on) => { said.push(["enable", id, on]); return Promise.resolve(); },
  runNow: id => { said.push(["run", id]); return Promise.resolve(); },
  remove: id => { said.push(["remove", id]); return Promise.resolve(); },
};

// Loading, then an error with Try again.
const host = routinesSection(api);
const parent = new Element("root");
parent.append(host);
assert.match(text(host), /Loading scheduled tasks/);
await settle();
assert.match(text(host), /Could not load the scheduled tasks\./);
reply = Promise.resolve({ tasks: [], specialists, switch: false });
find(host, "button", "Try again").fire("click");
await settle();
// Empty: says so, says the switch is off, offers the form.
assert.match(text(host), /No scheduled tasks yet\./);
assert.match(text(host), /Scheduled runs is off: tasks run only with Run now\./);
assert.ok(find(host, "h3", "New scheduled task"), "the form is there");

// An add with nothing typed is refused here, and nothing is sent.
find(host, "button", "Add task").fire("click");
await settle();
assert.match(text(host), /Give the task a name, a specialist and a prompt\./);
assert.ok(!said.some(s => s[0] === "add"));

// Typed, refused by the app: its sentence shows and what was typed stays.
const inputs = () => nodes(host).filter(n => n.tag === "input" || n.tag === "textarea" || n.tag === "select");
let [name, , prompt] = inputs();
name.value = "Daily review"; name.fire("input");
prompt.value = "Review today's changes."; prompt.fire("input");
const kind = inputs().find(n => n.tag === "select" && nodes(n).some(o => o.value === "weekdays"));
kind.value = "weekdays"; kind.fire("change");
find(host, "button", "Add task").fire("click");
await settle(); await settle();
assert.deepEqual(said.find(s => s[0] === "add")[1], {
  name: "Daily review", profile: "custom-1", prompt: "Review today's changes.", folder: null, schedule: "weekdays 09:00",
});
assert.match(text(host), /That specialist is unavailable\./);
[name, , prompt] = inputs();
assert.equal(name.value, "Daily review", "the name stays after a refusal");
assert.equal(prompt.value, "Review today's changes.", "the prompt stays after a refusal");

// Every N hours shows its own field and checks its range.
const every = inputs().find(n => n.tag === "select" && nodes(n).some(o => o.value === "every"));
every.value = "every"; every.fire("change");
const hours = inputs().find(n => n.type === "number");
assert.equal(hours.parent.hidden, false);
assert.equal(inputs().find(n => n.type === "time").parent.hidden, true);
hours.value = "30"; hours.fire("input");
find(host, "button", "Add task").fire("click");
await settle();
assert.match(text(host), /Choose from 1 to 24 hours\./);

// Accepted: the list reads again and the form is empty.
reply = Promise.resolve({ tasks: [task], specialists, switch: true });
addReply = () => Promise.resolve(7);
hours.value = "6"; hours.fire("input");
find(host, "button", "Add task").fire("click");
await settle(); await settle();
assert.equal(said.filter(s => s[0] === "add").at(-1)[1].schedule, "every 6h");
assert.equal(inputs()[0].value, "", "the form is cleared after an add");
assert.doesNotMatch(text(host), /Scheduled runs is off/);

// The task's row: who, when, its last result, its switch, Run now and Delete.
assert.match(text(host), /Daily review/);
assert.match(text(host), /Reviewer · Every day at 18:00 · Next run:/);
assert.match(text(host), /Last run stopped: nobody answered its card in time\./);
const toggle = nodes(host).find(n => n.tag === "input" && n.type === "checkbox");
assert.equal(toggle.getAttribute("aria-label"), "Run Daily review on its schedule");
toggle.checked = false; toggle.fire("change");
await settle();
assert.deepEqual(said.filter(s => s[0] === "enable").at(-1), ["enable", 7, false]);
find(host, "button", "Run now").fire("click");
await settle();
assert.deepEqual(said.filter(s => s[0] === "run").at(-1), ["run", 7]);
// Delete asks first: the first click removes nothing.
find(host, "button", "Delete").fire("click");
assert.ok(!said.some(s => s[0] === "remove"));
assert.match(text(host), /Deletes this task and its past runs\./);
find(host, "button", "Delete task").fire("click");
await settle();
assert.deepEqual(said.filter(s => s[0] === "remove").at(-1), ["remove", 7]);

// A run going now: Run now is off and the row says so.
reply = Promise.resolve({ tasks: [{ ...task, running: true }], specialists, switch: true });
host.reload();
await settle();
assert.equal(find(host, "button", "Run now").disabled, true);
assert.match(text(host), /Running now\./);
// No specialist yet: no form, a sentence that says why.
reply = Promise.resolve({ tasks: [], specialists: [], switch: true });
host.reload();
await settle();
assert.match(text(host), /Create a specialist first/);
assert.ok(!find(host, "h3", "New scheduled task"));

assert.equal(scheduleWords("weekdays 09:30"), "Weekdays at 09:30");
assert.equal(scheduleWords("every 1h"), "Every hour");
assert.equal(scheduleWords("every 6h"), "Every 6 hours");
assert.equal(outcomeWords("missed"), "Last run was missed: the computer was asleep or off.");
assert.equal(outcomeWords("refused"), "Last run did not start: Scheduled runs is off or its daily budget is spent.");
assert.equal(outcomeWords(null), "Not run yet.");
console.log("check-scheduled-tasks: loading, error and retry, empty, refused add keeps the draft, the row's switch, Run now and a confirmed Delete");
