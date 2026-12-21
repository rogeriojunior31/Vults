// Minimal DevTools-protocol driver over a headless Chromium: open(url, w, h) -> { send, ev, shot, close }.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

// CHROME, else Playwright's Chromium, else one on the PATH.
function chrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const roots = [join(process.env.LOCALAPPDATA ?? "", "ms-playwright"), join(homedir(), ".cache/ms-playwright"), join(homedir(), "Library/Caches/ms-playwright")];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const dir of fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse())
      for (const bin of ["chrome-win64/chrome.exe", "chrome-linux64/chrome", "chrome-linux/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"])
        if (fs.existsSync(join(root, dir, bin))) return join(root, dir, bin);
  }
  return "chromium";
}
const CHROME = chrome();
const PORT = 9333;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let proc;
export async function launch() {
  proc = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, "--user-data-dir=" + join(tmpdir(), "vults-shots-chrome"), "--hide-scrollbars", "--force-color-profile=srgb", "--font-render-hinting=none", "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); return; } catch { await sleep(200); } }
  throw new Error("chromium did not start");
}
export function quit() { proc?.kill(); }
export async function open(url, width, height, scale = 1) {
  const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const wait = new Map(); const errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
 };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (wait.has(i)) { wait.delete(i); r({ result: { result: { value: `TIMEOUT ${method}` } } }); } }, 15000); });
  await send("Runtime.enable"); await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  await send("Page.navigate", { url }); await sleep(2500);
  const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
  const shot = async (file, clip) => { const r = await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); fs.writeFileSync(file, Buffer.from(r.result.data, "base64")); return file; };
  return { send, ev, shot, errors, close: () => { ws.close(); return fetch(`http://127.0.0.1:${PORT}/json/close/${t.id}`); } };
}
