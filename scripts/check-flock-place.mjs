// Exercise the production Flock renderer's navigation without a browser server.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

class Element {
  children = []; listeners = {}; attributes = {}; dataset = {}; style = { setProperty() {} };
  value = ""; className = ""; isConnected = true; offsetParent = {};
  classes = new Set();
  classList = { add: cls => this.classes.add(cls), remove: cls => this.classes.delete(cls),
    toggle: (cls, on) => on ? this.classes.add(cls) : this.classes.delete(cls), contains: cls => this.classes.has(cls) };
  constructor(tag) { this.tag = tag; }
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
  append(...nodes) { this.children.push(...nodes); }
  prepend(...nodes) { this.children.unshift(...nodes); }
  replaceChildren(...nodes) { this.text = ""; this.children = nodes; }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = value; }
  contains(node) { return nodes(this).includes(node); }
  querySelectorAll(selector) { return nodes(this).filter(node => selector.startsWith(".") ? node.className.split(" ").includes(selector.slice(1)) : node.id === selector.slice(1)); }
  querySelector(selector) { const fid = selector.match(/^\[data-fid="([^"]+)"\]/)?.[1]; return fid ? nodes(this).find(node => node.dataset.fid === fid) : this.querySelectorAll(selector)[0]; }
  focus() { document.activeElement = this; }
  getContext() { return {}; }
}
const nodes = element => [element, ...element.children.flatMap(nodes)];
globalThis.document = { createElement: tag => new Element(tag), createElementNS: (_ns, tag) => new Element(tag), createTextNode: text => { const node = new Element("text"); node.textContent = text; return node; }, body: new Element("body"), addEventListener() {} };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: true, addEventListener() {} }), setTimeout: () => 0, clearTimeout() {} };
globalThis.matchMedia = window.matchMedia;
globalThis.ResizeObserver = class { observe() {} };
globalThis.CSS = { escape: value => value };
let now = 1000;
Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => now } });
const root = fileURLToPath(new URL("../ui/", import.meta.url));
const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
  write: false, minify: false, lib: { entry: `${root}src/surfaces/nest/flock.ts`, formats: ["es"] },
} });
const chunk = bundles[0].output.find(part => part.type === "chunk");
const { createFlock } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
const tick = () => new Promise(resolve => setImmediate(resolve));
const actions = [];
let kept = { query: "Alpha", onlyNeeds: true, detail: "activity" }, fail = false;
const writes = [];
const backend = {
  ...Object.fromEntries(["focus", "jump", "review", "decide", "decideAlways", "answer", "release", "hush", "openFolder", "projectPref", "ask"].map(name => [name, () => actions.push(name)])),
  diff: async () => null, usage: async () => [], loadPlace: async () => ({ ...kept }),
  savePlace: async place => { if (fail) throw new Error("Navigation unavailable."); kept = place; writes.push(place); },
};
const session = { id: "one", agent: "claude", project: "Alpha", cwd: null, status: "approval", attention: "needs-you", card: true,
  activity: null, step: null, steps: [], step_count: 0, subagents: 0, note: null, editor: null, species: "black", bird_chosen: false };
const view = { sessions: [session], alerts: [], front: { agent: "claude", id: "one" },
  approval: { agent: "claude", session: "one", request: "permission", tool: "Bash", target: "git status", description: "Review this permission", questions: [], queue: 1, always: false } };
