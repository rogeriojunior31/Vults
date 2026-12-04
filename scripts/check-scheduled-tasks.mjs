// Scheduled tasks (Lab `scheduled-tasks`): Settings minimal list, Nest Specialists -> Scheduled tasks
// (list, 6-step editor, vulture override, Last runs, diffed full_access), Scheduled mark & Edit task. No browser.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; title = ""; value = ""; placeholder = ""; type = ""; maxLength = -1; parent = null;
  hidden = false; disabled = false; checked = false; tabIndex = 0; min = ""; max = ""; rows = 0; scrollTop = 0;
  classList = {
    add: cls => { if (!this.classList.contains(cls)) this.className = `${this.className} ${cls}`.trim(); },
    remove: cls => { this.className = this.className.split(" ").filter(c => c !== cls).join(" "); },
    toggle: (cls, force) => {
      const on = force === undefined ? !this.classList.contains(cls) : Boolean(force);
      if (on) this.classList.add(cls); else this.classList.remove(cls);
      return on;
    },
    contains: cls => this.className.split(" ").includes(cls),
  };
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  get isConnected() { let at = this; while (at.parent) at = at.parent; return at.tag === "root"; }
  append(...nodes) { for (const node of nodes) { if (!node) continue; node.parent = this; this.children.push(node); } }
  replaceChildren(...nodes) { this.text = ""; for (const c of this.children) c.parent = null; this.children = []; this.append(...nodes); }
  addEventListener(event, fn) { (this.listeners[event] ??= []).push(fn); }
  fire(event, arg = {}) {
    for (const fn of this.listeners[event] ?? []) fn({ preventDefault() {}, stopPropagation() {}, ...arg });
    if (event === "click" && this.tag === "button" && this.type === "submit" && !this.disabled) {
      let at = this.parent;
      while (at && at.tag !== "form") at = at.parent;
      at?.fire("submit");
    }
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  removeAttribute(name) { delete this.attributes[name]; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  querySelectorAll(sel) {
    const cls = sel.startsWith(".") ? sel.slice(1) : null;
    return nodes(this).slice(1).filter(n => cls ? n.classList.contains(cls) : n.tag === sel);
  }
  contains(node) { return nodes(this).includes(node); }
  matches(sel) { return sel.split(",").some(s => this.tag === s.trim()); }
  focus() {}
  closest() { return null; }
  click() { this.fire("click"); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 320, height: 120, right: 320, bottom: 120 }; }
  getContext(kind) {
    if (kind !== "2d") return null;
    return {
      fillStyle: "", globalAlpha: 1, imageSmoothingEnabled: false,
      clearRect() {}, fillRect() {}, drawImage() {}, save() {}, restore() {},
    };
  }
}
const nodes = element => [element, ...element.children.flatMap(nodes)];
const docListeners = {};
globalThis.document = {
  createElement: tag => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; },
  body: new Element("body"), documentElement: new Element("html"), activeElement: null, hidden: false,
  addEventListener(e, fn) { (docListeners[e] ??= []).push(fn); },
};
globalThis.document.activeElement = globalThis.document.body;
globalThis.window = {
  addEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }),
  setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {}, innerWidth: 1200, devicePixelRatio: 1,
};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "#ffffff" });
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.HTMLElement = Element;
globalThis.HTMLButtonElement = Element;
globalThis.HTMLInputElement = Element;
globalThis.HTMLTextAreaElement = Element;
globalThis.HTMLSelectElement = Element;
globalThis.HTMLCanvasElement = Element;
globalThis.CSS = { escape: s => s };

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundleModule = async (entry) => {
  const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
    write: false, minify: false, lib: { entry, formats: ["es"] },
  } });
  const chunk = bundles[0].output.find(part => part.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
};

const { routinesSection, scheduleWords, outcomeWords } = await bundleModule(`${root}src/surfaces/settings/routines.ts`);
const { createNestRoutines } = await bundleModule(`${root}src/surfaces/nest/routines.ts`);
const { scheduledBadge, scheduledBanner } = await bundleModule(`${root}src/chat/scheduled-mark.ts`);
const { createRecent } = await bundleModule(`${root}src/surfaces/nest/recent.ts`);
const { createProfiles } = await bundleModule(`${root}src/surfaces/nest/profiles.ts`);

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const text = node => node.textContent;
const find = (host, tag, words) => nodes(host).find(n => n.tag === tag && text(n) === words);

