// Builds the real Nest (Room) with a stand-in backend holding one realistic conversation, so the
// chat can be looked at in a browser without the app: a design review aid, not a test.
//   node scripts/preview-chat.mjs <out-dir>
// then open <out-dir>/nest.html#chat, or shoot it with a headless Chromium. Nothing here reaches
// the network or the real app.
import { fileURLToPath } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "vite";

const out = resolve(process.argv[2] ?? "preview-chat");
mkdirSync(out, { recursive: true });
const ui = fileURLToPath(new URL("../ui/", import.meta.url));

const MOCK = `
const now = Date.now();
const activity = (tools, reasoning = "") => JSON.stringify({ reasoning, tools, decisions: [], truncated: false });
const conversation = {
  generation: 1, busy: false, partial: "", waiting: [], provider: "claude", label: "Claude Code",
  folder: "/home/me/work/vults", started: true, model: "claude-opus-5-5", effort: "high",
  lines: [
    { who: "you", text: "The settings search doesn't find rows on the Dictation page. Can you look?", files: [], ms: now - 600000 },
    { who: "activity", text: activity([
      { id: "a", tool: "Grep", detail: "SETTINGS_INDEX in ui/src", ok: true },
      { id: "b", tool: "Read", detail: "ui/src/surfaces/settings/search.ts", ok: true },
      { id: "c", tool: "Bash", detail: "node scripts/check-settings-ui.mjs", ok: true, output: "check-settings-ui: settings search over 101 rows" },
    ], "The index is generated from the rendered pages; Dictation renders its sections on one page."), files: [], ms: now - 590000 },
    { who: "zeca", text: "Found it. The Dictation preferences render every section on **one page**, so the index tagged them all as \`dictationvoice\`.\\n\\nI changed the collector to read each row's section from its nearest \`data-dictation-section\`:\\n\\n\`\`\`ts\\nconst sectionOf = node => {\\n  for (let n = node; n; n = n.parentElement)\\n    if (n.dataset?.dictationSection) return \`dictation\${n.dataset.dictationSection}\`;\\n  return null;\\n};\\n\`\`\`\\n\\n- 31 Dictation rows now point at their own section\\n- The check fails if a translated row is missing", files: [], ms: now - 560000 },
    { who: "you", text: "Nice. Now make the jump button stop showing when I'm already at the bottom.", files: [], ms: now - 300000 },
    { who: "activity", text: activity([
      { id: "d", tool: "Edit", detail: "ui/src/island/chat.ts", ok: true, diff: "@@ ui/src/island/chat.ts\\n-    else this.jump.classList.add(\\"on\\");\\n+    this.jump.classList.toggle(\\"on\\", !this.atEnd());" },
      { id: "e", tool: "Bash", detail: "node scripts/check-chat-models.mjs", ok: true },
    ]), files: [], ms: now - 280000 },
    { who: "zeca", text: "Done. The button now shows only when the end is off screen, and following resumes once you stop scrolling.", files: [], ms: now - 260000 },
  ],
};
const settings = { theme: document.documentElement.dataset.theme || "dark", zeca: true, nativeChat: true, chatAccess: "ask", chatFallback: null,
  sounds: true, volume: 50, zecaSpecies: "atratus", zecaLook: "auto", flock: "brazil", visitors: true, presence: "island", lang: "en", language: null };
const fixtures = {
  appSettings: settings, conversationCurrent: conversation, chatDraft: { text: "", files: [], folder: "/home/me/work/vults", provider: "claude", generation: 1 },
  chatEngines: { claude: "signed-in", codex: "signed-in", acp: [] }, conversationList: [
    { id: 1, title: "Settings search misses Dictation", provider: "claude", label: "Claude Code", folder: "/home/me/work/vults", updatedMs: now - 260000, current: true },
    { id: 2, title: "Island geometry on KWin", provider: "codex", label: "Codex", folder: "/home/me/work/vults", updatedMs: now - 86400000, current: false } ],
  chatModels: [{ id: "claude-opus-5-5", label: "Opus", efforts: ["low", "medium", "high", "xhigh"] }, { id: "claude-sonnet-5-5", label: "Sonnet", efforts: ["low", "medium", "high"] }],
  chatPick: { model: "claude-opus-5-5", effort: "high" }, apiStatus: { ready: false, label: "API" },
  usage: [{ agent: "claude", minutes: 300, used_percent: 42, resets_at: Math.floor(now / 1000) + 7200 }],
  nestTabReady: "chat", nestIsFull: false, spendToday: { usd: 1.25, tokens: 120000, budget: 5, subscription: true },
  dictationStatus: null, nestUsage: { windows: [], days: [], roosts: [], budget: 5, subscription: true },
  voiceStatus: { ready: true, selected: "small", models: [], downloading: [], language: null, system: null },
};
window.__TAURI_INTERNALS__ = { invoke: async () => ({}), transformCallback: () => 0, metadata: { currentWindow: { label: "nest" }, currentWebview: { label: "nest" } } };
export const Bridge = new Proxy({}, { get: (_o, name) => {
  if (typeof name !== "string") return undefined;
  // Subscriptions resolve to their unlisten function, as Tauri's listen does.
  if (/^on[A-Z]/.test(name)) return () => Promise.resolve(() => {});
  return async () => (name in fixtures ? fixtures[name] : /^(list|load|read|chatPaths|chatRecent|chatSkills|roosts|agentProfiles|profiles)/.test(name) ? [] : {});
} });
`;

