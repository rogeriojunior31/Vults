// The UI's own pages over a stand-in Tauri runtime (demo-tauri.js) and the demo world (fixtures.js),
// both inlined first in every page; shots.mjs photographs them. Nothing reaches the app or the network.
import { createServer } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = new URL(".", import.meta.url);
const root = fileURLToPath(new URL("../../ui/", import.meta.url));
// Every command gets an answer of its declared type unless a fixture gives one: an unanswered read
// (null) makes some panels retry forever.
function defaults() {
  const src = readFileSync(root + "src/bridge.ts", "utf8"), out = {};
  for (const m of src.matchAll(/invoke<((?:[^<>]|<[^<>]*>)*)>\(\s*"([a-z_:|]+)"/g)) {
    const [, type, cmd] = m, t = type.trim();
    out[cmd] = /\[\]$|^Array</.test(t) ? [] : t === "boolean" ? false : t === "number" ? 0 : t === "string" ? "" : null;
  }
  return out;
}
const server = await createServer({
  root, configFile: false, logLevel: "warn", server: { host: "127.0.0.1", port: 1430, strictPort: true },
  plugins: [{ name: "demo", transformIndexHtml: (html) => html.replace("<head>", `<head><script>${readFileSync(new URL("demo-tauri.js", here), "utf8")}; window.__demo.defaults = ${JSON.stringify(defaults())};</script><script>${readFileSync(new URL("fixtures.js", here), "utf8")}</script>`) }],
});
await server.listen(); console.log("demo server on 1430");