// 1. Settings minimal list.
{
  const said = [];
  let reply = Promise.reject(new Error("offline"));
  const task = {
    id: 7, name: "Daily review", profile: "custom-1", prompt: "Review.", folder: null, schedule: "daily 18:00",
    enabled: true, fullAccess: false, cardWaitMin: 15, species: null, look: null, runMode: "new",
    nextMs: Date.UTC(2026, 11, 2, 21), lastMs: null, lastOutcome: "timed-out", lastDetail: null, running: false,
  };
  const specialists = [{ id: "custom-1", title: "Reviewer", species: "aura", look: "none", engine: "Claude Code", access: "policies" }];
  let addReply = () => Promise.reject("That specialist is unavailable.");
  const api = {
    list: () => { said.push(["list"]); return reply; },
    add: t => { said.push(["add", t]); return addReply(); },
    enable: (id, on) => { said.push(["enable", id, on]); return Promise.resolve(); },
    runNow: id => { said.push(["run", id]); return Promise.resolve(); },
    remove: id => { said.push(["remove", id]); return Promise.resolve(); },
  };
  const host = routinesSection(api);
  new Element("root").append(host);
  assert.match(text(host), /Loading scheduled tasks/);
  await settle();
  assert.match(text(host), /Could not load the scheduled tasks\./);
  reply = Promise.resolve({ tasks: [], specialists, switch: false });
  find(host, "button", "Try again").fire("click");
  await settle();
  assert.match(text(host), /No scheduled tasks yet\./);
  assert.match(text(host), /Scheduled runs is off: tasks run only with Run now\./);
  find(host, "button", "Add task").fire("click");
  await settle();
  assert.match(text(host), /Give the task a name, a specialist and a prompt\./);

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
  assert.equal(name.value, "Daily review");
  assert.equal(prompt.value, "Review today's changes.");

  const every = inputs().find(n => n.tag === "select" && nodes(n).some(o => o.value === "every"));
  every.value = "every"; every.fire("change");
  const hours = inputs().find(n => n.type === "number");
  hours.value = "30"; hours.fire("input");
  find(host, "button", "Add task").fire("click");
  await settle();
  assert.match(text(host), /Choose from 1 to 24 hours\./);

  reply = Promise.resolve({ tasks: [task], specialists, switch: true });
  addReply = () => Promise.resolve(7);
  hours.value = "6"; hours.fire("input");
  find(host, "button", "Add task").fire("click");
  await settle(); await settle();
  assert.equal(said.filter(s => s[0] === "add").at(-1)[1].schedule, "every 6h");
  assert.match(text(host), /Reviewer · Every day at 18:00 · Next run:/);
  assert.match(text(host), /Last run stopped: nobody answered its card in time\./);
  const toggle = nodes(host).find(n => n.tag === "input" && n.type === "checkbox");
  toggle.checked = false; toggle.fire("change");
  await settle();
  assert.deepEqual(said.filter(s => s[0] === "enable").at(-1), ["enable", 7, false]);
  find(host, "button", "Run now").fire("click");
  await settle();
  assert.deepEqual(said.filter(s => s[0] === "run").at(-1), ["run", 7]);
  find(host, "button", "Delete").fire("click");
  assert.ok(!said.some(s => s[0] === "remove"));
  find(host, "button", "Delete task").fire("click");
  await settle();
  assert.deepEqual(said.filter(s => s[0] === "remove").at(-1), ["remove", 7]);
}

assert.equal(scheduleWords("weekdays 09:30"), "Weekdays at 09:30");
assert.equal(scheduleWords("weekly mon,thu 09:00"), "Every Monday, Thursday at 09:00");
assert.equal(scheduleWords("every 1h"), "Every hour");
assert.equal(scheduleWords("every 6h"), "Every 6 hours");
assert.equal(outcomeWords("missed"), "Last run was missed: the computer was asleep or off.");
assert.equal(outcomeWords("refused"), "Last run did not start: Scheduled runs is off or its daily budget is spent.");
assert.equal(outcomeWords(null), "Not run yet.");