// Quick: the real ChatPanel in compact mode, inside the island's frame and CSS, at Quick's
// chat width (492 CSS px). A throwaway page in ui/, removed after the build.
const quickPage = join(ui, "preview-quick.html");
writeFileSync(quickPage, `<!doctype html><html lang="en"><head><meta charset="UTF-8" />
<link rel="stylesheet" href="/src/island/island.css" />
<style>body { margin: 0; background: #222; } #island { width: 492px; height: 520px; display: flex; flex-direction: column; } #island .main { display: flex; flex: 1; min-height: 0; }</style>
</head><body><main id="island" class="is-open"><div class="main"></div></main>
<script type="module">
import { ChatPanel } from "/src/island/chat.ts";
import { Bridge } from "/src/bridge.ts";
const chat = new ChatPanel({
  draft: Bridge.chatDraft, current: () => Bridge.conversationCurrent({ kind: "zeca" }), saveDraft: async () => {}, send: async () => {}, decide() {}, stop() {},
  reset: (provider, generation) => Bridge.conversationReset({ kind: "zeca" }, provider, generation), models: Bridge.chatModels, conversations: () => Bridge.conversationList({ kind: "zeca" }), open: (id, generation) => Bridge.conversationOpen({ kind: "zeca" }, id, generation),
  rename: async () => {}, remove: async () => true, pick: Bridge.chatPick, setPick: async () => {}, keyboard() {},
  setAccess: async () => {}, openSettings() {}, setNative: async () => {}, engines: Bridge.chatEngines, openNest() {},
  recentFolders: async () => ["/home/me/work/vults"], skills: async () => [],
}, () => {}, { window: "island" });
document.querySelector("#island .main").append(chat.element);
chat.toggle(true);
chat.setUsage([{ agent: "claude", minutes: 300, used_percent: 32, resets_at: Math.floor(Date.now() / 1000) + 7200 }]);
chat.setAccess(new URLSearchParams(location.search).get("access") ?? "full");
</script></body></html>`);
await build({
  configFile: false, root: ui, logLevel: "warn", base: "./",
  plugins: [{
    name: "chat-preview", enforce: "pre",
    // ?open=model (or access) opens that footer menu once the chat is drawn, for a look at it.
    transformIndexHtml: html => html.replace("</body>", `<script>setTimeout(() => {
      const which = new URLSearchParams(location.search).get("open");
      if (which) document.querySelector(".composer-foot .place." + which)?.click();
    }, 1500);</script></body>`),
    resolveId(id) {
      if (/\/bridge(?:\.ts)?$/.test(id)) return "\0preview-bridge";
      if (id === "@tauri-apps/api/app") return "\0preview-version";
    },
    load(id) {
      if (id === "\0preview-bridge") return MOCK;
      if (id === "\0preview-version") return 'export const getVersion = async () => "0.1.9";';
    },
  }],
  build: { outDir: out, emptyOutDir: true, minify: false, rollupOptions: { input: { nest: join(ui, "nest.html"), quick: quickPage } } },
});
rmSync(quickPage, { force: true });
writeFileSync(join(out, "README.txt"), "Open nest.html#chat (the Room) or preview-quick.html (Quick); <html data-theme> picks the theme.\n");
console.log(`preview-chat: ${out}`);
