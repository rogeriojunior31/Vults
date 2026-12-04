// Deterministic verification for CHAT-2 (Plan mode, Accept edits tier, ProposedPlanCard)
// and Design & Interactivity Pack #2 (600 ms arming sweep CSS hooks, [1]-[9] keycaps, diff disclosure).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

class Element {
  children = [];
  listeners = {};
  attributes = {};
  dataset = {};
  style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
  className = "";
  title = "";
  value = "";
  hidden = false;
  disabled = false;
  open = false;
  scrollTop = 0;
  maxLength = 0;
  parentElement = null;
  constructor(tag) { this.tag = tag; this.tagName = tag.toUpperCase(); }
  classList = {
    contains: (name) => this.className.split(/\s+/).includes(name),
    add: (name) => { if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim(); },
    remove: (name) => { this.className = this.className.split(/\s+/).filter((v) => v && v !== name).join(" "); },
    toggle: (name, force = !this.classList.contains(name)) => {
      this.classList[force ? "add" : "remove"](name);
      return force;
    },
  };
  set textContent(text) { this.replaceChildren(); this.text = text; }
  get textContent() { return (this.text ?? "") + this.children.map((n) => n.textContent).join(""); }
  append(...children) {
    for (const node of children) {
      if (!node) continue;
      node.remove?.();
      node.parentElement = this;
      this.children.push(node);
    }
  }
  prepend(...children) {
    const clean = children.filter(Boolean);
    for (const node of clean) {
      node.remove?.();
      node.parentElement = this;
    }
    this.children = [...clean, ...this.children];
  }
  replaceChildren(...children) {
    this.text = "";
    for (const node of this.children) node.parentElement = null;
    this.children = [];
    this.append(...children);
  }
  remove() {
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((n) => n !== this);
    this.parentElement = null;
  }
  get childNodes() { return this.children; }
  get isConnected() { return this === document.body || !!this.parentElement?.isConnected; }
  get offsetParent() { return this.hidden ? null : document.body; }
  contains(node) { return allNodes(this).includes(node); }
  matches(selector) {
    return selector.split(",").some((part) => {
      const s = part.trim();
      if (!s) return false;
      if (s === "[hidden]") return !!this.hidden;
      const clsMatch = s.match(/^\.([\w-]+)$/);
      if (clsMatch) return this.classList.contains(clsMatch[1]);
      if (s === "button") return this.tag === "button";
      return this.tag === s;
    });
  }
  closest(selector) {
    let cur = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const parts = selector.split(",").map((s) => s.trim()).filter(Boolean);
    return allNodes(this).slice(1).filter((node) =>
      parts.some((sel) => {
        if (sel.includes(" ")) {
          const tokens = sel.split(/\s+/);
          if (!node.matches(tokens[tokens.length - 1])) return false;
          let cur = node.parentElement;
          let idx = tokens.length - 2;
          while (cur && idx >= 0) {
            if (cur.matches(tokens[idx])) idx--;
            cur = cur.parentElement;
          }
          return idx < 0;
        }
        return node.matches(sel);
      }),
    );
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  addEventListener(event, fn) { (this.listeners[event] ??= []).push(fn); }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  toggleAttribute(name, force) {
    const on = force === undefined ? !(name in this.attributes) : force;
    if (on) this.attributes[name] = ""; else delete this.attributes[name];
  }
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  click() {
    if (this.disabled) return;
    const ev = { target: this };
    this.onclick?.(ev);
    for (const fn of this.listeners.click ?? []) fn(ev);
  }
  focus() { document.activeElement = this; }
  blur() { if (document.activeElement === this) document.activeElement = null; }
  scrollTo() {}
  getBoundingClientRect() { return { top: 10, bottom: 100, left: 0, right: 300, width: 300, height: 90 }; }
  getContext() { return { clearRect() {}, fillRect() {} }; }
  toDataURL() { return "data:image/png;base64,"; }
}

const allNodes = (root) => [root, ...root.children.flatMap(allNodes)];
const tick = () => new Promise((resolve) => setImmediate(resolve));

globalThis.document = {
  body: new Element("body"),
  hidden: false,
  activeElement: null,
  dispatchEvent() {},
  addEventListener() {},
  createElement: (tag) => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createDocumentFragment: () => new Element("fragment"),
  createTextNode: (text) => { const n = new Element("text"); n.textContent = text; return n; },
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.setTimeout = () => 0;
globalThis.clearTimeout = () => {};
globalThis.setInterval = () => 0;
globalThis.clearInterval = () => {};
globalThis.requestAnimationFrame = () => 0;
globalThis.getComputedStyle = () => ({ lineHeight: "20", borderTopWidth: "1", borderBottomWidth: "1" });
let now = 1000;
Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => now } });
const copied = [];
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { clipboard: { writeText: async (text) => { copied.push(text); } } },
});

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vults-plan-check-"));
const entry = path.join(tmp, "entry.ts");
fs.writeFileSync(
  entry,
  [
    `export { chatCaps } from ${JSON.stringify(path.join(root, "src/capabilities.gen.ts"))};`,
    `export { ChatPanel } from ${JSON.stringify(path.join(root, "src/island/chat.ts"))};`,
    `export { renderProposedPlanCard, suggestPlanFilename, renderIslandApprovalBody, questionBody, renderChatAskCard } from ${JSON.stringify(path.join(root, "src/cards/decision-card.ts"))};`,
    `export { renderDiffPreview } from ${JSON.stringify(path.join(root, "src/cards/diff-preview.ts"))};`,
  ].join("\n"),
);

