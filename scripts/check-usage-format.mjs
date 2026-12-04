// Tokens read as t3code writes them (the unit chosen after rounding), a plan window's pace and
// projection; the Usage page's chart (scale, hover and keyboard readouts, range switch, empty, not
// kept and failed states) and Activity > Plans (marks, windows, resets, stale and unknown data, the
// callout, the minute's tick, the hand-off to the provider's page), each through its production renderer in a small DOM. No desktop, no server.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

globalThis.window = globalThis;
const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundle = async entry => {
  const out = await build({ configFile: false, root, logLevel: "silent", build: {
    write: false, minify: false, lib: { entry: `${root}src/${entry}`, formats: ["es"] },
  } });
  return import(`data:text/javascript;base64,${Buffer.from(out[0].output.find(p => p.type === "chunk").code).toString("base64")}`);
};
const { tokens, pace, paceLabel, usageWindowLabel, projection } = await bundle("cost.ts");

assert.equal(tokens(0), "0");
assert.equal(tokens(950), "950");
assert.equal(tokens(999.6), "1K", "rounds into the next unit");
assert.equal(tokens(1250), "1.25K");
assert.equal(tokens(12_500), "12.5K");
assert.equal(tokens(125_000), "125K");
assert.equal(tokens(999_999), "1M", "never 1000K");
assert.equal(tokens(1_200_000), "1.2M");
assert.equal(tokens(3_000_000_000), "3B");

// A 5-hour window, half gone.
const now = 1_000_000;
const half = used => ({ minutes: 300, used_percent: used, resets_at: now + 150 * 60 });
assert.equal(pace(half(50), now), "on");
assert.equal(pace(half(56), now), "ahead");
assert.equal(pace(half(44), now), "under");
assert.equal(pace({ minutes: 300, used_percent: 50, resets_at: null }, now), null, "no reset, no pace");
assert.equal(paceLabel("ahead"), "Ahead of pace");
assert.equal(usageWindowLabel({ minutes: 300 }), "5 hours");
assert.equal(usageWindowLabel({ minutes: 300, scope: "Gemini" }), "Gemini, 5 hours", "scoped 5-hour window");
assert.equal(usageWindowLabel({ minutes: 10080, scope: "Opus" }), "Opus, weekly", "a model's own weekly row");
assert.equal(usageWindowLabel({ minutes: 43200, scope: "spend" }), "Monthly spend");
assert.equal(usageWindowLabel({ minutes: 43200, scope: "credits" }), "Monthly credit limit");

// Where a window is heading: half gone at 40% ends near 80%; at 60% it runs out before the reset.
const heading = used => projection(half(used), now);
assert.equal(heading(40).elapsed, 0.5);
assert.equal(heading(40).atReset, 80);
assert.equal(heading(40).runsOutAt, null, "under 100 at the reset: no run-out time");
assert.equal(heading(60).atReset, 100, "capped at 100");
assert.equal(Math.round(heading(60).runsOutAt), now - 150 * 60 + Math.round((100 / 60) * 150 * 60), "runs out where the line reaches 100");
assert.equal(projection({ minutes: 300, used_percent: 40, resets_at: now - 1 }, now), null, "past its reset: unknown, not projected");
assert.equal(projection({ minutes: 300, used_percent: 40, resets_at: null }, now), null);
assert.equal(projection({ minutes: 300, used_percent: 40, resets_at: now + 299 * 60 }, now).atReset, null, "too early in the window to say");