const mount = () => { const part = createFlock(backend); part.update(view); return part; };
const search = part => nodes(part.element).find(node => node.tag === "input");
const button = (part, text) => nodes(part.element).find(node => node.tag === "button" && node.textContent === text);
const selectedDetail = part => nodes(part.element).find(node => node.attributes["aria-selected"] === "true")?.textContent;
const first = mount();
await tick();
assert.equal(search(first).value, "Alpha");
assert.equal(first.element.querySelector(".attention-filter").attributes["aria-pressed"], "true");
assert.equal(selectedDetail(first), "Activity");
search(first).value = "Beta"; search(first).listeners.input();
search(first).value = "No match"; search(first).listeners.input();
button(first, "Activity").listeners.click();
await first.flush();
assert.deepEqual(writes.slice(0, 2).map(place => place.query), ["Beta", "No match"]);
assert.deepEqual(writes.at(-1), { query: "No match", onlyNeeds: true, status: null, detail: "activity", change: null });
assert.ok(first.element.textContent.includes("Review this permission"), "A filter must leave the current permission in sight");
const reopened = mount();
await tick();
assert.equal(search(reopened).value, "No match");
assert.equal(selectedDetail(reopened), "Activity");
button(reopened, "Clear filters").listeners.click();
await reopened.flush();
assert.equal(kept.query, "");
assert.equal(kept.onlyNeeds, false);
assert.equal(button(reopened, "Clear filters").hidden, true);
assert.equal(document.activeElement, search(reopened));
let release;
const late = createFlock({ ...backend, loadPlace: () => new Promise(resolve => { release = resolve; }) });
late.update(view);
search(late).value = "My new query"; search(late).listeners.input();
release({ query: "Old query", onlyNeeds: true, detail: "activity" });
await late.flush();
assert.equal(search(late).value, "My new query");
assert.equal(selectedDetail(late), "Overview");
fail = true;
await assert.rejects(late.flush());
assert.equal(search(late).value, "My new query");
fail = false;
await late.flush();
assert.equal(kept.query, "My new query");
kept = { query: "", onlyNeeds: false, detail: "zeca" };
const off = mount(); off.setZeca(false);
await off.flush();
assert.equal(selectedDetail(off), "Overview");
assert.equal(kept.detail, "session");
assert.deepEqual(actions, [], "Restoration and saving must never select a session, answer a permission or start a run");
const folderCard = createFlock({ ...backend, loadPlace: async () => null });
const scopedView = { ...view, sessions: [{ ...session, cwd: '/w/session' }], approval: { ...view.approval, cwd: '/w/actual-command' } };
folderCard.update(scopedView);
assert.ok(folderCard.element.textContent.includes('Working folder: /w/actual-command'));
const policy = folderCard.element.querySelector('.decision-policy');
assert.equal(policy.open, false, 'Permanent approval starts behind an explicit disclosure');
assert.ok(policy.textContent.includes('Allow this exact Bash call in /w/actual-command from now on, without asking'));
const beforePolicy = actions.length;
policy.open = true; policy.listeners.toggle();
folderCard.update(scopedView);
assert.equal(folderCard.element.querySelector('.decision-policy').open, true, 'Session updates retain the scope explanation');
assert.equal(actions.length, beforePolicy, 'Reading permanent scope never answers a permission');
const commandCopy = button(folderCard, 'Copy');
assert.equal(commandCopy.attributes['aria-label'], 'Copy command');
Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
commandCopy.listeners.click(); await tick();
assert.equal(commandCopy.textContent, 'Copied');
folderCard.update(scopedView);
assert.equal(button(folderCard, 'Copied'), commandCopy, 'Live session updates retain copy feedback');
Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: undefined });
commandCopy.listeners.click(); await tick();
assert.equal(commandCopy.textContent, 'Copy failed. Try again.', 'An unavailable clipboard is reported');
assert.ok(folderCard.element.textContent.includes('git status'), 'The command remains available for manual copying');
folderCard.update({ ...scopedView, approval: { ...scopedView.approval, why: 'destructive' } });
assert.equal(folderCard.element.querySelector('.decision-policy'), undefined, 'Destructive requests never offer a permanent rule');
folderCard.update({ ...view, approval: { ...view.approval, cwd: '../relative' } });
assert.ok(!button(folderCard, 'Always allow'), 'An unresolved folder cannot create a persistent rule');
folderCard.update({ ...view, approval: null, sessions: [{ ...session, status: 'working', attention: 'info', card: false, agent: 'opencode' }], front: { agent: 'opencode', id: 'one' } });
assert.ok(folderCard.element.textContent.includes('Watch sessions'));
assert.ok(folderCard.element.textContent.includes('Answer permissions'));
assert.ok(folderCard.element.textContent.includes('Planned; not enabled here'), 'ACP metadata must not advertise a finished drive feature');
const decisions = [];
const keptDiff = { files: [{ path: "app.rs", hunks: [{ old_start: 1, new_start: 1, lines: ["-old", "+new"] }] }], cut: false };
const guarded = createFlock({ ...backend, loadPlace: async () => null, diff: async () => keptDiff, decide: (...args) => decisions.push(args) });
const edits = { ...session, status: "working", attention: "info", card: false, steps: ["First edit", "Second edit"], step_count: 2,
  diffs: [{ step: 1, files: 1, added: 1, removed: 0 }, { step: 2, files: 1, added: 2, removed: 0 }],
  changes: [{ text: "First edit", step: 1, files: 1, added: 1, removed: 0 }, { text: "Second edit", step: 2, files: 1, added: 2, removed: 0 }],
  touched: [{ path: "gen.rs", added: 0, removed: 0, edits: 0, step: null, file: null, outside: true }, { path: "app.rs", added: 3, removed: 0, edits: 2, step: 2, file: 0 }] };
