// Deterministic checks for ZecaReactions (POL-2), hat+face dress(), and Flock two-way hover sync & interactive steps.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = [];
  listeners = {};
  attributes = {};
  dataset = {};
  style = {
    props: new Map(),
    setProperty(k, v) { this.props.set(k, v); },
    getPropertyValue(k) { return this.props.get(k) ?? ""; },
  };
  value = "";
  _className = "";
  isConnected = true;
  offsetParent = {};
  offsetWidth = 112;
  hidden = false;
  scrollCalls = [];
  constructor(tag) {
    this.tag = tag;
    this.classes = new Set();
    const self = this;
    this.classList = {
      add(...cls) { for (const c of cls) if (c) self.classes.add(c); self.syncClass(); },
      remove(...cls) { for (const c of cls) self.classes.delete(c); self.syncClass(); },
      toggle(cls, on) {
        const next = on === undefined ? !self.classes.has(cls) : Boolean(on);
        if (next) self.classes.add(cls);
        else self.classes.delete(cls);
        self.syncClass();
        return next;
      },
      contains(cls) { return self.classes.has(cls); },
    };
  }
  syncClass() {
    this.className = [...this.classes].join(" ");
  }
  set className(val) {
    this._className = val ?? "";
    this.classes = new Set(String(this._className).split(/\s+/).filter(Boolean));
  }
  get className() {
    return this._className;
  }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map((n) => n.textContent).join(""); }
  append(...nodes) {
    for (const n of nodes) if (n) { n.parentElement = this; this.children.push(n); }
  }
  prepend(...nodes) {
    for (const n of nodes.reverse()) if (n) { n.parentElement = this; this.children.unshift(n); }
  }
  replaceChildren(...nodes) {
    this.text = "";
    this.children = [];
    this.append(...nodes);
  }
  addEventListener(event, fn) {
    (this.listeners[event] ??= []).push(fn);
  }
  emit(event, payload = {}) {
    for (const fn of this.listeners[event] ?? []) fn(payload);
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  contains(node) { return nodes(this).includes(node); }
  closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 112, height: 108 }; }
  querySelectorAll(selector) {
    if (selector.startsWith(".")) {
      const cls = selector.slice(1);
      return nodes(this).filter((n) => n.classes.has(cls));
    }
    if (selector.startsWith("#")) {
      const id = selector.slice(1);
      return nodes(this).filter((n) => n.id === id);
    }
    const fid = selector.match(/^\[data-fid="([^"]+)"\]$/)?.[1];
    if (fid) return nodes(this).filter((n) => n.dataset.fid === fid);
    return [];
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }
  focus() { document.activeElement = this; }
  scrollIntoView(opts) { this.scrollCalls.push(opts); }
  getContext() {
    return {
      save() {}, restore() {}, clearRect() {}, fillRect() {}, drawImage() {},
      imageSmoothingEnabled: false, globalAlpha: 1, fillStyle: "",
    };
  }
}

const nodes = (el) => [el, ...el.children.flatMap(nodes)];
const bodyEl = new Element("body");
let reducedMotion = false;

globalThis.document = {
  createElement: (tag) => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: (text) => { const n = new Element("text"); n.textContent = text; return n; },
  body: bodyEl,
  hidden: false,
  addEventListener() {},
};
globalThis.window = {
  addEventListener() {},
  matchMedia: (q) => ({ matches: q.includes("reduced-motion") ? reducedMotion : false, addEventListener() {} }),
  setTimeout: () => 0,
  clearTimeout() {},
  devicePixelRatio: 1,
};
globalThis.matchMedia = window.matchMedia;
globalThis.ResizeObserver = class { observe() {} };
globalThis.CSS = { escape: (v) => v };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });

Object.defineProperty(Element.prototype, "clientWidth", {
  get() { return this.classes.has("habitat-sky") ? 640 : 0; },
});

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const source = (p) => JSON.stringify(`${root}src/${p}`.replaceAll("\\", "/"));
const bundles = await build({
  configFile: false,
  root,
  logLevel: "silent",
  plugins: [{
    name: "interactivity-entry",
    resolveId: (id) => (id.endsWith("interactivity-entry") ? "\0interactivity-entry" : null),
    load: (id) => (id === "\0interactivity-entry" ? `
      export { wireZecaPortrait } from ${source("character/reactions.ts")};
      export { ZecaReactions, GAZE_LAG_MS, BLINK_DURATION_MS, DOUBLE_BLINK_OPEN_MS, HOVER_HEART_MS, CLICK_WINDOW_MS } from ${source("character/reactions.ts")};
      export { dress, splitLook, combineLooks, toggleLookSlot } from ${source("character/looks.ts")};
      export { ZECA } from ${source("character/zeca/index.ts")};
      export { Scene } from ${source("island/scene.ts")};
      export { FOCUS_SCENE } from ${source("island/scene-layouts.ts")};
      export { Clock } from ${source("clock.ts")};
      export { createFlock } from ${source("surfaces/nest/flock.ts")};
    ` : null),
  }],
  build: { write: false, minify: false, lib: { entry: "interactivity-entry", formats: ["es"] } },
});
const chunk = bundles[0].output.find((part) => part.type === "chunk");
const mod = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const {
  ZecaReactions, GAZE_LAG_MS, BLINK_DURATION_MS, DOUBLE_BLINK_OPEN_MS, HOVER_HEART_MS, CLICK_WINDOW_MS,
  dress, splitLook, combineLooks, toggleLookSlot, ZECA, Scene, FOCUS_SCENE, Clock, createFlock,
} = mod;

// 1. ZecaReactions: 140 ms delayed gaze tracking
{
  let now = 1_000;
  const ctrl = new ZecaReactions({ now: () => now, random: () => 0.5, reducedMotion: () => false });
  ctrl.setPointer("left", now);
  assert.equal(ctrl.step(now).gaze, null, "Gaze does not jump before 140 ms lag");
  assert.equal(ctrl.step(now + GAZE_LAG_MS - 1).gaze, null, "Gaze still lags at 139 ms");
  const atLag = ctrl.step(now + GAZE_LAG_MS);
  assert.equal(atLag.gaze, "left");
  assert.equal(atLag.birdLook, "left");
  assert.equal(atLag.eyeOffset, -1);

  ctrl.setPointer("center", now + 200);
  assert.equal(ctrl.step(now + 200 + GAZE_LAG_MS - 1).gaze, "left");
  const centered = ctrl.step(now + 200 + GAZE_LAG_MS);
  assert.equal(centered.gaze, "center");
  assert.equal(centered.birdLook, "front");
  assert.equal(centered.eyeOffset, 0);

  ctrl.setPointer("right", now + 400);
  const righted = ctrl.step(now + 400 + GAZE_LAG_MS);
  assert.equal(righted.gaze, "right");
  assert.equal(righted.birdLook, "right");
  assert.equal(righted.eyeOffset, 1);
}