// A small DOM, enough for the production renderers below.
const all = node => [node, ...node.children.flatMap(all)];
const matches = (n, sel) => (sel.startsWith(".") ? n.className.split(" ").includes(sel.slice(1)) : n.tag === sel);
class Element {
  children = []; attributes = {}; listeners = {}; dataset = {}; style = {}; className = ""; hidden = false; disabled = false; tabIndex = -1;
  constructor(tag) { this.tag = tag; }
  get classList() {
    const n = this;
    const list = () => n.className.split(" ").filter(Boolean);
    return {
      add: c => { if (!list().includes(c)) n.className = [...list(), c].join(" "); },
      remove: c => { n.className = list().filter(x => x !== c).join(" "); },
      toggle: (c, on) => { const want = on ?? !list().includes(c); if (want) n.classList.add(c); else n.classList.remove(c); return want; },
      contains: c => list().includes(c),
    };
  }
  set textContent(text) { this.text = String(text); this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(n => n.textContent).join(""); }
  append(...nodes) {
    for (let node of nodes) {
      if (typeof node === "string") { const leaf = new Element("#text"); leaf.text = node; node = leaf; }
      node.parentElement = this; this.children.push(node);
    }
  }
  prepend(...nodes) { this.append(...nodes); }
  replaceChildren(...nodes) { this.children = []; this.text = ""; this.append(...nodes); }
  addEventListener(name, fn) { (this.listeners[name] ??= []).push(fn); }
  fire(name, event = {}) { for (const fn of this.listeners[name] ?? []) fn({ preventDefault() {}, ...event }); }
  click() { if (!this.disabled) this.fire("click"); }
  focus() { document.activeElement = this; this.fire("focus"); }
  setAttribute(name, value) { this.attributes[name] = String(value); if (name === "class") this.className = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  querySelector(sel) { return all(this).slice(1).find(n => matches(n, sel)) ?? null; }
  querySelectorAll(sel) { return all(this).slice(1).filter(n => matches(n, sel)); }
  getBoundingClientRect() { return { left: 0, width: this.width ?? 0 }; }
  contains(n) { return all(this).includes(n); }
}
globalThis.document = { createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag), activeElement: null, documentElement: new Element("html") };
const kept = new Map();
globalThis.localStorage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
globalThis.setTimeout = () => 0;
const intervals = [];
globalThis.setInterval = (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; };
globalThis.clearInterval = () => {};
const tick = () => new Promise(resolve => setImmediate(resolve));
const text = node => node.textContent;

// U6: the periods' buckets and each provider's sum in them.
const { buckets, series, niceScale, axisValue, xTicks, createUsagePage, monotone } = await bundle("surfaces/nest/usage-page.ts");
// The smooth curve passes through every point and never leaves the band between its neighbours.
{
  const pts = [[0, 50], [10, 50], [20, 0], [30, 100], [40, 100]];
  const ys = [...monotone(pts).matchAll(/C[^ ]+ ([^ ]+) ([^ ]+)/g)].flatMap(m => [m[1], m[2]]).map(p => +p.split(",")[1]);
  assert.ok(ys.every(y => y >= 0 && y <= 100), "the curve never overshoots");
  assert.ok(monotone(pts).endsWith("40.00,100.00"), "the curve ends on the last point");
}
const HOUR = 3_600_000;
const at = Date.UTC(2026, 10, 29, 15, 30);
const hours = buckets("24h", at);
assert.equal(hours.length, 24);
assert.equal(hours[23], Date.UTC(2026, 10, 29, 15), "the last bucket is this hour");
assert.equal(hours[1] - hours[0], HOUR);
const days = buckets("7d", at);
assert.equal(days.length, 7);
assert.ok(days.every(d => new Date(d).getHours() === 0 && new Date(d).getMinutes() === 0), "a day starts at local midnight");
const cost = { input: 1, cacheRead: 0, cacheWrite: 0, output: 1, savings: 0, source: "priced" };
const row = (hour, provider, input) => ({ hour, provider, model: "m", input, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, output: 0, reasoning: 0, replies: 1, cost });
const s = series([row(hours[23], "claude", 5), row(hours[23], "claude", 2), row(hours[22], "codex", 3), row(hours[0] - HOUR, "codex", 9)], hours, "24h", "tokens");
assert.deepEqual(s.get("claude").slice(-2), [0, 7]);
assert.equal(s.get("codex")[22], 3);
assert.equal(s.get("codex").reduce((a, b) => a + b, 0), 3, "an hour before the period is left out");
assert.equal(series([row(hours[23], "claude", 5)], hours, "24h", "cost").get("claude")[23], 2);