guarded.update({ ...view, approval: null, sessions: [edits] }); await tick();
guarded.element.querySelector("#nest-detail-diff").listeners.click();
const expand = button(guarded, "Focus diff");
assert.equal(expand.disabled, false);
expand.listeners.click();
const body = nodes(guarded.element).find(node => node.className === "app-body");
assert.equal(body.classList.contains("details-focus"), true);
guarded.update({ ...view, sessions: [{ ...edits, status: "approval", attention: "needs-you", card: true }] });
assert.equal(body.classList.contains("details-focus"), false, "An arriving request must bring its card back");
assert.equal(button(guarded, "Focus diff").disabled, true);
expand.listeners.click();
assert.equal(body.classList.contains("details-focus"), false, "A stale expand control must not hide a new request");
const card = nodes(guarded.element).find(node => node.className === "focus-block");
card.offsetParent = null;
assert.equal(guarded.shortcut(true), false, "An invisible card must not accept a permission shortcut");
card.offsetParent = {};
guarded.setActive(false);
assert.equal(guarded.shortcut(true), false, "An inactive Flock tab must not accept a permission shortcut");
guarded.setActive(true);
assert.equal(guarded.shortcut(false), true, "a key in the card's first 600 ms is taken");
assert.deepEqual(decisions, [], "and answers nothing (rule 2)");
now += 700;
assert.equal(guarded.shortcut(false), true);
assert.equal(guarded.shortcut(false), true);
assert.deepEqual(decisions, [["permission", "deny"]], "A visible card accepts one explicit decision");
const destructiveDecisions = [];
const destructive = createFlock({ ...backend, loadPlace: async () => null, decide: (...args) => destructiveDecisions.push(args) });
destructive.update({ ...view, approval: { ...view.approval, why: "destructive" } }); await tick();
assert.ok(button(destructive, "Allowclick"), "A destructive card shows a click in place of the Allow key");
assert.equal(destructive.shortcut(true), true);
assert.deepEqual(destructiveDecisions, [], "The Allow key never allows a destructive request");
assert.equal(destructive.shortcut(false), true);
assert.deepEqual(destructiveDecisions, [["permission", "deny"]], "Deny still answers a destructive request from the keyboard");
guarded.update({ ...view, approval: null, sessions: [{ ...edits, status: "question", attention: "needs-you" }] });
assert.equal(button(guarded, "Focus diff").disabled, true, "A question waiting in its terminal also keeps the card visible");
kept = { query: "", onlyNeeds: false, detail: "diff", change: null };
const diffReads = [];
const diffBackend = { ...backend, diff: async (s, step) => { diffReads.push([s.id, step]); return keptDiff; } };
const normal = { ...view, approval: null, sessions: [edits] };
const mountDiff = async (v = normal) => { const part = createFlock(diffBackend); part.update(v); await tick(); return part; };
const pick = part => nodes(part.element).find(node => node.tag === "select");
const pickedStep = part => pick(part).children.find(option => option.selected)?.value;
const expanded = part => nodes(part.element).find(node => node.className === "app-body").classList.contains("details-focus");
const chosen = await mountDiff();
pick(chosen).value = "1"; pick(chosen).listeners.change();
button(chosen, "Focus diff").listeners.click();
await chosen.flush();
assert.deepEqual(kept.change, { owner: "claude:one", step: 1, focused: true });
const choice = { ...kept, change: { ...kept.change } };
const again = await mountDiff();
assert.equal(pickedStep(again), "1");
assert.equal(expanded(again), true);
assert.ok(again.element.textContent.includes("app.rs"));
assert.ok(again.element.textContent.includes("Files changed in this session (2)"), "Changes lists every file the session changed");
assert.ok(again.element.textContent.includes("by a command"), "A file only a command wrote says so");
// With no kept diff, a command's file opens in the editor by the path the session recorded.
const opened = [];
const withEditor = createFlock({ ...diffBackend, openTouched: (s, path) => opened.push([s.id, path]) });
withEditor.update(normal); await tick();
const commandRow = nodes(withEditor.element).find(node => node.tag === "button" && node.className === "touched-row" && node.textContent.includes("gen.rs"));
assert.ok(commandRow, "A file only a command wrote is a button once the Nest can open it");
commandRow.listeners.click();
assert.deepEqual(opened, [["one", "gen.rs"]]);
assert.ok(nodes(again.element).some(node => node.tag === "div" && node.className === "touched-row"), "Without an editor it stays a plain row");
assert.ok(diffReads.some(([owner, step]) => owner === "one" && step === 1));
const trimmed = { ...edits, steps: ["Second edit"], diffs: [edits.diffs[1]], changes: [edits.changes[1]] };
again.update({ ...normal, sessions: [trimmed] });
assert.equal(pickedStep(again), "2");
assert.equal(expanded(again), false, "An expired change must fall back to the latest kept step and card");
await again.flush();
assert.equal(kept.change.step, 2);
kept = choice;
const another = await mountDiff({ ...normal, front: { agent: "claude", id: "two" }, sessions: [{ ...edits, id: "two" }] });
assert.equal(pickedStep(another), "2");
assert.equal(expanded(another), false, "Another session must not inherit expansion or an old change");
kept = choice;
const waiting = await mountDiff({ ...view, sessions: [{ ...edits, status: "approval", card: true }] });
assert.equal(pickedStep(waiting), "1");
assert.equal(expanded(waiting), false, "Restoring a change must not hide a pending permission");
assert.equal(button(waiting, "Focus diff").disabled, true);
await waiting.flush();
assert.equal(kept.change.focused, false);
let older;
const racing = createFlock({ ...diffBackend, loadPlace: () => new Promise(resolve => { older = resolve; }) });
racing.update(normal);
racing.element.querySelector("#nest-detail-diff").listeners.click();
pick(racing).value = "2"; pick(racing).listeners.change();
older(choice); await racing.flush();
assert.equal(pickedStep(racing), "2", "A late read must not replace the user's new change selection");
assert.equal(expanded(racing), false);
assert.deepEqual(actions, [], "Diff restoration only reads changes; it never focuses or answers a session");
kept = choice;
const unavailableDiff = createFlock({ ...diffBackend, diff: async () => null });
unavailableDiff.update(normal); await tick();
assert.equal(expanded(unavailableDiff), false, "A missing diff body must keep the session card available");
assert.equal(button(unavailableDiff, "Focus diff").disabled, true);
console.log("check-flock-place: ok (filters/detail, ordered saves, recreation, clear/focus, late read, retry, Zeca off, diff selection/expansion, changed owner/expired step/missing body, card visibility, shortcut guards, no restoration actions)");

let stageWidth = 960, reduced = true;
Object.defineProperty(Element.prototype, "clientWidth", { get() { return this.className === "habitat-sky" ? stageWidth : 0; } });
window.matchMedia = () => ({ matches: reduced, addEventListener() {} });
globalThis.matchMedia = window.matchMedia;
const focused = [];
const many = Array.from({ length: 12 }, (_, i) => ({ ...session, id: `run-${i}`, project: `Project ${i} with a long name`,
  branch: `feature/session-${i}`, status: i === 2 ? "question" : i === 5 ? "approval" : "working",
  attention: i === 2 || i === 5 ? "needs-you" : "info", waiting: i === 10, card: false }));
