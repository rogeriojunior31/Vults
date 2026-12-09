// Verifies CHAT-6: Settings Rows v2, Restore defaults diff preview, Diff Viewer v2
// (stacked vs side-by-side, ignore whitespace, recent commits, review chips),
// combined Commit, push & PR with default-branch guard, and rebindable Nest shortcuts with `when`.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const nodes = (node) => [node, ...node.children.flatMap(nodes)];

class Element {
  children = [];
  listeners = {};
  attributes = {};
  dataset = {};
  style = { setProperty() {} };
  className = "";
  value = "";
  checked = false;
  type = "";
  open = false;
  disabled = false;
  hidden = false;
  rows = 2;
  title = "";
  tabIndex = 0;
  constructor(tag) {
    this.tagName = tag.toUpperCase();
  }
  classList = {
    contains: (name) => this.className.split(/\s+/).includes(name),
    add: (name) => { if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim(); },
    remove: (name) => { this.className = this.className.split(/\s+/).filter((v) => v !== name).join(" "); },
    toggle: (name, on = !this.classList.contains(name)) => this.classList[on ? "add" : "remove"](name),
  };
  set textContent(text) {
    this.children = [];
    this.text = text ?? "";
  }
  get textContent() {
    return (this.text ?? "") + this.children.map((n) => n.textContent).join("");
  }
  append(...children) {
    for (const n of children) {
      if (n === null || n === undefined) continue;
      const c = typeof n === "string" ? Object.assign(new Element("#text"), { text: n }) : n;
      c.remove();
      c.parentElement = this;
      this.children.push(c);
      if (this.tagName === "SELECT" && c.tagName === "OPTION" && (c.selected || this.children.length === 1)) {
        this.value = c.value;
      }
    }
  }
  prepend(...children) {
    this.replaceChildren(...children, ...this.children);
  }
  replaceChildren(...children) {
    this.text = "";
    for (const c of this.children) c.parentElement = null;
    this.children = [];
    this.append(...children);
  }
  remove() {
    if (this.parentElement) {
      this.parentElement.children = this.parentElement.children.filter((n) => n !== this);
      this.parentElement = null;
    }
  }
  before(...children) { this.parentElement?.append(...children); }
  after(...children) { this.parentElement?.append(...children); }
  insertBefore(node, ref) {
    const idx = this.children.indexOf(ref);
    if (idx === -1) return this.append(node);
    node.remove();
    node.parentElement = this;
    this.children.splice(idx, 0, node);
  }
  contains(node) { return nodes(this).includes(node); }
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
      const [tag, ...classes] = plain.split(".");
      return (!tag || this.tagName === tag.toUpperCase()) && classes.every((c) => this.classList.contains(c));
    });
  }
  querySelectorAll(selector) { return nodes(this).slice(1).filter((n) => n.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  removeAttribute(name) { delete this.attributes[name]; }
  toggleAttribute(name, on) { if (on) this.setAttribute(name, ""); else this.removeAttribute(name); }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; }
  addEventListener(name, fn) { (this.listeners[name] ??= []).push(fn); }
  dispatchEvent(event) { this.fire(event.type, event); return true; }
  fire(name, event = {}) {
    for (const fn of this.listeners[name] ?? []) {
      fn({ target: this, preventDefault() {}, stopPropagation() {}, ...event });
    }
  }
  click() { if (!this.disabled) this.fire("click"); }
  focus() { globalThis.document.activeElement = this; }
  get isConnected() { return this === globalThis.document.body || !!this.parentElement?.isConnected; }
}

const stored = new Map();
globalThis.document = {
  body: new Element("body"),
  documentElement: new Element("html"),
  activeElement: null,
  createElement: (tag) => new Element(tag),
  createElementNS: (_ns, tag) => new Element(tag),
  createTextNode: (text) => Object.assign(new Element("#text"), { text }),
  addEventListener() {},
  getElementById: () => null,
};
globalThis.window = globalThis;
globalThis.localStorage = {
  getItem: (k) => stored.get(k) ?? null,
  setItem: (k, v) => stored.set(k, v),
};
Object.defineProperty(globalThis, "navigator", {
  value: { language: "en-US", languages: ["en-US"], userAgent: "Mozilla/5.0 (X11; Linux x86_64)" },
  configurable: true,
});

