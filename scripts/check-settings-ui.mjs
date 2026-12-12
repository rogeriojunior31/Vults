// Exercise the real Settings entry with local native responses; no browser server or writes.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { spawnSync } from "node:child_process";
const initialRoute = process.env.VULTS_SETTINGS_INITIAL_ROUTE ?? "";
// Settings tells the platform by the user agent; the run plays Windows while its bindings exist.
Object.defineProperty(globalThis.navigator, "userAgent", { configurable: true, get: () => globalThis.settingsTestWindowsBindings ? "Mozilla/5.0 (Windows NT 10.0)" : "Mozilla/5.0 (X11; Linux x86_64)" });
if (initialRoute) globalThis.settingsTestWindowsBindings = { requested: {}, defaults: {}, active: {}, conflicts: [] };
const nodes = node => [node, ...node.children.flatMap(nodes)];
class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; value = ""; open = false; disabled = false; scrollTop = 0; selectionStart = null; selectionEnd = null;
  constructor(tag) { this.tagName = tag.toUpperCase(); }
  classList = {
    contains: name => this.className.split(" ").includes(name),
    add: name => { if (!this.classList.contains(name)) this.className += ` ${name}`; },
    remove: name => { this.className = this.className.split(" ").filter(v => v !== name).join(" "); },
    toggle: (name, on = !this.classList.contains(name)) => this.classList[on ? "add" : "remove"](name),
  };
  set textContent(text) { this.replaceChildren(); this.text = text; }
  get textContent() { return (this.text ?? "") + this.children.map(n => n.textContent).join(""); }
  append(...children) { for (const node of children) { node.remove(); node.parentElement = this; this.children.push(node); if (this.tagName === "SELECT" && node.tagName === "OPTION" && (node.selected || this.children.length === 1)) this.value = node.value; } }
  prepend(...children) { this.replaceChildren(...children, ...this.children); }
  replaceChildren(...children) { this.text = ""; for (const n of this.children) n.parentElement = null; this.children = []; this.append(...children); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(n => n !== this); }
  before(...children) { this.parentElement?.append(...children); }
  after(...children) { this.parentElement?.append(...children); }
  contains(node) { return nodes(this).includes(node); }
  matches(selector) {
    return selector.split(",").some(part => {
      const s = part.trim();
      const attr = s.match(/\[([^=\]]+)(?:="([^"]*)")?\]/);
      if (attr) {
        const val = attr[1].startsWith("data-") ? this.dataset[attr[1].slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] : this.attributes[attr[1]];
        if (attr[2] !== undefined ? val !== attr[2] : val === undefined) return false;
      }
      const plain = s.replace(/\[[^\]]*\]/g, "");
      const [tag, ...classes] = plain.split(".");
      return (!tag || this.tagName === tag.toUpperCase()) && classes.every(c => this.classList.contains(c));
    });
  }
  querySelectorAll(selector) { return nodes(this).slice(1).filter(n => n.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  setAttribute(name, value) { this.attributes[name] = value; }
  get isConnected() { return this === document.body || !!this.parentElement?.isConnected; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  removeAttribute(name) { delete this.attributes[name]; }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; }
  addEventListener(name, fn) { (this.listeners[name] ??= []).push(fn); }
  dispatchEvent(event) { this.fire(event.type); return true; }
  fire(name, event = {}) { for (const fn of this.listeners[name] ?? []) fn({ target: this, preventDefault() {}, stopPropagation() {}, ...event }); }
  focus() { document.activeElement = this; }
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  getContext() { return { clearRect() {}, fillRect() {} }; }
}
let diagnosticReads = 0, micStartReady;
const stoppedMics = [];
let initialSettingsReady;
const initialSettings = new Promise(resolve => { initialSettingsReady = resolve; });
const pendingErases = [];
const microphoneReads = [];
const pendingShortcutOpens = [];
const pendingSettings = [];
const pendingBudgets = [];
let budgetReads = 0;
let holdSettings = false;
const root = new Element("div"), events = {}, writes = [], routes = [];
// Settings → Machines: what the app would answer, and every machine command asked of it.
const machineCalls = [];
let machinesView = { wsl: "ready", build: "1.4.0", distros: [] };
// A distro's agents: what its bridge would answer, every call that names a machine, and the
// machine each of this computer's own installer calls named (none).
const agentCalls = [], localInstallMachines = [];
const distroAgents = { present: ["claude"], login: true, installed: new Set(), outdated: new Set(), fail: {} };
// What Settings lists of other machines: their Always rules among this computer's, their
// project choices, and a distro's doctor rows.
let rulesView = [], machineProjectsView = [];
const doctorRow = (id, name, path, version, hooks) => ({ id, name, command: id, path, version, update: null, hooks,
  permissions: "card", questions: "card", diffs: "numbered", stop: "interrupt", sandbox: "no", starts: true });
const distroStatus = agent => ({ agent, installed: distroAgents.installed.has(agent), outdated: distroAgents.outdated.has(agent),
  hookReady: true, hookPath: "/home/dev/.vults/bin/vults-hook", configPath: `/home/dev/.${agent}/settings.json`, otherHookPath: null,
  error: null, installBlocked: null, codex: null, statusLine: agent === "claude" ? "theirs" : null });
const distroAnswer = (name, args) => {
  agentCalls.push([name, ...args]);
  if (distroAgents.fail[name]) throw new Error(distroAgents.fail[name]);
  switch (name) {
    case "machineAgents": return { present: distroAgents.present, login: distroAgents.login, unavailable: distroAgents.unavailable ?? [] };
    case "machineDoctor": return [doctorRow("claude", "Claude Code", "~/.local/bin/claude", "2.1.332 (Claude Code)", "missing"), doctorRow("codex", "Codex", null, null, "missing")];
    case "installStatus": return distroStatus(args[0]);
    case "installPreview": return { diff: `--- /home/dev/.${args[0]}/settings.json\n+ '/home/dev/.vults/bin/vults-hook' --agent ${args[0]} Stop`, fingerprint: "f00d" };
    case "installApply":
      distroAgents.installed[args[1] ? "add" : "delete"](args[0]);
      distroAgents.outdated.delete(args[0]);
      return `/home/dev/.${args[0]}/settings.json.bak-20261201-000000Z`;
  }
};
root.id = "settings";
globalThis.document = { body: new Element("body"), documentElement: new Element("html"),
  getElementById: () => root, createElement: tag => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: text => { const n = new Element("text"); n.textContent = text; return n; },
  addEventListener() {}, dispatchEvent() {}, hidden: false,
};
document.body.append(root);
const widthStorage = new Map(), windowEvents = {};
globalThis.localStorage = { getItem: key => widthStorage.get(key) ?? null, setItem: (key, value) => widthStorage.set(key, value) };
globalThis.window = { setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {}, addEventListener(name, fn) { (windowEvents[name] ??= []).push(fn); } };
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
globalThis.location = { hash: initialRoute ? `#${initialRoute}` : "#general" };
globalThis.HTMLButtonElement ??= Element; globalThis.HTMLCanvasElement ??= Element;
globalThis.Option = class extends Element {
  constructor(label, value, _default, selected) { super("option"); this.textContent = label; this.value = value; this.selected = selected; }
};
const settings = { dictationCommands: true, dictationCommandChat: false, dictationVocabulary: true, dictationProjectVocabulary: true, dictationMusic: "lower", dictationCancelByVoice: true, dictationSpokenCode: true, dictationCutRepeats: true, dictationRetryBase: true, dictationMicrophone: null, dictationInsert: false, dictationInsertAvailable: true, dictationWayland: true, dictationKeep: "30", dictationCaption: true, dictationSound: true, dictationDoubleTap: true, dictationSpaceLock: true, dictationEscapeCancel: true, sounds: true, volume: 50, foldAfter: 15, lang: "en", language: null, zeca: true,
  zecaSpecies: "atratus", zecaLook: "auto", flock: "brazil", nativeChat: true, chatAccess: "ask", chatWorkLog: "all", memory: true,
  presence: "island", settingsPath: "/home/example/settings.json", dataPath: "/home/example/vults" };
globalThis.settingsTestBridge = new Proxy({}, { get: (_obj, name) => {
  if (name.startsWith("on")) return cb => { events[name] = cb; };
  return async (...args) => {
    if (globalThis.failReads?.has(name)) throw new Error("simulated failure");
    switch (name) {
      case "appSettings": return initialSettings;
      // A fresh install's values; "sounds" differs from the test's, so its row offers Restore default.
      case "settingsDefaults": return { sounds: true, dictationCaption: true };
      case "windowsShortcuts": return globalThis.settingsTestWindowsBindings ?? null;
      case "questionInstallStatus": return [];
      case "userCasts": return [];
      case "dictationMicrophones": return new Promise((resolve, reject) => microphoneReads.push({ resolve, reject }));
      case "dictationClear": writes.push([name]); return new Promise((resolve, reject) => pendingErases.push({ resolve, reject }));
      case "openShortcutSettings": writes.push([name]); return new Promise((resolve, reject) => pendingShortcutOpens.push({ resolve, reject }));
      case "setDictationInsert": writes.push([name, ...args]); return null;
      case "retryDictationPermission": writes.push([name]); return;
      case "dictationMicStart": return new Promise(resolve => { micStartReady=resolve; });
      case "dictationMicStop": stoppedMics.push(args[0]); return;
      case "dictationDoctor": diagnosticReads++; return { system: { host: null, device: null, rate: null, session: "unknown", shortcuts: "unavailable", keyboard: "off", kwin: "unverified", gpu: false, vad: false }, counters: { loops: 0, retries: 0, copied: 0 }, timings: null };
      case "dictationStatus": return null;
      case "dictationPermission": return "off";
      case "setDictationCommands": case "setDictationMusic": case "setDictationProcessing": case "setDictationMicrophone": case "setDictationGesture": case "setTheme": case "setWidget": case "setPresence": case "setSounds": case "setDictationKeep":
        writes.push([name, ...args]);
        if (holdSettings) return new Promise((resolve, reject) => pendingSettings.push({ resolve, reject }));
        return;
      case "spendToday": budgetReads++; return { usd: 1, tokens: 100, budget: 2, subscription: true };
      case "budgetSet": writes.push([name, ...args]); return new Promise((resolve, reject) => pendingBudgets.push({ resolve, reject }));
      case "nestIsFull": return false;
      case "agentsDoctor": return [doctorRow("claude", "Claude Code", "/usr/bin/claude", "2.1.337 (Claude Code)", "ok")];
      case "monitors": case "policiesList": case "nestAudit": return [];
      case "rulesList": return rulesView;
      case "machineProjectsList": return machineProjectsView;
      case "machineDoctor": return distroAnswer(name, args);
      case "machineGh":
        machineCalls.push([name, ...args]);
        machinesView = { ...machinesView, distros: machinesView.distros.map(d => ({ ...d, gh: d.machine === args[0] ? args[1] : args[1] ? false : d.gh })) };
        return machinesView;
      case "machineGlab":
        machineCalls.push([name, ...args]);
        machinesView = { ...machinesView, distros: machinesView.distros.map(d => ({ ...d, glab: d.machine === args[0] ? args[1] : args[1] ? false : d.glab })) };
        return machinesView;
      case "projectSet": writes.push([name, ...args]); return;
      case "connectorsStatus": return [{ id: "github", enabled: false, lastOk: null, error: null, watching: 0, overBudget: false, account: "maintainer", host: "github.com" }, { id: "gitlab", enabled: false, lastOk: null, error: null, watching: 0, overBudget: false, account: "reviewer", host: "gitlab.com" }];
      case "projectPrefs": return {};
      case "machineAgents": return distroAnswer(name, args);
      case "installStatus":
        if (args[1]) return distroAnswer(name, args);
        localInstallMachines.push(args[1]);
        return { installed: false, hookReady: true, statusLine: "ours", configPath: "/home/example/agent.json" };
      case "installPreview": case "installApply":
        if (args.at(-1)?.startsWith?.("wsl:")) return distroAnswer(name, args);
        localInstallMachines.push(args.at(-1));
        writes.push([name, ...args]);
        return {};
      case "apiProviders": return { selected: "example", providers: [{ id: "example", label: "Example", local: false, hasKey: false }] };
      case "providerSnapshots": case "providerRecheck": return [];
      case "routinesList": return { tasks: [], specialists: [{ id: "zeca", title: "Zeca", species: "atratus", look: "none", engine: "Claude Code", access: "ask" }], switch: false };
      case "setRoutines": writes.push([name, ...args]); return;
      case "webSettings": return { on: false, engine: "brave", hasKey: false };
      case "commandCheck": return { status: "parsed", actions: [{ action: "focus", target: "api", value: null, status: "recognized", candidates: [] }] };
      case "voiceStatus": return { ready: globalThis.settingsTestVoiceReady ?? false, models: [
        {id:"base",label:"Base: fast, but weak outside English",size:60000000,installed:false},
        {id:"small",label:"Small: good in Portuguese and other languages",size:190000000,installed:false},
        {id:"turbo",label:"Large v3 Turbo: the most accurate; best with a GPU",size:574000000,installed:false}], downloading: [], language: null };
      case "phoneSettings": return { on: false, transport: "relay", relay: null, devices: [] };
      case "activity": return { history: true };
      case "openNest": routes.push(args[0]); return;
      case "closeSettings": routes.push("closed"); return;
      case "machinesList": case "machineEnable": case "machineDisable": case "machineRetry": case "machineForget":
        machineCalls.push([name, ...args]); return machinesView;
      case "diagnosticReport": return "Vults 0.0.0\nSystem: linux x86_64\n";
      default:
        if (/^(set|installApply|installPreview|apiKey|phonePair|clear|ruleRemove)/.test(name)) writes.push([name, ...args]);
        return {};
    }
  };
} });
const ui = fileURLToPath(new URL("../ui/", import.meta.url));
const bundle = await build({ configFile: false, root: ui, logLevel: "silent", plugins: [{
  name: "settings-native-mock", enforce: "pre", resolveId(id) {
    if (/\/bridge(?:\.ts)?$/.test(id)) return "\0settings-bridge";
    if (id.endsWith("/windows-shortcuts")) return "\0settings-windows-shortcuts";
    if (id.endsWith("/nest/head")) return "\0settings-head";
    if (id === "@tauri-apps/api/app") return "\0settings-version";
  }, load(id) {
    if (id === "\0settings-bridge") return "export const Bridge = globalThis.settingsTestBridge;";
    if (id === "\0settings-windows-shortcuts") return `
      import { createWindowsShortcuts as production } from ${JSON.stringify(`${ui}src/surfaces/settings/windows-shortcuts.ts`)};
      export const createWindowsShortcuts = (...args) => {
        const controller = production(...args);
        globalThis.settingsTestWindowsController = controller;
        return controller;
      };`;
    if (id === "\0settings-version") return 'export const getVersion = async () => "test";';
    if (id === "\0settings-head") return `
      const noop = () => {};
      export const createNestHead = actions => { globalThis.settingsHeadActions = actions; return ({ elements: [], set: id => { globalThis.settingsSelectedTab = id; }, setZeca: noop, setSound: noop, setFull: noop, setCounts: noop, relabel: noop }); };
      export const createNestFoot = () => ({ element: document.createElement("footer"), setZeca: noop, setSpecies: noop, setTerminal: noop, relabel: noop });
      export const tabByKey = () => null;`;
  },
}], build: { write: false, minify: false, lib: { entry: `${ui}src/surfaces/settings/main.ts`, formats: ["es"] } } });
const chunk = bundle[0].output.find(p => p.type === "chunk");
await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const tick = () => new Promise(resolve => setImmediate(resolve));
events.onSettings({ dictationCommands: false, dictationCommandChat: true, dictationVocabulary: false, dictationProjectVocabulary: false, dictationMusic: "leave", dictationCancelByVoice: false, dictationSpokenCode: false, dictationCutRepeats: false, dictationRetryBase: false, dictationMicrophone: "Disconnected mic", dictationInsert: true, dictationDoubleTap: false, dictationSpaceLock: false, dictationEscapeCancel: false });
initialSettingsReady(settings);
await tick();
if (initialRoute) {
  if (initialRoute === "chatmemory") {
    assert.equal(document.activeElement.dataset.chatSection,"memory","A cold Memory link focuses the existing section");
    assert.equal(location.hash.replace(/^#/,""),"chatmemory");
  } else assert.equal(root.querySelector('[data-dictation-section="commands"]')?.open, true,
      "A cold command-settings link opens its disclosure before any settings event");
  assert.equal(writes.length, 0, "Opening a linked preference never grants a capability");
  console.log("check-settings-ui: cold preference link opens its exact destination without writes");
  process.exit(0);
}
const page = () => root.querySelector("main.page");
const nav = label => root.querySelectorAll("button.nav").find(n => n.textContent === label);
const go = async label => {
  if (label === "Dictation") events.onSettingsSection("dictation");
  else { if (!nav(label)) events.onSettingsSection("general"); await tick(); nav(label).fire("click"); }
  await tick();
};
const dictationPage = async id => {
  events.onSettingsSection(`dictation${id}`); await tick();
};
const detail = label => page().querySelectorAll("details").find(n => n.dataset.setting === label);
const button = label => page().querySelectorAll("button").find(n => n.textContent === label);
assert.equal(root.querySelector(".page-kicker"), null, "Settings is not repeated above the page title");
// Scheduled tasks is a page of its own, no Lab: its switch, then the Room's list ready to add one.
await go("Scheduled tasks");
await tick();
assert.ok(page().textContent.includes("Scheduled runs"), "Settings → Scheduled tasks has the switch that lets runs start");
assert.ok(page().textContent.includes("No scheduled tasks yet."), "The list is the Room's, with its templates to start from");
assert.ok(page().textContent.includes("Morning PR brief"), "A template is one click from a new task");
assert.ok(!page().textContent.includes("Back to specialists"), "No Back to a Specialists page Settings does not have");
assert.ok(!page().textContent.includes("Settings → Labs"), "Scheduled tasks no longer points to Labs");
console.log("check-settings-ui: Scheduled tasks is a Settings page with its switch and the Room's list and templates");
await go("Flock");
assert.equal(detail("The flock draws from").open, false);
detail("The flock draws from").open = true;
page().scrollTop = 125;
events.onSettings({ sounds: false });
assert.equal(detail("The flock draws from").open, true);
assert.equal(page().scrollTop, 125);
await go("Agents");
// One list for agents and API providers: an item shows its own detail, and nothing changes until a choice is clicked.
const listItem = setting => page().querySelectorAll("button.provider-item").find(b => b.dataset.setting === setting);
listItem("agent:claude").fire("click"); await tick();
detail("What it can do").open = true;
events.onSettings({ sounds: true });
assert.equal(detail("What it can do").open, true, "An agent's capabilities stay open across a refresh");
detail("What it can do").open = false;
listItem("provider:example").fire("click"); await tick();
assert.ok(!writes.some(w => w[0] === "apiProviderSet"), "Looking at a provider does not choose it");
const key = page().querySelectorAll("input").find(n => n.type === "password" && n.dataset.setting.startsWith("Example API key"));
assert.ok(key, "The existing key control remains available");
key.value = "unsaved-example"; key.focus(); key.setSelectionRange(3, 9);
events.onSettings({ sounds: true });
assert.equal(document.activeElement.value, "unsaved-example", "An unrelated refresh preserves the focused draft");
assert.equal(document.activeElement.selectionStart, 3);
assert.equal(document.activeElement.selectionEnd, 9);
const beforeMemoryNavigation = writes.length;
events.onSettingsSection("chatmemory");await tick();
assert.equal(location.hash,"chatmemory");
assert.equal(document.activeElement.dataset.chatSection,"memory","A memory link focuses the existing Memory section");
events.onSettings({sounds:false});await tick();
assert.equal(document.activeElement.dataset.chatSection,"memory","Settings refresh retains focus on the linked heading");
assert.ok(button("Back to Chat"));button("Back to Chat").fire("click");
assert.equal(routes.at(-1),"memory");
routes.pop();
assert.equal(writes.length,beforeMemoryNavigation,"Memory deep links never enable or save a preference");
console.log("check-settings-ui: Memory deep link selects/focuses the existing section and returns to Nest without writes");
await go("Flock");
assert.equal(detail("The flock draws from").open, true, "Disclosures stay open across navigation");
await go("Agents");
listItem("agent:claude").fire("click"); await tick();
assert.equal(detail("What it can do").open, false, "What an agent can do is disclosed on demand");
await go("Usage and budget");
assert.equal(page().querySelector(".week"), null);
assert.equal(page().querySelector(".activity-grid"), null, "Settings does not duplicate the weekly dashboard");
assert.ok(page().textContent.includes("Keep a history"));
button("Open Activity in the Nest").fire("click"); await tick();
assert.deepEqual(routes, ["week"]);
button("Clear history…").fire("click");
assert.ok(page().textContent.includes("This can't be undone."));
button("Cancel").fire("click");
assert.deepEqual(writes, [], "Navigation, disclosures, draft restoration and cancel never write settings or clear history");
for (const label of ["Zeca", "General", "Appearance", "Island", "Sound and notifications", "Keyboard shortcuts", "Dictation", "Approvals", "Projects", "Repositories and issues", "Phone", "Flock", "Labs", "About"]) {
  await go(label);
  assert.equal(page().querySelectorAll("h1").length, 1, `${label} keeps one page heading`);
  assert.ok(page().querySelector(".settings-heading"));
}
await go("Repositories and issues");
assert.ok(page().textContent.includes("Last successful GitHub CLI account: maintainer on github.com."), "GitHub settings identify the last successful account and host from the connector poll");
const gitlabCard = page().querySelectorAll("section.card").find(card => card.querySelector(".card-title")?.textContent === "GitLab");
assert.ok(gitlabCard, "GitLab is an explicit registered connector");
assert.equal(gitlabCard.querySelector("input").checked, false);
assert.ok(gitlabCard.textContent.includes("glab auth login --hostname gitlab.com"));
assert.ok(gitlabCard.textContent.includes("Last successful GitLab CLI account: reviewer on gitlab.com."));
assert.deepEqual(writes, []);
console.log("check-settings-ui: every page, single headings, disclosed diagnostics/shortcuts, retained scroll/focus/draft, Activity routing and explicit history confirmation");

await go("Sound and notifications");
const soundsRow = () => page().querySelectorAll(".row").find(n => n.querySelector(".row-title")?.textContent === "Play sounds");
{
  await go("Sound and notifications");
  const input = soundsRow().querySelector("input");
  const reset = soundsRow().querySelector(".reset-default");
  assert.equal(input.checked, false, "the test starts with sounds off");
  assert.ok(reset && !reset.hidden, "A row whose value differs from a fresh install's offers Restore default");
  assert.equal(reset.getAttribute("aria-label"), "Restore the default of Play sounds");
  const before = writes.length;
  reset.fire("click"); await tick();
  assert.deepEqual(writes.slice(before)[0], ["setSounds", true], "Restore default saves through the row's own control");
  assert.ok(reset.hidden, "and goes away once the value is the default");
  writes.length = before;
}
const soundsControl = () => soundsRow().querySelector("input");
holdSettings = true;
const oldSound = soundsControl().checked;
soundsControl().checked = !oldSound; soundsControl().fire("change"); await tick();
assert.equal(pendingSettings.length, 1);
assert.equal(soundsControl().disabled, true);
assert.ok(soundsRow().textContent.includes("Saving"));
events.onSettings({ volume: 60 });
assert.equal(soundsControl().disabled, true, "A settings refresh cannot unlock a pending write");
assert.equal(soundsControl().checked, !oldSound, "A pending choice stays visible through repaint");
soundsControl().fire("change"); await tick(); assert.equal(pendingSettings.length, 1);
pendingSettings[0].reject(new Error("Cannot write settings")); await tick();
assert.equal(soundsControl().disabled, false);
assert.equal(soundsControl().checked, oldSound);
assert.ok(soundsRow().textContent.includes("Your previous choice is restored"));
soundsControl().checked = !oldSound; soundsControl().fire("change"); await tick();
pendingSettings[1].resolve(); await tick();
assert.equal(soundsControl().disabled, false);
assert.ok(soundsRow().textContent.includes("Saved."));
console.log("check-settings-ui: localized saving/saved/failure, rollback and pending guard across row repaint");

const rowNamed = name => page().querySelectorAll(".row").find(n => n.querySelector(".row-title")?.textContent === name);
await go("Island");
const presenceButtons = () => rowNamed("Presence").querySelectorAll("button");
presenceButtons().find(n => n.textContent === "Panel").fire("click"); await tick();
assert.equal(presenceButtons().find(n => n.textContent === "Panel").getAttribute("aria-pressed"), "true");
assert.ok(presenceButtons().every(n => n.disabled));
events.onSettings({ volume: 65 });
assert.ok(presenceButtons().every(n => n.disabled));
pendingSettings.at(-1).reject(new Error("Cannot save presence")); await tick();
assert.equal(presenceButtons().find(n => n.textContent === "Island").getAttribute("aria-pressed"), "true");
assert.ok(presenceButtons().every(n => !n.disabled));
const widget = () => rowNamed("Corner widget").querySelector("select");
widget().value = "2"; widget().fire("change"); await tick();
events.onSettings({ volume: 70 });
assert.equal(widget().value, "2"); assert.equal(widget().disabled, true);
pendingSettings.at(-1).resolve(); await tick();
widget().value = "3"; widget().fire("change"); await tick();
pendingSettings.at(-1).reject(new Error("Cannot save corner")); await tick();
assert.equal(widget().value, "2", "Select rollback uses the last successful choice after a pending repaint");
assert.equal(widget().disabled, false);
console.log("check-settings-ui: segmented selection and dropdown rollback survive pending repaint");

// The real Settings entry owns budget writes; drafts and pending state survive repaint.
await go("Usage and budget");
const budgetInput = () => page().querySelector(".budget-input");
assert.equal(budgetInput().value, "2");
budgetInput().value = "5.25"; budgetInput().fire("input");
await go("General"); await go("Usage and budget");
assert.equal(budgetInput().value, "5.25", "Navigating back retains the unsaved budget");
button("Save").fire("click"); await tick();
assert.deepEqual(writes.at(-1), ["budgetSet", 525]);
assert.equal(budgetInput().disabled, true);
events.onSettings({ volume: 75 }); events.onSpend(); await tick();
assert.equal(budgetInput().value, "5.25");
assert.equal(budgetInput().disabled, true, "A spend or Settings event cannot unlock a pending save");
button("Saving…").fire("click"); await tick();
assert.equal(pendingBudgets.length, 1);
pendingBudgets[0].reject(new Error("Cannot save this budget.")); await tick();
assert.equal(budgetInput().disabled, false);
assert.equal(budgetInput().value, "5.25", "A failed budget save retains its draft");
assert.ok(page().textContent.includes("Cannot save this budget."));
button("Save").fire("click"); pendingBudgets[1].resolve(); await tick();
assert.equal(budgetInput().value, "5.25");
assert.ok(page().textContent.includes("Saved."));
const beforeInvalid = writes.length;
for (const invalid of ["0", "10000.01", "invalid"]) {
  budgetInput().value = invalid; budgetInput().fire("input"); button("Save").fire("click"); await tick();
  assert.equal(writes.length, beforeInvalid, "Invalid budgets must never reach native storage");
}
budgetInput().value = ""; budgetInput().fire("input"); button("Save").fire("click");
assert.deepEqual(writes.at(-1), ["budgetSet", null]);
pendingBudgets[2].resolve(); await tick();
assert.equal(budgetInput().value, "");
console.log("check-settings-ui: budget ownership, retained drafts, exact cents, save/retry, duplicate guard, validation and clearing");

await go("General");
const beforeExternalBudget = budgetReads;
events.onSettingsSection("activity"); await tick();
assert.equal(budgetReads, beforeExternalBudget + 1, "A native page request must load the budget just like sidebar navigation");
assert.equal(budgetInput().disabled, false);
console.log("check-settings-ui: external Activity navigation loads its budget editor");
await go("General");
const awake = page().querySelectorAll("input").find(n => n.type === "checkbox" && n.dataset.setting?.startsWith("Keep the computer awake"));
assert.ok(awake && awake.checked, "General offers keep-awake, on by default");
const beforeAwake = writes.length;
awake.checked = false; awake.fire("change"); await tick(); await tick();
assert.deepEqual(writes.slice(beforeAwake), [["setKeepAwake", false]], "Turning keep-awake off writes only that setting");
console.log("check-settings-ui: keep-awake toggle on General");

// Initial read failures and older responses must never replace a saved budget.
const budgetBundle = await build({ configFile: false, root: ui, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${ui}src/surfaces/settings/budget.ts`, formats: ["es"] },
} });
const budgetChunk = budgetBundle[0].output.find(p => p.type === "chunk");
const { createBudget } = await import(`data:text/javascript;base64,${Buffer.from(budgetChunk.code).toString("base64")}`);
const reads = [], saves = [];
const editor = createBudget({
  today: () => new Promise((resolve, reject) => reads.push({ resolve, reject })),
  setBudget: cents => new Promise((resolve, reject) => saves.push({ cents, resolve, reject })),
});
editor.refresh();
const field = () => editor.element.querySelector("input");
assert.equal(field().disabled, true);
reads[0].reject("Budget unavailable."); await tick();
assert.ok(editor.element.textContent.includes("Budget unavailable."));
assert.equal(field().disabled, true, "An unreadable budget cannot appear as no limit");
editor.refresh(); editor.refresh();
reads[2].resolve({ usd: 1, tokens: 100, budget: 7, subscription: true }); await tick();
reads[1].reject("Obsolete error."); await tick();
assert.equal(field().value, "7");
assert.ok(!editor.element.textContent.includes("Obsolete error."));
editor.refresh();
field().value = "8.50"; field().fire("input");
editor.element.querySelectorAll("button").find(n => n.textContent === "Save").fire("click");
assert.equal(saves[0].cents, 850);
editor.refresh();
assert.equal(reads.length, 4, "A pending budget save cannot start another read");
saves[0].resolve(); await tick();
reads[3].resolve({ usd: 1, tokens: 100, budget: 7, subscription: true }); await tick();
assert.equal(field().value, "8.5", "A read from before the save must not restore the old limit");
console.log("check-settings-ui: initial budget read failure, stale responses and read/write ordering");

await go("Appearance");
// The themes are tiles, one radio group: pending, repaint, rollback and retry as any setting.
const tiles = () => rowNamed("Theme").querySelectorAll(".theme-tile");
const checked = () => tiles().findIndex(t => t.getAttribute("aria-checked") === "true");
assert.equal(tiles().length, 5, "every theme has its tile");
assert.equal(checked(), 0, "Dark, the default, is chosen");
tiles()[1].fire("click"); await tick();
assert.deepEqual(writes.at(-1), ["setTheme", "light"]); assert.equal(tiles()[1].getAttribute("aria-disabled"), "true");
const pendingWrites = writes.length;
tiles()[2].fire("click"); await tick();
assert.equal(writes.length, pendingWrites, "a second click waits for the first");
events.onSettings({ volume: 70 }); assert.equal(checked(), 1); assert.equal(tiles()[1].getAttribute("aria-disabled"), "true");
pendingSettings.at(-1).reject(new Error("Cannot save theme")); await tick();
assert.equal(checked(), 0); assert.equal(tiles()[0].getAttribute("aria-disabled"), "false");
tiles()[1].fire("click"); await tick(); pendingSettings.at(-1).resolve(); await tick();
assert.equal(checked(), 1);
assert.equal(page().querySelectorAll(".settings-group-title").length, 2, "Appearance: Colors and themes, Interface");
console.log("check-settings-ui: theme tiles pending/repaint/rollback/retry and grouped General settings");

await go("Dictation");
const musicControl = () => rowNamed("Music while you speak").querySelector("select");
assert.equal(musicControl().dataset.savedValue, "2", "Late bootstrap cannot undo the newer music choice");
assert.deepEqual(musicControl().querySelectorAll("option").map(o => o.textContent), ["Lower to 25%", "Pause it", "Leave it"]);
musicControl().value = "1"; musicControl().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationMusic", "pause"]);
const musicWrites = writes.length;
events.onSettings({ volume: 75 });
assert.equal(musicControl().disabled, true);
musicControl().fire("change"); await tick();
assert.equal(writes.length, musicWrites);
pendingSettings.at(-1).reject(new Error("Disk unavailable")); await tick();
assert.equal(musicControl().value, "2");
assert.equal(musicControl().disabled, false);
musicControl().value = "0"; musicControl().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationMusic", "lower"]);
events.onSettings({ dictationMusic: "lower" });
pendingSettings.at(-1).resolve(); await tick();
assert.equal(musicControl().value, "0");
console.log("check-settings-ui: music choice bootstrap, pending repaint, failure rollback and explicit retry");
for (const [label, key, field] of [["Help the model with these words", "vocabulary", "dictationVocabulary"], ["Project vocabulary", "projectVocabulary", "dictationProjectVocabulary"], ["Cancel by voice", "cancelByVoice", "dictationCancelByVoice"], ["Spoken code", "spokenCode", "dictationSpokenCode"], ["Remove repeated loops", "cutRepeats", "dictationCutRepeats"], ["Retry empty dictation with Base", "retryBase", "dictationRetryBase"]]) {
  await dictationPage(["vocabulary", "projectVocabulary"].includes(key) ? "words" : key === "cancelByVoice" ? "keys" : key === "spokenCode" ? "paste" : "voice");
  const control = () => rowNamed(label).querySelector("input");
  assert.equal(control().checked, false, "Late bootstrap cannot undo a newer processing choice");
  control().checked = true; control().fire("change"); await tick();
  assert.deepEqual(writes.at(-1), ["setDictationProcessing", key, true]);
  const count = writes.length;
  events.onSettings({ volume: 75 });
  assert.equal(control().disabled, true);
  control().fire("change"); await tick();
  assert.equal(writes.length, count, "A repaint cannot duplicate a processing save");
  pendingSettings.at(-1).reject(new Error("Disk unavailable")); await tick();
  assert.equal(control().checked, false);
  assert.equal(control().disabled, false);
  control().checked = true; control().fire("change"); await tick();
  events.onSettings({ [field]: true });
  pendingSettings.at(-1).resolve(); await tick();
  assert.equal(control().checked, true);
}
console.log("check-settings-ui: independent processing choices, late-bootstrap race, pending redraw, failure rollback and explicit retry");
// Dictation's keys live in Keyboard shortcuts, once dictation is set up.
globalThis.settingsTestVoiceReady = true;
await go("Keyboard shortcuts"); await tick();
const modeControl = () => rowNamed("Recording mode").querySelector("select");
assert.equal(modeControl().dataset.savedValue, "1", "Late bootstrap cannot undo newer gesture choices");
for (const name of ["Space locks recording", "Esc cancels dictation"]) {
  const control = rowNamed(name).querySelector("input");
  assert.equal(control.checked, false);
  assert.equal(control.hasAttribute("disabled"), true, "Raw chords are unavailable on Wayland");
}
modeControl().value = "0"; modeControl().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationGesture", "doubleTap", true]);
events.onSettings({ volume: 70 });
assert.equal(modeControl().disabled, true);
modeControl().fire("change");
assert.deepEqual(writes.at(-1), ["setDictationGesture", "doubleTap", true]);
pendingSettings.at(-1).reject(new Error("Disk unavailable")); await tick();
assert.equal(modeControl().value, "1", "Failed save restores the previous mode");
modeControl().value = "0"; modeControl().fire("change"); await tick();
events.onSettings({ dictationDoubleTap: true });
pendingSettings.at(-1).resolve(); await tick();
assert.equal(modeControl().value, "0");
console.log("check-settings-ui: gesture choices, late-bootstrap guard, unavailable Wayland chords and mode save/repaint/rollback/retry");
await dictationPage("voice");
const microphoneControl = () => rowNamed("Dictation microphone").querySelector("select");
assert.equal(microphoneReads.length, 1, "Only Dictation navigation loads the input list; reentry reuses the pending read");
assert.equal(microphoneControl().disabled, true);
assert.ok(page().textContent.includes("Loading microphones"));
assert.ok(microphoneControl().textContent.includes("Disconnected mic"), "A late bootstrap preserves the newer microphone choice");
await go("General");
microphoneReads[0].reject(new Error("Audio server unavailable")); await tick();
await go("Dictation");
assert.equal(microphoneReads.length, 1, "Read failures need explicit retry");
assert.ok(page().textContent.includes("Could not list microphones"));
button("Refresh microphones").fire("click"); await tick();
button("Refresh microphones").fire("click");
assert.equal(microphoneReads.length, 2, "Pending reads cannot be duplicated");
microphoneReads[1].resolve(["USB mic"]); await tick();
assert.ok(microphoneControl().textContent.includes("Disconnected mic (unavailable)"));
assert.equal(microphoneControl().dataset.savedValue, "2", "A disconnected saved device never changes preference implicitly");
const microphoneWrites = () => writes.filter(write => write[0] === "setDictationMicrophone");
assert.equal(microphoneWrites().length, 0);
microphoneControl().value = "1"; microphoneControl().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationMicrophone", "USB mic"]);
events.onSettings({ volume: 70 });
assert.equal(microphoneControl().disabled, true);
assert.equal(button("Refresh microphones").disabled, true);
button("Refresh microphones").fire("click");
assert.equal(microphoneReads.length, 2, "Inventory cannot reorder a pending selection");
microphoneControl().fire("change"); await tick();
assert.equal(microphoneWrites().length, 1);
pendingSettings.at(-1).reject(new Error("Disk full")); await tick();
assert.equal(microphoneControl().value, "2", "A failed save restores the disconnected preference");
microphoneControl().value = "1"; microphoneControl().fire("change"); await tick();
events.onSettings({ dictationMicrophone: "USB mic" });
pendingSettings.at(-1).resolve(); await tick();
assert.equal(microphoneControl().value, "1");
assert.equal(button("Refresh microphones").disabled, false);
button("Refresh microphones").fire("click"); await tick();
microphoneReads[2].reject(new Error("Audio server disconnected")); await tick();
assert.ok(microphoneControl().textContent.includes("USB mic"), "A failed refresh retains its last list");
assert.ok(page().textContent.includes("the list may be outdated"));
button("Refresh microphones").fire("click"); await tick();
microphoneReads[3].resolve([]); await tick();
assert.ok(page().textContent.includes("No microphones found"));
assert.ok(microphoneControl().textContent.includes("USB mic (unavailable)"));
microphoneControl().value = "0"; microphoneControl().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationMicrophone", null]);
events.onSettings({ dictationMicrophone: null }); pendingSettings.at(-1).resolve(); await tick();
assert.equal(microphoneControl().value, "0", "System default clears the saved device");
console.log("check-settings-ui: lazy microphone inventory, loading/error/stale/empty, explicit retry, disconnected preference, save rollback and default restoration");

await dictationPage("privacy");
const retentionControl = () => rowNamed("Keep dictation history").querySelector("select");
assert.equal(retentionControl().dataset.savedValue, "2");
{
  // A shorter retention erases, so it asks first: Cancel keeps everything, as the erase button does.
  const before = writes.length;
  retentionControl().value = "0"; retentionControl().fire("change"); await tick();
  assert.equal(writes.length, before, "A shorter retention erases nothing before it is confirmed");
  assert.equal(retentionControl().value, "2", "and the choice stays as saved while it asks");
  button("Cancel").fire("click"); await tick();
  assert.equal(writes.length, before, "Cancel erases nothing");
  retentionControl().value = "0"; retentionControl().fire("change"); await tick();
  button("Erase and stop keeping").fire("click"); await tick();
}
assert.deepEqual(writes.at(-1), ["setDictationKeep", "0"]);
assert.equal(retentionControl().disabled, true);
events.onSettings({ volume: 80 });
assert.equal(retentionControl().disabled, true, "A repaint cannot start a duplicate retention write");
pendingSettings.at(-1).reject(new Error("Erasure failed")); await tick();
assert.equal(retentionControl().value, "2");
assert.equal(retentionControl().disabled, false);
retentionControl().value = "1"; retentionControl().fire("change"); await tick();
button("Erase older text").fire("click"); await tick();
events.onSettings({ dictationKeep: "7" });
pendingSettings.at(-1).resolve(); await tick();
assert.equal(retentionControl().value, "1");
assert.deepEqual(writes.at(-1), ["setDictationKeep", "7"]);
console.log("check-settings-ui: dictation retention, explicit choice, shared pending guard, failure rollback and native settings acknowledgement");

await dictationPage("paste");
assert.equal(rowNamed("Insert dictation in supported editors and tmux panes").querySelector("input").checked, true,
  "A delayed bootstrap cannot undo a newer insertion setting");
const beforePermission = writes.length;
events.onDictationPermission("unavailable");
assert.ok(page().textContent.includes("Keyboard access is unavailable"));
assert.equal(button("Request keyboard access").hasAttribute("disabled"), false);
assert.equal(writes.length, beforePermission, "Navigating to the page never requests desktop permission");
button("Request keyboard access").fire("click"); await tick();
assert.deepEqual(writes.at(-1), ["retryDictationPermission"]);
events.onDictationPermission("ready");
assert.equal(button("Request keyboard access").hasAttribute("disabled"), true);
const deliveryMode = () => page().querySelector(".dictation-delivery-state").dataset.deliveryMode;
assert.equal(deliveryMode(), "insertion", "Ready keyboard access permits the configured insertion mode");
const modeWrites = writes.length;
events.onDictationPermission("temporary"); assert.equal(deliveryMode(), "insertion");
events.onDictationPermission("requesting"); assert.equal(deliveryMode(), "waiting");
assert.equal(button("Request keyboard access").hasAttribute("disabled"), true);
events.onDictationPermission("unavailable"); assert.equal(deliveryMode(), "waiting");
events.onSettings({ dictationInsert: false }); assert.equal(deliveryMode(), "clipboard");
events.onSettings({ dictationInsert: true }); events.onDictationPermission("ready");
assert.equal(writes.length, modeWrites, "Mode presentation never writes settings or requests keyboard access");
events.onShortcutKeys({ talk: "Meta+V", "talk-again": "Meta+B", "talk-cancel": "Meta+X", "talk-command": "Meta+Z" });
await go("Keyboard shortcuts"); await tick();
// Keys are drawn as caps; each shortcut names its keys whole for assistive tech.
const keysIn = node => node.querySelectorAll(".keycaps").map(n => n.getAttribute("aria-label")).join(" ");
assert.ok(keysIn(page()).includes("Meta+V") && keysIn(page()).includes("Meta+B") && keysIn(page()).includes("Meta+X"));
assert.ok(keysIn(rowNamed("Voice command")).includes("Meta+Z"), "The shortcut page separates dictation and local commands");
const x11Keys = () => page().querySelector('[data-setting="dictation-x11-keys"]');
assert.equal(x11Keys().open, false, "Platform-specific gestures start disclosed");
x11Keys().open = true; events.onSettings({ volume: 80 });
assert.equal(x11Keys().open, true, "A settings repaint keeps the keyboard disclosure choice");
await dictationPage("commands");
assert.ok(keysIn(rowNamed("Command key")).includes("Meta+Z"), "Dictation shows the command key's actual desktop binding");
assert.equal(page().querySelector(".voice-command-check"), null, "Command testing belongs to the work page, not preferences");
await go("Keyboard shortcuts"); await tick();
assert.equal(pendingShortcutOpens.length, 0, "Entering Settings never launches a desktop editor");
button("Change in KDE…").fire("click");
assert.equal(pendingShortcutOpens.length, 1);
assert.ok(page().querySelectorAll('[role="status"]').some(n => n.textContent.includes("Opening KDE Shortcuts")));
events.onSettings({ volume: 60 });
assert.equal(button("Change in KDE…").disabled, true);
button("Change in KDE…").fire("click");
assert.equal(pendingShortcutOpens.length, 1, "Repainting cannot duplicate a pending launch");
await go("General");
pendingShortcutOpens[0].reject(new Error("Desktop entry missing")); await tick();
await go("Keyboard shortcuts"); await tick();
assert.ok(page().querySelector('[role="alert"]').textContent.includes("Could not open KDE Shortcuts"));
button("Change in KDE…").fire("click");
assert.ok(!page().querySelectorAll('[role="alert"]').some(n => n.textContent.includes("Could not open KDE Shortcuts")), "Retry clears the previous shortcut failure");
pendingShortcutOpens[1].resolve(); await tick();
assert.equal(button("Change in KDE…").disabled, false);
assert.ok(!page().textContent.includes("Opening KDE Shortcuts"));
assert.ok(keysIn(page()).includes("Meta+V"), "Launching the editor never guesses a new binding");
console.log("check-settings-ui: explicit KDE shortcut launch, retained pending state, failure/retry and no duplicate launch");
await dictationPage("privacy");
button("Erase dictation history…").fire("click");
const confirmation = () => page().querySelectorAll('[role="group"]').find(n => n.getAttribute("aria-label") === "Erase dictation history");
assert.ok(confirmation());
assert.equal(document.activeElement.dataset.setting, "Cancel dictation erasure", "Privacy deletion starts on its safe alternative");
confirmation().fire("keydown", { key: "Escape", preventDefault() {} });
assert.equal(pendingErases.length, 0);
assert.equal(confirmation(), undefined, "Escape cancels the confirmation without erasing");
assert.equal(document.activeElement.dataset.dictationEraseRequest, "", "Escape returns to the erasure request");
button("Erase dictation history…").fire("click"); button("Erase").fire("click");
assert.equal(pendingErases.length, 1);
events.onSettings({ volume: 65 });
assert.equal(button("Erase").disabled, true);
button("Erase").fire("click"); assert.equal(pendingErases.length, 1, "A repaint cannot duplicate erasure");
pendingErases[0].reject(new Error("Disk unavailable")); await tick();
assert.ok(page().textContent.includes("Could not erase dictation history"));
assert.ok(!page().textContent.includes("Dictation history erased"));
assert.equal(document.activeElement.dataset.setting, "Cancel dictation erasure", "Failed deletion restores safe focus while preserving retry");
button("Erase").fire("click");
rowNamed("Keep dictation history").querySelector("select").focus();
pendingErases[1].resolve(); await tick();
assert.equal(document.activeElement.dataset.setting, "Keep dictation history:0", "A completed deletion does not steal a newer focus");
assert.ok(page().textContent.includes("Dictation history erased. Usage totals stay."));
assert.equal(confirmation(), undefined);
// Settings is a dialog over the Nest: its close button returns to the Nest as it was.
root.parentElement.querySelectorAll("button").find(b => b.className === "dialog-close").fire("click"); await tick();
assert.equal(routes.at(-1), "closed", "The dialog's close button returns to the Nest");
await go("Chat");
assert.equal(rowNamed("Language you speak"),undefined,"Chat keeps no voice rows: the voice model is Dictation's");
assert.equal(rowNamed("Voice model and language"),undefined,"Nor a second voice entry: Dictation owns it");
const workLogSelect = rowNamed("Work log")?.querySelector("select");
assert.ok(workLogSelect, "Chat includes the Work log visibility control");
workLogSelect.value = "2"; workLogSelect.fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setChatWorkLog", "errors"]);
events.onSettings({ chatWorkLog: "zen" }); await tick();
assert.equal(rowNamed("Work log")?.querySelector("select")?.value, "3", "Live settings delta updates Work log selection");
await go("Dictation"); assert.equal(page().querySelector("h1").textContent, "Dictation");
assert.ok(root.querySelector(".settings-page-picker"), "Global Settings navigation stays available");
await go("Keyboard shortcuts");
assert.equal(rowNamed("Keep dictation history"), undefined, "General links to the single settings owner");
assert.ok(root.querySelectorAll("button.nav").some(n=>n.textContent==="Dictation"),"Dictation settings are discoverable in the global Settings sidebar");
await go("Dictation");
await dictationPage("commands");
assert.equal(writes.filter(write => write[0] === "dictationClear").length, 2);
console.log("check-settings-ui: dedicated Dictation navigation/keys, shared model link, late-settings race, explicit portal retry and erase confirmation/failure/retry without duplicate writes");

const commandSwitch = () => rowNamed("Enable voice commands").querySelector("input");
const fallback = () => rowNamed("When it is not a command").querySelector("select");
assert.equal(commandSwitch().checked, false, "A late bootstrap cannot undo a newer command choice");
assert.ok(page().textContent.includes("Voice commands are off. Dictation keeps its own shortcut."));
assert.equal(fallback().disabled, true);
assert.equal(fallback().value, "1", "Disabled commands preserve the separately chosen fallback");
commandSwitch().checked = true; commandSwitch().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationCommands", "enabled", true]);
events.onSettings({ volume: 60 });
assert.equal(commandSwitch().disabled, true);
pendingSettings.at(-1).reject(new Error("Disk unavailable")); await tick();
assert.equal(commandSwitch().checked, false);
assert.equal(fallback().disabled, true);
commandSwitch().checked = true; commandSwitch().fire("change"); await tick();
events.onSettings({ dictationCommands: true });
pendingSettings.at(-1).resolve(); await tick();
assert.equal(fallback().disabled, false);
assert.ok(page().textContent.includes("Unrecognized phrases may be sent to the current Chat."));
fallback().value = "0"; fallback().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationCommands", "chat", false]);
events.onSettings({ volume: 65 });
assert.equal(fallback().disabled, true);
pendingSettings.at(-1).reject(new Error("Disk unavailable")); await tick();
assert.equal(fallback().value, "1", "A failed fallback change restores the explicit saved grant");
fallback().value = "0"; fallback().fire("change"); await tick();
events.onSettings({ dictationCommandChat: false });
pendingSettings.at(-1).resolve(); await tick();
assert.equal(fallback().value, "0");
assert.ok(page().textContent.includes("Unrecognized phrases stay local."));
assert.ok(page().textContent.includes("Needs Zeca on and Chat idle, with nothing unsent. Refused or ambiguous commands stay local."));
assert.ok(!page().textContent.includes("What you can say"), "Examples remain in the command work page");
const outputSwitch = () => rowNamed("System audio voice commands").querySelector("input");
assert.equal(outputSwitch().checked, false, "System audio has its own default-off grant");
outputSwitch().checked = true; outputSwitch().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationCommands", "output", true]);
events.onSettings({ volume: 70 });
assert.equal(outputSwitch().disabled, true, "A repaint cannot unlock a pending system-audio grant");
pendingSettings.at(-1).reject(new Error("Disk unavailable")); await tick();
assert.equal(outputSwitch().checked, false, "A failed save cannot grant output control");
outputSwitch().checked = true; outputSwitch().fire("change"); await tick();
events.onSettings({ dictationCommandOutput: true });
pendingSettings.at(-1).resolve(); await tick();
assert.equal(outputSwitch().checked, true);
assert.equal(rowNamed("Media voice commands").querySelector("input").checked, false);
assert.equal(rowNamed("Application voice commands").querySelector("input").checked, false);
console.log("check-settings-ui: voice command opt-in, late bootstrap, pending repaints, failed saves, retry, binding and shared phrase guide");

events.onSettingsSection("dictationstyles"); await tick();
assert.equal(page().querySelector("h1").textContent, "Styles");
const navigation = root.querySelector(".dictation-nav");
const navItems = () => navigation.querySelectorAll("[data-dictation-page]");
assert.deepEqual(navItems().map(n => n.dataset.dictationPage), ["history", "commands", "conversation", "meetings", "dictionary", "snippets", "dictationstyles"]);
assert.equal(root.querySelector(".sidebar"), null, "A tool does not gain a second navigation");
assert.ok(!navItems().some(n => n.dataset.dictationPage === "statistics"));
const navGroup = navigation.querySelector(".dictation-groups");
navItems()[0].focus(); navGroup.fire("keydown", { key: "End", preventDefault() {} });
assert.equal(document.activeElement, navItems().at(-1));
navGroup.fire("keydown", { key: "ArrowDown", preventDefault() {} });
assert.equal(document.activeElement, navItems()[0]);
const picker = root.querySelector(".dictation-page-picker");
picker.value = "dictationstyles"; picker.onchange(); await tick();
assert.equal(page().querySelector("h1").textContent, "Styles", "The compact picker opens Styles in Dictation");
// Diagnostics live in About alone, never in Dictation.
await go("About");
assert.ok(page().textContent.includes("Dictation diagnostics"), "About holds dictation's diagnostics");
const readsOnAbout = diagnosticReads;
assert.ok(readsOnAbout >= 1, "Opening About reads the diagnostics");
button("Test microphone").fire("click"); await tick();
await dictationPage("privacy");
micStartReady(42); await tick();
assert.deepEqual(stoppedMics, [42], "Leaving Diagnostics cancels a late microphone start");
assert.equal(page().querySelector("h1").textContent, "Dictation");
assert.equal(root.querySelector(".dictation-nav"), null, "Preferences have no nested page navigation");
assert.equal(root.querySelector(".settings-section-picker"), null);
assert.ok(root.querySelector(".sidebar"));
for (const id of ["voice", "keys", "paste", "privacy", "words", "commands", "conversation", "meetings", "agents"])
  assert.ok(page().querySelectorAll("[data-dictation-section]").some(n => n.dataset.dictationSection === id), `${id} exists on the same preference page`);
assert.ok(!page().textContent.includes("Stage timings"), "Preferences show the microphone test, never the diagnostics report");
assert.ok(page().querySelectorAll("button").some(b => b.textContent === "Test microphone"), "Voice offers the microphone test under its picker");
page().scrollTop = 245;
const retentionFocus = rowNamed("Keep dictation history").querySelector("select"); retentionFocus.focus();
events.onSettings({ volume: 72 }); await tick();
assert.equal(page().scrollTop, 245, "A preference refresh retains reading position");
assert.equal(document.activeElement.dataset.setting, "Keep dictation history:0");
await go("General"); nav("Dictation").fire("click"); await tick();
assert.equal(page().querySelector("h1").textContent, "Dictation", "The global Settings destination always opens preferences");
console.log("check-settings-ui: one preference page, eight work destinations, Styles/Diagnostics ownership, compact picker, keyboard movement, retained focus/scroll and late microphone cancellation");
events.onSettingsSection("dictationvoice"); await tick();
for (const lang of ["pt-BR", "es", "zh"]) {
  events.onSettings({ lang });
  for (const english of ["Base: fast, but weak outside English", "Small: good in Portuguese and other languages", "Large v3 Turbo: the most accurate; best with a GPU"])
    assert.ok(!page().textContent.includes(english), "Known model descriptions use the active UI language");
}
events.onSettings({lang:"en"});assert.ok(page().textContent.includes("Base: fast, but weak outside English"));
console.log("check-settings-ui: retained Dictation configuration and localized voice-model descriptions");

await go("Island");
const widthPick = () => rowNamed("Mini and Quick width").querySelector("select");
assert.equal(widthPick().value, "0");
const priorWrites = writes.length;
widthPick().value = "2"; widthPick().fire("change"); await tick();
assert.equal(widthStorage.get("island-width"), "680");
assert.equal(writes.length, priorWrites, "Island width uses shared presentation state, not privileged config writes");
widthStorage.set("island-width", "760");
for (const fn of windowEvents.storage ?? []) fn({ key: "island-width" });
assert.equal(widthPick().value, "3", "Compact changes appear in General");
const saveWidth = localStorage.setItem;
localStorage.setItem = () => { throw new Error("full"); };
widthPick().value = "1"; widthPick().fire("change"); await tick();
assert.equal(widthPick().value, "3", "A failed save rolls back to the shared saved width");
assert.equal(widthStorage.get("island-width"), "760");
localStorage.setItem = saveWidth;
widthStorage.delete("island-width");
for (const fn of windowEvents.storage ?? []) fn({ key: "island-width" });
assert.equal(widthPick().value, "0");
console.log("check-settings-ui: shared General/Compact width, cross-view refresh, Default and failed-save rollback");

globalThis.settingsTestWindowsBindings = { requested: {}, defaults: {}, active: {}, conflicts: [] };
await globalThis.settingsTestWindowsController.refresh();
await go("Dictation");
events.onSettings({ dictationMusic: "lower" }); await tick();
const beforeWindowsMusic = writes.length;
assert.deepEqual(musicControl().querySelectorAll("option").map(o => o.textContent), ["Pause it", "Leave it"]);
assert.equal(musicControl().value, "1", "A saved Linux Lower preference is inactive on Windows");
assert.equal(writes.length, beforeWindowsMusic, "Showing the effective default must not rewrite Linux preferences");
musicControl().value = "0"; musicControl().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationMusic", "pause"]);
pendingSettings.at(-1).reject(new Error("Disk unavailable")); await tick();
assert.equal(musicControl().value, "1", "An unsuccessful save must not enable Windows media pauses");
musicControl().value = "0"; musicControl().fire("change"); await tick();
pendingSettings.at(-1).resolve(); await tick();
assert.equal(musicControl().value, "0");
assert.equal(rowNamed("Media voice commands").querySelector("input").checked, false);
console.log("check-settings-ui: Windows pause opt-in, preserved Linux default, failed save and explicit retry");
await dictationPage("commands");
events.onSettings({ dictationCommandOutput: false }); await tick();
assert.ok(rowNamed("System audio voice commands"), "Windows exposes the independent output grant");
const appSwitch = () => rowNamed("Application voice commands").querySelector("input");
assert.ok(rowNamed("Application voice commands").textContent.includes("Microsoft Store"), "Windows explains both registered app sources");
events.onSettings({ dictationCommandApps: false }); await tick();
assert.equal(appSwitch().checked, false, "Windows app launch has a separate default-off grant");
appSwitch().checked = true; appSwitch().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationCommands", "applications", true]);
pendingSettings.at(-1).reject(new Error("Disk unavailable")); await tick();
assert.equal(appSwitch().checked, false, "Failed saving cannot grant app launches");
appSwitch().checked = true; appSwitch().fire("change"); await tick();
pendingSettings.at(-1).resolve(); await tick();
assert.equal(appSwitch().checked, true);
assert.equal(outputSwitch().checked, false, "App permission does not grant computer audio");
assert.equal(rowNamed("Media voice commands").querySelector("input").checked, false);
assert.equal(outputSwitch().checked, false);
outputSwitch().checked = true; outputSwitch().fire("change"); await tick();
assert.deepEqual(writes.at(-1), ["setDictationCommands", "output", true]);
pendingSettings.at(-1).reject(new Error("Disk unavailable")); await tick();
assert.equal(outputSwitch().checked, false, "A failed Windows save cannot enable output commands");
outputSwitch().checked = true; outputSwitch().fire("change"); await tick();
pendingSettings.at(-1).resolve(); await tick();
assert.equal(outputSwitch().checked, true);
assert.equal(rowNamed("Media voice commands").querySelector("input").checked, false);
console.log("check-settings-ui: Windows output opt-in is visible, independent, persisted and failure-safe");
const cold = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
  env: { ...process.env, VULTS_SETTINGS_INITIAL_ROUTE: "dictationcommands" }, windowsHide: true, encoding: "utf8",
});
assert.equal(cold.status, 0, cold.stderr || cold.stdout);
process.stdout.write(cold.stdout);
// The Windows mixer picker never enumerates until the user asks, and drops late replies.
const audioBundle = await build({ configFile: false, root: ui, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${ui}src/surfaces/settings/windows-player-audio.ts`, formats: ["es"] },
} });
const audioChunk = audioBundle[0].output.find(p => p.type === "chunk");
const { createWindowsPlayerAudio } = await import(`data:text/javascript;base64,${Buffer.from(audioChunk.code).toString("base64")}`);
const audioReads = [], audioWrites = [];
let audioView;
const audioPicker = createWindowsPlayerAudio({
  status: async () => null,
  list: () => new Promise((resolve, reject) => audioReads.push({ resolve, reject })),
  select: token => new Promise((resolve, reject) => audioWrites.push({ token, resolve, reject })),
}, () => { audioView = audioPicker.render(); });
audioPicker.context(true, false); audioView = audioPicker.render();
assert.equal(audioView.querySelector("button").disabled, true);
assert.equal(audioReads.length, 0);
audioPicker.context(true, true); audioView = audioPicker.render();
audioView.querySelector("button").fire("click"); await tick();
assert.equal(audioReads.length, 1);
assert.equal(audioView.querySelector("button").disabled, true);
const audioCandidate = { token: "1:0", app: "test.exe", output: "Speakers", pid: 42, percent: 50 };
audioReads[0].resolve([audioCandidate]); await tick();
assert.equal(audioView.querySelector("select").disabled, false);
audioPicker.refreshStatus(); await tick();
assert.equal(audioView.querySelector("select").children.length, 2, "Focus must preserve explicit inventory awaiting a choice");
let audioSelect = audioView.querySelector("select"); audioSelect.value = "1:0"; audioSelect.fire("change"); await tick();
assert.equal(audioWrites.at(-1).token, "1:0");
audioWrites.at(-1).reject("Session changed"); await tick();
assert.equal(audioView.querySelector("select").value, "");
assert.ok(audioView.textContent.includes("Refresh and choose again"));
audioView.querySelector("button").fire("click"); await tick();
audioPicker.context(false, true);
assert.equal(audioWrites.at(-1).token, null, "Leaving cancels native association work");
audioWrites.at(-1).resolve();
audioReads[1].resolve([audioCandidate]); await tick();
audioPicker.context(true, true); audioView = audioPicker.render();
assert.equal(audioView.querySelector("select").disabled, true, "Late inventory must be discarded");
audioView.querySelector("button").fire("click"); await tick();
audioPicker.context(true, false); audioReads[2].resolve([audioCandidate]); await tick();
audioView = audioPicker.render();
assert.equal(audioView.querySelector("select").disabled, true, "Revocation discards pending inventory");
assert.equal(audioWrites.filter(write => write.token !== null).length, 1, "No volume or target action is implicit");
console.log("check-settings-ui: Windows mixer selection is explicit, gated and rejects stale replies");
const statusReads = [];
let restoredView;
const restoredAudio = createWindowsPlayerAudio({
  status: () => new Promise(resolve => statusReads.push(resolve)),
  list: async () => { throw Error('No implicit inventory'); },
  select: async () => { throw Error('No implicit association'); },
}, () => { restoredView = restoredAudio.render(); });
restoredAudio.context(true, true);
statusReads[0](audioCandidate); await tick();
assert.equal(restoredView.querySelector('select').value, audioCandidate.token);
restoredAudio.context(false, true); restoredAudio.context(true, true);
statusReads[1](audioCandidate); await tick();
assert.equal(restoredView.querySelector('select').value, audioCandidate.token, 'A completed association survives navigation');
restoredAudio.context(false, true); restoredAudio.context(true, true);
restoredAudio.changed(); statusReads[2](audioCandidate); await tick();
assert.equal(restoredView.querySelector('select').value, '', 'Invalidated status cannot restore an old association');
console.log('check-settings-ui: completed mixer associations restore without inventory and reject obsolete status');
// Empty/error status is authoritative, and older focus reads cannot restore a stale link.
restoredAudio.context(false, true); restoredAudio.context(true, true);
statusReads[3](audioCandidate); await tick();
restoredAudio.refreshStatus(); restoredAudio.refreshStatus();
statusReads[5](null); await tick();
assert.equal(restoredView.querySelector('select').value, '');
assert.ok(restoredView.textContent.includes('Refresh and choose again'));
statusReads[4](audioCandidate); await tick();
assert.equal(restoredView.querySelector('select').value, '', 'Older focus read cannot restore an expired link');
restoredAudio.context(false, true); restoredAudio.context(true, true);
restoredAudio.context(false, true); restoredAudio.context(true, true);
statusReads[7](null); await tick(); statusReads[6](audioCandidate); await tick();
assert.equal(restoredView.querySelector('select').value, '', 'Older visibility read cannot replace newer empty status');
let failedAudioView;
const failedAudio = createWindowsPlayerAudio({ status: async () => { throw Error('Native service failed'); }, list: async () => [], select: async () => {} }, () => { failedAudioView = failedAudio.render(); });
failedAudio.context(true, true); await tick();
assert.equal(failedAudioView.querySelector('select').value, '');
assert.ok(failedAudioView.textContent.includes('Could not verify the audio link'));
console.log('check-settings-ui: expired/failed mixer status clears stale choices and focus/visibility reads have distinct ownership');

const giteaBundle = await build({ configFile: false, root: ui, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${ui}src/surfaces/settings/gitea.ts`, formats: ["es"] },
} });
const giteaChunk = giteaBundle[0].output.find(p => p.type === "chunk");
const { createGitea } = await import(`data:text/javascript;base64,${Buffer.from(giteaChunk.code).toString("base64")}`);
let finishGitea, failGitea;
const giteaWrites = [];
const gitea = createGitea({ read: async () => ({baseUrl:'https://git.example.com/team/',generation:'first'}), save: (...args) => { giteaWrites.push(args); return new Promise((resolve,reject) => { finishGitea=resolve; failGitea=reject; }); } });
gitea.context(true,false); await tick();
const giteaFields=nodes(gitea.element).filter(n => n.tagName==='INPUT');
const [giteaUrl,giteaToken]=giteaFields;
const giteaButtons=nodes(gitea.element).filter(n => n.tagName==='BUTTON');
const [giteaSave,giteaClear]=giteaButtons;
assert.equal(giteaToken.type,'password');
assert.equal(giteaUrl.value,'https://git.example.com/team/');
giteaToken.value='synthetic-token'; gitea.context(true,false);
assert.equal(giteaToken.value,'synthetic-token','Routine Settings refresh retains the draft');
giteaSave.fire('click'); giteaSave.fire('click'); await tick();
assert.equal(giteaWrites.length,1,'One save at a time');
assert.deepEqual(giteaWrites[0],['https://git.example.com/team/','synthetic-token','first',false]);
assert.equal(giteaToken.value,'','Token is cleared as soon as native saving begins');
assert.ok(giteaSave.disabled);
finishGitea({baseUrl:'https://git.example.com/team/',generation:'second'}); await tick();
assert.ok(gitea.element.textContent.includes('Turn on Gitea separately'));
giteaToken.value='another-token'; gitea.context(false,false);
assert.equal(giteaToken.value,'','Leaving the page clears credentials');
gitea.context(true,true);
assert.ok(giteaUrl.disabled && giteaToken.disabled && giteaSave.disabled && giteaClear.disabled);
giteaClear.fire('click'); await tick(); assert.equal(giteaWrites.length,1,'Enabled connections cannot be edited');
gitea.context(true,false); giteaToken.value='retry-token'; giteaSave.fire('click'); await tick();
failGitea('Could not save the Gitea connection.'); await tick();
assert.ok(gitea.element.textContent.includes('Could not save the Gitea connection.'));
assert.equal(giteaToken.value,'');
giteaClear.fire('click'); await tick(); assert.equal(giteaWrites.length,2,'Remove connection asks before removing');
assert.equal(document.activeElement.textContent,'Cancel','Cancel takes the focus while removal is asked');
document.activeElement.fire('click'); await tick(); assert.equal(giteaWrites.length,2,'Cancel removes nothing');
giteaClear.fire('click'); giteaClear.fire('click'); await tick(); assert.deepEqual(giteaWrites[2],['https://git.example.com/team/','','second',true]);
finishGitea({baseUrl:'',generation:''}); await tick();
assert.equal(giteaUrl.value,''); assert.ok(giteaClear.disabled);
console.log('check-settings-ui: Gitea keeps drafts, clears tokens, serializes saves and requires a separate activation');

// A list that cannot be read says so, with a retry, instead of looking empty or off.
for (const [label, call, failed] of [
  ["Projects", "projectsList", "Could not show your project choices"],
  ["Phone", "phoneSettings", "Could not read the phone settings."],
  ["Repositories and issues", "connectorsStatus", "Could not read which connections are on."],
]) {
  globalThis.failReads = new Set([call]);
  await go(label); await tick(); await tick();
  assert.ok(page().textContent.includes(failed), `${label} says its read failed`);
  const retryButton = page().querySelectorAll("button").find(b => b.textContent === "Try again");
  assert.ok(retryButton, `${label} offers Try again`);
  globalThis.failReads = new Set();
  retryButton.fire("click"); await tick(); await tick();
  assert.ok(!page().textContent.includes(failed), `${label} recovers on Try again`);
}
console.log('check-settings-ui: Projects, Phone and Connections show a failed read with a retry and recover');

// A removal asks in place: the first click runs nothing, Cancel and Escape back out, the second click runs once.
const piecesBundle = await build({ configFile: false, root: ui, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${ui}src/surfaces/settings/pieces.ts`, formats: ["es"] },
} });
const piecesChunk = piecesBundle[0].output.find(part => part.type === "chunk");
const { confirmed } = await import(`data:text/javascript;base64,${Buffer.from(piecesChunk.code).toString("base64")}`);
let removals = 0, finishRemoval;
const removal = confirmed("Remove", "This permission asks again on its next request.", "Remove permission", () => { removals++; return new Promise(resolve => { finishRemoval = resolve; }); });
document.body.append(removal);
const removalButtons = () => removal.querySelectorAll("button");
assert.deepEqual(removalButtons().map(b => b.textContent), ["Remove"]);
removalButtons()[0].fire("click");
assert.equal(removals, 0, "The first click only asks");
assert.deepEqual(removalButtons().map(b => b.textContent), ["Cancel", "Remove permission"]);
assert.equal(document.activeElement.textContent, "Cancel", "Cancel takes the focus, so a held Enter cannot confirm");
assert.ok(removal.textContent.includes("This permission asks again on its next request."));
assert.ok(removalButtons()[1].getAttribute("aria-describedby"), "The removal is described by its effect");
removalButtons()[0].fire("click");
assert.equal(removals, 0); assert.deepEqual(removalButtons().map(b => b.textContent), ["Remove"]);
assert.equal(document.activeElement.textContent, "Remove", "Cancel returns the focus to the action");
removalButtons()[0].fire("click"); removal.fire("keydown", { key: "Escape" });
assert.equal(removals, 0); assert.deepEqual(removalButtons().map(b => b.textContent), ["Remove"]);
removal.fire("keydown", { key: "Escape" });
removalButtons()[0].fire("click"); const armed = removalButtons()[1];
armed.fire("click"); armed.fire("click"); await tick();
assert.equal(removals, 1, "A repeated click cannot run the removal twice");
assert.ok(removalButtons().every(b => b.disabled), "Both buttons wait for the removal");
finishRemoval(); await tick(); await tick();
assert.deepEqual(removalButtons().map(b => b.textContent), ["Remove"]);
console.log('check-settings-ui: a removal asks first, cancels by button or Escape and runs once');