const polished = createFlock({ ...backend, loadPlace: async () => null, focus: s => focused.push(s.id) });
const flockView = { sessions: many, alerts: [], approval: null, front: { agent: "claude", id: "run-5" } };
polished.update(flockView); await tick();
const birdButtons = () => nodes(polished.element).filter(node => node.className.split(" ").includes("habitat-bird"));
const roostCards = () => polished.element.querySelectorAll(".roost-card");
const filter = polished.element.querySelector(".attention-filter");
assert.equal(polished.element.querySelector(".attention-filter").querySelector(".attention-count").textContent, "3");
assert.equal(filter.attributes["aria-label"], "3 sessions need you");
assert.equal(birdButtons().length, 8, "The existing scene retains eight full-size birds at this width");
assert.equal(roostCards().length, 12, "Extra sessions keep their existing cards");
const selectedBird = birdButtons().find(node => node.attributes["aria-pressed"] === "true");
const selectedRoost = roostCards().find(node => node.attributes["aria-pressed"] === "true");
assert.equal(selectedBird.dataset.fid, "bird:claude:run-5");
assert.equal(selectedRoost.dataset.fid, "roost:claude:run-5");
assert.equal(selectedRoost.style.gridColumn, undefined, "Session rows stay independent of bird slots");
assert.ok(selectedBird.textContent.includes(many[5].project), "Wire birds have visible names");
assert.ok(selectedRoost.title.includes("Project 5 with a long name"));
assert.ok(selectedRoost.title.includes("feature/session-5"), "Truncated labels retain full project and branch context");
search(polished).value = "Project 2"; search(polished).listeners.input();
assert.equal(polished.element.querySelector(".attention-filter").querySelector(".attention-count").textContent, "3", "Search does not change the flock-wide attention count");
assert.equal(birdButtons().length, 8, "Filtering leaves every bird in its existing place");
assert.equal(polished.element.querySelector(".card-name").textContent, many[5].project, "Filtering never replaces the selected session's details");
button(polished, "Clear filters").listeners.click();
stageWidth = 480; polished.update(flockView);
assert.equal(birdButtons().length, 5, "Narrow Room uses the existing scene capacity without shrinking sprites");
polished.update({ ...flockView, front: { agent: "claude", id: "run-11" } });
assert.ok(birdButtons().every(node => node.attributes["aria-pressed"] === "false"), "An overflow session never highlights another bird");
assert.equal(roostCards().find(node => node.attributes["aria-pressed"] === "true").dataset.fid, "roost:claude:run-11");
assert.deepEqual(focused, [], "Updating selection, size and filters never changes core focus");
roostCards().find(node => node.dataset.fid === "roost:claude:run-2").listeners.click();
assert.deepEqual(focused, ["run-2"], "Only an explicit card click selects that session");
reduced = false;
button(polished, "Activity").listeners.click();
const content = polished.element.querySelector(".detail-content");
assert.equal(content.classList.contains("detail-enter"), true);
content.listeners.animationend();
polished.update({ ...flockView, front: { agent: "claude", id: "run-11" } });
assert.equal(content.classList.contains("detail-enter"), false, "Live updates never replay tab entrance motion");
reduced = true;
button(polished, "Overview").listeners.click();
assert.equal(content.classList.contains("detail-enter"), false, "Reduced motion skips the entrance");
reduced = false; document.body.classList.add("still");
button(polished, "Activity").listeners.click();
assert.equal(content.classList.contains("detail-enter"), false, "Manual pause also skips the entrance");
document.body.classList.remove("still");
assert.deepEqual(actions, [], "Visual refinements never answer, start or stop a session");
console.log("check-flock-place: attention count, matching bird/card selection, long labels, 12 sessions, narrow/overflow selection, explicit focus and calm tab motion");

const deferredRequests = [];
const skipping = createFlock({ ...backend, loadPlace: async () => null, skip: request => deferredRequests.push(request) });
skipping.update(view);
const staleAllow = button(skipping, "Allow");
skipping.element.querySelector('[data-fid="act:skip"]').listeners.click();
assert.deepEqual(deferredRequests, ["permission"]);
assert.equal(skipping.shortcut(true), false, "Skipping clears the visible card before the backend round trip");
const beforeStaleClick = actions.length; staleAllow.listeners.click();
assert.equal(actions.length, beforeStaleClick, "The old Allow control cannot answer a skipped card");
skipping.update({ ...view, approval: null, sessions: [{ ...session, card: false, waiting: true, skipped: true, request: "permission" }] });
assert.ok(skipping.element.textContent.includes("The request still waits for your answer"));
button(skipping, "Show the card").listeners.click(); assert.equal(actions.at(-1), "focus");
skipping.update(view); assert.equal(skipping.shortcut(true), true, "The same request can be answered after it is explicitly reopened");
assert.equal(actions.at(-1), "decide");
console.log("check-flock-place: Skip keeps a resume action, blocks stale mouse/shortcut decisions and restores the same request");