// A real scale: round steps of 1, 2 or 5 that reach the peak; whole tokens.
assert.deepEqual(niceScale(7.3), [0, 2, 4, 6, 8]);
assert.deepEqual(niceScale(0.37), [0, 0.1, 0.2, 0.3, 0.4]);
assert.deepEqual(niceScale(1_250_000, 4, true), [0, 500000, 1000000, 1500000]);
assert.deepEqual(niceScale(3, 4, true), [0, 1, 2, 3]);
assert.deepEqual(niceScale(0), [0, 0.01], "no data still draws an axis");
assert.equal(axisValue(0.5, "cost"), "$0.5");
assert.equal(axisValue(12, "cost"), "$12");
assert.equal(axisValue(1500, "cost"), "$1.5K");
assert.equal(axisValue(1_500_000, "tokens"), "1.5M");
assert.equal(xTicks("7d", days).length, 7, "a week names each day");
assert.ok(xTicks("30d", buckets("30d", at)).length <= 5, "a month names about five days");
assert.ok(xTicks("24h", hours).every(i => new Date(hours[i]).getHours() % 6 === 0), "a day names every 6 hours");

// The page: hover and keyboard readouts with exact values and dates, the range switch, empty,
// partial (not kept) and failed states.
const asked = [];
const usage = createUsagePage((from, to, scan) => new Promise((resolve, reject) => asked.push({ from, to, scan, resolve, reject })));
const page = usage.element;
const button = label => all(page).find(n => n.tag === "button" && n.textContent === label);
usage.refresh();
assert.ok(text(page).includes("Reading the agents' logs"));
const nowMs = Date.now();
const week = buckets("7d", nowMs);
const priced = { input: 0.5, cacheRead: 0, cacheWrite: 0, output: 0.25, savings: 0, source: "priced" };
const unpriced = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, savings: 0, source: "unpriced" };
const hourRow = (hour, provider, model, input, c = priced) => ({ hour, provider, model, input, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, output: 10, reasoning: 0, replies: 1, cost: c });
// Today's first hour, so it is in the past whatever the time.
asked[0].resolve({ keptFromMs: week[2], hours: [
  hourRow(week[6], "claude", "claude-opus", 100),
  hourRow(week[6], "opencode", "openrouter/big-pickle", 50, unpriced),
  hourRow(week[5] + HOUR, "antigravity", "gemini-3-pro", 40),
  hourRow(week[5] + 2 * HOUR, "codex", "gpt-6", 30),
] });
await tick();
const plot = page.querySelector(".uc-plot");
assert.ok(plot, "the chart is drawn");
assert.equal(plot.tabIndex, 0, "the chart takes keyboard focus");
assert.ok(plot.getAttribute("aria-label").includes("Cost per day by provider"));
const cols = page.querySelectorAll(".uc-col");
assert.equal(cols.length, 7);
assert.ok(cols[0].className.includes("unknown") && cols[1].className.includes("unknown"), "days older than what is kept are not kept, not zero");
assert.ok(!cols[2].className.includes("unknown"));
assert.ok(text(page).includes("unknown, not zero"));
assert.ok(cols[6].querySelector(".uc-unpriced"), "tokens with no price show as a hatched stub in Cost");
assert.deepEqual(cols[6].querySelectorAll(".uc-seg").map(n => n.dataset.provider), ["claude"], "an unpriced provider adds nothing to a cost column");
assert.deepEqual(cols[5].querySelectorAll(".uc-seg").map(n => n.dataset.provider), ["codex", "antigravity"], "columns stack in the providers' fixed order");
const yLabels = page.querySelector(".uc-y").children.map(n => n.textContent);
assert.equal(yLabels[0], "$0", "the scale starts at zero");
assert.ok(yLabels.length >= 3, "the scale has labelled gridlines");
const readout = page.querySelector(".uc-readout");
assert.equal(readout.hidden, true);
page.querySelector(".uc-cols").width = 700;
plot.fire("pointermove", { clientX: 650 });
assert.equal(readout.hidden, false, "hovering a column reads it out");
assert.ok(cols[6].className.includes("on"));
assert.ok(text(readout).includes("Claude Code") && text(readout).includes("$0.75"), "the readout gives each provider's exact value");
assert.ok(text(readout).includes("(so far)"), "today is said to be partial");
assert.equal(readout.getAttribute("aria-hidden"), "true", "the readout is for the eyes");
const spoken = all(page).find(n => n.getAttribute("role") === "status");
assert.ok(spoken && !spoken.textContent, "hovering says nothing to a screen reader");
assert.ok(!text(readout).includes("Codex"), "a provider with nothing in the column stays out of its readout");
assert.ok(text(readout).includes("no price"), "the unpriced tokens are said, not counted as zero");
plot.focus();
plot.fire("keydown", { key: "ArrowLeft" });
assert.ok(cols[5].className.includes("on") && !cols[6].className.includes("on"), "the arrow keys step through the columns");
assert.ok(text(readout).includes("Codex") && text(readout).includes("Antigravity") && text(readout).includes("Total"));
assert.ok(spoken.textContent.includes("Codex") && spoken.textContent.includes("Total"), "the keyboard's column is announced");
// In a narrow plot the readout stays inside it, on the side it fits.
plot.clientWidth = 300; readout.offsetWidth = 200;
plot.fire("keydown", { key: "ArrowLeft" });
assert.equal(readout.style.left, "0px", "a column near the middle keeps the readout inside the plot");
plot.fire("keydown", { key: "End" });
const placed = parseFloat(readout.style.left);
assert.ok(placed >= 0 && placed + 200 <= 300, "the last column's readout sits to its left, inside the plot");
delete plot.clientWidth;
plot.fire("keydown", { key: "Home" });
assert.ok(text(readout).includes("Not kept"), "a column not kept reads as such");
plot.fire("keydown", { key: "Escape" });
assert.equal(readout.hidden, true);
const legend = page.querySelectorAll(".uc-legend-item");
assert.deepEqual(legend.map(n => n.dataset.provider), ["claude", "codex", "antigravity", "opencode"], "the legend keeps the same order and lists every provider");
legend[0].fire("pointerenter");
assert.ok(cols[5].querySelectorAll(".uc-seg").every(n => n.className.includes("dim")), "a legend name lights its own series");
const table = page.querySelector(".uc-table");
assert.equal(table.querySelectorAll("tr").length, 8, "a table carries the same figures");
assert.equal(page.querySelectorAll(".usage-model-bar").length, 4, "each model has its share bar");
assert.ok(text(page).includes("openrouter/big-pickle") && text(page).includes("gemini-3-pro"), "OpenCode's and Antigravity's models are in the table");
button("Tokens").click();
assert.ok(page.querySelector(".uc-plot").getAttribute("aria-label").includes("Tokens per day"));
assert.equal(page.querySelectorAll(".uc-unpriced").length, 0, "tokens have no price gap");
assert.equal(page.querySelectorAll(".uc-seg").length, 0, "Tokens draws bands, not columns");
assert.deepEqual(page.querySelectorAll(".uc-area").map(n => n.dataset.provider), ["claude", "codex", "antigravity", "opencode"], "one band per provider, stacked in the fixed order");
assert.ok(page.querySelectorAll(".uc-col").length > 0, "the empty columns stay for the hover and the keys");
button("24 hours").click();
assert.equal(asked.length, 2);
assert.equal(asked[1].from, buckets("24h", Date.now())[0], "the range switch asks for its own period");
assert.ok(page.className.includes("loading"), "the last view stays, dimmed, while the new one loads");
assert.equal(page.querySelectorAll(".uc-col").length, 7, "the old period keeps its own dates until the new one lands");
asked[1].resolve({ keptFromMs: 0, hours: [] });
await tick();
assert.ok(text(page).includes("No usage in this period."), "an empty period says so");
assert.ok(!page.className.includes("loading"));
button("90 days").click();
asked[2].resolve({ keptFromMs: Date.now() + HOUR * 48, hours: [] });
await tick();
assert.ok(text(page).includes("older than the usage Vults keeps"), "a period not kept is not called empty");
usage.refresh();
asked[3].reject("disk unavailable");
await tick();
assert.ok(text(page).includes("Could not read the usage.") && text(page).includes("may be out of date"), "a failed read keeps the last view and says so");
assert.ok(!button("All machines"), "with this computer's usage alone there is no filter by machine");