const uiRoot = fileURLToPath(new URL("../ui/", import.meta.url));
const load = async (relEntry) => {
  const bundles = await build({
    configFile: false,
    root: uiRoot,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      lib: { entry: `${uiRoot}${relEntry}`, formats: ["es"] },
    },
  });
  const chunk = bundles[0].output.find((p) => p.type === "chunk");
  return import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`);
};

const tick = () => new Promise((r) => setImmediate(r));

// 1. Settings Rows v2: reset button, Overridden in project badge, and uniform lockedReason.
{
  const pieces = await load("src/surfaces/settings/pieces.ts");
  const { setDefaults, withDefault, toggle, row } = pieces;
  setDefaults({ sounds: true, flock: "brazil" });

  const patches = [];
  const jumped = [];
  const changedToggle = toggle(withDefault("sounds", false), async (on) => {
    patches.push({ field: "sounds", value: on });
  });
  const rowChanged = row("Play sounds", "8-bit blips.", changedToggle, {
    projectOverride: { projects: ["/repo/a", "/repo/b"], onJump: () => jumped.push("projects") },
  });
  document.body.append(rowChanged);

  const resetBtn = rowChanged.querySelector(".reset-default");
  assert.ok(resetBtn && !resetBtn.hidden, "Per-row reset button is visible when value differs from default");
  const badge = rowChanged.querySelector(".project-override");
  assert.ok(badge, "Overridden in project badge renders when projectOverride is active");
  assert.equal(badge.textContent, "Overridden in 2 projects");
  badge.click();
  assert.deepEqual(jumped, ["projects"], "Clicking Overridden in project badge jumps to Settings -> Projects");

  resetBtn.click();
  await tick();
  assert.deepEqual(patches, [{ field: "sounds", value: true }], "Per-row reset updates the setting back to default");
  assert.equal(resetBtn.hidden, true, "Reset button hides once value matches default");

  // Custom reset option + lockedReason.
  const customPatches = [];
  const customBtn = document.createElement("button");
  customBtn.textContent = "Action";
  const lockedRow = row("Volume", "Sound volume.", customBtn, {
    lockedReason: "Turn on Play sounds to adjust volume.",
    reset: {
      field: "flock",
      current: "world",
      apply: async () => { customPatches.push({ field: "flock", value: "brazil" }); },
    },
  });
  assert.ok(lockedRow.classList.contains("row-locked"), "Locked row carries uniform row-locked class");
  assert.equal(customBtn.disabled, true, "Interactive control inside locked row is disabled");
  assert.equal(customBtn.getAttribute("aria-disabled"), "true", "Locked control has aria-disabled=true");
  assert.equal(customBtn.title, "Turn on Play sounds to adjust volume.", "Locked control carries lock-reason tooltip");
  assert.equal(lockedRow.querySelector(".row-lock")?.textContent, "Turn on Play sounds to adjust volume.");
  assert.equal(lockedRow.querySelector(".reset-default")?.disabled, true, "Reset button is also disabled when row is locked");
  console.log("check-settings-diff-v2: SettingsRow reset, project-override badge, and lockedReason verified");
}

// 2. Restore defaults: diff preview table and confirmation-only patching.
{
  const { createRestoreDefaults, diffSettings } = await load("src/surfaces/settings/restore-defaults.ts");
  const defaults = {
    sounds: true,
    volume: 50,
    theme: "dark",
    chatEngine: null,
    dictationCommands: true,
    dictationStyle: "natural",
    dictationWriteIn: null,
    dictationSessionsEnglish: false,
    labs: {},
  };
  let current = { ...defaults };
  const applied = [];
  const rd = createRestoreDefaults({
    current: async () => current,
    defaults: async () => defaults,
    apply: async (p) => { applied.push(p); },
  });

  // Matching defaults: reports Everything already matches the defaults.
  rd.element.querySelector("[data-restore-defaults-trigger]").click();
  await tick(); await tick();
  assert.ok(rd.element.textContent.includes("Everything already matches the defaults."));
  assert.equal(applied.length, 0);

  // Differing settings: previews diff table without writing until user clicks Restore defaults.
  current = { ...defaults, sounds: false, volume: 80, chatEngine: "codex", labs: { wsl: true } };
  assert.equal(diffSettings(current, defaults).length, 4);
  rd.reset();
  rd.element.querySelector("[data-restore-defaults-trigger]").click();
  await tick(); await tick();
  const rows = rd.element.querySelector(".restore-defaults-table")?.querySelector("tbody")?.querySelectorAll("tr") ?? [];
  assert.equal(rows.length, 4, "Diff preview table lists every differing setting");
  assert.ok(rd.element.textContent.includes("Play sounds"));
  assert.ok(rd.element.textContent.includes("80%"), "volume reads with its unit");
  // Values read as the Settings pages name them, never JSON or raw ids.
  const shownDiff = diffSettings({ ...current, theme: "light", presence: "quiet", usageKeepDays: 90, dictationStyle: "polished", dictationWriteIn: "es" },
    { ...defaults, presence: "island", usageKeepDays: 30 });
  const shown = Object.fromEntries(shownDiff.map((e) => [e.id, [e.currentValue, e.defaultValue]]));
  assert.deepEqual(shown.chatEngine, ["Codex", "The last one used"]);
  assert.deepEqual(shown.theme, ["Light", "Dark"]);
  assert.deepEqual(shown.presence, ["Quiet", "Island"]);
  assert.deepEqual(shown.usageKeepDays, ["90 days", "30 days"]);
  assert.ok(!shown.dictationStyleOptions[0].includes("polished") && !shown.dictationStyleOptions[0].includes("{"), "style options read as words");
  const lab = shownDiff.find((e) => e.id === "lab:wsl");
  assert.ok(lab && !lab.label.includes("wsl"), "a Lab reads with its own name");
  assert.equal(applied.length, 0, "Zero patches applied before clicking Restore defaults");

  assert.equal(rd.element.querySelectorAll("button").find((b) => b.textContent === "Restore 0 settings")?.disabled, true, "Nothing is picked until the person picks it");
  rd.element.querySelector("[data-restore-pick-all]").click();
  rd.element.querySelectorAll("button").find((b) => b.textContent === "Restore defaults").click();
  await tick(); await tick();
  assert.deepEqual(
    applied,
    [
      { field: "sounds", value: true },
      { field: "volume", value: 50 },
      { field: "chatEngine", value: null },
      { field: "lab", value: { id: "wsl", on: false } },
    ],
    "Restore defaults applies exact SettingsPatch payloads after confirmation",
  );
  assert.ok(rd.element.textContent.includes("Restored 4 settings to defaults."));
  // Undo puts back exactly what the restore replaced.
  applied.length = 0;
  rd.element.querySelectorAll("button").find((b) => b.textContent === "Undo").click();
  await tick(); await tick();
  assert.deepEqual(
    applied,
    [
      { field: "sounds", value: false },
      { field: "volume", value: 80 },
      { field: "chatEngine", value: "codex" },
      { field: "lab", value: { id: "wsl", on: true } },
    ],
    "Undo applies the replaced values",
  );
  assert.ok(rd.element.textContent.includes("Put back 4 settings."));
  console.log("check-settings-diff-v2: Restore defaults diff preview and patch apply verified");
}

// 3. Diff Viewer v2: side-by-side vs stacked, ignore whitespace, recent commits, and review chips.
{
  const { createWorkspace } = await load("src/surfaces/nest/workspace.ts");
  const { buildSplitRows, numberLines } = await load("src/surfaces/nest/diff-viewer.ts");

  // Pure split rows verification.
  const split = buildSplitRows(numberLines("@@ -10,3 +10,3 @@\n ctx\n-old\n+new\n end"));
  assert.equal(split[0].kind, "hunk");
  assert.equal(split[1].left.line, 10);
  assert.equal(split[1].right.line, 10);
  assert.equal(split[2].left.kind, "del");
  assert.equal(split[2].right.kind, "add");
  assert.equal(split[2].left.text, "-old");
  assert.equal(split[2].right.text, "+new");

  const drafted = [];
  const chips = [];
  const diffReads = [];
  const sampleDiff = {
    files: [{ path: "src/app.ts", added: 1, removed: 1, hunks: [{ old_start: 4, new_start: 4, lines: [" keep", "-oldLine", "+newLine"] }] }],
    cut: false,
  };
  const ws = createWorkspace(
    new Element("div"),
    () => ({
      workFolder: () => "/repo",
      changes: () => [],
      canLeave: () => true,
      reference() {},
      draft: (t) => drafted.push(t),
      findPaths: async () => [],
    }),
    null,
    {
      read: async () => ({ diff: sampleDiff, mark: "m1" }),
      commit: async () => "abc123",
      branch: async () => ({ base: "main", ahead: 1, diff: sampleDiff }),
      commits: async () => [
        { sha: "1111111111111111111111111111111111111111", shortSha: "1111111", subject: "Fix bug", author: "Dev", timestamp: 1700000000 },
      ],
      diffV2: async (_folder, source, ignoreWs) => {
        diffReads.push({ source, ignoreWs });
        return {
          diff: ignoreWs ? { files: [], cut: false } : sampleDiff,
          mark: ignoreWs ? null : "m1",
          base: null,
          ahead: null,
          commit: typeof source === "object" ? { sha: source.commit, shortSha: "1111111", subject: "Fix bug", author: "Dev", timestamp: 1700000000 } : null,
        };
      },
    },
    null,
    null,
    null,
    (chip) => { chips.push(chip); drafted.push(chip.snippet); },
  );

  ws.show("changes");
  ws.element.querySelectorAll("button").find((b) => b.textContent === "Uncommitted").click();
  await tick(); await tick();

  // Toggle Side-by-side layout.
  ws.element.querySelectorAll("button").find((b) => b.textContent === "Side-by-side").click();
  await tick();
  assert.ok(ws.element.querySelector(".diff-split"), "Side-by-side mode renders two-column .diff-split view");
  assert.equal(ws.element.querySelectorAll(".diff-split-row").length, 2);

  // Click Comment hunk to add a review chip into Chat composer.
  ws.element.querySelector(".diff-hunk-comment").click();
  assert.equal(chips.length, 1, "Comment hunk adds a review chip");
  assert.equal(chips[0].label, "src/app.ts:4-5");
  assert.ok(drafted[0].includes("+newLine"));

  // Toggle Stacked back.
  ws.element.querySelectorAll("button").find((b) => b.textContent === "Stacked").click();
  await tick();
  assert.ok(ws.element.querySelector(".diff-lines"), "Stacked mode renders unified .diff-lines view");

  // Select recent commit & toggle Ignore whitespace.
  const commitSelect = ws.element.querySelector(".workspace-commits-select");
  assert.ok(commitSelect.querySelectorAll("option").length === 2, "Recent commits dropdown populated");
  commitSelect.value = "1111111111111111111111111111111111111111";
  commitSelect.fire("change");
  await tick(); await tick();
  assert.ok(ws.element.textContent.includes("1111111 · Fix bug"), "Per-commit diff displays commit header");

  ws.element.querySelector(".workspace-ws-toggle").click();
  await tick(); await tick();
  assert.equal(diffReads.at(-1).ignoreWs, true, "Ignore whitespace passes ignoreWhitespace=true");
  assert.ok(ws.element.textContent.includes("No file changes shown for this commit."));
  console.log("check-settings-diff-v2: Diff Viewer v2 stacked/split, ignore whitespace, commits, and review chips verified");
}

// 4. Combined Commit, push & PR with explicit disabled reasons and default-branch push guard.
{
  const { createGitShip, gitShipLabel } = await load("src/surfaces/nest/git-ship.ts");
  // The button says what a click does now, as the dialog will.
  const shipping = { folder: "/r", isRepo: true, branch: "feat/x", githubRepo: "o/r", ahead: 0, uncommittedCount: 2, cut: false, replying: false, githubSignedIn: true };
  assert.equal(gitShipLabel(shipping, true), "Commit, push & PR…");
  assert.equal(gitShipLabel({ ...shipping, openPrNumber: 4 }, true), "Commit & push…", "an open PR is not opened again");
  assert.equal(gitShipLabel(shipping, false), "Commit & push…", "no PR without a way to open one");
  assert.equal(gitShipLabel({ ...shipping, uncommittedCount: 0, ahead: 1 }, true), "Push & create PR…");
  assert.equal(gitShipLabel({ ...shipping, uncommittedCount: 0, ahead: 1, githubRepo: null }, true), "Push…");
  const calls = [];
  let branchNow = "main";
  const ship = createGitShip({
    review: () => calls.push(["review"]),
    commit: async (f, m, k) => { calls.push(["commit", f, m, k]); return "deadbee"; },
    isDefaultBranch: async (_f, b) => ({ defaultBranch: "main", isDefault: b === "main" }),
    createBranch: async (f, b) => { calls.push(["createBranch", f, b]); branchNow = b; return b; },
    push: async (f, b) => { calls.push(["push", f, b]); },
    proposePr: async (act) => { calls.push(["proposePr", act]); return { id: 77, login: "dev" }; },
    confirmPr: async (id) => { calls.push(["confirmPr", id]); return { pullRequest: { number: 88 } }; },
  });

  // Disabled state explains why.
  ship.update({ folder: null, isRepo: false, branch: null, githubRepo: null, ahead: 0, uncommittedCount: 0, cut: false, replying: false, githubSignedIn: false });
  assert.equal(ship.element.querySelector(".git-ship-trigger").disabled, true);
  assert.ok(ship.element.querySelector(".git-ship-why").textContent.includes("Choose a project folder first."));

  ship.update({ folder: "/repo", isRepo: true, branch: "main", githubRepo: "me/app", ahead: 0, uncommittedCount: 0, cut: false, replying: false, githubSignedIn: true });
  assert.ok(ship.element.querySelector(".git-ship-why").textContent.includes("Nothing uncommitted or ahead to push."));

  // Uncommitted changes nobody reviewed (Ignore whitespace withholds the mark): nothing to commit against.
  const base = { folder: "/repo", isRepo: true, branch: branchNow, githubRepo: "me/app", ahead: 0, uncommittedCount: 1, cut: false, replying: false, githubSignedIn: false };
  ship.update({ ...base, seenMark: null, seenWhy: "Ignore whitespace hides some changes, so nothing is committed from this list. Review every change, then commit." });
  ship.element.querySelector(".git-ship-trigger").click();
  await tick(); await tick();
  const dialog = ship.element.querySelector(".git-ship-dialog");
  assert.equal(dialog.getAttribute("aria-modal"), "true", "the dialog is modal");
  assert.ok(ship.element.textContent.includes("Ignore whitespace hides some changes"), "no seen mark says why");
  assert.equal(ship.element.querySelectorAll("button").find((b) => b.textContent === "Continue…").disabled, true, "Continue waits for a reviewed diff");
  assert.equal(ship.element.querySelector("textarea"), null, "no message box before there is a reviewed list");
  ship.element.querySelectorAll("button").find((b) => b.textContent === "Review the changes").click();
  assert.deepEqual(calls, [["review"]], "Review the changes asks Changes to show every change");
  calls.length = 0;

  // Changes shows the uncommitted diff with its mark: the dialog lists those files and commits against it.
  ship.update({ ...base, seenMark: "mark-1", seenFiles: ["a.ts"] });
  assert.ok(ship.element.textContent.includes("1 uncommitted file will be committed."), "one file reads as one file");
  assert.ok(ship.element.querySelector(".git-ship-files").textContent.includes("a.ts"), "the dialog lists the files it commits");
  assert.ok(ship.element.textContent.includes("gh is not signed in"), "PR step explicitly states why gh is unavailable");
  const msg = ship.element.querySelector("textarea");
  msg.focus();
  msg.value = "Add feature";
  msg.fire("input");
  // A view update while typing leaves the field in place, with the focus.
  ship.update({ ...base, seenMark: "mark-1", seenFiles: ["a.ts"] });
  assert.equal(ship.element.querySelector("textarea"), msg, "an update does not rebuild the message box");
  assert.equal(document.activeElement, msg, "typing keeps focus across updates");
  // Escape closes it, and a fresh open starts again.
  dialog.fire("keydown", { key: "Escape" });
  assert.equal(dialog.hidden, true, "Escape closes the dialog");
  ship.element.querySelector(".git-ship-trigger").click();
  await tick(); await tick();
  const msg2 = ship.element.querySelector("textarea");
  msg2.value = "Add feature";
  msg2.fire("input");
  ship.element.querySelectorAll("button").find((b) => b.textContent === "Continue…").click();
  await tick();

  assert.ok(ship.element.querySelector(".git-ship-guard"), "Default-branch push guard pauses before pushing to main");
  assert.ok(ship.element.querySelectorAll("button").some((b) => b.textContent === "Create a new branch…"));
  assert.ok(ship.element.querySelectorAll("button").some((b) => b.textContent === "Push to main anyway"));
  assert.equal(calls.length, 0, "Zero writes before choosing branch & confirming");

  // Take recommended Create a new branch… path.
  const bInput = ship.element.querySelector(".git-ship-branch-input");
  bInput.value = "feat/add-feature";
  bInput.fire("input");
  ship.element.querySelectorAll("button").find((b) => b.textContent === "Create a new branch…").click();
  await tick(); await tick();
  assert.deepEqual(calls, [["createBranch", "/repo", "feat/add-feature"]]);

  // Files changed since the dialog opened: Confirm waits for a new review.
  ship.update({ ...base, branch: "feat/add-feature", seenMark: "mark-2", seenFiles: ["a.ts", "b.ts"] });
  assert.equal(ship.element.querySelectorAll("button").find((b) => b.textContent === "Confirm & run").disabled, true, "a changed folder blocks the commit");
  assert.ok(ship.element.textContent.includes("The files changed since you opened this."));
  ship.update({ ...base, branch: "feat/add-feature", seenMark: "mark-1", seenFiles: ["a.ts"] });
  assert.ok(ship.element.textContent.includes("Commit 1 file: Add feature"), "one file, one sentence");

  // Now Confirm & run executes commit (with seen mark) and push.
  ship.element.querySelectorAll("button").find((b) => b.textContent === "Confirm & run").click();
  await tick(); await tick();
  assert.deepEqual(calls.slice(1), [
    ["commit", "/repo", "Add feature", "mark-1"],
    ["push", "/repo", "feat/add-feature"],
  ]);
  assert.ok(ship.element.textContent.includes("Committed deadbee."));
  assert.ok(ship.element.textContent.includes("Pushed feat/add-feature."));
  console.log("check-settings-diff-v2: Commit, push & PR disabled hints, seen-mark safety, and default-branch guard verified");
}

// 5. Rebindable Nest shortcuts with `when` context & conflict detection.
{
  const {
    evaluateWhen,
    contextsCanOverlap,
    findShortcutConflicts,
    saveNestShortcuts,
    matchNestShortcut,
    createNestShortcutsSection,
    needsModifier,
  } = await load("src/surfaces/nest/shortcuts.ts");

  assert.equal(evaluateWhen("composerFocus && !turnRunning", { composerFocus: true, turnRunning: false }), true);
  assert.equal(evaluateWhen("composerFocus && !turnRunning", { composerFocus: true, turnRunning: true }), false);
  assert.equal(evaluateWhen("!modalOpen && !inputFocus", { modalOpen: false, inputFocus: false }), true);
  assert.equal(evaluateWhen("cardPending && (!inputFocus || modalOpen)", { cardPending: true, inputFocus: false, modalOpen: false }), true);

  assert.equal(contextsCanOverlap("composerFocus && !turnRunning", "composerFocus && turnRunning"), false);
  assert.equal(contextsCanOverlap("!modalOpen", "chatTab && !modalOpen"), true);

  // Conflict detection rejects binding two overlapping shortcuts to the same combo.
  const bad = saveNestShortcuts({ palette: "Ctrl+N", "new-chat": "Ctrl+N" });
  assert.equal(bad.ok, false);
  assert.equal(bad.conflicts[0].combo, "Ctrl+N");
  assert.ok(findShortcutConflicts({ palette: "Ctrl+N", "new-chat": "Ctrl+N" }).length > 0);

  // Valid rebind persists and matches with `when` context.
  const good = saveNestShortcuts({ "toggle-changes": "Ctrl+Shift+C" });
  assert.equal(good.ok, true);
  const hit = matchNestShortcut(
    { key: "c", ctrlKey: true, metaKey: false, altKey: false, shiftKey: true },
    { chatTab: true, modalOpen: false },
  );
  assert.equal(hit?.id, "toggle-changes");
  const blocked = matchNestShortcut(
    { key: "c", ctrlKey: true, metaKey: false, altKey: false, shiftKey: true },
    { chatTab: false, modalOpen: false },
  );
  assert.equal(blocked, null, "Shortcut does not match when `when` context is false");

  // Settings UI section renders rows + restore default button.
  let repaints = 0;
  const sec = createNestShortcutsSection(() => { repaints++; });
  const rows = sec.rows();
  const changesRow = rows.find((r) => r.textContent.includes("Changes panel"));
  assert.ok(!changesRow?.textContent.includes("when:"), "the raw `when` expression is not shown");

  // A key that types needs Ctrl or Alt.
  assert.equal(needsModifier("K"), true);
  assert.equal(needsModifier("Shift+K"), true);
  assert.equal(needsModifier("Enter"), true);
  assert.equal(needsModifier("Tab"), true);
  assert.equal(needsModifier("Alt+P"), false);
  assert.equal(needsModifier("Escape"), false);

  // While typing in a field, a binding the field uses itself never fires; Ctrl+Shift+C still does.
  const typingHit = matchNestShortcut(
    { key: "c", ctrlKey: true, metaKey: false, altKey: false, shiftKey: true },
    { chatTab: true, modalOpen: false, inputFocus: true },
  );
  assert.equal(typingHit?.id, "toggle-changes");
  assert.equal(saveNestShortcuts({ "toggle-changes": "Ctrl+Z" }).ok, true);
  assert.equal(matchNestShortcut(
    { key: "z", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
    { chatTab: true, modalOpen: false, inputFocus: true },
  ), null, "Ctrl+Z in a field stays the field's undo");
  saveNestShortcuts({ "toggle-changes": "Ctrl+Shift+C" });
  const resetBtn = changesRow?.querySelector(".reset-default");
  assert.ok(resetBtn && !resetBtn.hidden, "Customized Nest shortcut offers per-row Restore default");
  resetBtn.click();
  assert.equal(repaints, 1);

  // Restoring a default another action took now says why.
  assert.equal(saveNestShortcuts({ "toggle-changes": "Ctrl+Shift+C", palette: "Ctrl+Shift+D" }).ok, true);
  const taken = sec.rows().find((r) => r.textContent.includes("Changes panel"));
  taken.querySelector(".reset-default").click();
  assert.ok(sec.rows().some((r) => r.textContent.includes("Could not restore Ctrl+Shift+D")), "a conflicting reset explains itself");
  console.log("check-settings-diff-v2: Nest shortcuts when-context evaluator, conflict detection, and rebinding verified");
}
