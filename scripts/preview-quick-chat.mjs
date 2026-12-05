// Builds Quick's real chat panel (island CSS, ChatPanel, its Markdown) inside the island's frame,
// with a stand-in backend and a realistic conversation, so the transcript can be looked at in a
// browser without the app: a design review aid, not a test.
//   node scripts/preview-quick-chat.mjs <out-dir>
// then open <out-dir>/quick-chat.html?state=<thread|running|ask|empty>&theme=<dark|light|…>,
// or shoot it with a headless Chromium. Nothing here reaches the network or the real app.
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "vite";

const out = resolve(process.argv[2] ?? "preview-quick-chat");
mkdirSync(out, { recursive: true });
const ui = fileURLToPath(new URL("../ui/", import.meta.url));
const src = (path) => JSON.stringify(join(ui, "src", path).replaceAll("\\", "/"));

const ENTRY = `
import ${src("island/island.css")};
import { ChatPanel } from ${src("island/chat.ts")};
import { applyTheme } from ${src("theme.ts")};
import { OPEN_ZOOM } from ${src("island/geometry.ts")};

const query = new URLSearchParams(location.search);
const state = query.get("state") ?? "thread";
applyTheme(query.get("theme") ?? "dark");

const backend = {
  send: async () => {}, decide: () => {}, stop: () => {}, reset: async (p) => p ?? "claude",
  models: async () => [{ id: "claude-opus-5-5", label: "Opus 5.5" }, { id: "claude-sonnet-5-5", label: "Sonnet 5.5" }],
  pick: async () => ({ claude: { model: "claude-opus-5-5", effort: "high" } }), setPick: async () => {},
  conversations: async () => [], open: async () => { throw new Error("no"); }, rename: async () => {}, remove: async () => false,
  keyboard: () => {}, engines: async () => ({ claude: "signed-in", codex: "installed", acp: [] }),
  recentFolders: async () => [], skills: async () => [], openNest: () => {}, openSettings: () => {}, chooseFiles: async () => ({ generation: 0, to: "nest", copied: [], refused: [], folders: [] }),
};

const min = 60000, now = Date.now();
const read = (id, path, output) => ({ id, tool: "Read", detail: path, ok: true, output });
const activityA = {
  reasoning: "The user wants to know why the island's chat scrolls past the composer. Look at fitContents and the CSS height variable first.",
  tools: [
    read("t1", "ui/src/island/chat.ts", "2541  fitContents(): void {\\n2542    this.sizeMentions();\\n2543    if (!this.compact || !this.element.isConnected) return;"),
    { id: "t2", tool: "Grep", detail: "--chat-content-height", ok: true, output: "ui/src/island/chat.ts:2549\\nui/src/island/island.css:3478" },
    read("t3", "ui/src/island/island.css"),
    { id: "t4", tool: "Edit", detail: "ui/src/island/island.css", ok: true, diff: "@@ ui/src/island/island.css\\n #island .chat .composer { flex: none; }\\n-#island .chat .log-box { flex: 0 1 auto; height: var(--chat-content-height, 0px); }\\n+#island .chat .log-box { flex: 0 1 auto; height: var(--chat-content-height, 0px); min-height: 0; }\\n+#island .chat.has-messages .log-box { min-height: 40px; }" },
    { id: "t5", tool: "Bash", detail: "node scripts/check-island-geometry.mjs", ok: true, output: "island geometry: 14 checks passed" },
  ],
  decisions: [{ tool: "Bash", target: "node scripts/check-island-geometry.mjs", answer: "allow", by: "human" }],
  truncated: false,
};
const replyA = [
  "The log box had no \`min-height: 0\`, so in a flex column it refused to shrink below its content and pushed the composer out of the island.",
  "",
  "**What changed**",
  "",
  "- \`.log-box\` can now shrink: \`min-height: 0\`.",
  "- With messages it keeps at least **40 px**, so a short window still shows one line of the reply.",
  "",
  "\`\`\`css",
  "#island .chat .log-box { flex: 0 1 auto; min-height: 0; }",
  "#island .chat.has-messages .log-box { min-height: 40px; }",
  "\`\`\`",
  "",
  "The geometry check passes. Want me to run the other island checks too?",
].join("\\n");
const lines = [
  { who: "you", text: "Why does the chat push the composer out of the island when a reply gets long?", files: [], ms: now - 12 * min },
  { who: "activity", text: JSON.stringify(activityA), files: [] },
  { who: "zeca", text: replyA, files: [], ms: now - 11 * min },
  { who: "you", text: "Yes, run them all, and tell me if any fails.", files: ["C:/Users/me/Vults/ui/src/island/island.css"], ms: now - 2 * min },
];

const conversation = {
  busy: false, partial: "", waiting: [], provider: "claude", label: "Claude", folder: "C:/Users/me/Projects/Vults",
  started: true, model: "claude-opus-5-5", effort: "high", lines: state === "empty" ? [] : lines,
};
if (state === "thread") conversation.lines.push({ who: "activity", text: JSON.stringify({ reasoning: "", tools: [
  { id: "u1", tool: "Bash", detail: "node scripts/check-chat-thread.mjs", ok: true, output: "chat thread: ok" },
  { id: "u2", tool: "Bash", detail: "node scripts/check-chat-queue.mjs", ok: false, output: "AssertionError: queued message did not return on Stop\\n    at scripts/check-chat-queue.mjs:88:10" },
], decisions: [], truncated: false }), files: [] }, { who: "zeca", text: "One check fails: \`check-chat-queue.mjs\` says a queued message did not come back to the composer on **Stop**. The other one passes.", files: [], ms: now - min });
if (state === "running" || state === "ask") {
  conversation.busy = true;
  conversation.activity = { reasoning: "Run the checks one by one.", tools: [
    { id: "r1", tool: "Bash", detail: "node scripts/check-chat-thread.mjs", ok: true, output: "chat thread: ok" },
    { id: "r2", tool: "Bash", detail: "node scripts/check-chat-queue.mjs", ok: null },
  ], decisions: [], truncated: false, plan: [
    { text: "Run the chat checks", status: "in_progress" }, { text: "Report failures", status: "pending" } ] };
  conversation.partial = state === "running" ? "Running the chat checks now. The thread check passed;" : "";
  if (state === "ask") conversation.waiting = [{ id: "p1", tool: "Bash", target: "rm -rf ui/dist && npm run build", full: "rm -rf ui/dist && npm run build", outside: null, description: "Rebuild the UI from scratch", always: true }];
}

const panel = new ChatPanel(backend, () => panel.fitContents(), { window: "island" });
panel.setEnabled?.(true);
panel.setKeys?.({ allow: "Meta+Y", deny: "Meta+N" });
const perch = document.createElement("div");
perch.className = "perch chatting";
perch.innerHTML = '<span class="glow"></span><canvas width="56" height="56"></canvas>';
panel.perchSlot.append(perch);
const main = Object.assign(document.createElement("div"), { className: "main" });
main.append(panel.element);
const header = Object.assign(document.createElement("div"), { className: "header-slot" });
header.innerHTML = '<div class="preview-header">Quick · Chat</div>';
const inner = Object.assign(document.createElement("div"), { className: "layer inner on" });
inner.style.setProperty("zoom", String(OPEN_ZOOM));
inner.append(header, main);
const island = document.getElementById("island");
island.classList.add("is-open");
island.append(inner);
panel.toggle(true);
panel.load(conversation);
const size = () => {
  panel.fitContents();
  const r = inner.getBoundingClientRect();
  island.style.width = Math.ceil(r.width) + "px";
  island.style.height = Math.ceil(r.height) + "px";
};
size(); setTimeout(size, 50); setTimeout(size, 300);
// ?open=1 opens every disclosure; ?scroll=<px> scrolls the transcript from its top.
setTimeout(() => {
  if (query.get("open")) for (const d of panel.element.querySelectorAll("details")) d.open = true;
  size();
  const log = panel.element.querySelector(".log");
  if (log && query.has("scroll")) log.scrollTop = Number(query.get("scroll"));
}, 400);
`;

const tmp = join(out, ".entry");
mkdirSync(tmp, { recursive: true });
writeFileSync(join(tmp, "entry.ts"), ENTRY);
await build({
  configFile: false, root: ui, logLevel: "warn", base: "./",
  build: { outDir: join(out, "assets"), emptyOutDir: true, cssCodeSplit: false,
    lib: { entry: join(tmp, "entry.ts"), formats: ["es"], fileName: () => "quick-chat.js" } },
});
const css = readdirSync(join(out, "assets")).filter(f => f.endsWith(".css")).map(f => readFileSync(join(out, "assets", f), "utf8")).join("\n");
// Inlined: a module script from file:// is refused by the browser.
const js = readFileSync(join(out, "assets", "quick-chat.js"), "utf8").replaceAll("</script", "<\\/script");
writeFileSync(join(out, "quick-chat.html"), `<!doctype html><html lang="en"><head><meta charset="UTF-8">
<style>${css}</style><style>.preview-header{height:28px;display:flex;align-items:center;padding:0 8px;color:var(--fg-dim);font-size:12px;border-bottom:1px solid var(--border)}
#island{transition:none}</style></head>
<body><main id="island"></main><script type="module">${js}</script></body></html>`);
console.log(`preview-quick-chat: ${out}`);