const bundles = await build({
  configFile: false,
  root,
  logLevel: "silent",
  build: { write: false, minify: false, lib: { entry, formats: ["es"] } },
});
const chunk = bundles[0].output.find((p) => p.type === "chunk");
const mod = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const { chatCaps, ChatPanel, renderProposedPlanCard, suggestPlanFilename, renderIslandApprovalBody, questionBody, renderChatAskCard, renderDiffPreview } = mod;

// 1. Capabilities contract
assert.equal(chatCaps("claude").planMode, true);
assert.equal(chatCaps("claude").acceptEdits, true);
for (const other of ["codex", "api", "acp:opencode"]) {
  assert.equal(chatCaps(other).planMode, false, `${other} planMode must be false`);
  assert.equal(chatCaps(other).acceptEdits, false, `${other} acceptEdits must be false`);
}

// 2. ProposedPlanCard behavior (collapse, copy, save + overwrite confirmation, actions)
const longMarkdown = [
  "# Auth Refactor Plan",
  "",
  ...Array.from({ length: 18 }, (_, i) => `- Step ${i + 1}: verify boundary ${i + 1}`),
].join("\n");
assert.equal(suggestPlanFilename(longMarkdown), "docs/plans/auth-refactor-plan.md");

const planCalls = [];
const saveCalls = [];
let allowOverwriteNext = true;
const planCard = renderProposedPlanCard(
  {
    planMarkdown: longMarkdown,
    projectFolder: "/work/app",
    canAcceptEdits: true,
    headingLabel: "Claude proposes a plan",
    contextLabel: "Folder",
    contextValue: "/work/app",
  },
  {
    onAcceptAndEdit: () => planCalls.push(["accept-edits"]),
    onAcceptAsk: () => planCalls.push(["allow"]),
    onRevisePlan: (feedback) => planCalls.push(["revise", feedback]),
    onSavePlan: async (filename, content, overwrite) => {
      saveCalls.push({ filename, content, overwrite });
      if (allowOverwriteNext && !overwrite) {
        allowOverwriteNext = false;
        throw new Error("That file already exists in this project. Confirm before overwriting.");
      }
      return { relativePath: filename };
    },
  },
);

const expandBtn = planCard.querySelector(".plan-expand-btn");
const planBody = planCard.querySelector(".plan-body");
assert.ok(expandBtn && planBody.classList.contains("is-collapsed"), "long plan starts collapsed");
expandBtn.click();
assert.ok(planBody.classList.contains("is-expanded") && expandBtn.textContent === "Collapse");
expandBtn.click();
assert.ok(planBody.classList.contains("is-collapsed") && expandBtn.textContent === "Show full plan");

const copyBtn = planCard.querySelector(".plan-copy-btn");
copyBtn.click();
await tick();
assert.deepEqual(copied, [longMarkdown], "Copy copies raw plan Markdown");
assert.ok(copyBtn.textContent.includes("Copied"), "Copy updates feedback label");