// A WSL distro's usage: a filter by machine, each choice adding up only its own rows.
{
  const asked = [];
  const usage = createUsagePage((from, to, scan) => new Promise(resolve => asked.push({ resolve })));
  const page = usage.element;
  const button = label => all(page).find(n => n.tag === "button" && n.textContent === label);
  usage.refresh();
  const week = buckets("7d", Date.now());
  const there = (row, machine) => ({ ...row, machine });
  asked[0].resolve({ keptFromMs: 0, hours: [
    hourRow(week[6], "claude", "claude-opus", 100),
    there(hourRow(week[6], "claude", "claude-opus", 100), "local"),
    there(hourRow(week[6], "codex", "gpt-6", 30), "wsl:Ubuntu"),
  ] });
  await tick();
  button("Cost").click();
  const total = () => page.querySelector(".usage-total").querySelector("strong").textContent;
  assert.equal(total(), "$2.25", "every machine adds up at first");
  const group = all(page).find(n => n.getAttribute("aria-label") === "Machine");
  assert.ok(group, "the filter is a labelled group");
  assert.deepEqual(group.children.map(n => n.textContent), ["All machines", "This computer", "Ubuntu"]);
  assert.equal(button("Ubuntu").getAttribute("aria-label"), "The WSL distro Ubuntu", "a distro's choice says what it is");
  assert.equal(button("All machines").getAttribute("aria-pressed"), "true");
  button("Ubuntu").click();
  assert.equal(total(), "$0.75", "a distro's choice counts only its rows");
  assert.equal(button("Ubuntu").getAttribute("aria-pressed"), "true");
  assert.ok(!text(page).includes("claude-opus"), "this computer's models leave the table");
  button("This computer").click();
  assert.equal(total(), "$1.50", "a row with no machine is this computer's");
  assert.ok(!text(page).includes("gpt-6"));
  assert.equal(asked.length, 1, "the filter reads nothing again");
}