// 2. ZecaReactions: natural blinks with ~22% double-blink rate (blink -> 90ms open -> blink)
{
  let now = 0;
  // random = 0.0 for delay (= 2400 ms) and 0.10 (< 0.22) for double-blink
  const values = [0.0, 0.10, 0.0, 0.50];
  let idx = 0;
  const ctrl = new ZecaReactions({
    now: () => now,
    random: () => values[idx++ % values.length],
    reducedMotion: () => false,
  });
  ctrl.step(0);
  const firstStart = 2_400;
  assert.equal(ctrl.step(firstStart).blinking, true, "First blink starts");
  assert.equal(ctrl.step(firstStart + BLINK_DURATION_MS).blinking, false, "Opens between double blinks");
  assert.equal(ctrl.step(firstStart + BLINK_DURATION_MS + DOUBLE_BLINK_OPEN_MS - 1).blinking, false, "Stays open for 90 ms");
  assert.equal(ctrl.step(firstStart + BLINK_DURATION_MS + DOUBLE_BLINK_OPEN_MS).blinking, true, "Second blink fires after 90 ms");
  assert.equal(ctrl.step(firstStart + BLINK_DURATION_MS * 2 + DOUBLE_BLINK_OPEN_MS).blinking, false, "Finishes double blink");

  // Deterministic frequency check over 1,000 blinks
  let seed = 1337;
  const prng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  let t = 0;
  let doubles = 0;
  const sample = new ZecaReactions({ now: () => t, random: prng, reducedMotion: () => false, blinkMinMs: 500, blinkSpanMs: 0 });
  sample.step(0);
  for (let i = 0; i < 1000; i++) {
    t += sample.nextChange(t);
    const start = t;
    assert.equal(sample.step(start).blinking, true);
    const secondCheck = start + BLINK_DURATION_MS + DOUBLE_BLINK_OPEN_MS + 1;
    if (sample.step(secondCheck).blinking) doubles++;
    t = secondCheck + BLINK_DURATION_MS + 1;
    sample.step(t);
  }
  assert.ok(doubles >= 170 && doubles <= 270, `Expected ~22% double blinks, got ${doubles}/1000`);
}

// 3. ZecaReactions: ~1.9s hover heart + preen, 1-click annoyed, 3-clicks-in-1.7s dizzy, reduced-motion suppression
{
  let now = 5_000;
  const ctrl = new ZecaReactions({ now: () => now, random: () => 0.5, reducedMotion: () => false });
  ctrl.setHovering(true, now);
  assert.equal(ctrl.step(now + HOVER_HEART_MS - 1).emote, null);
  const heart = ctrl.step(now + HOVER_HEART_MS);
  assert.equal(heart.emote, "heart");
  assert.equal(heart.pose, "preen");
  assert.equal(heart.triggeredPose, "preen");

  // 1 click -> annoyed
  ctrl.setHovering(false, 10_000);
  now = 20_000;
  assert.equal(ctrl.onClick(now), "annoyed");
  assert.equal(ctrl.step(now).pose, "annoyed");
  assert.equal(ctrl.step(now + 1_000).pose, null, "Annoyed settles back to calm");

  // 3 clicks within 1.7s -> dizzy, then settles back to calm
  now = 30_000;
  assert.equal(ctrl.onClick(now), "annoyed");
  assert.equal(ctrl.onClick(now + 400), "annoyed");
  assert.equal(ctrl.onClick(now + CLICK_WINDOW_MS - 100), "dizzy");
  const dizzy = ctrl.step(now + CLICK_WINDOW_MS - 100);
  assert.equal(dizzy.reaction, "dizzy");
  assert.equal(dizzy.emote, "dizzy");
  assert.equal(ctrl.step(now + CLICK_WINDOW_MS + 1_900).reaction, null, "Dizzy settles back to calm");

  // Reduced motion suppresses all reactions
  let rm = true;
  const suppressed = new ZecaReactions({ now: () => now, random: () => 0.1, reducedMotion: () => rm });
  suppressed.setPointer("left", now);
  suppressed.setHovering(true, now);
  assert.equal(suppressed.onClick(now), null);
  const state = suppressed.step(now + 5_000);
  assert.equal(state.gaze, null);
  assert.equal(state.blinking, false);
  assert.equal(state.emote, null);
  assert.equal(state.reaction, null);
  assert.equal(suppressed.nextChange(now), Infinity);
  rm = false;
}