const saveTrigger = planCard.querySelector(".plan-save-trigger");
saveTrigger.click();
const saveInput = planCard.querySelector(".plan-save-input");
assert.equal(saveInput.value, "docs/plans/auth-refactor-plan.md");
planCard.querySelector(".plan-save-confirm").click();
await tick();
assert.equal(saveCalls.length, 1);
assert.equal(saveCalls[0].overwrite, false);
assert.ok(planCard.querySelector(".plan-save-warning"), "first collision shows overwrite confirmation warning");
planCard.querySelector(".plan-save-confirm").click();
await tick();
assert.equal(saveCalls.length, 2);
assert.equal(saveCalls[1].overwrite, true);
assert.ok(planCard.querySelector(".plan-save-status")?.textContent.includes("docs/plans/auth-refactor-plan.md"));

planCard.querySelector(".plan-change-btn").click();
const reviseInput = planCard.querySelector(".plan-revise");
reviseInput.value = "Keep existing token format";
planCard.querySelector(".plan-revise-send").click();
assert.deepEqual(planCalls, [["revise", "Keep existing token format"]]);

// Non-Claude engine ProposedPlanCard hides Allow and accept edits & explains why
const codexPlanCard = renderProposedPlanCard(
  {
    planMarkdown: "# Short Plan\n\n- Step 1",
    canAcceptEdits: false,
    acceptEditsReason: "Codex does not support Accept edits; edits ask first.",
    headingLabel: "Plan",
    contextLabel: "Folder",
    contextValue: "/work/app",
  },
  { onAcceptAsk: () => planCalls.push(["codex-allow"]), onRevisePlan: () => {} },
);
assert.equal(codexPlanCard.querySelector(".plan-allow-accept-edits"), null);
assert.ok(codexPlanCard.querySelector(".plan-capability-note")?.textContent.includes("Accept edits"));

// 3. ChatPanel Plan mode toggle, Accept edits tier clamping, and ExitPlanMode routing
const sentTurns = [];
const savedDrafts = [];
const decidedAnswers = [];
const panel = new ChatPanel({
  models: async () => [],
  pick: async () => ({}),
  saveDraft: async (draft) => { savedDrafts.push(draft); },
  setAccess: async () => {},
  keyboard() {},
  send: async (text, _files, _folder, _mentions, _gen, planMode) => { sentTurns.push({ text, planMode }); },
  decide: async (id, answer) => { decidedAnswers.push([id, answer]); },
  reply: async () => {},
}, () => {});
document.body.append(panel.element);
await tick();
panel.toggle(true);

const accessBtn = panel.element.querySelector(".access");
accessBtn.click();
let planToggle = panel.element.querySelector(".plan-mode-btn");
assert.ok(planToggle && !planToggle.disabled, "Claude enables Plan mode inside the access menu");
planToggle.click();
assert.ok(accessBtn.classList.contains("plan-on"), "Access button shows active Plan state");
const textarea = panel.element.querySelector("textarea");
textarea.value = "Draft a migration plan";
await panel["submit"]();
await tick();
assert.equal(sentTurns.at(-1).planMode, true, "Plan toggle sends planMode=true on Claude");
assert.equal(savedDrafts.some((d) => d.plan_mode === true), true, "Draft persists plan_mode");

panel.receive({
  kind: "permission",
  id: "plan-req-1",
  tool: "ExitPlanMode",
  target: "ExitPlanMode · Plan",
  description: null,
  full: "Short summary",
  plan: longMarkdown,
  added: 0,
  removed: 0,
  always: false,
  outside: null,
});
await tick();
const exitCard = panel.element.querySelector(".proposed-plan-card");
assert.ok(exitCard, "ExitPlanMode renders ProposedPlanCard inside ChatPanel");
now += 700; // a card ignores answers in its first 600 ms (rule 2)
exitCard.querySelector(".plan-allow-accept-edits").click();
await tick();
assert.deepEqual(decidedAnswers, [["plan-req-1", "accept-edits"]]);
assert.equal(accessBtn.classList.contains("plan-on"), false, "Accepting proposed plan exits Plan mode");

// Switch to Codex (not supporting planMode or acceptEdits)
panel.receive({ kind: "done" });
await tick();
panel["cleared"]("codex");
panel.setAccess("accept-edits");
await tick();
assert.ok(accessBtn.textContent.includes("Asks first"), "Saved accept-edits displays clamped to Asks first on Codex");
accessBtn.click();
planToggle = panel.element.querySelector(".plan-mode-btn");
assert.equal(planToggle.disabled, true, "Codex clamps and disables Plan mode toggle");
assert.ok(planToggle.title.includes("unavailable"), "Plan mode option explains capability reason");
const acceptEditsOption = panel.element.querySelectorAll(".access-item").find((b) => b.dataset.choice === "access:accept-edits");
assert.ok(acceptEditsOption?.disabled, "Accept edits option is disabled on Codex");
assert.ok(acceptEditsOption.querySelector(".access-about")?.textContent.includes("does not support Accept edits"), "the unsupported choice says why in visible text");
assert.ok(panel.element.querySelector(".access-clamp")?.textContent.includes("does not support Accept edits"), "a clamped access says why in the menu, not only on hover");
assert.ok(panel.element.querySelectorAll(".access-about").length >= 5, "the Plan row and every access choice keep their explanation visible");