// 2. Nest Specialists -> Scheduled tasks (S10): list, 6-step editor, vulture override, Last runs, diffed full_access.
{
  const ops = [];
  const specialists = [
    { id: "developer", title: "Developer", species: "atratus", look: "none", engine: "Claude Code", access: "policies" },
    { id: "reviewer", title: "Reviewer", species: "aura", look: "crown", engine: "Codex", access: "full" },
  ];
  const tasks = [
    {
      id: 11, name: "Nightly check", profile: "reviewer", prompt: "Inspect diff.", folder: null,
      schedule: "weekly mon 09:00", enabled: true, fullAccess: false, cardWaitMin: 15,
      species: "papa", look: "sunglasses", runMode: "continue",
      nextMs: Date.now() + 3_600_000, lastMs: Date.now() - 60_000, lastOutcome: "done", lastDetail: null, running: false,
    },
  ];
  let listReply = Promise.reject(new Error("down"));
  const openedConversations = [];
  const counts = [];
  const nestApi = {
    list: () => listReply,
    add: payload => { ops.push(["add", payload]); return Promise.resolve(12); },
    update: (id, payload) => { ops.push(["update", id, payload]); return Promise.resolve(); },
    enable: (id, on) => { ops.push(["enable", id, on]); return Promise.resolve(); },
    runNow: id => { ops.push(["runNow", id]); return Promise.resolve(); },
    remove: id => { ops.push(["remove", id]); return Promise.resolve(); },
    runs: id => {
      ops.push(["runs", id]);
      return Promise.resolve([
        { id: 90, task: id, plannedMs: null, startedMs: Date.now() - 5_000, endedMs: Date.now(), outcome: "done", detail: null, conversation: 55, profile: "reviewer" },
      ]);
    },
    fullAccessPreview: (id, enable) => {
      ops.push(["preview", id, enable]);
      return Promise.resolve({
        diff: "--- scheduled-task/11\n+++ scheduled-task/11\n@@ -1,4 +1,4 @@\n-full_access: false\n+full_access: true",
        fingerprint: "fp-123",
      });
    },
    fullAccessApply: (id, enable, fp) => {
      ops.push(["apply", id, enable, fp]);
      tasks[0].fullAccess = enable;
      return Promise.resolve();
    },
    openConversation: (profile, id) => { openedConversations.push([profile, id]); return Promise.resolve(); },
    openSettings: () => ops.push(["settings"]),
    back: () => ops.push(["back"]),
    onCount: c => counts.push(c),
  };

  const view = createNestRoutines(nestApi);
  new Element("root").append(view.element);
  view.open();
  await settle();
  assert.match(text(view.element), /Could not load the scheduled tasks\./);

  listReply = Promise.resolve({ tasks, specialists, switch: false });
  find(view.element, "button", "Try again").fire("click");
  await settle();
  assert.equal(counts.at(-1), 1);
  assert.match(text(view.element), /Nightly check/);
  assert.match(text(view.element), /Every Monday at 09:00/);
  assert.match(text(view.element), /Continues last conversation/);
  const bird = view.element.querySelector(".routine-bird");
  assert.equal(bird.dataset.species, "papa");
  assert.equal(bird.dataset.look, "sunglasses");

  // Expand Last runs and open conversation.
  find(view.element, "button", "Last runs").fire("click");
  await settle();
  assert.match(text(view.element), /Finished/);
  find(view.element, "button", "Open conversation").fire("click");
  assert.deepEqual(openedConversations, [["reviewer", 55]]);

  // New scheduled task in 6-step order with custom bird + card wait + continue mode.
  find(view.element, "button", "New scheduled task").fire("click");
  const allText = text(view.element);
  for (const heading of ["1. What", "2. When", "3. Who does it", "4. The vulture", "5. Each run", "6. If it needs you"]) {
    assert.ok(allText.includes(heading), `missing section ${heading}`);
  }
  const controls = () => nodes(view.element).filter(n => ["input", "textarea", "select"].includes(n.tag));
  controls()[0].value = "Morning sweep"; controls()[0].fire("input");
  controls()[1].value = "Summarize PRs."; controls()[1].fire("input");
  // Switch specialist to Developer (policies access) -> capped, no full access opt-in button.
  const whoSel = controls().find(n => n.tag === "select" && nodes(n).some(o => o.value === "reviewer"));
  whoSel.value = "developer"; whoSel.fire("change");
  assert.match(text(view.element), /Runs with Your policies/);
  assert.ok(!find(view.element, "button", "Allow full access for this task"));

  // Customize vulture species -> preview updates and overrides only this task.
  const speciesSel = controls().find(n => n.tag === "select" && nodes(n).some(o => o.value === "papa"));
  speciesSel.value = "papa"; speciesSel.fire("change");
  const previewBox = view.element.querySelector(".routine-vulture-preview");
  assert.equal(previewBox.dataset.species, "papa");
  assert.match(text(view.element), /Custom bird for this task only\./);

  const runModeSel = controls().find(n => n.tag === "select" && nodes(n).some(o => o.value === "continue"));
  runModeSel.value = "continue"; runModeSel.fire("change");
  const waitInput = controls().find(n => n.type === "number" && n.max === "1440");
  waitInput.value = "45"; waitInput.fire("input");

  find(view.element, "button", "Create task").fire("click");
  await settle();
  const created = ops.find(o => o[0] === "add")[1];
  assert.deepEqual(created, {
    name: "Morning sweep",
    profile: "developer",
    prompt: "Summarize PRs.",
    folder: null,
    schedule: "daily 09:00",
    cardWaitMin: 45,
    species: "papa",
    look: null,
    runMode: "continue",
  });

  // Edit task + diffed full_access preview/apply (only when specialist has Full access).
  view.open(11);
  await settle();
  assert.ok(find(view.element, "h2", "Edit scheduled task"));
  find(view.element, "button", "Allow full access for this task").fire("click");
  await settle();
  assert.deepEqual(ops.find(o => o[0] === "preview"), ["preview", 11, true]);
  assert.match(text(view.element), /-full_access: false/);
  assert.match(text(view.element), /\+full_access: true/);
  find(view.element, "button", "Confirm full access").fire("click");
  await settle();
  assert.deepEqual(ops.find(o => o[0] === "apply"), ["apply", 11, true, "fp-123"]);
  assert.match(text(view.element), /Runs with Full access/);
}