// Settings → Machines lives behind its Lab: absent while it is off, then one card per distro, each
// state in words, every command with its machine, and the page following the app's events.
{
  const distro = (name, state, more = {}) => ({ machine: `wsl:${name}`, name, default: false, version: 2, running: false,
    enabled: !["off", "wsl1", "missing"].includes(state.kind), state, rules: 0, projects: 0, policies: 0, gh: false, ...more });
  const card = name => page().querySelectorAll("section.card").find(c => c.dataset.machine === `wsl:${name}`);
  const within = (name, label) => card(name).querySelectorAll("button").find(b => b.textContent === label);
  const COPY = "Turning this on copies two programs, vults-wsl and vults-hook, to ~/.vults/bin inside the distro.";
  const MEMORY = "kept running, and uses memory, while Vults runs. Turning it off here stops Vults' bridge, so WSL can stop the distro.";
  const LOCKED = "Machines opens once you turn on Agents in WSL in Settings → Labs.";
  const field = root.querySelector("input.settings-search");
  const found = async words => { field.value = words; field.fire("input"); await tick(); const all = root.querySelectorAll(".settings-result").map(b => b.textContent); field.value = ""; field.fire("input"); await tick(); return all; };

  await go("General");
  assert.equal(nav("Machines"), undefined, "With the Lab off, Machines is not in the sidebar");
  assert.ok(!root.querySelector("select.settings-page-picker").textContent.includes("Machines"), "nor in the narrow page picker");
  assert.ok(!(await found("distro")).some(x => x.startsWith("Machines")), "nor in the search");
  // A link that still names the page says where to turn it on, and asks the app nothing.
  events.onSettingsSection("machines"); await tick();
  assert.ok(page().textContent.includes(LOCKED));
  assert.equal(page().querySelector("[data-machine]"), null);
  assert.deepEqual(machineCalls, [], "The page reads nothing while its Lab is off");
  button("Labs").fire("click"); await tick();
  assert.equal(location.hash, "labs", "and its one button opens Labs");

  machinesView = { wsl: "ready", build: "1.4.0", distros: [
    distro("Ubuntu", { kind: "off" }, { default: true, running: true }),
    distro("Debian", { kind: "off" }),
    distro("Legacy", { kind: "wsl1" }, { version: 1 }),
    distro("Gone", { kind: "missing" }, { version: 0, rules: 3, projects: 2, policies: 1 }),
    distro("Fresh", { kind: "not_installed", failed: false }),
    distro("NoCopy", { kind: "not_installed", failed: true }),
    distro("Copying", { kind: "installing" }),
    distro("Booting", { kind: "starting", attempt: 2 }),
    distro("Arch", { kind: "connected", build: "1.4.0", bridge: 3, hook: 7, user: "dev" }, { running: true, rules: 1 }),
    distro("Older", { kind: "updating", build: "1.3.0", relaying: true }),
    distro("Swap", { kind: "updating", build: "1.3.0", relaying: false }),
    distro("Flaky", { kind: "reconnecting", attempt: 4, step: "hello" }),
    ...["start", "hello", "socket", "version", "copy", "ended"].map(step => distro(`Fail-${step}`, { kind: "failed", step })),
  ] };
  events.onSettings({ labs: { wsl: true } }); await tick();
  assert.ok(nav("Machines"), "Turning the Lab on brings the page to the sidebar");
  assert.ok((await found("distro")).some(x => x.startsWith("Machines")), "and to the search");
  await go("Machines");
  assert.deepEqual(machineCalls, [["machinesList", true]], "Opening the page reads the distro list again");
  assert.equal(page().querySelectorAll("h1").length, 1);
  assert.ok(page().textContent.includes("This Windows PC, where Vults runs."), "This computer comes first, with no control");
  assert.equal(page().querySelectorAll(".row").find(r => r.querySelector(".row-title")?.textContent === "This computer").querySelectorAll("button, input").length, 0);
  assert.ok(page().textContent.includes(MEMORY), "The page says an enabled distro keeps running and uses memory, and how to stop it");
  for (const [name, words] of [
    ["Ubuntu", "Off. The distro is running."],
    ["Debian", "Off. The distro is stopped."],
    ["Legacy", "Only WSL 2 distros can be turned on: convert it with wsl --set-version Legacy 2."],
    ["Gone", "This distro no longer exists. Its saved rules are kept until you forget this machine."],
    ["Fresh", "On, but the two programs are not in the distro yet."],
    ["NoCopy", "The two programs could not be copied into the distro."],
    ["Copying", "Copying the two programs into the distro…"],
    ["Booting", "Starting, attempt 2. It may take a while when the distro has to start first."],
    ["Arch", "Connected as dev. Build 1.4.0, bridge protocol 3, hook protocol 7."],
    ["Older", "Another version (1.3.0) was found in the distro and is being replaced. Its sessions still arrive meanwhile."],
    ["Swap", "Another version (1.3.0) was found in the distro and is being replaced. Its sessions arrive once that is done."],
    ["Flaky", "Reconnecting, attempt 4. Vults started in the distro but did not answer."],
    ["Fail-start", "The distro could not be started."],
    ["Fail-hello", "Vults started in the distro but did not answer."],
    ["Fail-socket", "Vults could not open the socket that agents reach it through."],
    ["Fail-version", "The distro still speaks another version, even after being replaced."],
    ["Fail-copy", "The two programs could not be copied into the distro."],
    ["Fail-ended", "The connection kept ending."],
  ]) {
    const line = card(name)?.querySelector(".row-about");
    assert.ok(line?.textContent.includes(words), `${name} says its state in words: ${line?.textContent}`);
    assert.equal(line.getAttribute("role"), "status", "A state that changes on its own is a live status");
    // Retry is offered where something failed, and nowhere else.
    assert.equal(!!within(name, "Retry"), name.startsWith("Fail-") || name === "NoCopy", `${name}: Retry only after a failure`);
  }
  assert.ok(card("Ubuntu").textContent.includes("Default distro"), "WSL's default distro is marked");
  assert.ok(!card("Debian").textContent.includes("Default distro"));
  // Before the consent click the row says what is copied and where; a distro that is on no longer asks.
  for (const name of ["Ubuntu", "Debian"]) {
    assert.ok(card(name).textContent.includes(COPY), `${name} says what turning it on copies, and where`);
    assert.ok(card(name).textContent.includes("Later updates of those two programs happen without a new click."));
    assert.ok(within(name, "Turn on") && !within(name, "Turn off"));
  }
  assert.ok(!card("Arch").textContent.includes(COPY));
  assert.ok(within("Arch", "Turn off") && !within("Arch", "Turn on"), "A distro that is on offers only the way off");
  assert.ok(!within("Legacy", "Turn on") && !within("Legacy", "Turn off"), "A WSL 1 distro cannot be turned on");
  assert.ok(!card("Legacy").textContent.includes(COPY));
  assert.ok(!within("Gone", "Turn on"), "A distro that no longer exists cannot be turned on");
  assert.equal(within("Ubuntu", "Turn on").getAttribute("aria-label"), "Turn on Ubuntu", "Each distro's button names its distro");

  machineCalls.length = 0;
  within("Debian", "Turn on").fire("click"); await tick();
  assert.deepEqual(machineCalls, [["machineEnable", "wsl:Debian"]], "Turn on asks for that distro, by its machine");
  within("Arch", "Turn off").fire("click"); await tick();
  assert.deepEqual(machineCalls.at(-1), ["machineDisable", "wsl:Arch"], "Turn off asks for that distro");
  within("Fail-socket", "Retry").fire("click"); await tick();
  assert.deepEqual(machineCalls.at(-1), ["machineRetry", "wsl:Fail-socket"], "Retry asks the app to try that distro again");
  within("NoCopy", "Retry").fire("click"); await tick();
  assert.deepEqual(machineCalls.at(-1), ["machineEnable", "wsl:NoCopy"], "A failed copy is retried by the same consent");

  // A command that fails says so in its distro's card, with the app's own words, and can be tried again.
  globalThis.failReads = new Set(["machineDisable"]);
  within("Arch", "Turn off").fire("click"); await tick();
  assert.ok(card("Arch").querySelector(".note.error")?.textContent.includes("Could not turn off this distro."));
  assert.equal(card("Arch").querySelector(".note.error").getAttribute("role"), "alert");
  assert.equal(card("Debian").querySelector(".note.error"), null, "Only that distro's card carries the failure");
  assert.equal(within("Arch", "Turn off").disabled, false);
  globalThis.failReads = new Set();
  within("Arch", "Turn off").fire("click"); await tick();
  assert.equal(card("Arch").querySelector(".note.error"), null, "The next try clears it");

  // Forget asks first, says exactly what goes and what stays, and names the machine it forgets.
  machineCalls.length = 0;
  within("Gone", "Forget this machine…").fire("click");
  assert.deepEqual(machineCalls, [], "The first click only asks");
  const effect = card("Gone").querySelector(".confirm-effect").textContent;
  assert.ok(effect.includes("its Always rules (3), its policies (1) and its project choices (2)"), "with the counts it removes, its policies among them");
  assert.ok(effect.includes("Connections go back to this computer's GitHub CLI if they used this distro's."));
  assert.ok(card("Gone").textContent.includes("Saved for this machine: Always rules, 3; policies, 1; project choices, 2."));
  assert.ok(effect.includes("The distro itself is not touched."));
  assert.ok(effect.includes("A distro created again under the same name is the same machine"));
  assert.equal(document.activeElement.textContent, "Cancel", "Cancel takes the focus");
  // The app reports a state meanwhile: the question stays where the user left it.
  events.onMachines(machinesView); await tick();
  assert.ok(within("Gone", "Forget this machine"), "A repaint keeps the question open");
  within("Gone", "Cancel").fire("click");
  assert.deepEqual(machineCalls, []);
  within("Gone", "Forget this machine…").fire("click");
  within("Gone", "Forget this machine").fire("click"); await tick(); await tick();
  assert.deepEqual(machineCalls, [["machineForget", "wsl:Gone"]], "The confirmed click forgets that machine, once");

  // Which gh Connections use is chosen per machine: a distro that is on offers its own, one at
  // a time, and a distro that is off, WSL 1 or gone offers nothing.
  const ghOf = name => card(name).querySelectorAll("input").find(i => i.getAttribute("aria-label") === `Use the GitHub CLI of ${name} for Connections`);
  assert.ok(ghOf("Arch") && ghOf("Booting"), "A distro that is on offers its GitHub CLI");
  for (const none of ["Ubuntu", "Legacy", "Gone"]) assert.equal(ghOf(none), undefined, `${none} offers none`);
  assert.equal(ghOf("Arch").checked, false);
  assert.ok(card("Arch").textContent.includes("Connections use this computer's GitHub CLI (gh)."), "and says whose is used now");
  machineCalls.length = 0;
  ghOf("Arch").checked = true; ghOf("Arch").fire("change"); await tick(); await tick();
  assert.deepEqual(machineCalls, [["machineGh", "wsl:Arch", true]], "The choice names the distro");
  assert.equal(ghOf("Arch").checked, true);
  assert.ok(card("Arch").textContent.includes("Connections use the GitHub CLI (gh) installed in this distro, with its own login, while the distro is connected."));
  // The connection that uses it says so, with the way back to this page.
  await go("Repositories and issues"); await tick(); await tick();
  assert.ok(page().textContent.includes("Uses the GitHub CLI (gh) of the WSL distro Arch, with its own login, while that distro is connected. Change it in Settings → Machines."));
  await go("Machines"); await tick();
  ghOf("Arch").checked = false; ghOf("Arch").fire("change"); await tick(); await tick();
  assert.deepEqual(machineCalls.filter(c => c[0] === "machineGh").at(-1), ["machineGh", "wsl:Arch", false], "Turning it off is this computer's again");
  await go("Repositories and issues"); await tick(); await tick();
  assert.ok(!page().textContent.includes("Uses the GitHub CLI (gh) of the WSL distro"), "With this computer's gh the connection says nothing new");
  await go("Machines"); await tick();

  // GitLab's glab is chosen apart, the same way (G2): its own switch, its own note.
  const glabOf = name => card(name).querySelectorAll("input").find(i => i.getAttribute("aria-label") === `Use the GitLab CLI of ${name} for Connections`);
  assert.ok(glabOf("Arch") && glabOf("Booting"), "A distro that is on offers its GitLab CLI");
  for (const none of ["Ubuntu", "Legacy", "Gone"]) assert.equal(glabOf(none), undefined, `${none} offers no GitLab CLI`);
  assert.ok(card("Arch").textContent.includes("Connections use this computer's GitLab CLI (glab)."));
  machineCalls.length = 0;
  glabOf("Arch").checked = true; glabOf("Arch").fire("change"); await tick(); await tick();
  assert.deepEqual(machineCalls, [["machineGlab", "wsl:Arch", true]], "The GitLab choice names the distro, and only it");
  assert.equal(ghOf("Arch").checked, false, "gh's choice is untouched");
  assert.ok(card("Arch").textContent.includes("Connections use the GitLab CLI (glab) installed in this distro, with its own login, while the distro is connected."));
  await go("Repositories and issues"); await tick(); await tick();
  assert.ok(page().textContent.includes("Uses the GitLab CLI (glab) of the WSL distro Arch, with its own login, while that distro is connected. Change it in Settings → Machines."));
  assert.ok(!page().textContent.includes("Uses the GitHub CLI (gh) of the WSL distro"), "GitHub's connection says nothing of it");
  await go("Machines"); await tick();
  glabOf("Arch").checked = false; glabOf("Arch").fire("change"); await tick(); await tick();
  assert.deepEqual(machineCalls.at(-1), ["machineGlab", "wsl:Arch", false]);

  // The page follows the app: an event repaints the states without a read.
  machineCalls.length = 0;
  events.onMachines({ wsl: "ready", build: "1.4.0", distros: [distro("Debian", { kind: "connected", build: "1.4.0", bridge: 3, hook: 7, user: "ana" }, { running: true })] }); await tick();
  assert.ok(card("Debian").querySelector(".row-about").textContent.includes("Connected as ana."), "A machines event repaints the row");
  assert.equal(card("Ubuntu"), undefined);
  assert.deepEqual(machineCalls, []);
  // WSL itself: absent, not this system, unreadable, or empty, each in one sentence.
  for (const [wsl, words, retry] of [
    ["not_installed", "WSL is not installed on this computer.", false],
    ["unsupported", "WSL distros exist only on Windows.", false],
    ["failed", "Could not list the WSL distros.", true],
  ]) {
    events.onMachines({ wsl, build: "1.4.0", distros: [] }); await tick();
    assert.ok(page().textContent.includes(words), `${wsl} is said in words`);
    assert.equal(page().querySelector("[data-machine]"), null);
    assert.equal(!!button("Try again"), retry, `${wsl}: a retry only where one can help`);
    assert.equal(button("Turn on"), undefined, "Nothing is offered");
  }
  button("Try again").fire("click"); await tick();
  assert.deepEqual(machineCalls, [["machinesList", true]], "Try again reads the distro list again");
  events.onMachines({ wsl: "ready", build: "1.4.0", distros: [] }); await tick();
  assert.ok(page().textContent.includes("No WSL distro was found on this computer."));
  button("Refresh").fire("click"); await tick();
  assert.deepEqual(machineCalls.at(-1), ["machinesList", true], "Refresh reads the distro list again");
  globalThis.failReads = new Set(["machinesList"]);
  await go("General"); await go("Machines");
  assert.ok(page().textContent.includes("Could not read the machines."), "A failed read says so instead of looking empty");
  globalThis.failReads = new Set();
  button("Try again").fire("click"); await tick();
  assert.ok(card("Ubuntu"), "and recovers on Try again");

  // The Lab goes off with the page open: it leaves the sidebar and says where it went.
  events.onSettings({ labs: {} }); await tick();
  assert.equal(nav("Machines"), undefined);
  assert.ok(page().textContent.includes(LOCKED));
  assert.equal(page().querySelector("[data-machine]"), null);
  // Back on for the search index below, which lists every page that can be shown.
  events.onSettings({ labs: { wsl: true } }); await tick();
  assert.ok(card("Ubuntu"), "Turned on again, the open page reads and draws its distros");
  console.log("check-settings-ui: Machines behind its Lab, every distro state in words, consent text, commands by machine, confirmed Forget and live repaint");
}