// Activity > Plans: a card per provider with its mark, plan, windows and reset control.
const { createPlans, windowRow, resetWhen, until } = await bundle("surfaces/nest/plans.ts");
const sec = Date.now() / 1000;
const plansAsked = [], opened = [], settingsOpened = [];
const plans = createPlans({
  load: () => new Promise((resolve, reject) => plansAsked.push({ resolve, reject })),
  settings: section => settingsOpened.push(section),
  openPage: async agent => { opened.push(agent); },
  readNow: async () => {},
});
const view = (windows, credits, sources) => ({ windows, credits, plans: sources, days: [], roosts: [], budget: null, subscription: false });
const source = (agent, fields = {}) => ({ agent, on: true, plan: null, read_at: null, via: null, failed_at: null, unsupported: false, ...fields });
plans.refresh();
assert.ok(text(plans.element).includes("Loading Plans"));
plansAsked[0].resolve(view([
  { agent: "claude", minutes: 300, used_percent: 60, resets_at: sec + 150 * 60 + 30 },
  { agent: "claude", minutes: 10080, used_percent: 30, resets_at: sec + 3 * 86400 + 600 },
  { agent: "claude", minutes: 10080, used_percent: 12, resets_at: sec - 60, scope: "Opus" },
], [{ agent: "codex", left: 2, next_expiry: null }],
[source("claude", { plan: "Max", read_at: sec - 120, via: "account" }), source("codex", { on: false })]));
await tick();
const cards = plans.element.querySelectorAll(".plan-card");
assert.deepEqual(cards.map(c => c.dataset.agent), ["claude", "codex"]);
const [claude, codex] = cards;
assert.ok(claude.querySelector(".brand-mark") && codex.querySelector(".brand-mark"), "each card shows its official mark");
assert.ok(text(claude).includes("Max") && text(claude).includes("Read 2 min ago"), "the plan's name and how fresh it is");
const rows = claude.querySelectorAll(".plan-window");
assert.equal(rows.length, 3, "five hours, the week and the model's own week");
assert.ok(text(rows[0]).includes("60%") && text(rows[0]).includes("Resets") && text(rows[0]).includes("in 2 h 30 min"), "used, and the exact reset with the time left");
assert.ok(text(rows[0]).includes("Ahead of pace") && text(rows[0]).includes("runs out around"), "the pace and where it is heading");
assert.ok(!rows[0].className.includes("stale"));
assert.ok(rows[0].querySelector(".plan-tick") && rows[0].querySelector(".plan-ghost"), "the even-pace tick and the projection on the bar");
assert.equal(rows[0].querySelector(".plan-bar").getAttribute("role"), "meter");
assert.ok(text(rows[1]).includes("3 d"), "days left for a week");
assert.ok(text(rows[2]).includes("Opus") && text(rows[2]).includes("—") && text(rows[2]).includes("reading again"), "past its reset the figure is unknown");
assert.ok(!text(rows[2]).includes("12%"), "never the old value as if current");
assert.ok(text(claude).includes("turn on Claude usage"), "Claude's resets follow Claude usage, said so");
assert.ok(!all(plans.element).some(n => n.tag === "button" && n.textContent.includes("Use a reset")), "no reset is offered without its switch and a backend");
assert.ok(text(codex).includes("Codex usage is off"), "a plan not connected says how to connect it");
all(codex).find(n => n.tag === "button" && n.textContent === "Open Settings").click();
assert.deepEqual(settingsOpened, ["general"]);
assert.ok(text(codex).includes("2 resets banked"));
assert.ok(!all(plans.element).some(n => n.tag === "button" && n.disabled && n.textContent.includes("reset")), "no permanently disabled control stands for a planned feature");
const openPage = all(claude).find(n => n.tag === "button" && n.textContent.includes("Open usage page"));
assert.ok(openPage.getAttribute("aria-description").includes("Vults sends nothing itself"), "the hand-off says Vults sends nothing");
openPage.click();
assert.deepEqual(opened, ["claude"], "the provider's own page opens on a click");
const callout = plans.element.querySelector(".plan-callout");
assert.ok(text(callout).includes("Claude Code, 5 hours at 60%: at this pace it runs out around"), "a window running out before its reset is called out");
assert.ok(callout.querySelector(".usage-status"), "the callout carries a warning mark, not color alone");
// A minute later the times move with no new read.
assert.equal(intervals.length, 1, "Plans ticks while shown");
assert.equal(intervals[0].ms, 60_000);
const realNow = Date.now;
Date.now = () => realNow() + 2 * 60_000;
intervals[0].fn();
assert.ok(text(plans.element.querySelector(".plan-card")).includes("Read 4 min ago"), "the age is read against the clock");
Date.now = realNow;
plans.refresh();
plansAsked[1].resolve(view([{ agent: "codex", minutes: 300, used_percent: 20, resets_at: sec + 4 * 3600 }], [],
  [source("claude"), source("codex", { read_at: sec - 60 })]));
