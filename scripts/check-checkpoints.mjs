// UI checks for CHAT-1 Rewind to here: ConversationOnly vs ConversationAndFiles, diff preview, and seen-mark safety.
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
  disabled = false;
  open = false;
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
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  click() { if (!this.disabled) this.listeners.click?.({ target: this }); }
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  append(...kids) { for (const node of kids) node.parentElement = this; this.children.push(...kids); }
  prepend(...kids) { for (const node of kids) node.parentElement = this; this.children.unshift(...kids); }
  replaceChildren(...kids) { this.text = ""; this.children = []; this.append(...kids); }
  after(...kids) { const p = this.parentElement; const i = p.children.indexOf(this); for (const n of kids) n.parentElement = p; p.children.splice(i + 1, 0, ...kids); }
  replaceWith(node) { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1, node); node.parentElement = this.parentElement; }
  remove() { const p = this.parentElement; if (p) p.children = p.children.filter(c => c !== this); this.parentElement = null; }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  removeEventListener(event, fn) { if (this.listeners[event] === fn) delete this.listeners[event]; }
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
globalThis.document = {
  body: new Element("body"),
  dispatchEvent() {},
  addEventListener: (event, fn) => { (documentEvents[event] ??= []).push(fn); },
  removeEventListener: (event, fn) => { documentEvents[event] = (documentEvents[event] ?? []).filter(f => f !== fn); },
  createElement: tag => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createDocumentFragment: () => new Element("fragment"),
  createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; },
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.setTimeout = globalThis.setInterval = () => 0;
globalThis.requestAnimationFrame = () => 0;
globalThis.getComputedStyle = () => ({ lineHeight: "20", borderTopWidth: "1", borderBottomWidth: "1" });

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({
  configFile: false,
  root,
  logLevel: "silent",
  build: { write: false, minify: false, lib: { entry: `${root}src/island/chat.ts`, formats: ["es"] } },
});
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { ChatPanel } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const nodes = element => [element, ...element.children.flatMap(nodes)];
const tick = () => new Promise(resolve => setImmediate(resolve));
const byClass = (rootEl, name) => nodes(rootEl).filter(node => node.classList.contains(name));

const makeConversation = (generation) => ({
  generation,
  busy: false,
  partial: "",
  waiting: [],
  provider: "claude",
  label: "Claude",
  folder: "/repo-wt",
  started: true,
  model: "sonnet",
  effort: null,
  lines: [
    { who: "you", text: "Turn 0 prompt", files: [], ms: 1 },
    { who: "zeca", text: "Turn 0 reply", files: [], ms: 2 },
    { who: "you", text: "Turn 1 prompt", files: [], ms: 3 },
    { who: "zeca", text: "Turn 1 reply", files: [], ms: 4 },
  ],
});