// An overview reads only its selected session's real snapshots, not prototype formulas.
const overviewReads = [], overviewActions = [], overviewWrites = [];
const summaryUI = createFlock({ ...backend, loadPlace: async () => null,
  diff: async (...args) => { overviewReads.push(args); return keptDiff; },
  savePlace: async place => overviewWrites.push(place),
  focus: s => overviewActions.push(['focus', s.id]), decide: (...args) => overviewActions.push(['decide', ...args]),
});
const reported = { ...edits, elapsed_ms: 840_000, context_percent: 42.5, cost_usd: 0.37 };
const unknown = { ...reported, id: 'unknown', agent: 'codex', project: 'Beta', elapsed_ms: null, context_percent: null, cost_usd: null };
const summaryView = { ...normal, front: { agent: 'claude', id: 'one' }, sessions: [reported, unknown] };
summaryUI.update(summaryView); await tick();
assert.equal(selectedDetail(summaryUI), 'Overview');
let metrics = summaryUI.element.querySelector('.session-facts');
assert.ok(metrics.textContent.includes('14 min') && metrics.textContent.includes('≈$0.37') && metrics.textContent.includes('43%'));
assert.equal(metrics.querySelector('.session-context-meter').attributes.value, '42.5');
assert.ok(summaryUI.element.querySelector('.session-recent').textContent.includes('Second edit'));
assert.ok(summaryUI.element.querySelector('.session-files').textContent.includes('app.rs'));
assert.ok(summaryUI.element.querySelector('.session-files').textContent.includes('by a command'));
assert.equal(overviewReads.length, 0, 'Drawing the overview does not read a diff or perform an action');
summaryUI.element.querySelector('.roost-cards').scrollTop = 100;
summaryUI.element.querySelector('.flock-selected').scrollTop = 80;
button(summaryUI, 'All steps').listeners.click();
assert.equal(selectedDetail(summaryUI), 'Activity');
button(summaryUI, 'Overview').listeners.click();
assert.equal(summaryUI.element.querySelector('.roost-cards').scrollTop, 100);
assert.equal(summaryUI.element.querySelector('.flock-selected').scrollTop, 80);
summaryUI.update({ ...summaryView, front: { agent: 'codex', id: 'unknown' } });
metrics = summaryUI.element.querySelector('.session-facts');
assert.ok(!metrics, 'Three unreported metrics leave only the line that says so, not three empty cells');
assert.equal(summaryUI.element.querySelector('.flock-selected').querySelector('.session-context-meter'), undefined, 'Unknown context has no invented bar');
summaryUI.update({ ...summaryView, sessions: [{ ...reported, elapsed_ms: 0, context_percent: 0, cost_usd: 0 }, unknown] });
metrics = summaryUI.element.querySelector('.session-facts');
assert.ok(metrics.textContent.includes('0 s') && metrics.textContent.includes('≈$0.00') && metrics.textContent.includes('0%'));
assert.equal(metrics.querySelector('.session-context-meter').attributes.value, '0');
const codexReport = { ...unknown, context_percent: 19.077684, context_tokens: 90619 };
summaryUI.update({ ...summaryView, front: { agent: 'codex', id: 'unknown' }, sessions: [reported, codexReport] });
assert.ok(summaryUI.element.querySelector('.session-facts').textContent.includes('19%'));
assert.ok(summaryUI.element.querySelector('.context-dl').textContent.includes('90,619'));
const opencodeReport = { ...unknown, agent: 'opencode', context_tokens: 11948, cost_usd: 0.125 };
summaryUI.update({ ...summaryView, front: { agent: 'opencode', id: 'unknown' }, sessions: [reported, opencodeReport] });
button(summaryUI, 'Overview').listeners.click();
metrics = summaryUI.element.querySelector('.session-facts');
assert.ok(metrics.textContent.includes('11,948 tokens') && metrics.textContent.includes('≈$0.13'));
assert.equal(metrics.querySelector('.session-context-meter'), undefined, 'Tokens alone do not invent a model limit');
const healthy = { ...opencodeReport, metrics_age_secs: 2, metrics_checked_age_secs: 0, event_age_secs: 60, elapsed_ms: 2500 };
const withHealth = session => ({ ...summaryView, front: { agent: session.agent, id: session.id }, sessions: [session] });
summaryUI.update(withHealth(healthy));
assert.ok(summaryUI.element.textContent.includes('Metrics read just now.'));
assert.ok(summaryUI.element.querySelector('.session-facts').textContent.includes('Model response time'));
summaryUI.update(withHealth({ ...healthy, metrics_failed: true }));
assert.ok(summaryUI.element.textContent.includes('Local session metrics could not be read.'));
assert.ok(summaryUI.element.querySelector('.session-facts').textContent.includes('≈$0.13'), 'Failed reads retain the last value, visibly marked');
summaryUI.update(withHealth({ ...healthy, metrics_checked_age_secs: 16 }));
assert.ok(summaryUI.element.textContent.includes('Metrics checks are delayed.'));
// Its transcript is read every few seconds; only the status line's cost going stale warns.
summaryUI.update(withHealth({ ...reported, status: 'working', metrics_checked_age_secs: 0, cost_age_secs: 31 }));
assert.ok(summaryUI.element.textContent.includes('No recent metrics. Check the Claude status line'));
summaryUI.update(withHealth({ ...reported, status: 'idle', metrics_age_secs: 31, metrics_checked_age_secs: 31 }));
assert.ok(!summaryUI.element.textContent.includes('No recent metrics.'), 'A quiet agent is not a disconnected agent');
summaryUI.update(withHealth({ ...healthy, metrics_age_secs: null }));
assert.ok(summaryUI.element.textContent.includes('Waiting for the first metrics report.'));
summaryUI.update(withHealth(healthy));
assert.ok(summaryUI.element.querySelector('.context-dl').textContent.includes('Local OpenCode database'));
assert.ok(summaryUI.element.textContent.includes('In OpenCode 2, answer questions in its terminal.'));
button(summaryUI, 'Overview').listeners.click();
summaryUI.update(summaryView);
summaryUI.element.querySelector('[data-fid="filter:failed"]').listeners.click();
assert.equal(summaryUI.element.querySelectorAll('.roost-card').length, 0);
assert.equal(summaryUI.element.querySelector('.card-name').textContent, 'Alpha', 'A filter does not replace the selected owner');
await summaryUI.flush();
assert.equal(overviewWrites.at(-1).status, 'failed');
const restoredStatus = createFlock({ ...backend, loadPlace: async () => overviewWrites.at(-1) });
restoredStatus.update(summaryView); await tick();
assert.equal(restoredStatus.element.querySelector('[data-fid="filter:failed"]').attributes['aria-pressed'], 'true');
assert.equal(restoredStatus.element.querySelectorAll('.roost-card').length, 0);
const detailEvents = summaryUI.element.querySelector('.detail-tabs').listeners;
detailEvents.keydown({ key: 'End', preventDefault() {} });
assert.equal(selectedDetail(summaryUI), 'Activity');
detailEvents.keydown({ key: 'Home', preventDefault() {} });
assert.equal(selectedDetail(summaryUI), 'Overview');
summaryUI.element.querySelector('.flock-back').listeners.click();
assert.equal(summaryUI.element.classList.contains('choosing-session'), true);
summaryUI.element.querySelector('.flock-selected').scrollTop = 150;
summaryUI.update({ ...view, sessions: [{ ...reported, status: 'approval', attention: 'needs-you', card: true }] });
assert.equal(summaryUI.element.querySelector('.flock-selected').scrollTop, 0, 'A new permission brings its card into view, even after scrolling the overview');
summaryUI.element.querySelector('.flock-back').listeners.click();
summaryUI.update({ ...view, sessions: [{ ...reported, status: 'approval', attention: 'needs-you', card: true }] });
assert.equal(summaryUI.element.classList.contains('choosing-session'), true, 'An unchanged request does not interrupt explicit list browsing');
summaryUI.element.querySelector('.flock-back').listeners.click();
summaryUI.update({ ...view, approval: { ...view.approval, request: 'new-overview-permission' }, sessions: [{ ...reported, status: 'approval', attention: 'needs-you', card: true }] });
assert.equal(summaryUI.element.classList.contains('choosing-session'), false, 'An arriving request restores its selected card on narrow screens');
assert.ok(summaryUI.element.textContent.includes('Review this permission'));
assert.deepEqual(overviewActions, [], 'Metrics, filters, overview links and navigation never answer, focus or start a session');
console.log('check-flock-place: reported/unknown/zero metrics, selected ownership, diff-derived files, read-only overview, retained scroll/status, tab Home/End and narrow permission priority');

