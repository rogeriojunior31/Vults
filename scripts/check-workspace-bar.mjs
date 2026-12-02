// Check the Nest Chat's workspace bar (W1-W3) without a browser server: hidden outside a repository,
// the repository and branch, the worktree list with its counts and *Chat here*, Escape, *Open in*
// with the last editor used, and a changed file opened at the first line its diff touches.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const nodes = node => [node, ...node.children.flatMap(nodes)];
class Element {
  children = []; listeners = {}; attributes = {}; dataset = {};
  style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
  className = ""; value = ""; disabled = false; hidden = false;
  constructor(tag) { this.tagName = tag.toUpperCase(); }
  classList = {
    contains: name => this.className.split(" ").includes(name),
    add: name => { if (!this.classList.contains(name)) this.className += ` ${name}`; },
    remove: name => { this.className = this.className.split(" ").filter(v => v !== name).join(" "); },
    toggle: (name, on = !this.classList.contains(name)) => this.classList[on ? "add" : "remove"](name),
  };
  set textContent(text) { this.children = []; this.text = text; }
  get textContent() { return (this.text ?? "") + this.children.map(n => n.textContent).join(""); }
  append(...children) { for (const n of children) { if (n === null || n === undefined) continue; const c = typeof n === "string" ? Object.assign(new Element("#text"), { text: n }) : n; c.parentElement = this; this.children.push(c); } }
  appendChild(n) { this.append(n); return n; }
  replaceChildren(...children) { this.text = ""; this.children = []; this.append(...children); }
  matches(selector) { return selector.split(",").some(s => { s = s.trim(); return s.startsWith(".") ? this.classList.contains(s.slice(1)) : this.tagName === s.toUpperCase(); }); }
  querySelectorAll(selector) { return nodes(this).slice(1).filter(n => n.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  contains(n) { return nodes(this).includes(n); }
  addEventListener(event, fn) { this.listeners[event] = fn; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name]; }
  focus() { globalThis.document.activeElement = this; }
  click() { if (!this.disabled) this.listeners.click?.({ target: this }); }
  key(key) { let stopped = false; for (let n = this; n && !stopped; n = n.parentElement) n.listeners.keydown?.({ key, stopPropagation: () => { stopped = true; } }); }
  set innerHTML(_) { throw new Error("innerHTML must never be used here"); }
}
globalThis.document = {
  createElement: tag => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  addEventListener() {},
  activeElement: null,
};
globalThis.window = globalThis;
const stored = new Map();
globalThis.localStorage = { getItem: k => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) };
Object.defineProperty(globalThis, "navigator", { value: { language: "en-US", languages: ["en-US"], platform: "Win32" }, configurable: true });
// The app's reason for a failed open goes to the console for the logs; keep the check's output clean.
console.warn = () => {};