// 1. ConversationOnly: main checkout disables Rewind conversation and files and explains why.
{
  const rewindCalls = [];
  const panel = new ChatPanel({
    models: async () => [],
    pick: async () => ({}),
    saveDraft: async () => {},
    keyboard() {},
    send: async () => {},
    decide: () => {},
    stop: () => {},
    reset: async p => p,
    conversations: async () => [],
    open: async () => makeConversation(1),
    rename: async () => {},
    remove: async () => false,
    rewindPreview: async (keepTurns) => ({
      safety: {
        kind: "conversationOnly",
        reason: "File restore is only enabled inside an isolated linked Git worktree, not the main checkout.",
      },
      engineCanRollback: true,
      diff: null,
      mark: null,
      checkpointRef: `refs/vults/checkpoints/1/${keepTurns}-before`,
    }),
    rewind: async (keepTurns, restoreFiles, seenMark, generation) => {
      rewindCalls.push({ keepTurns, restoreFiles, seenMark, generation });
      return { ...makeConversation(generation + 1), lines: makeConversation(1).lines.slice(0, keepTurns * 2) };
    },
  }, () => {});
  await tick();
  panel.load(makeConversation(5));

  const rewindBtns = byClass(panel.element, "msg-rewind");
  assert.equal(rewindBtns.length, 4, "Rewind to here appears on each user and assistant turn");
  // Click on Turn 1 user message (index 2 in rewindBtns: Turn 0 you, Turn 0 zeca, Turn 1 you, Turn 1 zeca).
  rewindBtns[2].click();
  await tick();

  const dialog = byClass(panel.element, "rewind-dialog")[0];
  assert.ok(dialog, "Rewind dialog opens");
  assert.ok(dialog.textContent.includes("isolated linked Git worktree"), "shows RestoreSafety reason");
  const convOnly = byClass(dialog, "rewind-conv-only")[0];
  const withFiles = byClass(dialog, "rewind-with-files")[0];
  assert.equal(convOnly.disabled, false, "Rewind conversation only is enabled");
  assert.equal(withFiles.disabled, true, "Rewind conversation and files is disabled outside linked worktree");

  convOnly.click();
  await tick();
  assert.deepEqual(rewindCalls, [{ keepTurns: 1, restoreFiles: false, seenMark: null, generation: 5 }]);
  assert.equal(byClass(panel.element, "rewind-dialog").length, 0, "dialog closes after rewind");
  assert.equal(byClass(panel.element, "msg-rewind").length, 2, "truncated conversation now shows 1 turn");

  // Edit from here: an earlier message of yours goes back to before it, its words in the composer.
  panel.load(makeConversation(6));
  const again = byClass(panel.element, "msg-rewind");
  assert.ok(again[0].className.includes("msg-edit-from"), "an earlier message of yours offers Edit from here");
  assert.ok(!again[2].className.includes("msg-edit-from"), "the last one keeps Rewind to here");
  again[0].click();
  await tick();
  const editDialog = byClass(panel.element, "rewind-dialog")[0];
  assert.ok(editDialog.textContent.includes("Edit from here"), "the dialog says what it does");
  byClass(editDialog, "rewind-conv-only")[0].click();
  await tick();
  assert.deepEqual(rewindCalls.at(-1), { keepTurns: 0, restoreFiles: false, seenMark: null, generation: 6 });
  assert.equal(panel.input.value, "Turn 0 prompt", "its words come back in the composer");
}

// 2. ConversationAndFiles: shows diff preview (+N -M / file list) and passes seenMark; stale mark surfaces error.
{
  let failStale = true;
  const rewindCalls = [];
  const panel = new ChatPanel({
    models: async () => [],
    pick: async () => ({}),
    saveDraft: async () => {},
    keyboard() {},
    send: async () => {},
    decide: () => {},
    stop: () => {},
    reset: async p => p,
    conversations: async () => [],
    open: async () => makeConversation(1),
    rename: async () => {},
    remove: async () => false,
    rewindPreview: async () => ({
      safety: { kind: "conversationAndFiles" },
      engineCanRollback: true,
      diff: {
        files: [
          {
            path: "src/app.ts",
            added: 2,
            removed: 1,
            hunks: [{ old_start: 1, new_start: 1, lines: [" keep", "-old", "+new", "+more"] }],
          },
        ],
        cut: false,
      },
      mark: "deadbeef01234567",
      checkpointRef: "refs/vults/checkpoints/1/0-after",
    }),
    rewind: async (keepTurns, restoreFiles, seenMark, generation) => {
      rewindCalls.push({ keepTurns, restoreFiles, seenMark, generation });
      if (failStale) {
        failStale = false;
        throw new Error("Files changed since the rewind preview. Open Rewind again to review the latest changes.");
      }
      return { ...makeConversation(generation + 1), lines: makeConversation(1).lines.slice(0, 2) };
    },
  }, () => {});
  await tick();
  panel.load(makeConversation(9));

  // Click on Turn 0 assistant reply -> keepTurns = 1.
  byClass(panel.element, "msg-rewind")[1].click();
  await tick();

  const dialog = byClass(panel.element, "rewind-dialog")[0];
  assert.ok(dialog.textContent.includes("src/app.ts"), "diff preview lists affected file");
  assert.ok(dialog.textContent.includes("+2") && dialog.textContent.includes("−1"), "diff preview shows +N -M");
  const withFiles = byClass(dialog, "rewind-with-files")[0];
  assert.equal(withFiles.disabled, false, "Rewind conversation and files is enabled in isolated worktree");

  // First click simulates stale seenMark failure; dialog stays open and reports error.
  withFiles.click();
  await tick();
  assert.equal(rewindCalls[0].seenMark, "deadbeef01234567");
  assert.ok(byClass(panel.element, "rewind-dialog").length === 1, "dialog remains open on error");
  assert.ok(byClass(dialog, "rewind-error")[0].textContent.includes("Files changed since the rewind preview"));

  // Second click succeeds and closes dialog.
  byClass(dialog, "rewind-with-files")[0].click();
  await tick();
  assert.equal(rewindCalls.length, 2);
  assert.equal(rewindCalls[1].restoreFiles, true);
  assert.equal(rewindCalls[1].seenMark, "deadbeef01234567");
  assert.equal(byClass(panel.element, "rewind-dialog").length, 0);
}