await tick();
assert.equal(plans.element.querySelector(".plan-callout"), null, "at a normal level with no run-out, no callout");
plans.refresh();
plansAsked[2].resolve(view([{ agent: "codex", minutes: 300, used_percent: 92, resets_at: sec + 4 * 3600 }], [],
  [source("claude"), source("codex", { read_at: sec - 60 })]));
await tick();
assert.ok(text(plans.element.querySelector(".plan-callout")).includes("Near limit: Codex, 5 hours at 92%"), "near the limit, the callout says so in words");
assert.equal(intervals.length, 1, "one timer, however many loads");
plans.refresh();
plansAsked[3].resolve(view([{ agent: "claude", minutes: 300, used_percent: 60, resets_at: sec + 3600 }], [],
  [source("claude", { read_at: sec - 3 * 3600, via: "statusline", failed_at: sec - 60 }), source("codex", { failed_at: sec - 60 })]));
await tick();
const [staleClaude, failedCodex] = plans.element.querySelectorAll(".plan-card");
assert.ok(text(staleClaude).includes("Stale · last read 3 h ago") && text(staleClaude).includes("Plan not reported"), "stale and unknown are said");
assert.ok(text(failedCodex).includes("Could not read this plan"));
const staleRow = staleClaude.querySelector(".plan-window");
assert.ok(staleRow.className.includes("stale"), "an old read's window is drawn apart");
assert.ok(!staleRow.querySelector(".plan-ghost") && !text(staleRow).includes("pace") && !text(staleRow).includes("runs out"), "no pace or projection from an old read");
assert.ok(staleRow.querySelector(".plan-bar").getAttribute("aria-valuetext").startsWith("Stale · last read 3 h ago"), "a reader hears it is stale");
assert.equal(plans.element.querySelector(".plan-callout"), null, "a stale window is never called the closest to its limit");
plans.refresh();
plansAsked[4].resolve(view([], [], [source("claude", { read_at: sec, failed_at: sec, unsupported: true }), source("codex")]));
await tick();
assert.ok(text(plans.element).includes("no plan limits") && text(plans.element).includes("Reading the plan"));
plans.refresh();
plansAsked[5].reject("store unavailable");
await tick();
assert.ok(text(plans.element).includes("Could not load Plans") && text(plans.element).includes("no plan limits"), "a failed load keeps the last view");
assert.equal(until(3 * 86400 + 2 * 3600), "3 d 2 h");
assert.equal(until(90 * 60), "1 h 30 min");
assert.equal(typeof resetWhen(sec + 60, sec), "string");
assert.ok(windowRow({ minutes: 300, used_percent: 95, resets_at: sec + 60 }, sec).querySelector(".usage-status"), "a near-limit window carries its word, not color alone");