const root = fileURLToPath(new URL("../ui/", import.meta.url));
const load = async entry => {
  const bundles = await build({ configFile: false, root, logLevel: "silent", build: {
    write: false, minify: false, lib: { entry: `${root}src/surfaces/nest/${entry}`, formats: ["es"] },
  } });
  const chunk = bundles[0].output.find(part => part.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
};
const { createWorkspaceBar } = await load("workspace-bar.ts");
const { createOpenIn } = await load("open-in.ts");
const { firstLine, numberLines, askLines, fromGit, createWorkspace } = await load("workspace.ts");
const tick = () => new Promise(r => setImmediate(r));

// W1: nothing outside a repository; the repository and branch inside one, the worktree marked.
let folder = null;
let repo = null;
const asked = [];
const here = [];
let newTrees = 0;
const bar = createWorkspaceBar({
  read: f => { asked.push(f); return Promise.resolve(repo); },
  worktrees: () => Promise.resolve([
    { path: "C:\\src\\app", branch: "main", current: false, changes: 0 },
    { path: "C:\\src\\app-fix", branch: "fix/a", current: true, changes: 3 },
    { path: "C:\\src\\app-old", branch: null, current: false, changes: null },
  ]),
}, { folder: () => folder, chatHere: p => here.push(p), newWorktree: () => { newTrees++; } });
bar.refresh();
await tick();
assert.equal(bar.element.hidden, true, "no folder, no bar");
assert.deepEqual(asked, [], "no folder is not read");
folder = "C:\\src\\app-fix";
repo = { name: "me/app", github: "me/app", branch: "fix/a", worktree: true, root: folder };
bar.refresh();
await tick();
assert.equal(bar.element.hidden, false);
assert.match(bar.element.textContent, /me\/app.*fix\/a.*worktree/);
bar.refresh();
assert.equal(asked.length, 1, "a fresh read is not asked again");

// W2: the list, its counts and *Chat here*; the current one is not offered.
let chip = bar.element.querySelector(".workspace-branch");
chip.click();
await tick();
const rows = bar.element.querySelectorAll(".workspace-tree");
assert.equal(rows.length, 3);
assert.match(rows[0].textContent, /main.*app · No changes.*Chat here/);
assert.match(rows[1].textContent, /fix\/a.*app-fix · 3 changes.*This conversation/);
assert.equal(rows[1].querySelector("button"), null, "the conversation's own worktree has no Chat here");
assert.match(rows[2].textContent, /Detached HEAD.*app-old/);
assert.doesNotMatch(rows[2].textContent, /changes/, "an uncounted tree says no count");
rows[0].querySelector("button").click();
assert.deepEqual(here, ["C:\\src\\app"]);
assert.equal(bar.element.querySelector(".workspace-pop"), null, "Chat here closes the list");
bar.element.querySelector(".workspace-branch").click();
await tick();
bar.element.querySelector(".workspace-tree").key("Escape");
assert.equal(bar.element.querySelector(".workspace-pop"), null, "Escape closes the list");
assert.ok(document.activeElement?.classList.contains("workspace-branch"), "and returns to the chip");
// Section 4, step 8: *New worktree…* hands over to the chat, which shows where it goes first.
bar.element.querySelector(".workspace-branch").click();
await tick();
bar.element.querySelector(".workspace-new").click();
assert.equal(newTrees, 1, "the chat is asked to offer a worktree");
assert.equal(bar.element.querySelector(".workspace-pop"), null, "and the list closes");

// W1: another folder outside a repository hides the bar again.
folder = "C:\\notes"; repo = null;
bar.refresh();
await tick();
assert.equal(bar.element.hidden, true);

// W3: Open in, the first editor found by default, then the last one used.
const opened = [];
let refuse = false;
const openIn = createOpenIn({
  found: () => Promise.resolve([{ id: "zed", name: "Zed" }, { id: "cursor", name: "Cursor" }]),
  open: (id, path, line) => { opened.push([id, path, line]); return refuse ? Promise.reject("gone") : Promise.resolve(); },
});
const button = openIn.button(() => "C:\\src\\app");
await tick();
assert.match(button.querySelector(".open-in-main").textContent, /Open in Zed/);
button.querySelector(".open-in-caret").click();
await tick();
assert.deepEqual(button.querySelectorAll(".open-in-item").map(b => b.textContent), ["Zed", "Cursor", "File Explorer"]);
button.querySelectorAll(".open-in-item")[1].click();
await tick();
assert.deepEqual(opened.at(-1), ["cursor", "C:\\src\\app", null]);
assert.match(button.querySelector(".open-in-main").textContent, /Open in Cursor/, "the last one used is the default");
refuse = true;
button.querySelector(".open-in-main").click();
await tick(); await tick();
assert.match(button.textContent, /Could not open it in Cursor\./, "a failure is said in the app's words");
refuse = false;
await openIn.openFile("C:\\src\\app\\a.rs", 12);
assert.deepEqual(opened.at(-1), ["cursor", "C:\\src\\app\\a.rs", 12]);

// Changes: a file opens at the first new-side line its diff touches.
assert.equal(firstLine(["@@ -10,3 +12,4 @@\n a\n+b"]), 12);
assert.equal(firstLine(["no hunk", "@@ -0,0 +1 @@\n+x"]), 1);
assert.equal(firstLine(["+x"]), null);

// X5: picked lines go into the draft with their file, their numbers and the lines, fenced.
const lines = numberLines("@@ -10,3 +12,4 @@\n a\n-b\n+c\n+```x\n d");
assert.deepEqual(lines.map(l => [l.kind, l.line]), [["hunk", null], ["ctx", 12], ["del", 11], ["add", 13], ["add", 14], ["ctx", 15]]);
assert.equal(askLines("src/a.rs", lines, 3, 1), "About src/a.rs, lines 12-13:\n```diff\n a\n-b\n+c\n```\n");
assert.equal(askLines("src/a.rs", lines, 4, 4), "About src/a.rs, line 14:\n```diff\n+``x\n```\n", "a fence inside never closes the block");

// W4, W5: GitHub for this branch, each state, and Create pull request through a preview.
const { createForge, titleFromBranch, bodyFromFiles } = await load("workspace-forge.ts");
assert.equal(titleFromBranch("feat/open-in_editors"), "Open in editors");
assert.match(bodyFromFiles(["a.rs", "b`c.ts"]), /- `a\.rs`\n- `bc\.ts`/);
assert.equal(bodyFromFiles([]), "");
let branch = { base: "main", pushed: true, pr: { number: 9, title: "Fix", url: "https://github.com/me/app/pull/9", draft: false, base: "main", checks: "failing" } };
let branchError = null;
const calls = [];
const forge = createForge({
  branch: (r, b) => { calls.push(["branch", r, b]); return branchError ? Promise.reject(branchError) : Promise.resolve(branch); },
  propose: act => { calls.push(["propose", act]); return Promise.resolve({ id: 41, login: "me" }); },
  confirm: id => { calls.push(["confirm", id]); return Promise.resolve({ pullRequest: { number: 10 } }); },
  cancel: id => { calls.push(["cancel", id]); return Promise.resolve(); },
  open: (r, n) => { calls.push(["open", r, n]); return Promise.resolve(); },
  connections: () => calls.push(["connections"]),
}, { title: () => "New conversation", files: () => ["src/a.rs"] });
const ws = { name: "me/app", github: "me/app", branch: "fix/a", worktree: false, root: "C:\\src\\app" };
forge.update(ws);
await tick();
assert.match(forge.element.textContent, /#9/, "the open pull request's number shows on the bar");
assert.ok(forge.element.querySelector(".forge-dot")?.classList.contains("failing"), "with its checks dot");
forge.update(ws);
assert.equal(calls.filter(c => c[0] === "branch").length, 1, "the same branch is not read again on each bar read");
forge.element.querySelector(".forge-toggle").click();
await tick();
assert.equal(calls.filter(c => c[0] === "branch").length, 2, "opening reads the checks again");
assert.match(forge.element.textContent, /Open pull request #9.*checks failing.*Fix/);
forge.element.querySelector(".forge-item").click();
assert.deepEqual(calls.at(-1), ["open", "me/app", 9]);

// Not on GitHub yet; the default branch; GitHub off.
const menu = async () => { forge.element.querySelector(".forge-toggle").click(); await tick(); const text = forge.element.textContent; forge.element.querySelector(".forge-toggle").click(); return text; };
branch = { base: "main", pushed: false, pr: null };
assert.match(await menu(), /not on GitHub yet/);
branch = { base: "fix/a", pushed: true, pr: null };
assert.match(await menu(), /default branch/);
branchError = "Turn on the GitHub connector first";
assert.match(await menu(), /Connect GitHub in Connections/);
branchError = null;

// Create: drafted from the branch and the conversation's files, previewed, sent on the click.
branch = { base: "main", pushed: true, pr: null };
forge.element.querySelector(".forge-toggle").click();
await tick();
forge.element.querySelector(".forge-item").click();
const fields = forge.element.querySelectorAll(".field");
assert.equal(fields[0].value, "A", "the title comes from the branch when the conversation has none");
assert.match(fields[1].value, /src\/a\.rs/);
assert.equal(fields[2].value, "main");
forge.element.querySelectorAll("button").find(b => b.textContent === "Preview").click();
await tick();
assert.deepEqual(calls.at(-1), ["propose", { operation: "create", repository: "me/app", base: "main", head: "fix/a", title: "A", body: "Files changed in this conversation:\n- `src/a.rs`", draft: true }]);
assert.match(forge.element.textContent, /Open a draft pull request from fix\/a into main on me\/app, as @me/);
assert.ok(!calls.some(c => c[0] === "confirm"), "nothing is sent before the click");
forge.element.querySelector(".forge-pop").key("Escape");
assert.deepEqual(calls.at(-1), ["cancel", 41], "closing the preview drops the proposal");
forge.element.querySelector(".forge-toggle").click();
await tick();
forge.element.querySelector(".forge-item").click();
forge.element.querySelectorAll("button").find(b => b.textContent === "Preview").click();
await tick();
forge.element.querySelectorAll("button").find(b => b.textContent === "Create pull request").click();
await tick();
assert.ok(calls.some(c => c[0] === "confirm" && c[1] === 41));
assert.match(forge.element.textContent, /Pull request #10 created\./);

// Changes from git (section 4): each hunk keeps its header, so line numbers and Open in work as
// for an agent's diff.
{
  const listed = fromGit({ files: [{ path: "src/a.rs", added: 1, removed: 1, hunks: [{ old_start: 4, new_start: 4, lines: ["-old", "+new"] }] }] });
  assert.deepEqual(listed, [{ path: "src/a.rs", added: 1, removed: 1, diffs: [["@@ -4 +4 @@", "-old", "+new"].join("\n")] }]);
  assert.equal(firstLine(listed[0].diffs), 4, "git's hunks open the file where they start");
}

// Commit from Changes (section 4): Uncommitted offers a message and Commit all; the commit goes only
// after a confirmation over a fresh read, with that read's mark; a stale mark says to look again.
{
  let mark = "m1", replying = false;
  const commits = [];
  const diff = { files: [{ path: "a.rs", added: 1, removed: 0, hunks: [{ old_start: 1, new_start: 1, lines: ["+x"] }] }], cut: false };
  const work = {
    read: async () => ({ diff, mark }),
    commit: async (f, m, k) => { commits.push([f, m, k]); if (k !== "m2") throw "stale"; return "abc123"; },
  };
  const chat = { workFolder: () => "/repo", changes: () => [], canLeave: () => !replying, reference() {}, draft() {}, findPaths: async () => [] };
  const ws = createWorkspace(new Element("div"), () => chat, null, work);
  ws.show("changes");
  nodes(ws.element).find(n => n.tagName === "BUTTON" && n.textContent === "Uncommitted").click();
  await tick(); await tick();
  const box = nodes(ws.element).find(n => n.className === "workspace-commit");
  assert.equal(box.hidden, false, "Uncommitted with files offers a commit");
  const go = () => nodes(box).find(n => n.tagName === "BUTTON" && n.textContent.startsWith("Commit all"));
  assert.equal(go().textContent, "Commit all (1)");
  assert.equal(go().disabled, true, "no message, no commit");
  const message = nodes(box).find(n => n.tagName === "TEXTAREA");
  message.value = "Fix a"; message.listeners.input({});
  replying = true; ws.changed();
  assert.equal(go().disabled, true, "not while a reply runs");
  replying = false; ws.changed(); await tick(); await tick();
  go().click(); await tick(); await tick();
  const confirm = () => nodes(box).find(n => n.tagName === "BUTTON" && n.textContent === "Commit");
  assert.ok(box.textContent.includes("Commit the 1 files above?"), "a confirmation over the files read again");
  assert.equal(commits.length, 0, "nothing before the confirmation");
  confirm().click(); await tick(); await tick();
  assert.deepEqual(commits[0], ["/repo", "Fix a", "m1"]);
  assert.ok(box.textContent.includes("The files changed since you looked"), "a stale mark commits nothing and says so");
  mark = "m2"; await tick();
  go().click(); await tick(); await tick();
  confirm().click(); await tick(); await tick();
  assert.deepEqual(commits[1], ["/repo", "Fix a", "m2"]);
  assert.ok(box.textContent.includes("Committed abc123."));
  assert.equal(message.value, "", "the message clears after the commit");
}

// A diff that left files out (binary, too large) is never committed from here: git add -A would
// take them unseen. Commit all waits and says why; after a commit on GitHub, the note says to push.
{
  const diff = { files: [{ path: "a.rs", added: 1, removed: 0, hunks: [{ old_start: 1, new_start: 1, lines: ["+x"] }] }], cut: true };
  const commits = [];
  let committed = 0;
  const work = { read: async () => ({ diff, mark: "m" }), commit: async (...a) => { commits.push(a); return "def456"; }, onGitHub: () => true, committed: () => { committed++; } };
  const chat = { workFolder: () => "/repo", changes: () => [], canLeave: () => true, reference() {}, draft() {}, findPaths: async () => [] };
  const ws = createWorkspace(new Element("div"), () => chat, null, work);
  ws.show("changes");
  nodes(ws.element).find(n => n.tagName === "BUTTON" && n.textContent === "Uncommitted").click();
  await tick(); await tick();
  const box = nodes(ws.element).find(n => n.className === "workspace-commit");
  const message = nodes(box).find(n => n.tagName === "TEXTAREA");
  message.value = "Fix a"; message.listeners.input({});
  const go = nodes(box).find(n => n.tagName === "BUTTON" && n.textContent.startsWith("Commit all"));
  assert.equal(go.disabled, true, "a cut diff is not committed from here");
  assert.ok(box.textContent.includes("Commit them from a terminal."));
  diff.cut = false;
  ws.changed(); await tick(); await tick();
  nodes(box).find(n => n.tagName === "BUTTON" && n.textContent.startsWith("Commit all")).click(); await tick(); await tick();
  nodes(box).find(n => n.tagName === "BUTTON" && n.textContent === "Commit").click(); await tick(); await tick();
  assert.equal(commits.length, 1);
  assert.ok(box.textContent.includes("Committed def456. Push it from the GitHub button."));
  assert.equal(committed, 1, "the bar reads the branch again");
}

// Project (section 4, step 2): the folder's instructions for Zeca, read when the tab opens, saved on
// a click, a draft kept across repaints.
{
  const store = { "/repo": "Use pnpm." }, writes = [];
  const notes = { read: async (f) => ({ text: store[f] ?? "", root: f }), write: async (f, text) => { writes.push([f, text]); store[f] = text; } };
  const chat = { workFolder: () => "/repo", changes: () => [], canLeave: () => true, reference() {}, draft() {}, findPaths: async () => [] };
  const ws = createWorkspace(new Element("div"), () => chat, null, null, notes);
  ws.show("project"); await tick(); await tick();
  const box = nodes(ws.element).find(n => n.className === "workspace-notes");
  assert.equal(box.value, "Use pnpm.", "the saved instructions load");
  const save = nodes(ws.element).find(n => n.tagName === "BUTTON" && n.textContent === "Save");
  assert.equal(save.disabled, true, "nothing to save until it changes");
  box.value = "Use pnpm. Answer in Portuguese."; box.listeners.input({});
  assert.equal(save.disabled, false);
  save.click(); await tick(); await tick();
  assert.deepEqual(writes, [["/repo", "Use pnpm. Answer in Portuguese."]]);
  assert.ok(ws.element.textContent.includes("They apply from the next conversation"));
  ws.changed(); await tick();
  assert.equal(box.value, "Use pnpm. Answer in Portuguese.", "a repaint keeps the text");
  box.value = "A draft"; box.listeners.input({});
  ws.relabel(); await tick();
  assert.equal(box.value, "A draft", "a language change keeps the draft");
}

// Until a folder's instructions are read, nothing is saved (an empty box would erase them); a
// failed read offers Try again; a worktree's are its repository's, and the tab says so.
{
  let fail = true, release = null;
  const writes = [];
  const notes = {
    read: (f) => fail ? Promise.reject("gone") : new Promise(r => { release = () => r({ text: "Use pnpm.", root: "/repo" }); }),
    write: async (f, text) => { writes.push([f, text]); },
  };
  const chat = { workFolder: () => "/repo-k3x9qa", changes: () => [], canLeave: () => true, reference() {}, draft() {}, findPaths: async () => [] };
  const ws = createWorkspace(new Element("div"), () => chat, null, null, notes);
  ws.show("project"); await tick(); await tick();
  const box = nodes(ws.element).find(n => n.className === "workspace-notes");
  const save = nodes(ws.element).find(n => n.tagName === "BUTTON" && n.textContent === "Save");
  assert.ok(ws.element.textContent.includes("The instructions could not be read."));
  assert.equal(save.disabled, true, "a failed read saves nothing");
  assert.equal(box.disabled, true);
  const retry = nodes(ws.element).find(n => n.tagName === "BUTTON" && n.textContent === "Try again");
  assert.equal(retry.hidden, false);
  fail = false;
  retry.click(); await tick();
  box.value = ""; box.listeners.input({});
  assert.equal(save.disabled, true, "still reading: nothing to save");
  save.click(); await tick();
  assert.equal(writes.length, 0);
  release(); await tick(); await tick();
  assert.equal(box.value, "Use pnpm.");
  assert.equal(box.disabled, false);
  assert.ok(ws.element.textContent.includes("Every worktree of this repository shares them, kept for /repo."));
  assert.ok(ws.element.textContent.includes("Instructions for repo"), "named after the repository");
}

// Push (section 4, step 9): a branch not on GitHub offers it, asked once more, then the pull request.
{
  const pushes = [];
  let state = { base: "main", pushed: false, pr: null };
  const pf = createForge({
    branch: async () => state, propose: async () => ({ id: 1, login: "me" }), confirm: async () => ({}), cancel: async () => {},
    open: async () => {}, connections: () => {},
    push: async (folder, branch) => { pushes.push([folder, branch]); state = { base: "main", pushed: true, pr: null }; },
  }, { title: () => "T", files: () => [] });
  pf.update({ name: "me/app", github: "me/app", branch: "feat/x", worktree: false, root: "/w/app" });
  await tick();
  pf.element.querySelector(".forge-toggle").click(); await tick();
  const offer = pf.element.querySelectorAll(".forge-item").find(b => b.textContent.includes("Push to GitHub"));
  assert.ok(offer, "a branch not on GitHub offers Push");
  offer.click(); await tick();
  assert.match(pf.element.textContent, /Push feat\/x to origin on me\/app\?/);
  assert.equal(pushes.length, 0, "nothing goes before the second click");
  pf.element.querySelectorAll("button").find(b => b.textContent === "Push").click(); await tick(); await tick();
  assert.deepEqual(pushes, [["/w/app", "feat/x"]]);
  assert.match(pf.element.textContent, /feat\/x is on GitHub now/);
}

// Commits made after the first push go up the same way, beside an open pull request too.
{
  const pushes = [];
  const state = { base: "main", pushed: true, pr: { number: 9, title: "Fix", url: null, draft: false, base: "main", checks: null } };
  const pf = createForge({
    branch: async () => state, propose: async () => ({ id: 1, login: "me" }), confirm: async () => ({}), cancel: async () => {},
    open: async () => {}, connections: () => {},
    push: async (folder, branch) => { pushes.push([folder, branch]); },
  }, { title: () => "T", files: () => [] });
  pf.update({ name: "me/app", github: "me/app", branch: "feat/x", worktree: false, root: "/w/app", ahead: 0 });
  await tick();
  pf.element.querySelector(".forge-toggle").click(); await tick();
  assert.ok(!pf.element.textContent.includes("Push to GitHub"), "nothing ahead, nothing to push");
  pf.element.querySelector(".forge-toggle").click();
  pf.update({ name: "me/app", github: "me/app", branch: "feat/x", worktree: false, root: "/w/app", ahead: 2 });
  await tick();
  pf.element.querySelector(".forge-toggle").click(); await tick();
  const items = pf.element.querySelectorAll(".forge-item").map(b => b.textContent);
  assert.ok(items.some(t => t.includes("Open pull request #9")));
  const offer = pf.element.querySelectorAll(".forge-item").find(b => b.textContent.includes("Push to GitHub"));
  assert.ok(offer && offer.textContent.includes("2 commits not on GitHub yet"), items.join(" | "));
  offer.click(); await tick();
  pf.element.querySelectorAll("button").find(b => b.textContent === "Push").click(); await tick(); await tick();
  assert.deepEqual(pushes, [["/w/app", "feat/x"]]);
  assert.match(pf.element.textContent, /Pull request #9 has the new commits/);
}

// Project actions (section 4, step 7): kept per folder from the Project tab, each run only after a
// click on a confirmation that shows its command; the bar offers three, the rest in a menu.
{
  const { createActionBar, draftProblem } = await load("project-actions.ts");
  const kept = { "/repo": [{ name: "Test", command: "npm test", icon: "flask" }] };
  const writes = [], runs = [];
  const actions = {
    read: async f => (kept[f] ?? []).map(a => ({ ...a })),
    write: async (f, list) => { writes.push([f, list]); kept[f] = list; },
    run: async (f, name, command) => { runs.push([f, name, command]); },
  };
  const saved = [];
  const chat = { workFolder: () => "/repo", changes: () => [], canLeave: () => true, reference() {}, draft() {}, findPaths: async () => [] };
  const notes = { read: async (f) => ({ text: "", root: f }), write: async () => {} };
  const ws = createWorkspace(new Element("div"), () => chat, null, null, notes, { backend: actions, saved: f => saved.push(f) });
  ws.show("project"); await tick(); await tick();
  const find = (root, text) => nodes(root).find(n => n.tagName === "BUTTON" && n.textContent === text);
  assert.ok(ws.element.textContent.includes("Project actions"));
  assert.ok(ws.element.textContent.includes("npm test"), "the kept action shows with its command");

  // Add: a name and a command are needed, and names are unique.
  find(ws.element, "Add an action").click();
  const name = nodes(ws.element).find(n => n.className === "action-name");
  const command = nodes(ws.element).find(n => n.className === "action-command");
  name.value = "test"; name.listeners.input({});
  command.value = "npm run lint"; command.listeners.input({});
  find(ws.element.querySelector(".action-form"), "Save").click(); await tick();
  assert.equal(writes.length, 0, "a second action named test is not kept");
  assert.ok(ws.element.textContent.includes("Two actions have the same name."));
  const name2 = nodes(ws.element).find(n => n.className === "action-name");
  name2.value = "Lint"; name2.listeners.input({});
  nodes(ws.element).find(n => n.attributes["aria-label"] === "Start").click();
  find(ws.element.querySelector(".action-form"), "Save").click(); await tick(); await tick();
  assert.deepEqual(writes.at(-1), ["/repo", [{ name: "Test", command: "npm test", icon: "flask" }, { name: "Lint", command: "npm run lint", icon: "play" }]]);
  assert.deepEqual(saved, ["/repo"], "the bar is told to read them again");
  assert.equal(runs.length, 0, "saving runs nothing");

  // Run: the first click only shows the command; the second runs that exact line.
  nodes(ws.element).find(n => n.attributes["aria-label"] === "Run Lint").click();
  assert.ok(ws.element.textContent.includes("Run Lint in a terminal in repo?"));
  assert.ok(nodes(ws.element).some(n => n.tagName === "PRE" && n.textContent === "npm run lint"), "the command is shown before it runs");
  assert.equal(runs.length, 0, "nothing runs before the click");
  find(ws.element, "Run in a terminal").click(); await tick(); await tick();
  assert.deepEqual(runs, [["/repo", "Lint", "npm run lint"]]);
  assert.ok(ws.element.textContent.includes("Lint opened in a terminal."));

  // Remove: the list is written without it.
  nodes(ws.element).find(n => n.attributes["aria-label"] === "Remove Test").click(); await tick(); await tick();
  assert.deepEqual(writes.at(-1)[1].map(a => a.name), ["Lint"]);
  assert.equal(draftProblem([], { name: "A", command: "ls\nrm -rf ~" }, null), "An action is one line, with no control characters.");

  // A repository's .vults/actions.json is a proposal: a diff of what it adds and what it changes,
  // nothing kept or run before Accept, and the user's own other actions untouched.
  {
    const { actionsDiff, acceptDiff } = await load("project-actions.ts");
    const mine = [{ name: "Lint", command: "npm run lint", icon: "play" }, { name: "Mine", command: "make", icon: "terminal" }];
    const theirs = [{ name: "lint", command: "npm run lint -- --fix" }, { name: "Dev", command: "npm run dev", icon: "play" }, { name: "Mine", command: "make" }];
    const diff = actionsDiff(mine, theirs);
    assert.deepEqual(diff.added.map(a => a.name), ["Dev"]);
    assert.deepEqual(diff.changed.map(c => [c.was.command, c.now.command]), [["npm run lint", "npm run lint -- --fix"]], "the same name with another command is a change, shown both ways");
    assert.deepEqual(acceptDiff(mine, diff).map(a => [a.name, a.command]), [["Lint", "npm run lint -- --fix"], ["Mine", "make"], ["Dev", "npm run dev"]]);
    const store = {};
    globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
    const kept2 = { "/prop": mine.map(a => ({ ...a })) };
    const writes2 = [], runs2 = [];
    let proposed = theirs;
    const backend2 = {
      read: async f => (kept2[f] ?? []).map(a => ({ ...a })),
      write: async (f, list) => { writes2.push(list); kept2[f] = list; },
      run: async (...args) => { runs2.push(args); },
      proposed: async () => proposed,
    };
    const chat2 = { ...chat, workFolder: () => "/prop" };
    const ws2 = createWorkspace(new Element("div"), () => chat2, null, null, notes, { backend: backend2, saved() {} });
    ws2.show("project"); await tick(); await tick(); await tick();
    assert.ok(ws2.element.textContent.includes("This repository proposes actions"));
    assert.ok(ws2.element.textContent.includes("New: Dev") && ws2.element.textContent.includes("npm run dev"));
    assert.ok(ws2.element.textContent.includes("Changes: lint") && ws2.element.textContent.includes("npm run lint -- --fix"), "a changed command shows before and after");
    assert.equal(writes2.length + runs2.length, 0, "reading a proposal keeps and runs nothing");
    find(ws2.element, "Not now").click();
    assert.ok(!ws2.element.textContent.includes("This repository proposes actions"), "a dismissed proposal stays quiet");
    assert.equal(writes2.length, 0);
    // The file changes (a pull): it is a new proposal, asked again.
    proposed = [...theirs, { name: "Build", command: "npm run build" }];
    const ws3 = createWorkspace(new Element("div"), () => chat2, null, null, notes, { backend: backend2, saved() {} });
    ws3.show("project"); await tick(); await tick(); await tick();
    assert.ok(ws3.element.textContent.includes("New: Build"), "a different proposal asks again");
    find(ws3.element, "Accept").click(); await tick(); await tick();
    assert.deepEqual(writes2.at(-1).map(a => [a.name, a.command]), [["Lint", "npm run lint -- --fix"], ["Mine", "make"], ["Dev", "npm run dev"], ["Build", "npm run build"]]);
    assert.equal(runs2.length, 0, "accepting saves, it runs nothing");
    assert.ok(!ws3.element.textContent.includes("This repository proposes actions"), "nothing left to propose");
    // An invalid file proposes nothing and says so.
    backend2.proposed = async () => { throw "invalid"; };
    const ws4 = createWorkspace(new Element("div"), () => chat2, null, null, notes, { backend: backend2, saved() {} });
    ws4.show("project"); await tick(); await tick(); await tick();
    assert.ok(ws4.element.textContent.includes("is not valid"));
    assert.equal(find(ws4.element, "Accept"), undefined);
  }

  // The bar: nothing without actions; three buttons, then a menu; a click shows, a second runs.
  const bar = createActionBar(actions);
  let told = 0; bar.listen(() => told++);
  bar.refresh("/empty"); await tick();
  assert.equal(bar.element.hidden, true, "no actions, no buttons");
  kept["/many"] = ["Dev", "Test", "Lint", "Build", "Docs"].map(n => ({ name: n, command: `npm run ${n.toLowerCase()}` }));
  bar.refresh("/many"); await tick();
  assert.equal(told, 1, "the workspace bar is told the buttons appeared");
  const buttons = bar.element.querySelectorAll(".workspace-action");
  assert.deepEqual(buttons.map(b => b.textContent), ["Dev", "Test", "Lint", "+2 more"]);
  // A narrow bar hides the labels: each button keeps the action's name, not its command.
  assert.equal(buttons[0].attributes["aria-label"], "Dev");
  assert.equal(buttons[0].title, "Dev: npm run dev");
  buttons[3].click();
  const menu = nodes(bar.element).filter(n => n.attributes.role === "menuitem");
  assert.deepEqual(menu.map(b => b.textContent), ["Build", "Docs"]);
  menu[1].click();
  assert.ok(bar.element.textContent.includes("npm run docs"), "the menu's action shows its command first");
  runs.length = 0;
  find(bar.element, "Cancel").click();
  assert.equal(runs.length, 0, "Cancel runs nothing");
  bar.element.querySelectorAll(".workspace-action")[0].click();
  find(bar.element, "Run in a terminal").click(); await tick(); await tick();
  assert.deepEqual(runs, [["/many", "Dev", "npm run dev"]]);

  // Outside a repository the bar still shows the folder's actions, alone.
  const wb = createWorkspaceBar({ read: async () => null, worktrees: async () => [] }, { folder: () => "/many", chatHere() {}, actions: createActionBar(actions) });
  wb.refresh(); await tick(); await tick();
  assert.equal(wb.element.hidden, false, "actions show without a repository");
  assert.equal(wb.element.querySelectorAll(".workspace-branch").length, 0);
}

// A folder inside a WSL distro (docs/dev/wsl.md, section D): the conversation names it the way
// Windows does, the app reads it in the distro, and the bar says which distro its git runs in.
// Its worktrees come back spelled the same way, so Chat here stays in the distro.
{
  const unc = "\\\\wsl.localhost\\Ubuntu\\home\\dev\\app";
  const asked = [], here = [];
  let answer = () => Promise.resolve({ name: "me/app", github: "me/app", branch: "main", worktree: false, root: unc, distro: "Ubuntu" });
  const bar = createWorkspaceBar({
    read: f => { asked.push(f); return answer(); },
    worktrees: async () => [
      { path: unc, branch: "main", current: true, changes: 0 },
      { path: `${unc}-k3x9qa`, branch: "vults/k3x9qa", current: false, changes: 2 },
    ],
  }, { folder: () => unc, chatHere: p => here.push(p) });
  bar.refresh(); await tick();
  assert.deepEqual(asked, [unc], "the folder goes to the app as the conversation names it");
  const distro = bar.element.querySelector(".workspace-distro");
  assert.equal(distro.textContent, "Ubuntu", "the bar names the distro");
  assert.equal(distro.title, "This folder is in the WSL distro Ubuntu: its git and the chat's agents run there.");
  bar.element.querySelector(".workspace-branch").click(); await tick();
  const rows = bar.element.querySelectorAll(".workspace-tree");
  assert.match(rows[1].textContent, /vults\/k3x9qa.*app-k3x9qa · 2 changes.*Chat here/);
  rows[1].querySelector("button").click();
  assert.deepEqual(here, [`${unc}-k3x9qa`], "Chat here goes to the distro's worktree by the same spelling");
  // A local folder's bar shows no distro.
  answer = () => Promise.resolve({ name: "me/app", github: null, branch: "main", worktree: false, root: "C:\\src\\app", distro: null });
  bar.refresh(true); await tick();
  assert.equal(bar.element.querySelector(".workspace-distro"), null);

  // The distro is not connected: one whole sentence where the repository would show, no chip to
  // click, and the bar comes back by itself when the distro answers again.
  const NOT_CONNECTED = "This folder is in a WSL distro that is not connected. Turn the distro on in Settings → Machines, then try again.";
  answer = () => Promise.reject(NOT_CONNECTED);
  bar.refresh(true); await tick();
  assert.equal(bar.element.hidden, false, "the bar stays to say why");
  assert.equal(bar.element.querySelector(".workspace-note").textContent, NOT_CONNECTED);
  assert.equal(bar.element.querySelector(".workspace-branch"), null);
  // Any other failure is not the distro's: the bar hides as it always did.
  answer = () => Promise.reject("gone");
  bar.refresh(true); await tick();
  assert.equal(bar.element.hidden, true);
  answer = () => Promise.resolve({ name: "me/app", github: "me/app", branch: "main", worktree: false, root: unc, distro: "Ubuntu" });
  bar.refresh(true); await tick();
  assert.equal(bar.element.querySelector(".workspace-note"), null);
  assert.equal(bar.element.querySelector(".workspace-distro").textContent, "Ubuntu");

  // Changes for that folder: the diff and the commit go by the same folder; a distro that could
  // not be asked says its sentence instead of the generic line, for the read and for the commit.
  const diff = { files: [{ path: "a.rs", added: 1, removed: 0, hunks: [{ old_start: 1, new_start: 1, lines: ["+x"] }] }], cut: false };
  const reads = [], commits = [];
  let down = false;
  const TIMED_OUT = "The WSL distro took too long to answer. Try again.";
  const work = {
    read: async f => { reads.push(f); if (down) throw NOT_CONNECTED; return { diff, mark: "m" }; },
    branch: async () => { throw NOT_CONNECTED; },
    commit: async (...a) => { commits.push(a); throw TIMED_OUT; },
  };
  const chat = { workFolder: () => unc, changes: () => [], canLeave: () => true, reference() {}, draft() {}, findPaths: async () => [] };
  const ws = createWorkspace(new Element("div"), () => chat, null, work);
  ws.show("changes");
  const source = name => nodes(ws.element).find(n => n.tagName === "BUTTON" && n.textContent === name);
  source("Uncommitted").click(); await tick(); await tick();
  assert.deepEqual(reads[0], unc);
  const box = nodes(ws.element).find(n => n.className === "workspace-commit");
  const message = nodes(box).find(n => n.tagName === "TEXTAREA");
  message.value = "Fix a"; message.listeners.input({});
  nodes(box).find(n => n.tagName === "BUTTON" && n.textContent.startsWith("Commit all")).click(); await tick(); await tick();
  nodes(box).find(n => n.tagName === "BUTTON" && n.textContent === "Commit").click(); await tick(); await tick();
  assert.deepEqual(commits, [[unc, "Fix a", "m"]]);
  assert.ok(box.textContent.includes(TIMED_OUT), "a commit the distro did not answer says so");
  assert.ok(!box.textContent.includes("The commit failed:"), "as its own sentence, not as git's words");
  source("Branch").click(); await tick(); await tick();
  assert.ok(ws.element.textContent.includes(NOT_CONNECTED), "Branch says why it could not be read");
  assert.ok(!ws.element.textContent.includes("The branch could not be read."));
  down = true;
  source("Uncommitted").click(); await tick(); await tick();
  assert.ok(ws.element.textContent.includes(NOT_CONNECTED), "and so does Uncommitted");
  assert.ok(!ws.element.textContent.includes("The folder's changes could not be read."));
}

// *Open in* for a folder inside a distro: the folder goes to the app as it is named, the app picks
// the editor's own way for WSL; a failure that is the distro's shows its sentence.
{
  const unc = "\\\\wsl.localhost\\Ubuntu\\home\\dev\\app";
  const opened = [];
  let fail = null;
  const openIn = createOpenIn({ found: async () => [{ id: "vscode", name: "VS Code" }], open: async (...a) => { opened.push(a); if (fail) throw fail; } });
  await tick();
  const button = openIn.button(() => unc);
  button.querySelector(".open-in-main").click(); await tick();
  assert.deepEqual(opened.at(-1), ["vscode", unc, null]);
  const NO_PATH = "This file is in a WSL distro and has no path Windows can open.";
  fail = NO_PATH;
  button.querySelector(".open-in-main").click(); await tick(); await tick();
  assert.equal(button.querySelector(".open-in-note").textContent, NO_PATH);
  fail = "boom";
  button.querySelector(".open-in-main").click(); await tick(); await tick();
  assert.equal(button.querySelector(".open-in-note").textContent, "Could not open it in VS Code.");
}

console.log("check-workspace-bar: repository, branch, worktrees, Chat here and New worktree; Open in remembers the editor; the branch's pull request with its checks dot; Create pull request only through a preview; Commit all only after a confirmation over a fresh read and never over a cut diff, Push only after a confirmation and again for commits ahead; Project instructions read and saved per folder, never before they are read, a worktree's kept for its repository; project actions kept, shown and run only on a click, three in the bar and the rest in a menu; a repository's actions file only proposes, as a diff accepted with a click; a folder inside a WSL distro names its distro, keeps its spelling for worktrees, Changes, commit and Open in, and says in one sentence when its distro cannot be asked");