// 3. Paths without a body (binary, too large) are listed, a cut preview never says "matches",
//    and the files saved before the last rewind reopen in the same dialog to be put back.
{
  const previewCalls = [];
  const rewindCalls = [];
  let cutOnly = true;
  const panel = new ChatPanel({
    models: async () => [],
    pick: async () => ({}),
    saveDraft: async () => {},
    keyboard() {},
    send: async () => {},
    decide: () => {},
    stop: () => {},
    reset: async p => p,
    conversations: async () => [],
    open: async () => makeConversation(1),
    rename: async () => {},
    remove: async () => false,
    rewindPreview: async (keepTurns, undo) => {
      previewCalls.push({ keepTurns, undo: !!undo });
      if (cutOnly) {
        cutOnly = false;
        return {
          safety: { kind: "conversationAndFiles" },
          engineCanRollback: true,
          diff: { files: [], cut: true },
          skipped: [],
          mark: "cut0000000000000",
          checkpointRef: "refs/vults/checkpoints/1/0-after",
          undoAvailable: false,
        };
      }
      return {
        safety: { kind: "conversationAndFiles" },
        engineCanRollback: true,
        diff: { files: [], cut: false },
        skipped: [
          { path: "assets/logo.png", reason: "binary", stamp: "a:b" },
          { path: "data/big.json", reason: "tooLarge", stamp: "c:d" },
        ],
        mark: undo ? "undo000000000000" : "rows000000000000",
        checkpointRef: undo ? "refs/vults/checkpoints/1/rewind-undo" : "refs/vults/checkpoints/1/0-after",
        undoAvailable: !undo,
      };
    },
    rewind: async (keepTurns, restoreFiles, seenMark, generation, undo) => {
      rewindCalls.push({ keepTurns, restoreFiles, seenMark, undo: !!undo });
      return makeConversation(generation);
    },
  }, () => {});
  await tick();
  panel.load(makeConversation(3));

  byClass(panel.element, "msg-rewind")[1].click();
  await tick();
  let dialog = byClass(panel.element, "rewind-dialog")[0];
  assert.ok(!dialog.textContent.includes("matches this checkpoint"), "a cut preview never claims the files match");
  assert.ok(dialog.textContent.includes("Not every change could be listed"), "a cut preview says so");
  byClass(dialog, "icon-btn")[0].click();

  byClass(panel.element, "msg-rewind")[1].click();
  await tick();
  dialog = byClass(panel.element, "rewind-dialog")[0];
  assert.ok(dialog.textContent.includes("assets/logo.png") && dialog.textContent.includes("Binary file"), "binary rows listed");
  assert.ok(dialog.textContent.includes("data/big.json") && dialog.textContent.includes("Too large to show"), "large rows listed");
  assert.ok(!dialog.textContent.includes("matches this checkpoint"));
  assert.ok(dialog.textContent.includes("2 files"), "rows without a body count");

  byClass(dialog, "rewind-undo")[0].click();
  await tick();
  dialog = byClass(panel.element, "rewind-dialog")[0];
  assert.deepEqual(previewCalls.at(-1), { keepTurns: 1, undo: true }, "undo previews the saved files");
  assert.equal(byClass(dialog, "rewind-conv-only").length, 0, "undo leaves the conversation alone");
  assert.equal(byClass(dialog, "rewind-undo").length, 0);
  byClass(dialog, "rewind-with-files")[0].click();
  await tick();
  assert.deepEqual(rewindCalls, [{ keepTurns: 1, restoreFiles: true, seenMark: "undo000000000000", undo: true }]);
  assert.equal(byClass(panel.element, "rewind-dialog").length, 0);
}

console.log("check-checkpoints: ok");