// A connected distro lists its agents under its card, as Agents lists this computer's: found or
// not in the distro, each one's state, and Install, Update and Remove through the same review,
// every call naming the distro. A bridge that is older says so and offers nothing to write.
{
  const distro = (name, state) => ({ machine: `wsl:${name}`, name, default: false, version: 2, running: true,
    enabled: state.kind !== "off", state, rules: 0, projects: 0, policies: 0, gh: false });
  const connected = { kind: "connected", build: "1.4.0", bridge: 2, hook: 9, user: "dev" };
  const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
  const show = async distros => { events.onMachines({ wsl: "ready", build: "1.4.0", distros }); await settle(); };
  const agents = name => page().querySelectorAll("div.machine-agents").find(n => n.dataset.machineAgents === `wsl:${name}`);
  const item = (name, agent) => agents(name).querySelectorAll("button.provider-item").find(b => b.querySelector(".provider-name").textContent === agent);
  const act = (name, label) => agents(name).querySelectorAll("button").find(b => b.textContent === label);
  // The distro's own Check again (named for it), not the agent standing row's.
  const recheck = name => agents(name).querySelectorAll("button").find(b => b.getAttribute("aria-label") === `Check ${name} again`);
  const groups = name => agents(name).querySelectorAll(".provider-group").map(g => g.textContent);
  const calls = kind => agentCalls.filter(c => c[0] === kind);
  const BACKUP = "/home/dev/.claude/settings.json.bak-20261201-000000Z";

  await go("Machines");
  // From a clean start: the page above already showed a connected distro.
  await show([distro("Arch", { kind: "off" })]);
  agentCalls.length = 0;
  await show([distro("Arch", connected), distro("Debian", { kind: "off" }), distro("Booting", { kind: "starting", attempt: 1 })]);
  assert.deepEqual(calls("machineAgents"), [["machineAgents", "wsl:Arch", false]], "Only the connected distro is asked which agents it has, once");
  assert.ok(calls("installStatus").length > 5 && calls("installStatus").every(c => c[2] === "wsl:Arch"), "Each agent's state is read from that distro");
  assert.ok(calls("installStatus").some(c => c[1] === "claude") && calls("installStatus").some(c => c[1] === "codex"), "for every agent the installer knows");
  assert.equal(agents("Debian"), undefined, "A distro that is off lists no agents");
  assert.equal(agents("Booting"), undefined, "nor one that is still starting");
  const section = agents("Arch");
  assert.ok(section.textContent.includes("Agents in Arch"), "The list names its distro");
  assert.ok(section.textContent.includes("Each install writes the agent's own configuration inside the distro, after you review the change. A dated backup is kept beside the file."));
  assert.deepEqual(groups("Arch"), ["In this distro, not connected yet", "Not found in this distro"], "Found in the distro first, the rest after");
  assert.ok(item("Arch", "Claude Code").textContent.includes("Not connected yet"), "An agent whose CLI the distro has is ready to connect");
  assert.ok(item("Arch", "Codex").textContent.includes("Not in this distro"), "One it does not have says so, in the distro's words");
  assert.equal(item("Arch", "Claude Code").getAttribute("aria-checked"), "true", "The first agent found is the one shown");
  assert.equal(item("Arch", "Claude Code").dataset.setting, "machine-agent:wsl:Arch:claude");
  assert.equal(section.querySelector(".agent-detail").querySelector(".path").textContent, "/home/dev/.claude/settings.json", "Its config is the distro's own path");
  assert.ok(!section.textContent.includes("In Zeca's chat"), "The chat's engines are this computer's: a distro's agent has no engine row");
  assert.ok(!section.textContent.includes("on this computer"), "Nothing in a distro's list speaks of this computer");
  assert.equal(recheck("Arch").textContent, "Check again");

  // Install: the first click only prepares the review; the second writes, with that fingerprint.
  agentCalls.length = 0;
  assert.ok(act("Arch", "Install hooks…").classList.contains("primary"), "Installing is the step that is due");
  act("Arch", "Install hooks…").fire("click"); await settle();
  assert.deepEqual(calls("installPreview"), [["installPreview", "claude", true, "wsl:Arch"]], "The preview is asked of the distro");
  assert.deepEqual(calls("installApply"), [], "and nothing is written before the review");
  assert.ok(agents("Arch").textContent.includes("Review the install"));
  assert.ok(agents("Arch").querySelector("pre.diff").textContent.includes("'/home/dev/.vults/bin/vults-hook' --agent claude Stop"), "The diff shows the distro's own hook command");
  assert.equal(act("Arch", "Install hooks…"), undefined, "While a review is open no other write is offered");
  act("Arch", "Write the file").fire("click"); await settle();
  assert.deepEqual(calls("installApply"), [["installApply", "claude", true, "f00d", "wsl:Arch"]], "The write carries the fingerprint of the diff that was shown, and the distro");
  assert.ok(agents("Arch").textContent.includes(`Hooks installed. Backup: ${BACKUP}`), "The backup's path in the distro is shown after");
  assert.deepEqual(groups("Arch"), ["Connected to Vults", "Not found in this distro"]);
  assert.ok(item("Arch", "Claude Code").textContent.includes("Connected"));

  // Update: Check again asks the distro's shell afresh and reads every state again.
  distroAgents.outdated.add("claude");
  agentCalls.length = 0;
  recheck("Arch").fire("click"); await settle();
  assert.deepEqual(calls("machineAgents"), [["machineAgents", "wsl:Arch", true]], "Check again asks the login shell again");
  assert.ok(item("Arch", "Claude Code").textContent.includes("Update available"));
  assert.ok(act("Arch", "Update hooks…").classList.contains("primary"), "An update is the step that is due");
  act("Arch", "Update hooks…").fire("click"); await settle();
  act("Arch", "Write the file").fire("click"); await settle();
  assert.deepEqual(calls("installApply"), [["installApply", "claude", true, "f00d", "wsl:Arch"]]);
  assert.ok(item("Arch", "Claude Code").textContent.includes("Connected"));

  // Remove: its own review, then the hooks are gone and the backup is named.
  agentCalls.length = 0;
  act("Arch", "Remove hooks…").fire("click"); await settle();
  assert.deepEqual(calls("installPreview"), [["installPreview", "claude", false, "wsl:Arch"]]);
  assert.ok(agents("Arch").textContent.includes("Review the removal"));
  act("Arch", "Cancel").fire("click"); await settle();
  assert.deepEqual(calls("installApply"), [], "Cancel writes nothing");
  act("Arch", "Remove hooks…").fire("click"); await settle();
  act("Arch", "Write the file").fire("click"); await settle();
  assert.deepEqual(calls("installApply"), [["installApply", "claude", false, "f00d", "wsl:Arch"]]);
  assert.ok(agents("Arch").textContent.includes(`Hooks removed. Backup: ${BACKUP}`));
  assert.ok(item("Arch", "Claude Code").textContent.includes("Not connected yet"));

  // The distro's own installer refuses (the file changed since the preview): its words follow ours.
  distroAgents.fail.installApply = "/home/dev/.claude/settings.json changed since the preview. Nothing was written: review the new diff";
  act("Arch", "Install hooks…").fire("click"); await settle();
  act("Arch", "Write the file").fire("click"); await settle();
  assert.ok(agents("Arch").querySelector(".note.error").textContent.includes("Could not write the file. Details: /home/dev/.claude/settings.json changed since the preview."), "A refusal from the distro is said as this computer's is");
  // The distro never answered the write: the page does not claim either outcome.
  distroAgents.fail.installApply = "machine:timed_out";
  act("Arch", "Install hooks…").fire("click"); await settle();
  act("Arch", "Write the file").fire("click"); await settle();
  assert.equal(agents("Arch").querySelector(".note.error").textContent, "The distro did not say whether it wrote the file. Its state is read again below: check it before trying again.");
  // Any other failure on the way is a whole sentence, never a code.
  distroAgents.fail = { installPreview: "machine:not_connected" };
  act("Arch", "Install hooks…").fire("click"); await settle();
  assert.equal(agents("Arch").querySelector(".note.error").textContent, "This distro is not connected right now. Check its state above, then try again.");
  assert.ok(!/machine:[a-z_]/.test(page().textContent), "No code reaches the page");
  distroAgents.fail = {};

  // An older bridge: the page says it must be updated, and offers nothing to write.
  distroAgents.fail = { machineAgents: "machine:outdated" };
  agentCalls.length = 0;
  recheck("Arch").fire("click"); await settle();
  const older = page().querySelectorAll("section.card.read-state").find(c => c.textContent.includes("is older than this app"));
  assert.ok(older, "An older bridge is said in words");
  assert.ok(older.textContent.includes("The copy of Vults inside this distro is older than this app, so its agents cannot be set up from here yet. It must be updated: turn the distro off and on again to copy this app's version into it."));
  assert.equal(older.querySelector(".note.error").getAttribute("role"), "alert");
  assert.equal(agents("Arch"), undefined, "and no agent is listed");
  assert.equal(page().querySelectorAll("button").find(b => b.textContent === "Install hooks…"), undefined, "nor any install offered");
  assert.deepEqual(calls("installStatus"), [], "No agent's state is asked of a bridge that cannot answer");
  distroAgents.fail = {};
  older.querySelectorAll("button").find(b => b.textContent === "Check again").fire("click"); await settle();
  assert.ok(agents("Arch"), "Once it answers again the list is back");

  // A login shell that did not answer: said, since an agent may then be missed.
  distroAgents.login = false;
  recheck("Arch").fire("click"); await settle();
  assert.ok(agents("Arch").textContent.includes("This distro's login shell did not answer, so only the usual folders were searched."));
  distroAgents.login = true;
  recheck("Arch").fire("click"); await settle();
  assert.ok(!agents("Arch").textContent.includes("login shell did not answer"));

  // An agent with no Linux build is said as such for a distro, with nothing to install.
  distroAgents.unavailable = ["droid"];
  recheck("Arch").fire("click"); await settle();
  assert.ok(groups("Arch").includes("Not available on Linux"), "Its own group, apart from what is only not found");
  assert.ok(item("Arch", "Factory Droid").textContent.includes("Not available on Linux"));
  item("Arch", "Factory Droid").fire("click"); await settle();
  const noBuild = agents("Arch").querySelector(".agent-detail");
  assert.ok(noBuild.textContent.includes("Factory Droid is not available on Linux, so it cannot run in a WSL distro. Nothing is installed for it here."));
  assert.equal(noBuild.querySelectorAll("button").length, 0, "and no button offers to install it");
  distroAgents.unavailable = [];
  recheck("Arch").fire("click"); await settle();
  assert.ok(!groups("Arch").includes("Not available on Linux"));

  // The connection drops: its agents leave with it, and a new connection reads them again.
  agentCalls.length = 0;
  await show([distro("Arch", { kind: "reconnecting", attempt: 1, step: "ended" })]);
  assert.equal(agents("Arch"), undefined, "A distro that is not connected lists no agents");
  assert.deepEqual(agentCalls, [], "and nothing is asked of it");
  await show([distro("Arch", connected)]);
  assert.deepEqual(calls("machineAgents"), [["machineAgents", "wsl:Arch", false]], "A new connection is a new bridge: read again");
  assert.ok(agents("Arch"));

  // What each agent can do there: the doctor's rows, read in the distro, under its agents.
  const fold = agents("Arch").querySelectorAll("details").find(d => d.dataset.setting === "machine-doctor:wsl:Arch");
  assert.ok(fold?.textContent.includes("What each agent can do in Arch"), "The distro's doctor is under its agents");
  assert.deepEqual(calls("machineDoctor"), [["machineDoctor", "wsl:Arch", false]], "asked of that distro, once");
  assert.ok(fold.textContent.includes("2.1.332 (Claude Code)"), "with the version its CLI says there");
  assert.ok(fold.textContent.includes("Not installed"), "and an agent the distro lacks said as such");

  // Settings → Agents is grouped by machine: this computer's list with no machine in its
  // calls, then each distro that is on, with its own state.
  await show([distro("Arch", connected), distro("Booting", { kind: "starting", attempt: 1 }), distro("Debian", { kind: "off" })]);
  await go("Agents"); await settle();
  // One machine at a time, chosen by its tab: this computer first, then each distro that is on.
  const panes = () => page().querySelectorAll(".provider-pane").map(p => p.dataset.agentsOf).filter(Boolean);
  const tabs = () => page().querySelector("div.machine-tabs")?.querySelectorAll("button") ?? [];
  const tab = name => tabs().find(b => b.textContent === name);
  const names = tabs().map(b => b.textContent);
  assert.equal(names[0], "This computer", "This computer's tab comes first");
  assert.ok(names.includes("Arch") && names.includes("Booting"), "Each distro that is on has a tab");
  assert.ok(!names.includes("Debian"), "A distro that is off has no tab");
  assert.equal(tab("This computer").getAttribute("aria-pressed"), "true");
  assert.deepEqual(panes(), ["local"], "This computer's list shows first");
  assert.ok(page().textContent.includes("Agents on this computer"));
  tab("Arch").fire("click"); await settle();
  assert.deepEqual(panes(), ["wsl:Arch"], "A distro's tab shows its own list");
  assert.ok(agents("Arch").textContent.includes("Agents in Arch"), "The distro's list names it");
  tab("Booting").fire("click"); await settle();
  assert.ok(page().textContent.includes("Agents in Booting"), "A distro that is on and not connected is named too");
  assert.ok(page().textContent.includes("This distro is not connected right now, so its agents cannot be listed. Check its state in Settings → Machines."));
  tab("This computer").fire("click"); await settle();

  // A rule and a project of a distro are listed with it, and removed or changed by its machine.
  rulesView = [{ agent: "claude", cwd: "C:\\proj", tool: "Bash", target: "Bash · git status" },
    { agent: "claude", cwd: "/home/dev/proj", tool: "Bash", target: "Bash · make test", machine: "wsl:Arch" }];
  await go("Approvals"); await settle();
  const ruleRows = page().querySelectorAll(".row").filter(r => r.querySelector(".row-title")?.textContent.startsWith("Bash · "));
  assert.equal(ruleRows.length, 2);
  assert.ok(!ruleRows[0].textContent.includes("WSL"), "This computer's rule says nothing new");
  assert.ok(ruleRows[1].textContent.includes("Answers only in the WSL distro Arch."), "A distro's rule names its machine");
  rulesView = [];
  machineProjectsView = [{ machine: "wsl:Arch", name: "Arch", cwd: "/home/dev/proj", prefs: { mute: true } }];
  await go("Projects"); await settle();
  const projectRow = page().querySelectorAll(".row").find(r => r.querySelector(".row-title")?.textContent === "proj");
  assert.ok(projectRow?.textContent.includes("In the WSL distro Arch."), "A distro's project names its machine");
  writes.length = 0;
  const pinned = projectRow.querySelectorAll("label").find(l => l.textContent === "Pinned").querySelector("input");
  pinned.checked = true; pinned.fire("change"); await settle();
  assert.deepEqual(writes.find(w => w[0] === "projectSet"), ["projectSet", "/home/dev/proj", { mute: true, pin: true }, "wsl:Arch"], "Its choice is saved for that machine");
  machineProjectsView = [];
  await show([distro("Arch", connected)]);

  // This computer's own list is the same code with no machine: none of its calls names one.
  await go("Agents"); await settle();
  assert.ok(page().querySelector(".provider-pane").dataset.agentsOf === "local");
  assert.ok(page().textContent.includes("Agents on this computer"));
  assert.ok(localInstallMachines.length > 0 && localInstallMachines.every(m => m === null || m === undefined), "This computer's installer calls name no machine");
  await go("Machines"); await settle();
  console.log("check-settings-ui: a connected distro's agents by its login shell, Install, Update and Remove through the review with the distro named, refusals in words, an older bridge said, this computer unchanged");
}