// Switch to API provider: access/plan picker hidden
panel["cleared"]("api");
await tick();
assert.equal(accessBtn.hidden, true, "Access/Plan picker is hidden on API chat");

// 4. Tactile Decision Cards: arming cue, <kbd> keycaps, diff-hunk chevron
const session = { agent: "claude", id: "s1", status: "approval", cwd: "/work/api", project: "api", attention: "needs-you" };
const approval = { request: "arm-1", agent: "claude", session: "s1", tool: "Bash", target: "ls", queue: 1, questions: [], cwd: "/work/api" };
const noopActions = { keys: {}, decide() {}, decideAlways() {}, decidePlan() {}, revisePlan() {}, answer() {}, release() {}, skip() {}, review() {}, keyboard() {}, relayout() {}, jump() {}, dismiss() {}, hush() {}, openChat() {} };
const islandNodes = renderIslandApprovalBody(session, approval, noopActions, () => {});
const armBtn = islandNodes.flatMap(allNodes).find((n) => n.tag === "button" && n.classList.contains("armable"));
assert.equal(armBtn?.dataset.arming, "true");
assert.ok(armBtn?.classList.contains("is-arming"));

const qNodes = questionBody(session, {
  ...approval,
  request: "q-card",
  questions: [{ header: "DB", question: "Pick one", multi: false, options: [{ label: "Alpha", description: "First" }, { label: "Beta" }] }],
}, noopActions);
const qCaps = qNodes.flatMap(allNodes).filter((n) => n.tag === "kbd" && n.classList.contains("ask-keycap"));
assert.deepEqual(qCaps.map((k) => k.textContent), ["1", "2"], "questionBody renders 1-9 keycaps");

const chatAsk = renderChatAskCard({
  tool: "AskUserQuestion",
  target: "Pick",
  questions: [{ question: "DB?", options: ["Postgres", "SQLite"] }],
  contextLabel: "Folder",
  contextValue: "/work/api",
  headingLabel: "Zeca asks",
}, { keys: {}, onAnswer() {}, onPickOption() {} });
const chatOptionBtn = allNodes(chatAsk).find((n) => n.tag === "button" && n.textContent === "Postgres");
assert.ok(chatOptionBtn, "Chat option button keeps pure label textContent");
const chatKeycaps = allNodes(chatAsk).filter((n) => n.tag === "kbd" && n.classList.contains("ask-keycap"));
assert.deepEqual(chatKeycaps.map((k) => k.textContent), ["1", "2"]);

const diffPreview = renderDiffPreview({ cut: false, files: [{ path: "a.ts", added: 1, removed: 0, hunks: [{ old_start: 1, new_start: 1, lines: ["+ok"] }] }] });
assert.ok(diffPreview?.querySelector(".ask-diff-chevron svg"), "Diff preview includes chevron icon");

// 5. Shift+Tab stays focus navigation; Plan mode has its own Room shortcut, never shown in Quick.
const chatSource = fs.readFileSync(path.join(root, "src/island/chat.ts"), "utf8");
assert.ok(!/key === "Tab" && e\.shiftKey/.test(chatSource), "Shift+Tab in the composer does not toggle Plan mode");
const shortcutsSource = fs.readFileSync(path.join(root, "src/surfaces/nest/shortcuts.ts"), "utf8");
assert.ok(shortcutsSource.includes('id: "toggle-plan"') && shortcutsSource.includes('defaultBinding: "Alt+P"'), "Plan mode is a rebindable Room shortcut");
const planSource = fs.readFileSync(path.join(root, "src/chat/plan-mode.ts"), "utf8");
assert.ok(!planSource.includes('"Shift+Tab"'), "the banner and menu no longer advertise Shift+Tab");

fs.rmSync(tmp, { recursive: true, force: true });
console.log("check-plan-mode: ChatCaps clamping, Plan mode, Accept edits, ProposedPlanCard, arming sweep, and keycaps verified");