// 4. Scene Zeca wiring + body.still suppression
{
  Clock.freeze(100_000);
  const sc = new Scene(FOCUS_SCENE);
  sc.update([], null, { clip: "idle", agent: "other" });
  sc.setZecaPointer("left", true);
  assert.equal(sc.zecaReactionState(100_000).gaze, null);
  assert.equal(sc.zecaReactionState(100_140).gaze, "left");
  assert.equal(sc.clickZeca(), "annoyed");
  bodyEl.classList.add("still");
  assert.equal(sc.clickZeca(), null, "body.still suppresses click reactions");
  bodyEl.classList.remove("still");
  Clock.freeze(null);
}

// 4b. The Nest portrait: its canvas sits inside its own button, and a click on Zeca still reacts.
{
  const listeners = {};
  const button = { tag: "button", contains: () => true, addEventListener() {} };
  const canvas = { closest: (sel) => (sel.includes("button") ? button : null), addEventListener: (ev, fn) => { listeners[ev] = fn; } };
  const reacted = [];
  let stopped = false;
  const scene = { zecaPerched: () => true, clickZeca: () => "annoyed", zecaBox: () => null, canvas: { isConnected: false }, setZecaPointer() {} };
  mod.wireZecaPortrait(scene, canvas, button, (kind) => reacted.push(kind));
  listeners.click({ target: canvas, clientX: 0, clientY: 0, stopPropagation: () => { stopped = true; } });
  assert.deepEqual(reacted, ["annoyed"], "a click on the portrait's canvas reaches Zeca");
  assert.equal(stopped, true, "his reaction replaces the button's greeting for that click");
  const other = { tag: "button" };
  canvas.closest = (sel) => (sel.includes("button") ? other : null);
  listeners.click({ target: canvas, clientX: 0, clientY: 0, stopPropagation() {} });
  assert.equal(reacted.length, 1, "another control's click never does");
}

// 5. Combinable hat+face looks in UI renderer
{
  assert.deepEqual(splitLook("crown+shutter-shades"), { hat: "crown", face: "shutter-shades" });
  assert.deepEqual(splitLook("shutter-shades+crown"), { hat: "crown", face: "shutter-shades" });
  assert.equal(combineLooks("crown", "sunglasses"), "crown+sunglasses");
  assert.equal(toggleLookSlot("crown", "shutter-shades"), "crown+shutter-shades");
  assert.equal(toggleLookSlot("crown+shutter-shades", "shutter-shades"), "crown");
  const combined = dress(ZECA, "crown+shutter-shades");
  assert.notEqual(combined, ZECA);
  assert.ok(combined.parts.strand_side, "Combined look retains neck chain layers");
  const hasHatHeight = combined.parts.head.length > ZECA.parts.head.length;
  assert.ok(hasHatHeight, "Combined look applies crown lift above head");
}