// Settings search: the index holds every row each page draws, and a result opens its row.
{
  const { readFileSync, writeFileSync } = await import("node:fs");
  const indexPath = fileURLToPath(new URL("../ui/src/surfaces/settings/search-index.gen.ts", import.meta.url));
  const rows = [];
  const catalog = readFileSync(fileURLToPath(new URL("../ui/src/i18n/pt-BR.ts", import.meta.url)), "utf8");
  // Ids that only name a group or a control (dictation-group-voice, theme:dark) are not titles.
  const id = title => /^[a-z0-9]+(-[a-z0-9]+)+$/.test(title) || /^[a-z]+:/.test(title) || /:\d+$/.test(title);
  const sectionOf = node => {
    for (let n = node; n; n = n.parentElement) if (n.dataset?.dictationSection) return `dictation${n.dataset.dictationSection}`;
    return null;
  };
  const collect = place => {
    for (const node of page().querySelectorAll("[data-setting]")) {
      const title = node.dataset.setting;
      // Only a translated sentence is a title: what the mock data names (a provider) is not.
      if (!title || id(title) || !catalog.includes(JSON.stringify(title) + ":")) continue;
      const where = place.startsWith("dictation") ? sectionOf(node) ?? place : place;
      if (rows.some(r => r.title === title && (r.place === where || (where.startsWith("dictation") && r.place.startsWith("dictation"))))) continue;
      rows.push({ place: where, title });
    }
  };
  const labels = root.querySelectorAll("button.nav").map(n => n.textContent).filter(l => l !== "Dictation");
  for (const label of labels) { await go(label); collect(location.hash.replace(/^#/, "")); }
  for (const id of ["voice", "conversation", "keys", "commands", "words", "styles", "meetings", "agents", "paste", "privacy"]) {
    await dictationPage(id); collect(`dictation${id}`);
  }
  const text = `// Generated by \`VULTS_REGEN=1 node scripts/check-settings-ui.mjs\`; do not edit.\nexport const SETTINGS_INDEX: { place: string; title: string }[] = [\n${rows.map(r => `  { place: ${JSON.stringify(r.place)}, title: ${JSON.stringify(r.title)} },`).join("\n")}\n];\n`;
  if (process.env.VULTS_REGEN) writeFileSync(indexPath, text);
  const index = readFileSync(indexPath, "utf8");
  const missing = rows.filter(r => !index.includes(JSON.stringify(r.title)));
  assert.deepEqual(missing, [], "Every row is in the search index: run VULTS_REGEN=1 node scripts/check-settings-ui.mjs");
  await go("General");
  const field = root.querySelector("input.settings-search");
  assert.ok(field, "Settings has a search field");
  field.value = "awake"; field.fire("input"); await tick();
  const result = root.querySelectorAll(".settings-result").find(b => b.textContent.startsWith("Keep the computer awake"));
  assert.ok(result, "A word finds its row, with its page");
  assert.equal(field.getAttribute("role"), "combobox", "The field drives a listbox");
  assert.equal(root.querySelector("[role=\"listbox\"]")?.id, "settings-results");
  const titles = () => root.querySelectorAll(".settings-result").map(b => b.textContent);
  // A page is found by its own words, in English or the user's language, even with no row named so.
  field.value = "github"; field.fire("input"); await tick();
  assert.ok(titles().some(x => x.startsWith("Repositories and issues")), "\"github\" finds the connections page");
  field.value = "full access"; field.fire("input"); await tick();
  assert.ok(titles().some(x => x.startsWith("Approvals")), "\"full access\" finds Approvals");
  // A word matches only where a word starts: "tem" is not the end of "system".
  field.value = "stem"; field.fire("input"); await tick();
  assert.ok(!titles().some(x => /system/i.test(x)), "the middle of a word is not a match");
  // The arrow keys move the mark, Enter opens the marked one.
  field.value = "budget"; field.fire("input"); await tick(); await tick();
  const first = titles()[1];
  field.fire("keydown", { key: "ArrowDown" });
  assert.equal(root.querySelectorAll(".settings-result")[1].getAttribute("aria-selected"), "true", "ArrowDown marks the next result");
  assert.ok(first);
  field.value = "zzqx"; field.fire("input"); await tick();
  assert.ok(root.textContent.includes("No setting matches."));
  field.value = "budget"; field.fire("input"); await tick();
  root.querySelectorAll(".settings-result")[0].fire("click"); await tick();
  assert.equal(location.hash, "activity", "A result opens its page");
  assert.equal(field.value, "", "and the field clears");
  // X3: the palette's link to one row (`<page>-<place in the index>`) opens its page at that row.
  const indexRows = [...index.matchAll(/\{ place: "([a-z]+)", title: (".*?") \},\n/g)].map(m => ({ place: m[1], title: JSON.parse(m[2]) }));
  const at = indexRows.findIndex(r => r.place === "chat" && r.title === "Name conversations with a model");
  assert.ok(at > 0);
  await go("General");
  events.onSettingsSection(`chat-${at}`); await tick();
  assert.equal(location.hash, "chat", "the row's page opens");
  // A later repaint draws the page again; the focus, kept by its row's key, says where it landed.
  assert.equal(document.activeElement?.dataset.setting, "Name conversations with a model", "and the focus lands on the row");
  await go("General");
  events.onSettingsSection(`appearance-${at}`); await tick();
  assert.equal(location.hash, "general", "a link whose page and row disagree goes nowhere");
  console.log(`check-settings-ui: settings search over ${rows.length} rows; a result opens its page and row; a palette link lands on its row`);
}

// K1: when Zeca speaks unasked, three choices on his page; the click saves it, and Now is the default.
{
  await go("Zeca");
  const choice = page().querySelectorAll("div.segmented").find(n => n.attributes["aria-label"] === "When Zeca speaks unasked");
  assert.ok(choice, "Zeca's page offers when he speaks unasked");
  const options = choice.children.map(b => [b.textContent, b.getAttribute("aria-pressed")]);
  assert.deepEqual(options, [["Now", "true"], ["On your return", "false"], ["Never", "false"]], "Now until the user picks another");
  assert.ok(page().textContent.includes("Cards always open the island."), "the row says cards are never held");
  const before = writes.length;
  choice.children[1].fire("click"); await tick(); await tick();
  assert.deepEqual(writes.slice(before), [["setZecaSpeaks", "debrief"]], "On your return is saved through the app");
  assert.equal(choice.children[1].getAttribute("aria-pressed"), "true");
  console.log("check-settings-ui: when Zeca speaks unasked, now, on your return or never, saved on a click");
}

// About: a report for help goes to the clipboard, and says so.
{
  let copied = null;
  Object.defineProperty(globalThis.navigator, "clipboard", { value: { writeText: async text => { copied = text; } }, configurable: true });
  await go("About");
  const copy = page().querySelectorAll("button").find(b => b.textContent === "Copy report");
  assert.ok(copy, "About offers a report for help");
  copy.fire("click"); await tick(); await tick(); await tick();
  assert.equal(copied, "Vults 0.0.0\nSystem: linux x86_64\n", "the report reaches the clipboard as written");
  assert.ok(page().textContent.includes("Report copied."), "and the page says so");
  assert.ok(page().querySelectorAll("button").some(b => b.textContent === "Open folder"), "the logs folder opens from About");
  console.log("check-settings-ui: About copies a report for help and opens the logs folder");
}
