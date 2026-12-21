// The preview window's bar (B3) and where links open (B1), without a browser: the bar's controls
// each ask the app for their one thing, the address is sent as typed and a refusal is said; the
// bridge sends a Ctrl+click as `system`; Settings offers the preview only while its Lab is on.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  className = ""; title = ""; value = ""; placeholder = ""; type = ""; hidden = false; disabled = false;
  classList = {
    contains: name => this.className.split(" ").includes(name),
    add: name => { if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim(); },
    remove: name => { this.className = this.className.split(" ").filter(v => v !== name).join(" "); },
    toggle: (name, on = !this.classList.contains(name)) => this.classList[on ? "add" : "remove"](name),
  };
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  append(...nodes) { for (const node of nodes) node.parent = this; this.children.push(...nodes); }
  replaceChildren(...nodes) { this.text = ""; this.children = []; this.append(...nodes); }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  matches(selector) { return selector.split(",").some(s => s.trim().startsWith(".") ? this.classList.contains(s.trim().slice(1)) : this.tag === s.trim()); }
  querySelectorAll(selector) { return nodes(this).slice(1).filter(node => node.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  focus() { document.activeElement = this; }
  closest(selector) { let at = this; while (at && !(selector.startsWith(".") ? at.classList.contains(selector.slice(1)) : at.tag === selector)) at = at.parent; return at ?? null; }
}
const nodes = element => [element, ...element.children.flatMap(nodes)];
const windowListeners = {};
globalThis.document = { createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; },
  body: new Element("body"), documentElement: new Element("html"), activeElement: null, addEventListener() {} };
globalThis.window = globalThis;
globalThis.addEventListener = (event, fn, capture) => { (windowListeners[event] ??= []).push({ fn, capture }); };
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
globalThis.setTimeout = () => 0;
const invoked = [];
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (cmd, args) => { invoked.push([cmd, args]); return null; },
  transformCallback: () => 0,
  metadata: { currentWindow: { label: "nest" }, currentWebview: { label: "nest" } },
};

const root = fileURLToPath(new URL("../ui/", import.meta.url));
async function load(entry) {
  const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
    write: false, minify: false, lib: { entry: `${root}src/${entry}`, formats: ["es"] },
  } });
  const chunk = bundles[0].output.find(part => part.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
}
const tick = () => new Promise(resolve => setImmediate(resolve));