// Using a banked reset: only while one is banked and its switch allows it, through a confirm that
// starts on Cancel; each outcome is one sentence.
const resetsAsked = [], used = [];
const withResets = createPlans({
  load: () => new Promise((resolve, reject) => resetsAsked.push({ resolve, reject })),
  settings: () => {},
  useReset: (agent, kind) => new Promise(resolve => used.push({ agent, kind, resolve })),
});
withResets.refresh();
resetsAsked[0].resolve(view([], [{ agent: "codex", left: 1, next_expiry: null }, { agent: "claude", left: 2, next_expiry: null }],
  [source("claude", { resets: false }), source("codex", { resets: true })]));
await tick();
const useButtons = () => all(withResets.element).filter(n => n.tag === "button" && n.textContent === "Use a reset");
assert.equal(useButtons().length, 1, "Claude usage off: only Codex offers one");
assert.equal(useButtons()[0].parentElement.parentElement.parentElement.dataset.agent, "codex");
useButtons()[0].click();
await tick();
const confirmBox = withResets.element.querySelector(".plan-confirm");
assert.ok(text(confirmBox).includes("spends one reset") && text(confirmBox).includes("cannot be undone"), "the confirm says what is spent");
assert.equal(document.activeElement.textContent, "Cancel", "the confirm starts on Cancel");
assert.equal(useButtons().length, 1, "only the confirm's own button while it asks");
document.activeElement.click();
assert.equal(withResets.element.querySelector(".plan-confirm"), null, "Cancel spends nothing");
assert.equal(used.length, 0);
useButtons()[0].click();
await tick();
all(withResets.element.querySelector(".plan-confirm")).find(n => n.tag === "button" && n.textContent === "Use a reset").click();
assert.deepEqual(used.map(u => u.agent), ["codex"], "one click after the confirm, one attempt");
assert.ok(text(withResets.element).includes("Using a reset"));
used[0].resolve("reset");
await tick();
assert.ok(text(withResets.element.querySelector(".plan-said")).includes("Codex's limits are cleared"), "the outcome in one sentence");
assert.equal(withResets.element.querySelector(".plan-said").getAttribute("role"), "status");
assert.equal(resetsAsked.length, 2, "the plan is read again after");
// Claude banks kinds apart (two full resets and a Fable one): a button each, and the click uses
// that kind, never the other.
withResets.refresh();
resetsAsked[2].resolve(view([], [{ agent: "claude", left: 3, next_expiry: null, options: [
  { kind: "full", left: 2, expiry: null }, { kind: "fable", left: 1, expiry: null }] }],
  [source("claude", { resets: true }), source("codex", { resets: true })]));