// 6. Flock two-way Scene <-> session-card sync, hover tooltip chip, smooth scroll, and interactive Recent steps
{
  const tick = () => new Promise((r) => setImmediate(r));
  const focused = [];
  const diffCalls = [];
  const sampleDiff = { files: [{ path: "src/app.ts", hunks: [{ old_start: 1, new_start: 1, lines: ["-a", "+b"] }] }], cut: false };
  const s1 = {
    id: "one", agent: "claude", project: "Alpha", cwd: "/tmp/alpha", status: "working", attention: "info", card: false,
    activity: "edit", step: "Editing ui/src/app.ts", steps: ["Read files", "Update layout"], step_count: 2,
    diffs: [null, { step: 2, files: 1, added: 4, removed: 1 }],
    subagents: 0, note: null, editor: null, species: "black", bird_chosen: false,
    elapsed_ms: 12_000, context_percent: 45, cost_usd: 0.12,
  };
  const s2 = {
    ...s1, id: "two", agent: "codex", project: "Beta", status: "idle", steps: [], step_count: 0,
    diffs: [], elapsed_ms: null, context_percent: 82, cost_usd: null,
  };

  let sceneRef = null;
  const origUpdate = Scene.prototype.update;
  Scene.prototype.update = function (...args) {
    sceneRef = this;
    return origUpdate.apply(this, args);
  };
  const flock = createFlock({
    focus: (s) => focused.push(s?.id),
    jump: () => {},
    review: () => {},
    decide: () => {},
    decideAlways: () => {},
    decidePlan: () => {},
    answer: () => {},
    release: () => {},
    skip: () => {},
    diff: async (_s, step) => { diffCalls.push(step); return sampleDiff; },
    usage: async () => [],
    hush: () => {},
    openFolder: () => {},
    projectPref: () => {},
    ask: () => {},
  });

  flock.update({ sessions: [s1, s2], alerts: [], approval: null, front: { agent: "claude", id: "one" } });
  Scene.prototype.update = origUpdate;
  await tick();

  const cards = flock.element.querySelectorAll(".session-card");
  const birds = flock.element.querySelectorAll(".habitat-bird");
  assert.equal(cards.length, 2);
  assert.equal(birds.length, 2);
  assert.ok(birds[0].classes.has("working"));
  assert.ok(!birds[1].classes.has("working"));
  assert.ok(cards[0].querySelector(".roost-sub").classes.has("running"), "Working card has breathing status dot");
  assert.ok(!cards[1].querySelector(".roost-sub").classes.has("running"), "Idle card stops dot pulse");
  assert.ok(cards[1].querySelector(".session-context-meter").classes.has("warn"), "82% context warns");

  // List -> Wire highlight sync without moving hit target geometry
  const beforeLeft = birds[1].style.left;
  const beforeWidth = birds[1].style.width;
  cards[1].emit("pointerenter", { pointerType: "mouse" });
  assert.equal(sceneRef.highlightedSession(), "codex:two");
  assert.ok(birds[1].classes.has("highlighted"), "Hovering .session-card highlights its wire bird");
  assert.equal(birds[1].style.left, beforeLeft);
  assert.equal(birds[1].style.width, beforeWidth);
  cards[1].emit("pointerleave", {});
  assert.equal(sceneRef.highlightedSession(), null);
  assert.ok(!birds[1].classes.has("highlighted"));

  // Wire -> List highlight sync + hover tooltip chip
  const chip = flock.element.querySelector(".habitat-hover-chip");
  birds[1].emit("pointerenter", { pointerType: "mouse" });
  assert.ok(cards[1].classes.has("highlighted"), "Hovering wire bird highlights its .session-card");
  assert.equal(chip.hidden, false);
  assert.ok(chip.textContent.includes("Beta") && chip.textContent.includes("Codex"), "Hover chip shows name, agent, status");
  birds[1].emit("pointerleave", {});
  assert.ok(!cards[1].classes.has("highlighted"));
  assert.equal(chip.hidden, true);

  // Clicking bird selects session and smoothly scrolls card into view
  birds[1].listeners.click[0]();
  assert.deepEqual(focused, ["two"]);
  assert.equal(cards[1].scrollCalls.length, 1);

  // Interactive Recent steps
  assert.equal(diffCalls.length, 0, "Initial overview draw does not fetch diffs");
  const stepBtn = flock.element.querySelector('[data-fid="act:step:2"]');
  assert.equal(stepBtn.getAttribute("aria-expanded"), "false");
  stepBtn.listeners.click[0]();
  await tick();
  assert.deepEqual(diffCalls, [2], "Clicking a step with diff loads its diff");
  const expandedBtn = flock.element.querySelector('[data-fid="act:step:2"]');
  assert.equal(expandedBtn.getAttribute("aria-expanded"), "true");
  const detail = flock.element.querySelector(".activity-step-detail");
  assert.ok(detail && detail.textContent.includes("+b") && detail.textContent.includes("Open in Changes"));
  flock.destroy();
}

console.log("check-flock-zeca-interactivity: ok (140ms gaze, ~22% double-blink, 1.9s hover heart, 1-click annoyed, 3-click dizzy, reduced-motion, hat+face dress, two-way Flock hover sync, interactive steps)");