// 3. Specialists header button (clock icon + task count), Scheduled mark & Edit task (S11).
{
  const origin = { taskId: 11, taskName: "Nightly check", schedule: "weekly mon 09:00" };
  const badge = scheduledBadge(origin);
  assert.match(text(badge), /Scheduled/);
  assert.equal(badge.title, 'Sent by "Nightly check", Every Monday at 09:00');

  let editedTask = null;
  const banner = scheduledBanner(origin, id => { editedTask = id; });
  assert.match(text(banner), /Sent by "Nightly check", Every Monday at 09:00/);
  find(banner, "button", "Edit task").fire("click");
  assert.equal(editedTask, 11);

  const recent = createRecent({
    list: () => Promise.resolve([
      { id: 55, title: "Nightly check", provider: "claude", label: "Claude Code", folder: null, updatedMs: Date.now(), current: false, schedule: origin },
    ]),
    open: () => {}, fresh: () => {}, busy: () => false,
  });
  recent.refresh();
  await settle();
  assert.match(text(recent.element), /Scheduled/);

  const profiles = createProfiles(
    () => Promise.resolve([{
      id: "reviewer", revision: 1, title: "Reviewer", about: "Reviews.", species: "aura", look: "none",
      instructions: "Review.", built_in: true, skills: [], skill_catalog: [], access: "full",
      state: { version: 1, defaults: { executor: "claude", model: null, effort: null }, archived: false },
      github: { version: 0, enabled: false, repository: "", host: "", account: "" }, connector_snapshots: {}, providers: [],
    }]),
    () => {}, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    {
      labOn: () => true,
      list: () => Promise.resolve({
        tasks: [{
          id: 11, name: "Nightly check", profile: "reviewer", prompt: "Inspect.", folder: null,
          schedule: "daily 09:00", enabled: true, fullAccess: false, cardWaitMin: 15,
          species: null, look: null, runMode: "new", nextMs: null, lastMs: null, lastOutcome: null, lastDetail: null, running: false,
        }],
        specialists: [{ id: "reviewer", title: "Reviewer", species: "aura", look: "none", engine: "Claude Code", access: "full" }],
        switch: true,
      }),
      add: async () => 1, update: async () => {}, enable: async () => {}, runNow: async () => {}, remove: async () => {},
      runs: async () => [], fullAccessPreview: async () => ({ diff: "", fingerprint: "" }), fullAccessApply: async () => {},
    },
  );
  new Element("root").append(profiles.element);
  profiles.visible(true);
  await settle(); await settle();
  const headerBtn = profiles.element.querySelector(".agent-routines-open");
  assert.ok(headerBtn, "Specialists header has Scheduled tasks button when Lab is enabled");
  assert.match(text(headerBtn), /Scheduled tasks1/);
  headerBtn.fire("click");
  await settle();
  assert.match(text(profiles.element), /Prompts your specialists run on a schedule/);
}

console.log("check-scheduled-tasks: Settings + Specialists Scheduled tasks, vulture override, diffed full_access, Scheduled mark and Edit task");