// Command/script edits are visible from the repository even when the agent sent no patch events.
const repoRequests = [];
const repoUI = createFlock({ ...backend, loadPlace: async () => ({ query: '', onlyNeeds: false, status: null, detail: 'diff' }),
  workspaceDiff: s => new Promise((resolve, reject) => repoRequests.push({ id: s.id, resolve, reject })),
});
const repoSession = { ...unknown, id: 'repo', agent: 'codex', changes: [], touched: [] };
const repoView = s => ({ ...summaryView, approval: null, sessions: [s], front: { agent: s.agent, id: s.id } });
repoUI.update(repoView(repoSession)); await tick();
assert.equal(repoRequests.length, 1);
assert.ok(repoUI.element.textContent.includes('Repository changes'));
repoRequests[0].resolve({ files: [{ path: 'script-edited.rs', added: 1, removed: 1, hunks: [{ old_start: 1, new_start: 1, lines: ['-before', '+after-script'] }] }], cut: false });
await tick();
assert.ok(repoUI.element.textContent.includes('+after-script'));
repoUI.element.querySelector('[data-fid="act:workspace-focus"]').listeners.click();
assert.equal(repoUI.element.querySelector('.app-body').classList.contains('details-focus'), true, 'Command-only diffs can expand');
repoUI.element.querySelector('[data-fid="act:workspace-focus"]').listeners.click();
assert.ok(repoUI.element.textContent.includes('including command edits and pre-existing changes'));
button(repoUI, 'Refresh changes').listeners.click(); await tick();
assert.equal(repoRequests.length, 2);
repoRequests[1].reject(Error('read failed')); await tick();
assert.ok(repoUI.element.textContent.includes('Could not read repository changes.'));
assert.ok(repoUI.element.textContent.includes('+after-script'), 'Failure keeps the last preview with its error');
button(repoUI, 'Refresh changes').listeners.click(); await tick();
repoUI.update(repoView({ ...repoSession, id: 'other-repo', cwd: '/other' })); await tick();
assert.equal(repoRequests.length, 4);
repoRequests[2].resolve({ files: [{ path: 'stale-owner.rs', added: 1, removed: 0, hunks: [{ old_start: 1, new_start: 1, lines: ['+stale-owner'] }] }], cut: false });
repoRequests[3].resolve({ files: [], cut: false }); await tick();
assert.ok(!repoUI.element.textContent.includes('+stale-owner'), 'An old result cannot overwrite the selected session');
assert.ok(repoUI.element.textContent.includes('No local text changes found.'));
repoUI.setActive(false);
console.log('check-flock-place: repository command edits, explicit provenance, refresh/failure retention and stale-owner fencing');

const hermesUI = createFlock({ ...backend, loadPlace: async () => null });
const hermesSession = { ...reported, agent: 'other', agent_name: 'hermes', id: 'hermes/sample',
  status: 'working', card: false, cost_usd: 0.0042, elapsed_ms: 1250, context_tokens: 420, context_percent: 42,
  metrics_age_secs: 1, metrics_checked_age_secs: 100 };
hermesUI.update(repoView(hermesSession)); await tick();
const hermesMetrics = hermesUI.element.querySelector('.session-facts');
assert.ok(hermesMetrics.textContent.includes('Model response time'));
assert.ok(hermesMetrics.textContent.includes('≈$0.0042'), 'A nonzero sub-cent cost must not look like zero');
assert.ok(hermesMetrics.textContent.includes('42%'));
assert.ok(hermesUI.element.textContent.includes('Hermes Agent'));
assert.ok(!hermesUI.element.textContent.includes('Metrics checks are delayed.'), 'Hermes emits metrics on completed calls, not periodic status-line ticks');
assert.ok(hermesUI.element.textContent.includes('Hermes plugin and local cost database'));

const nativeMetricsUI = createFlock({ ...backend, loadPlace: async () => null });
const nativeMetrics = { ...hermesSession, metric_info: { model: 'unit', provider: 'native-provider',
  time_kind: 'model-response', cost_source: 'agent-estimate', input_tokens: 12000, output_tokens: 40,
  cached_tokens: 8000, cache_write_tokens: 10 }, cost_age_secs: 1, elapsed_age_secs: 30, context_age_secs: 50 };
nativeMetricsUI.update(repoView(nativeMetrics)); await tick();
assert.ok(nativeMetricsUI.element.textContent.includes('Session input tokens'));
assert.ok(nativeMetricsUI.element.textContent.includes('Estimated by agent'));
assert.ok(nativeMetricsUI.element.textContent.includes('unit'));
assert.ok(nativeMetricsUI.element.textContent.includes('Cost last readjust now'));
assert.ok(nativeMetricsUI.element.textContent.includes('Context last read45 s ago'));
assert.ok(!nativeMetricsUI.element.textContent.includes('models.dev'), 'A native estimate must not be attributed to our catalog');
const tokenOnly = createFlock({ ...backend, loadPlace: async () => null });
tokenOnly.update(repoView({ ...nativeMetrics, id: 'droid/native', agent_name:'droid', elapsed_ms:null,
  context_tokens:null, context_percent:null, cost_usd:null, metric_info:{input_tokens:35, output_tokens:3, cached_tokens:20} })); await tick();
