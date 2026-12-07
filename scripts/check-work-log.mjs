// Verifies Work Log v2 (semantic grouping, superseded attempt folding, visibility modes) and
// the calm 5 s anti-flicker status hold across Chat and Nest Flock without a browser server.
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
  open = false;
  hidden = false;
  disabled = false;
  isConnected = true;
  offsetParent = {};
  classList = {
    contains: (name) => this.className.split(" ").filter(Boolean).includes(name),
    add: (name) => {
      if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim();
    },
    remove: (name) => {
      this.className = this.className.split(" ").filter((v) => v && v !== name).join(" ");
    },
    toggle: (name, on = !this.classList.contains(name)) => {
      this.classList[on ? "add" : "remove"](name);
    },
  };
  constructor(tag) {
    this.tag = tag;
    this.tagName = tag.toUpperCase();
  }
  set textContent(text) {
    this.text = text;
    this.children = [];
  }
  get textContent() {
    return (this.text ?? "") + this.children.map((node) => node.textContent).join("");
  }
  get childNodes() {
    return this.children;
  }
  contains(node) {
    return nodes(this).includes(node);
  }
  matches(selector) {
    return selector.split(",").some((part) => {
      const s = part.trim();
      const attr = s.match(/\[([^=\]]+)(?:="([^"]*)")?\]/);
      if (attr) {
        const val = attr[1].startsWith("data-")
          ? this.dataset[attr[1].slice(5).replace(/-([a-z])/g, (_, l) => l.toUpperCase())]
          : this.attributes[attr[1]];
        if (attr[2] !== undefined ? val !== attr[2] : val === undefined) return false;
      }
      const plain = s.replace(/\[[^\]]*\]/g, "");
      if (!plain) return true;
      const [tag, ...classes] = plain.split(".");
      return (!tag || this.tag === tag) && classes.every((c) => this.classList.contains(c));
    });
  }
  querySelectorAll(selector) {
    return nodes(this).slice(1).filter((n) => n.matches(selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  append(...kids) {
    for (const n of kids) {
      if (!n) continue;
      n.parentElement = this;
      this.children.push(n);
    }
  }
  prepend(...kids) {
    for (const n of kids) if (n) n.parentElement = this;
    this.children.unshift(...kids.filter(Boolean));
  }
  replaceChildren(...kids) {
    this.text = "";
    this.children = [];
    this.append(...kids);
  }
  after(...kids) {
    const p = this.parentElement;
    if (!p) return;
    const i = p.children.indexOf(this);
    for (const n of kids) if (n) n.parentElement = p;
    p.children.splice(i + 1, 0, ...kids.filter(Boolean));
  }
  replaceWith(node) {
    if (!this.parentElement) return;
    const i = this.parentElement.children.indexOf(this);
    this.parentElement.children.splice(i, 1, node);
    node.parentElement = this.parentElement;
  }
  addEventListener(event, fn) {
    (this.listeners[event] ??= []).push(fn);
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  toggleAttribute() {}
  click() {
    if (!this.disabled) for (const fn of this.listeners.click ?? []) fn({ target: this });
  }
  setSelectionRange(start, end) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }
  focus() {
    document.activeElement = this;
  }
  blur() {}
  scrollTo() {}
  getBoundingClientRect() {
    return { height: 200 };
  }
  getContext() {
    return new Proxy({}, { get: () => () => {} });
  }
  toDataURL() {
    return "data:image/png;base64,";
  }
}

const nodes = (element) => [element, ...element.children.flatMap(nodes)];
const tick = () => new Promise((resolve) => setImmediate(resolve));

globalThis.document = {
  body: new Element("body"),
  documentElement: new Element("html"),
  hidden: false,
  dispatchEvent() {},
  addEventListener() {},
  createElement: (tag) => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createDocumentFragment: () => new Element("fragment"),
  createTextNode: (text) => {
    const node = new Element("text");
    node.textContent = text;
    return node;
  },
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
globalThis.ResizeObserver = class { observe() {} };
globalThis.CSS = { escape: (v) => v };
globalThis.requestAnimationFrame = () => 0;
globalThis.getComputedStyle = () => ({
  lineHeight: "20",
  borderTopWidth: "1",
  borderBottomWidth: "1",
  getPropertyValue: () => "",
});

let nowMs = 1_000_000;
Date.now = () => nowMs;
Object.defineProperty(globalThis, "performance", {
  configurable: true,
  value: { now: () => nowMs },
});
let nextTimerId = 1;
const scheduledTimers = new Map();
const installFakeTimers = () => {
  scheduledTimers.clear();
  globalThis.setTimeout = (fn, ms = 0) => {
    const id = nextTimerId++;
    scheduledTimers.set(id, { id, at: nowMs + Math.max(0, ms), fn, interval: null });
    return id;
  };
  globalThis.clearTimeout = (id) => {
    scheduledTimers.delete(id);
  };
  globalThis.setInterval = (fn, ms = 1000) => {
    const id = nextTimerId++;
    scheduledTimers.set(id, { id, at: nowMs + Math.max(1, ms), fn, interval: ms });
    return id;
  };
  globalThis.clearInterval = (id) => {
    scheduledTimers.delete(id);
  };
};
const advanceBy = (ms) => {
  const target = nowMs + ms;
  while (true) {
    const due = [...scheduledTimers.values()]
      .filter((t) => t.at <= target)
      .sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    nowMs = due.at;
    if (due.interval === null) scheduledTimers.delete(due.id);
    else due.at = nowMs + due.interval;
    due.fn();
  }
  nowMs = target;
};
installFakeTimers();

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const load = async (entry) => {
  const bundles = await build({
    configFile: false,
    root,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      lib: { entry: `${root}src/${entry}`, formats: ["es"] },
    },
  });
  const chunk = bundles[0].output.find((part) => part.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
};

const { buildWorkLogRows, renderActivityNode } = await load("chat/work-log.ts");
const { createStatusHold, createSessionStatusHolds } = await load("chat/status-hold.ts");
const { ChatPanel } = await load("island/chat.ts");
const { createFlock } = await load("surfaces/nest/flock.ts");

// 1. Semantic grouping: Ran ..., Edited ..., Read N files (+N more), Searched N queries.
{
  const tools = [
    { id: "r1", tool: "Read", detail: "/repo/ui/src/chat/work-log.ts", ok: true },
    { id: "r2", tool: "Read", detail: "/repo/ui/src/chat/status-hold.ts", ok: true },
    { id: "r3", tool: "Read", detail: "/repo/ui/src/island/chat.ts", ok: true },
    { id: "r4", tool: "Read", detail: "/repo/ui/src/surfaces/nest/flock.ts", ok: true },
    { id: "s1", tool: "Grep", detail: "createStatusHold", ok: true },
    { id: "s2", tool: "Glob", detail: "ui/src/chat/*.ts", ok: true },
    { id: "e1", tool: "Edit", detail: "/repo/ui/src/island/chat.ts", ok: true, diff: "@@ -1 +1 @@\n-old\n+new" },
    { id: "b1", tool: "Bash", detail: "cargo test -p vults-app", ok: true },
  ];
  const rows = buildWorkLogRows(tools, true, "all");
  assert.equal(rows.length, 4, "4 reads group into 1, 2 searches group into 1, edit + bash remain distinct");
  assert.equal(rows[0].label, "Read 4 files");
  assert.equal(rows[0].target, "work-log.ts +3 more");
  assert.equal(rows[1].label, "Searched 2 queries");
  assert.equal(rows[1].target, "createStatusHold +1 more");
  assert.equal(rows[2].label, "Edited chat.ts");
  assert.equal(rows[3].label, "Ran cargo test -p vults-app");

  // Failed reads do not merge into succeeded read groups.
  const mixed = [
    { id: "a", tool: "Read", detail: "/repo/a.ts", ok: true },
    { id: "b", tool: "Read", detail: "/repo/b.ts", ok: true },
    { id: "c", tool: "Read", detail: "/repo/missing.ts", ok: false },
  ];
  const mixedRows = buildWorkLogRows(mixed, true, "all");
  assert.equal(mixedRows.length, 2);
  assert.equal(mixedRows[0].label, "Read 2 files");
  assert.equal(mixedRows[0].target, "a.ts +1 more");
  assert.equal(mixedRows[1].label, "Read missing.ts");
  assert.equal(mixedRows[1].ok, false);

  // Completed turn fold summary (with duration vs without duration).
  const cache = new WeakMap();
  const timed = renderActivityNode(cache, {
    who: "activity",
    ended: true,
    took: 18_000,
    data: { reasoning: "", tools, decisions: [], truncated: false },
  }, () => {}, "all");
  assert.equal(timed.open, false, "completed turn work log folds closed by default");
  assert.ok(timed.textContent.includes("Worked for 18 s"));
  assert.ok(timed.textContent.includes("Read 4 files"));
  assert.ok(timed.textContent.includes("work-log.ts +3 more"));

  const untimed = renderActivityNode(new WeakMap(), {
    who: "activity",
    ended: true,
    data: { reasoning: "", tools: [tools[6], tools[7]], decisions: [], truncated: false },
  }, () => {}, "all");
  assert.ok(untimed.textContent.includes("Completed 2 steps"), "uses step summary when duration is absent");
}

// 2. Visibility modes: all, hide-succeeded, errors, zen (including active decision cards in zen).
{
  const panel = new ChatPanel({
    models: async () => [],
    pick: async () => ({}),
    keyboard() {},
    send: async () => {},
    decide: async () => {},
  }, () => {});
  await tick();
  panel.toggle(true);
  panel.messages = [
    { who: "you", text: "Check and fix", files: [] },
    {
      who: "activity",
      ended: false,
      data: {
        reasoning: "",
        tools: [
          { id: "ok1", tool: "Read", detail: "/repo/ok.ts", ok: true },
          { id: "fail1", tool: "Bash", detail: "npm test", ok: false },
          { id: "run1", tool: "Edit", detail: "/repo/app.ts", ok: null },
        ],
        decisions: [
          { tool: "Read", target: "/repo/ok.ts", answer: "allow", by: "policy" },
          { tool: "Bash", target: "rm -rf /tmp/bad", answer: "deny", by: "policy" },
        ],
        truncated: false,
      },
    },
    {
      who: "ask",
      id: "done-card",
      tool: "Read",
      target: "README.md",
      description: null,
      full: null,
      added: 0,
      removed: 0,
      always: true,
      outside: null,
      answer: "allow",
    },
    {
      who: "ask",
      id: "active-card",
      tool: "Bash",
      target: "git push origin main",
      description: "Push branch",
      full: "git push origin main",
      added: 0,
      removed: 0,
      always: false,
      outside: null,
    },
    { who: "zeca", text: "Working through the issue." },
  ];
  panel.busy = true;
  panel.paint();

  // "all" shows everything.
  panel.setWorkLog("all");
  assert.ok(panel.element.textContent.includes("Read ok.ts"));
  assert.ok(panel.element.textContent.includes("Ran npm test"));
  assert.ok(panel.element.textContent.includes("Editing app.ts…"));
  assert.ok(panel.element.textContent.includes("git push origin main"));

  // "hide-succeeded" hides succeeded rows, keeping running + failed rows visible.
  panel.setWorkLog("hide-succeeded");
  const hideActivity = panel.element.querySelector(".chat-activity");
  assert.equal(hideActivity.hidden, false);
  assert.ok(!hideActivity.textContent.includes("Read ok.ts"), "succeeded row is hidden");
  assert.ok(hideActivity.textContent.includes("Ran npm test"), "failed row stays visible");
  assert.ok(hideActivity.textContent.includes("Editing app.ts…"), "running row stays visible");

  // "errors" shows only failed rows and denials.
  panel.setWorkLog("errors");
  const errActivity = panel.element.querySelector(".chat-activity");
  assert.equal(errActivity.hidden, false);
  assert.ok(!errActivity.textContent.includes("Read ok.ts"));
  assert.ok(!errActivity.textContent.includes("Editing app.ts…"));
  assert.ok(errActivity.textContent.includes("Ran npm test"), "failed tool row appears in errors mode");
  assert.ok(errActivity.textContent.includes("Denied by your policy: rm -rf /tmp/bad"), "denial appears in errors mode");
  assert.ok(!errActivity.textContent.includes("Allowed by your policy: /repo/ok.ts"), "allowed decision hidden in errors mode");

  // "zen" hides work log + answered receipts completely, but keeps replies and active decision cards!
  panel.setWorkLog("zen");
  assert.equal(panel.element.querySelector(".chat-activity"), null, "work log is completely hidden in zen mode");
  assert.equal(panel.element.querySelector(".approval-receipt"), null, "answered receipt is hidden in zen mode");
  assert.ok(panel.element.textContent.includes("Working through the issue."), "assistant reply stays visible in zen mode");
  const activeAsk = panel.element.querySelector(".ask");
  assert.ok(activeAsk && activeAsk.textContent.includes("git push origin main"), "active human decision card MUST appear in zen mode");

  panel.destroy();
}

// 3. Superseded attempt folding on retries (and standalone superseded activity).
{
  const panel = new ChatPanel({
    models: async () => [],
    pick: async () => ({}),
    keyboard() {},
    send: async () => {},
  }, () => {});
  await tick();
  panel.toggle(true);
  panel.messages = [
    { who: "you", text: "Fix the failing test", files: [] },
    {
      who: "activity",
      ended: true,
      took: 4_000,
      data: { reasoning: "", tools: [{ id: "t1", tool: "Bash", detail: "cargo test", ok: false }], decisions: [], truncated: false },
    },
    { who: "zeca", text: "Transient timeout", error: true, retry: true },
    { who: "you", text: "Fix the failing test", files: [] },
    {
      who: "activity",
      ended: true,
      took: 6_000,
      data: { reasoning: "", tools: [{ id: "t2", tool: "Bash", detail: "cargo test", ok: true }], decisions: [], truncated: false },
    },
    { who: "zeca", text: "All tests pass now." },
  ];
  panel.paint();
  panel.setWorkLog("all");
  const folds = panel.element.querySelectorAll(".work-log-superseded");
  assert.equal(folds.length, 1, "failed retried attempt folds into Superseded attempt");
  assert.equal(folds[0].open, false, "Superseded attempt starts folded");
  assert.ok(folds[0].querySelector("summary").textContent.includes("Superseded attempt"));
  assert.ok(folds[0].textContent.includes("Transient timeout"));
  const userBubbles = panel.element.querySelectorAll(".msg.you");
  assert.equal(userBubbles.length, 1, "duplicate retry user bubble is collapsed");
  assert.ok(panel.element.textContent.includes("All tests pass now."));

  // In zen mode, superseded attempt clutter is hidden too.
  panel.setWorkLog("zen");
  assert.equal(panel.element.querySelectorAll(".work-log-superseded").length, 0);
  assert.ok(panel.element.textContent.includes("All tests pass now."));
  panel.destroy();
}

// 4. createStatusHold: 5 s anti-flicker hold, latest queued phrase after 5 s, immediate 0 ms clear on idle/error/waiting card.
{
  const clock = {
    now: () => nowMs,
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
  };
  const emitted = [];
  const hold = createStatusHold(5_000, { clock, onChange: (phrase) => emitted.push(phrase) });

  assert.equal(hold.update("Reading file_a.ts…", true), "Reading file_a.ts…");
  advanceBy(150);
  assert.equal(hold.update("Searching foo…", true), "Reading file_a.ts…", "rapid update held within 5 s");
  advanceBy(150);
  assert.equal(hold.update("Running cargo test…", true), "Reading file_a.ts…", "latest queued replaces earlier queued");
  assert.equal(hold.pending(), "Running cargo test…");

  advanceBy(4_699);
  assert.equal(hold.current(), "Reading file_a.ts…", "still held just before 5 s");
  advanceBy(1);
  assert.equal(hold.current(), "Running cargo test…", "latest queued phrase appears at 5 s");
  assert.deepEqual(emitted, ["Running cargo test…"]);

  // Immediate flush (0 ms) on idle / done / failed / waiting card.
  advanceBy(100);
  assert.equal(hold.update("Editing chat.ts…", true), "Running cargo test…");
  assert.equal(hold.pending(), "Editing chat.ts…");
  assert.equal(hold.update("Needs you", false), "Needs you", "waiting card clears hold in 0 ms");
  assert.equal(hold.pending(), null);
  advanceBy(10_000);
  assert.equal(hold.current(), "Needs you", "stale queued working phrase never fires after going non-busy");

  // Transition back from non-busy to busy shows immediately, then clears immediately on error/idle.
  assert.equal(hold.update("Running npm build…", true), "Running npm build…");
  advanceBy(50);
  assert.equal(hold.update("Thinking…", true), "Running npm build…");
  assert.equal(hold.update("Failed", false), "Failed", "failure clears hold in 0 ms");
  assert.equal(hold.update(null, false), null, "idle clears hold in 0 ms");
  hold.dispose();
}

// 5. Integration: ChatPanel live status line and Nest Flock session status label hold for 5 s and clear immediately on card/done.
{
  const panel = new ChatPanel({
    models: async () => [],
    pick: async () => ({}),
    keyboard() {},
    send: async () => {},
  }, () => {});
  await tick();
  panel.toggle(true);
  panel.messages = [{ who: "you", text: "Run checks", files: [] }];
  panel.busy = true;
  panel.turnSince = nowMs;
  panel.receive({ kind: "activity", event: { type: "start", id: "t1", tool: "Read", detail: "/w/a.ts" } });
  panel.paint();
  assert.equal(panel.element.querySelector(".typing-words").textContent, "Reading a.ts…");

  advanceBy(120);
  panel.receive({ kind: "activity", event: { type: "end", id: "t1", ok: true } });
  panel.receive({ kind: "activity", event: { type: "start", id: "t2", tool: "Bash", detail: "npm run build" } });
  panel.paint();
  assert.equal(panel.element.querySelector(".typing-words").textContent, "Reading a.ts…", "Chat live status holds 5 s against rapid tool churn");

  advanceBy(4_880);
  assert.equal(panel.element.querySelector(".typing-words").textContent, "Running npm run build…", "Chat live status updates to latest phrase after 5 s");

  // Waiting permission card clears the typing/status hold immediately.
  advanceBy(100);
  panel.receive({ kind: "activity", event: { type: "end", id: "t2", ok: true } });
  panel.receive({ kind: "activity", event: { type: "start", id: "t3", tool: "Bash", detail: "git status" } });
  panel.paint();
  panel.receive({ kind: "permission", id: "p1", tool: "Bash", target: "rm -rf dist", description: null, full: null, added: 0, removed: 0, always: false, outside: null });
  assert.equal(panel.element.querySelector(".typing-words"), null, "waiting card clears status line immediately");
  panel.destroy();

  // Nest Flock session status label hold + immediate clear on approval/finished.
  const flock = createFlock({
    focus() {}, jump() {}, review() {}, decide() {}, decideAlways() {}, decidePlan() {},
    answer() {}, release() {}, skip() {}, hush() {}, openFolder() {}, projectPref() {}, ask() {},
    diff: async () => null, usage: async () => [],
  });
  const baseSession = {
    id: "s1", agent: "claude", project: "Vults", cwd: "/w/vults", status: "working",
    attention: "info", card: false, activity: null, step: "Reading work-log.ts",
    steps: [], step_count: 1, subagents: 0, note: null, editor: null, species: "black", bird_chosen: false,
  };
  flock.update({ sessions: [baseSession], alerts: [], approval: null, front: { agent: "claude", id: "s1" } });
  assert.equal(flock.element.querySelector(".roost-sub").textContent, "Reading work-log.ts");

  advanceBy(200);
  flock.update({ sessions: [{ ...baseSession, step: "Running cargo test" }], alerts: [], approval: null, front: { agent: "claude", id: "s1" } });
  assert.equal(flock.element.querySelector(".roost-sub").textContent, "Reading work-log.ts", "Flock status holds 5 s while working");

  advanceBy(4_800);
  assert.equal(flock.element.querySelector(".roost-sub").textContent, "Running cargo test", "Flock status emits latest queued phrase after 5 s");

  advanceBy(100);
  flock.update({ sessions: [{ ...baseSession, step: "Editing flock.ts" }], alerts: [], approval: null, front: { agent: "claude", id: "s1" } });
  assert.equal(flock.element.querySelector(".roost-sub").textContent, "Running cargo test");

  flock.update({
    sessions: [{ ...baseSession, status: "approval", attention: "needs-you", step: null, card: true }],
    alerts: [],
    approval: { agent: "claude", session: "s1", request: "r1", tool: "Bash", target: "git push", description: null, questions: [], queue: 1, always: false },
    front: { agent: "claude", id: "s1" },
  });
  assert.equal(flock.element.querySelector(".roost-sub").textContent, "Needs you", "Flock status clears hold in 0 ms on approval card");

  flock.update({
    sessions: [{ ...baseSession, status: "finished", attention: "info", step: null, note: "Done" }],
    alerts: [],
    approval: null,
    front: { agent: "claude", id: "s1" },
  });
  assert.equal(flock.element.querySelector(".roost-sub").textContent, "Done", "Flock status clears hold in 0 ms on finish");
  flock.destroy();

  // SessionStatusHolds prunes removed keys cleanly.
  const holds = createSessionStatusHolds(5_000, () => {});
  holds.sync([{ key: "k1", phrase: "Working", busy: true }]);
  assert.equal(holds.get("k1"), "Working");
  holds.sync([]);
  assert.equal(holds.get("k1"), null);
  holds.dispose();
}

console.log("check-work-log: ok (semantic grouping, superseded attempt folding, 4 visibility modes + zen active cards, 5s anti-flicker hold + 0ms idle/card flush)");