// The bar.
{
  const { createBar } = await load("surfaces/preview/bar.ts");
  const asked = [];
  let go = async typed => `http://${typed}/`;
  let shot = async () => "nest";
  const bar = createBar({
    go: typed => { asked.push(["go", typed]); return go(typed); },
    step: step => { asked.push(["step", step]); },
    external: async () => { asked.push(["external"]); },
    screenshot: () => { asked.push(["screenshot"]); return shot(); },
  });
  const buttons = nodes(bar.element).filter(n => n.tag === "button");
  const named = label => buttons.find(b => b.attributes["aria-label"] === label);
  for (const label of ["Back", "Forward", "Reload", "Open in browser", "Screenshot into the chat"]) {
    const b = named(label);
    assert.ok(b, `the bar has ${label}, named for a screen reader`);
    assert.equal(b.type, "button");
    assert.ok(b.children.some(c => c.tag === "svg"), `${label} draws its icon from icons.ts`);
  }
  assert.equal(buttons.length, 5, "nothing else on the bar acts");
  // Back and forward are greyed out until the page says it has history that way, and follow it.
  const greyed = label => [named(label).disabled, named(label).attributes["aria-disabled"]];
  assert.deepEqual(greyed("Back"), [true, "true"], "a fresh page has nowhere to go back to");
  assert.deepEqual(greyed("Forward"), [true, "true"]);
  bar.history(true, false);
  assert.deepEqual(greyed("Back"), [false, "false"], "a page went before it: Back works");
  assert.deepEqual(greyed("Forward"), [true, "true"]);
  bar.history(false, true);
  assert.deepEqual(greyed("Back"), [true, "true"], "back at the first page");
  assert.deepEqual(greyed("Forward"), [false, "false"]);
  bar.history(true, true);
  assert.deepEqual([greyed("Reload")[0], named("Reload").attributes["aria-disabled"]], [false, undefined], "Reload is never greyed");
  named("Back").listeners.click();
  named("Forward").listeners.click();
  named("Reload").listeners.click();
  named("Open in browser").listeners.click();
  assert.deepEqual(asked, [["step", "back"], ["step", "forward"], ["step", "reload"], ["external"]]);

  const address = nodes(bar.element).find(n => n.tag === "input");
  assert.equal(address.attributes["aria-label"], "Address");
  bar.page("http://localhost:5173/", true);
  assert.equal(address.value, "http://localhost:5173/", "the page's address is shown");
  assert.equal(named("Reload").attributes["aria-busy"], "true", "loading is told");
  bar.page("http://localhost:5173/", false);
  assert.equal(named("Reload").attributes["aria-busy"], "false");
  // Typing is never overwritten by the page.
  address.focus();
  address.value = "localhost:3000";
  bar.page("http://localhost:5173/next", false);
  assert.equal(address.value, "localhost:3000");
  asked.length = 0;
  address.listeners.keydown({ key: "Enter", preventDefault() {} });
  await tick();
  assert.deepEqual(asked, [["go", "localhost:3000"]], "Enter sends what was typed, as typed: the app decides");
  assert.equal(address.value, "http://localhost:3000/");
  // A refusal from the app is said, and the address stays to be fixed.
  go = async () => { throw "The preview opens only http and https pages."; };
  address.value = "file:///etc/passwd";
  address.listeners.keydown({ key: "Enter", preventDefault() {} });
  await tick(); await tick();
  const note = nodes(bar.element).find(n => n.tag === "p");
  assert.equal(note.hidden, false);
  assert.match(note.textContent, /That address did not open\..*only http and https/);
  // Escape puts back the page's address.
  address.listeners.keydown({ key: "Escape" });
  assert.equal(address.value, "http://localhost:3000/");
  assert.equal(note.hidden, true);
  // A navigation the page tried and the app refused.
  bar.refused("tauri://localhost/settings.html");
  assert.match(note.textContent, /only http and https pages, never Vults' own: tauri:\/\/localhost\/settings\.html did not open/);
  // The screenshot goes to the chat and says which; one at a time.
  asked.length = 0;
  named("Screenshot into the chat").listeners.click();
  assert.equal(named("Screenshot into the chat").disabled, true, "one screenshot at a time");
  await tick(); await tick();
  assert.deepEqual(asked, [["screenshot"]]);
  assert.equal(note.textContent, "The screenshot is in the Nest's chat draft.");
  assert.equal(named("Screenshot into the chat").disabled, false);
  shot = async () => { throw "The chat could not take the screenshot."; };
  named("Screenshot into the chat").listeners.click();
  await tick(); await tick();
  assert.match(note.textContent, /The screenshot could not be taken\..*could not take the screenshot/);
}

// The bridge: a Ctrl+click opens in the system browser, a plain click where the setting says.
{
  const { Bridge } = await load("bridge.ts");
  const click = windowListeners.click?.find(l => l.capture);
  assert.ok(click, "the bridge notes clicks in the capture phase, before a control's handler");
  const opened = async (run, event) => {
    invoked.length = 0;
    click.fn(event);
    await run();
    return invoked.at(-1);
  };
  const plain = { ctrlKey: false, metaKey: false };
  const ctrl = { ctrlKey: true, metaKey: false };
  const [cmd, args] = await opened(() => Bridge.openLocalServer("http://localhost:5173"), plain);
  assert.equal(cmd, "open_local_server");
  assert.equal(args.system, false, "a plain click follows Settings → General");
  assert.equal((await opened(() => Bridge.openLocalServer("http://localhost:5173"), ctrl))[1].system, true, "Ctrl+click: the system browser");
  assert.equal((await opened(() => Bridge.boardOpen("github", "pr:me/app#1"), ctrl))[1].system, true);
  assert.equal((await opened(() => Bridge.alertOpen("k"), { ctrlKey: false, metaKey: true }))[1].system, true, "Cmd+click on macOS");
  assert.equal((await opened(() => Bridge.githubIssueOpen("me/app", 3), plain))[1].system, false);
  // Read once: a later call without a click is not a Ctrl+click.
  click.fn(ctrl);
  await Bridge.boardOpen("github", "a");
  await Bridge.boardOpen("github", "b");
  assert.equal(invoked.at(-1)[1].system, false, "a Ctrl+click is spent on the link it opened");
  // The page's history reaches the bar as the app tells it.
  const listened = [];
  globalThis.__TAURI_INTERNALS__.invoke = async (cmd, args) => { invoked.push([cmd, args]); if (cmd === "plugin:event|listen") listened.push(args.event); return null; };
  Bridge.onPreviewHistory(() => {});
  await tick();
  assert.ok(listened.includes("preview-history"), "the bar listens for the page's history");
  invoked.length = 0;
  await Bridge.setOpenLinks("preview");
  assert.deepEqual(invoked[0], ["settings_apply", { patch: { field: "openLinks", value: "preview" } }]);
}

// Settings → General: the preview is a choice only while its Lab is on.
{
  const { openLinksRow, linksOpenIn } = await load("surfaces/settings/open-links.ts");
  assert.equal(linksOpenIn("preview", false), "system", "the Lab off sends links to the system browser");
  assert.equal(linksOpenIn("preview", true), "preview");
  assert.equal(linksOpenIn("system", true), "system");
  const choices = row => Object.fromEntries(nodes(row).filter(n => n.tag === "button").map(b => [b.dataset.value, b]));

  const saved = [];
  const off = openLinksRow("preview", false, async to => { saved.push(to); });
  const offChoices = choices(off);
  assert.equal(offChoices.system.attributes["aria-pressed"], "true", "with the Lab off, the system browser is what is used");
  assert.equal(offChoices.preview.disabled, true, "the preview cannot be picked with its Lab off");
  assert.match(off.textContent, /Turn on the preview window in Settings → Labs/);
  offChoices.preview.listeners.click();
  assert.deepEqual(saved, []);

  const on = openLinksRow("system", true, async to => { saved.push(to); });
  const onChoices = choices(on);
  assert.equal(onChoices.preview.disabled, false);
  assert.match(on.textContent, /Ctrl\+click always opens the system browser/);
  onChoices.preview.listeners.click();
  await tick();
  assert.deepEqual(saved, ["preview"]);
  assert.equal(onChoices.preview.attributes["aria-pressed"], "true");
  assert.equal(onChoices.system.attributes["aria-pressed"], "false");
}

console.log("check-preview: ok (bar controls, back and forward greyed without history, typed address, refusals said, screenshot once, Ctrl+click to the system browser, the preview only with its Lab)");