assert.ok(tokenOnly.element.querySelector('.session-facts').textContent.includes('Tokens'), 'Native consumption is visible even without cost/time/context');
assert.ok(!tokenOnly.element.textContent.includes('Metrics are not available for this agent yet.'));
console.log('check-flock-place: metric provenance, separate read ages and cumulative consumption without invented context');
{
  // The waiting line is a queue: the row in front answers its request (the card beside it keeps the
  // context), the others open theirs; "Answer several" ticks plain requests only, and one click
  // allows just those.
  const laneDecisions = [], focused = [];
  const lanePart = createFlock({ ...backend, loadPlace: async () => null, decide: (...args) => laneDecisions.push(args), focus: s => focused.push(s?.id) });
  const ask = (request, extra = {}) => ({ ...view.approval, request, target: `cmd ${request}`, ...extra });
  const two = { ...session, id: "two", project: "Beta" }, three = { ...session, id: "three", project: "Gamma" }, four = { ...session, id: "four", project: "Delta" };
  const waiting = [ask("a"), ask("b", { session: "two", project: "Beta" }), ask("c", { session: "three", project: "Gamma", why: "destructive" }), ask("d", { session: "four", project: "Delta", cut: true })];
  lanePart.update({ ...view, approval: waiting[0], sessions: [session, two, three, four], waiting }); await tick();
  const lane = () => nodes(lanePart.element).find(node => node.className === "waiting-lane");
  assert.equal(lane().hidden, false, "Two or more waiting requests show the line");
  const listedIds = nodes(lanePart.element).filter(node => (node.className ?? "").startsWith("roost-card")).map(node => node.textContent);
  assert.ok(!listedIds.some(text => text.includes("Beta") || text.includes("Gamma")), "Sessions in the queue are not listed again below it");
  const answers = row => nodes(row).filter(node => node.tag === "button" && (node.textContent.startsWith("Allow") || node.textContent.startsWith("Deny")));
  const rowsNow = () => nodes(lane()).filter(node => node.tag === "li");
  assert.equal(rowsNow().filter(row => answers(row).length).length, 1, "Only the row in front answers");
  assert.ok(rowsNow()[0].className.includes("deciding") && nodes(rowsNow()[0]).some(node => node.tag === "code" && node.textContent === "cmd a"), "It shows its command whole before its answers");
  assert.ok(nodes(lanePart.element).some(node => (node.className ?? "").startsWith("decision-block lane-owned")), "The card beside it leaves the answer to the line");
  assert.ok(lane().textContent.includes("cmd c") && lane().textContent.includes("Destructive: no policy ever allows it"), "Each row shows what it asks");
  nodes(lane()).filter(node => node.className === "lane-open")[2].listeners.click();
  assert.deepEqual(focused, ["three"], "A row opens its request in the card");
  assert.equal(nodes(lane()).filter(node => node.className === "lane-tick").length, 0, "No ticks until Answer several");
  nodes(lane()).find(node => node.tag === "button" && node.textContent === "Answer several").listeners.click();
  const ticks = nodes(lane()).filter(node => node.className === "lane-tick");
  assert.equal(ticks.length, 2, "Only plain requests can be ticked: not a destructive or a cut one");
  const allowSelected = () => nodes(lane()).find(node => node.tag === "button" && node.textContent.startsWith("Allow selected"));
  assert.equal(allowSelected().disabled, true, "Nothing ticked allows nothing");
  ticks[1].checked = true; ticks[1].listeners.change();
  allowSelected().listeners.click();
  assert.deepEqual(laneDecisions, [["b", "allow"]], "Only the ticked request is allowed; the rest keep waiting");
  assert.equal(nodes(lane()).filter(node => node.className === "lane-tick").length, 0, "Allowing leaves the batch mode");
  now += 700; // past the card's first 600 ms (rule 2)
  answers(rowsNow()[0]).find(node => node.textContent.startsWith("Allow")).listeners.click();
  assert.deepEqual(laneDecisions, [["b", "allow"], ["a", "allow"]], "The row in front answers its own request with a click");
  lanePart.update({ ...view, sessions: [session], waiting: [ask("a")] }); await tick();
  assert.equal(lane().hidden, true, "One waiting request is the card itself: no line");
  // K3: obvious reads (the rules say they only read, inside the project) start ticked; one click
  // on Allow selected answers them, and a read outside the project or a write is left to the user.
  const reads = [ask("r1", { risk: "reads" }), ask("r2", { session: "two", project: "Beta", risk: "reads" }),
    ask("r3", { session: "three", project: "Gamma", risk: "reads", outside: "/etc/hosts" }), ask("w1", { session: "four", project: "Delta", risk: "writes" })];
  lanePart.update({ ...view, approval: reads[0], sessions: [session, two, three, four], waiting: reads }); await tick();
  nodes(lane()).find(node => node.tag === "button" && node.textContent === "Answer several").listeners.click();
  const ticked = nodes(lane()).filter(node => node.className === "lane-tick").map(node => node.checked);
  assert.deepEqual(ticked, [true, true, false, false], "Only obvious reads start ticked");
  assert.equal(laneDecisions.length, 2, "Ticking answers nothing");
  allowSelected().listeners.click();
  assert.deepEqual(laneDecisions.slice(2), [["r1", "allow"], ["r2", "allow"]], "One click allows the obvious reads, the rest keep waiting");
  console.log("check-flock-place: waiting line as a queue, its row in front answers, explicit Answer several for plain requests only, obvious reads ticked first");
}
{
  // A running command is not a status: the row says what kind of work it is, and search still finds the command.
  const runPart = createFlock({ ...backend, loadPlace: async () => null });
  const running = { ...session, status: "working", attention: "info", card: false, activity: "run", step: "Running S=/c/Users/me/AppData/Local/Temp/build.sh" };
  runPart.update({ ...view, approval: null, sessions: [running] }); await tick();
  const sub = nodes(runPart.element).find(node => (node.className ?? "").startsWith("roost-sub"));
  assert.equal(sub.textContent, "Running a command", "The list row speaks of the work, not the raw command");
  const input = nodes(runPart.element).find(node => node.tag === "input");
  input.value = "build.sh"; input.listeners.input();
  assert.equal(nodes(runPart.element).filter(node => (node.className ?? "").startsWith("roost-sub")).length, 1, "Search still finds a session by its command");
  input.value = ""; input.listeners.input();
  runPart.update({ ...view, approval: null, sessions: [{ ...running, step_count: 3, elapsed_ms: null, context_percent: null, context_tokens: null }] }); await tick();
  const rowText = nodes(runPart.element).filter(node => /^roost-(agent|context)/.test(node.className ?? "")).map(node => node.textContent);
  assert.deepEqual(rowText, ["Claude Code · Step 3"], "A row leaves out what the agent did not report");
  console.log("check-flock-place: a running command reads as work in the list and stays searchable; unreported metrics stay out of the row");
}
{
  // The core's deadline shows in the last half minute, in the card and the line; a request this tab
  // showed that nobody answered in time is noted with its terminal, not dropped in silence.
  const soon = Math.floor(Date.now() / 1000) + 20, later = Math.floor(Date.now() / 1000) + 90;
  const part = createFlock({ ...backend, loadPlace: async () => null });
  const two = { ...session, id: "two", project: "Beta", raise: true };
  const waiting = [{ ...view.approval, expires_at: soon }, { ...view.approval, request: "late", session: "two", project: "Beta", expires_at: later }];
  part.update({ ...view, approval: waiting[0], sessions: [session, two], waiting }); await tick();
  const clocks = nodes(part.element).filter(node => (node.className ?? "").startsWith("deadline"));
  assert.ok(clocks.every(node => !node.hidden && node.textContent.startsWith("Goes back to the terminal in ")), "Every waiting request shows its clock, in the island's words");
  assert.ok(clocks.some(node => node.classList.contains("soon")) && clocks.some(node => !node.classList.contains("soon")), "Only the last half minute turns amber");
  // As the core leaves it after an expiry: its card gone, the request kept on the session.
  const asked = { tool: view.approval.tool, target: view.approval.target, description: null, full: null, cwd: "/home/me/beta", question: false };
  const there = { ...two, status: "working", attention: "needs-you", card: false, returned: asked };
  part.update({ ...view, approval: null, sessions: [session, there], waiting: [], ended: [] }); await tick();
  const note = nodes(part.element).find(node => node.className === "expired-note");
  assert.ok(note && note.textContent.includes("No answer in time: Beta asks in its terminal now."), "A request gone back to its terminal is said");
  assert.ok(nodes(note).some(node => node.tag === "button" && node.textContent === "Open terminal"), "Its terminal is at hand");
  const listed = nodes(part.element).filter(node => (node.className ?? "").startsWith("roost-sub")).map(node => node.textContent);
  assert.ok(listed.includes("Asking in its terminal"), "A session whose request went back unanswered says it asks in its terminal");
  // A tab opened after the expiry says the same: the core remembers it, not the tab.
  const late = createFlock({ ...backend, loadPlace: async () => null });
  late.update({ ...view, approval: null, front: { agent: "claude", id: "two" }, sessions: [session, there], waiting: [], ended: [] }); await tick();
  const returned = nodes(late.element).find(node => node.className === "returned-request");
  assert.ok(returned && returned.textContent.includes("Request that went back to the terminal") && nodes(returned).some(node => node.tag === "code" && node.textContent === view.approval.target),
    "A Nest opened later keeps what the terminal now asks");
  assert.ok(nodes(late.element).some(node => node.className === "expired-note"), "And notes it");
  const close = nodes(note).find(node => (node.className ?? "").includes("expired-dismiss"));
  close.listeners.click(); await tick();
  assert.equal(nodes(part.element).filter(node => node.className === "expired-note").length, 0, "A dismissed note stays dismissed");
  late.update({ ...view, approval: null, front: { agent: "claude", id: "two" }, sessions: [session, { ...two, status: "working", attention: "quiet", card: false, returned: null }], waiting: [], ended: [] }); await tick();
  assert.equal(nodes(late.element).filter(node => node.className === "returned-request" || node.className === "expired-note").length, 0, "The session moving on ends it");
  console.log("check-flock-place: shared deadline always shown, a noted expiry, the session asking in its terminal and its card keeping the request");
}

// B2: a session's local servers sit on its card, the latest first; Open goes to the browser.
{
  const opened = [];
  const servers = createFlock({ ...backend, loadPlace: async () => null, openServer: (url) => opened.push(url) });
  servers.update({ ...view, approval: null, sessions: [{ ...session, status: "working", attention: "info", card: false, servers: ["http://localhost:5173", "http://127.0.0.1:8000"] }] });
  await tick();
  const row = nodes(servers.element).find((n) => n.className === "card-servers");
  assert.ok(row, "the card lists its local servers");
  assert.ok(row.textContent.includes("Local servers") && row.textContent.includes("localhost:5173"));
  const first = nodes(row).find((n) => n.tag === "button");
  assert.equal(first.attributes?.["aria-label"] ?? first.title, "Open http://localhost:5173 in the browser");
  first.listeners.click();
  assert.deepEqual(opened, ["http://localhost:5173"]);
  servers.update({ ...view, approval: null, sessions: [{ ...session, status: "working", attention: "info", card: false, servers: [] }] });
  await tick();
  assert.ok(!nodes(servers.element).some((n) => n.className === "card-servers"), "none, no row");
  console.log("check-flock-place: a session's local servers on its card, each opening in the browser");
}