await tick();
const claudeCard = all(withResets.element).find(n => n.dataset?.agent === "claude" && n.className.includes("plan-card"));
const kindButtons = all(claudeCard).filter(n => n.tag === "button" && n.className.includes("plan-use")).map(n => n.textContent);
assert.deepEqual(kindButtons, ["Use a full reset (2)", "Use a Fable reset (1)"], "each kind is offered on its own");
all(claudeCard).find(n => n.tag === "button" && n.textContent === "Use a Fable reset (1)").click();
await tick();
const fableBox = all(withResets.element).find(n => n.dataset?.agent === "claude" && n.className.includes("plan-card")).querySelector(".plan-confirm");
assert.ok(text(fableBox).includes("doesn't reset your whole week"), "the confirm says what a Fable reset clears");
all(fableBox).find(n => n.tag === "button" && n.textContent === "Use a reset").click();
assert.deepEqual(used.slice(1).map(u => [u.agent, u.kind]), [["claude", "fable"]], "the Fable button uses a Fable reset");
used[1].resolve("reset");
await tick();
const { resetSaid } = await bundle("surfaces/nest/plans.ts");
for (const outcome of ["nothing-to-reset", "no-credit", "already-redeemed", "signed-out", "rate-limited", "cooling-down", "unconfirmed", "failed", "off", "limit"]) {
  assert.ok(resetSaid(outcome, "Codex").text.length > 20, outcome);
}
assert.ok(resetSaid("unconfirmed", "Codex").text.includes("never a second reset"), "an unsettled attempt says a retry spends no second reset");

// Antigravity card renders beside Claude Code and Codex when present in plans/windows, without reset actions.
plans.refresh();
plansAsked[6].resolve(view([
  { agent: "antigravity", minutes: 300, used_percent: 20, resets_at: sec + 1800, scope: "Gemini" },
  { agent: "antigravity", minutes: 10080, used_percent: 31, resets_at: sec + 5 * 86400, scope: "Gemini" },
  { agent: "antigravity", minutes: 300, used_percent: 0, resets_at: null, scope: "Claude & GPT" },
  { agent: "antigravity", minutes: 10080, used_percent: 0, resets_at: null, scope: "Claude & GPT" },
], [], [source("claude"), source("codex"), source("antigravity", { read_at: sec - 30, via: "account" })]));
await tick();
const withAgy = plans.element.querySelectorAll(".plan-card");
assert.deepEqual(withAgy.map(c => c.dataset.agent), ["claude", "codex", "antigravity"]);
const agyCard = withAgy[2];
assert.ok(agyCard.querySelector(".brand-mark"), "Antigravity card shows its mark");
assert.equal(agyCard.querySelectorAll(".plan-window").length, 4);
assert.ok(text(agyCard).includes("Gemini, 5 hours") && text(agyCard).includes("20%"));
assert.ok(text(agyCard).includes("Gemini, weekly") && text(agyCard).includes("31%"));
assert.ok(text(agyCard).includes("Claude & GPT, 5 hours") && text(agyCard).includes("Claude & GPT, weekly"));
assert.equal(agyCard.querySelector(".plan-resets"), null, "Antigravity has no banked resets footer");

console.log("check-usage-format: tokens as 950, 1.25K, 12.5K, 1M (never 1000K), 3B; pace and projection; scoped windows named; usage buckets by hour and local day; a nice scale, Cost in columns and Tokens in smooth bands that never overshoot, hover and keyboard readouts, range switch, empty, not-kept and failed states, a filter by machine only once a WSL distro has usage; Plans cards with marks, windows, resets, pace, stale figures without pace, a callout only near the limit, a minute's tick, the hand-off to the provider's page, and a banked reset used through a confirm that starts on Cancel, one button per kind of Claude's resets");
