// The README's pictures: the real island, Nest and Settings over the demo world (fixtures.js), in
// a headless Chromium. Start `node scripts/readme-shots/serve.mjs`, then
//   node scripts/readme-shots/shots.mjs [out-dir]   (default docs/assets)
// Needs a Chromium (CHROME, or Playwright's) and ffmpeg for the GIFs.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { launch, open, quit, sleep } from "./cdp.mjs";

const OUT = resolve(process.argv[2] ?? join(import.meta.dirname, "../../docs/assets"));
const ONLY = process.env.ONLY?.split(",");
const BASE = "http://127.0.0.1:1430/";
// A dark desktop behind the island, so it reads as a bar hanging from the top of the screen.
const WALL = "radial-gradient(ellipse 80% 140% at 50% 0%, #2b3550 0%, #1a1f30 45%, #101320 100%)";
const CURSOR = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><path d="M3 2l14 9-6.2 1.2L14 19l-2.6 1.2-3.1-6.8L3 18z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
mkdirSync(OUT, { recursive: true });

const want = (name) => !ONLY || ONLY.includes(name);
const rect = async (p, sel) => JSON.parse(await p.ev(`const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(n=>n.getClientRects().length);if(!e)return "null";const r=e.getBoundingClientRect();return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height})`));
const shown = async (p, sel) => { for (let i = 0; i < 40; i++) { if (await rect(p, sel)) return; await sleep(150); } throw new Error(`never shown: ${sel}`); };

// A drawn pointer that glides to an element and clicks it for real.
async function pointer(p) {
  await p.ev(`const c=document.createElement('div');c.id='demo-cursor';c.innerHTML=${JSON.stringify(CURSOR)};
    Object.assign(c.style,{position:'fixed',left:'0',top:'0',zIndex:2147483647,pointerEvents:'none',transition:'transform .7s cubic-bezier(.3,.7,.2,1)',transform:'translate(-40px,-40px)'});
    document.documentElement.append(c)`);
}
async function moveTo(p, x, y) { await p.ev(`document.getElementById('demo-cursor').style.transform='translate(${x}px,${y}px)'`); }
async function clickOn(p, sel, { glide = 750 } = {}) {
  await shown(p, sel);
  const r = await rect(p, sel); const x = Math.round(r.x + r.w / 2), y = Math.round(r.y + r.h / 2);
  await moveTo(p, x - 3, y - 2); await sleep(glide);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
}

// Frames at a steady pace while `script` runs, then a GIF through ffmpeg's two-pass palette.
async function record(p, file, clip, script, { fps = 12, width } = {}) {
  const dir = join(tmpdir(), `vults-gif-${Date.now()}`); mkdirSync(dir, { recursive: true });
  const frames = []; let running = true;
  const loop = (async () => {
    while (running) {
      const t = Date.now();
      const r = await p.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } });
      if (r.result?.data) frames.push({ t, data: r.result.data });
      await sleep(Math.max(0, 1000 / fps - (Date.now() - t)));
    }
  })();
  await script(); running = false; await loop;
  const list = frames.map((f, i) => { const name = `f${String(i).padStart(4, "0")}.png`; writeFileSync(join(dir, name), Buffer.from(f.data, "base64"));
    const next = frames[i + 1]?.t ?? f.t + 1500; return `file '${name}'\nduration ${((next - f.t) / 1000).toFixed(3)}`; });
  writeFileSync(join(dir, "list.txt"), list.join("\n") + `\nfile 'f${String(frames.length - 1).padStart(4, "0")}.png'\n`);
  const scale = width ? `scale=${width}:-1:flags=lanczos,` : "";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"),
    "-vf", `fps=${fps},${scale}split[a][b];[a]palettegen=max_colors=192:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    "-loop", "0", join(OUT, file)]);
  rmSync(dir, { recursive: true, force: true });
  console.log("saved", file, `${frames.length} frames`);
}

async function islandPage(query) {
  const p = await open(`${BASE}index.html?${query}`, 880, 640, 2);
  await p.ev(`document.documentElement.style.background=${JSON.stringify(WALL)};document.body.style.background='transparent'`);
  await sleep(800);
  return p;
}
// The island with the wallpaper around it: `side` px each side, `below` px under it.
const islandClip = async (p, side, below) => { const b = await rect(p, "#island"); return { x: b.x - side, y: 0, width: b.w + side * 2, height: b.y + b.h + below }; };
const save = async (p, name, clip) => { await p.shot(join(OUT, name), clip); console.log("saved", name); };

await launch();
try {
  if (want("island-mini") || want("island-quick") || want("island-session")) {
    const p = await islandPage("flock=api,docs,mobile,data");
    await p.ev("__demo.emit('shortcut','fold')"); await sleep(5000);
    if (want("island-mini")) await save(p, "island-mini.png", await islandClip(p, 150, 40));
    await clickOn(p, "#island", { glide: 0 }); await sleep(5000);
    await p.ev("document.activeElement?.blur()");
    if (want("island-quick")) await save(p, "island-quick.png", await islandClip(p, 40, 40));
    if (want("island-session")) {
      await clickOn(p, ".habitat-bird.working", { glide: 0 }); await sleep(2500);
      await save(p, "island-session.png", await islandClip(p, 40, 40));
    }
    await p.close();
  }
  if (want("island-approval")) {
    const p = await islandPage("flock=api,shop,docs,mobile,data");
    await sleep(5000);
    await save(p, "island-approval.png", await islandClip(p, 40, 40));
    await p.close();
  }
  if (want("island-tour")) {
    const p = await islandPage("flock=api,docs,mobile,data");
    await p.ev("__demo.emit('shortcut','fold')"); await sleep(5000);
    // Retina capture, scaled to a README-friendly GIF.
    await p.send("Emulation.setDeviceMetricsOverride", { width: 880, height: 640, deviceScaleFactor: 1, mobile: false });
    await pointer(p); await moveTo(p, 600, 220); await sleep(300);
    await record(p, "island-tour.gif", { x: 160, y: 0, width: 560, height: 560 }, async () => {
      await sleep(1600);
      await clickOn(p, "#island"); await sleep(2600);
      await moveTo(p, 600, 380); await sleep(500);
      // Codex asks to push: the card opens the island.
      await p.ev(`const v=structuredClone(__demo.view);const s=__demo.sessions;v.sessions=[s.api,s.shop,s.docs,s.mobile,s.data];
        v.approval=__demo.approval;v.front={agent:'codex',id:'s-shop',machine:'local'};v.attention='needs-you';__demo.set(v)`);
      await sleep(2600);
      await clickOn(p, "#island button.btn.primary.armable"); await sleep(300);
      await p.ev(`const v=structuredClone(__demo.view);v.approval=null;v.front=null;v.attention='info';
        v.sessions=v.sessions.map(x=>x.id==='s-shop'?{...x,status:'working',attention:'info',card:false,waiting:false,request:null,activity:'run',step:'git push origin checkout-redesign'}:x);__demo.set(v)`);
      await sleep(2400);
      await moveTo(p, 760, 600); await sleep(400);
      await p.ev("__demo.emit('shortcut','fold')"); await sleep(1800);
    });
    await p.close();
  }
  // The guides' island pictures: the same world, one state each.
  const FAILED = `const v=structuredClone(__demo.view);v.sessions=v.sessions.map(x=>x.id==='s-mobile'?{...x,status:'failed',attention:'failed',
    note:'Rate limit reached; resets at 14:00.'}:x.id==='s-docs'?{...x,status:'approval',attention:'needs-you',skipped:true,activity:'run',step:'npm run build'}:x);`;
  const ASKED = `v.inbox=[{level:'needs-you',source:{kind:'request',request:'r-docs',session:{agent:'opencode',id:'s-docs',machine:'local'},tool:'Bash',
    target:'npm run build',description:'Build the site',question:false,skipped:true}},{level:'failed',source:{kind:'session',session:{agent:'claude',id:'s-mobile',machine:'local'}}}];`;
  const quick = async (query, setup = "") => {
    const p = await islandPage(query);
    if (setup) await p.ev(setup);
    await sleep(1500); await clickOn(p, "#island", { glide: 0 }); await sleep(7000);
    await p.ev("document.activeElement?.blur()");
    return p;
  };
  if (want("island-busy-flock") || want("island-now")) {
    const p = await quick("card=0", FAILED + ASKED + "__demo.set(v)");
    if (want("island-busy-flock")) await save(p, "island-busy-flock.png", await islandClip(p, 40, 40));
    if (want("island-now")) { await clickOn(p, '#island button.tab[title="Now"]', { glide: 0 }); await sleep(1500); await save(p, "island-now.png", await islandClip(p, 40, 40)); }
    await p.close();
  }
  if (want("island-compact-flock")) {
    const p = await islandPage("card=0");
    await p.ev(FAILED + "__demo.set(v)"); await sleep(500);
    await p.ev("__demo.emit('shortcut','fold')"); await sleep(4000);
    await save(p, "island-compact-flock.png", await islandClip(p, 150, 40)); await p.close();
  }
  if (want("island-flock")) {
    const p = await quick("card=0", `const v=structuredClone(__demo.view);const w=['gyps-himalayensis','vultur','aegypius','torgos','gyps-fulvus'];
      v.sessions=v.sessions.map((x,i)=>({...x,species:w[i]}));__demo.set(v)`);
    await save(p, "island-flock.png", await islandClip(p, 40, 40)); await p.close();
  }
  if (want("island-question")) {
    const p = await islandPage("flock=api,docs,mobile,data");
    await p.ev(`const v=structuredClone(__demo.view);const a={...__demo.approval,request:'r-ask',agent:'claude',session:'s-api',project:'api-server',cwd:'/home/me/work/api-server',
      tool:'AskUserQuestion',target:'Which theme should the settings use by default?',description:null,full:null,risk:null,risk_line:null,queue:1,
      questions:[{header:'Theme',question:'Which theme should the settings use by default?',multi:false,options:[{label:'Dark',description:'The dark theme the island uses'},
        {label:'Light',description:'Light backgrounds, for bright rooms'},{label:'Follow the system',description:null}]},
        {header:'Font size',question:'Which text size should the settings start with?',multi:false,options:[{label:'Medium',description:null},{label:'Large',description:null}]}]};
      v.sessions=v.sessions.map(x=>x.id==='s-api'?{...x,status:'question',attention:'needs-you',card:true,waiting:true,request:'r-ask'}:x);
      v.approval=a;v.front={agent:'claude',id:'s-api',machine:'local'};v.attention='needs-you';__demo.set(v)`);
    await sleep(4000); await save(p, "island-question.png", await islandClip(p, 40, 40)); await p.close();
  }
  if (want("island-chat") || want("island-chat-permission")) {
    for (const [name, query] of [["island-chat", "card=0"], ["island-chat-permission", "card=0&wait=1"]]) {
      if (!want(name)) continue;
      const p = await quick(query);
      await clickOn(p, '#island button.tab[title="Chat"]', { glide: 0 }); await sleep(2500);
      await p.ev("document.activeElement?.blur()");
      await save(p, `${name}.png`, await islandClip(p, 40, 40)); await p.close();
    }
  }
  if (want("island-live-diff")) {
    const p = await quick("card=0&flock=api,docs,mobile,data");
    await clickOn(p, ".habitat-bird.working", { glide: 0 }); await sleep(2500);
    await clickOn(p, "#island .tick-diff", { glide: 0 }); await sleep(2000);
    await save(p, "island-live-diff.png", await islandClip(p, 40, 40)); await p.close();
  }
  if (want("island-usage-music")) {
    const p = await quick("card=0&music=1&flock=api,docs,mobile");
    await save(p, "island-usage-music.png", await islandClip(p, 40, 40)); await p.close();
  }
  for (const [name, path, w = 1600, h = 1000, scroll] of [["nest-connections-narrow", "nest.html?card=0#connections", 860, 900],
    ["nest-chat-approval", "nest.html?card=0&wait=1#chat"], ["nest-activity-cost", "nest.html?card=0#cost"],
    ["dictation-statistics", "nest.html?card=0#dictation-statistics"], ["voice-conversation", "nest.html?card=0#dictation-conversation"],
    ["dictation-diagnostics", "settings.html#about", 1600, 1000, "Dictation diagnostics"],
    ...["agents", "appearance", "approvals", "chat", "flock", "island", "tasks", "zeca"].map((pg) => [`settings-${pg}`, `settings.html#${pg}`]),
    ["settings-usage", "settings.html#activity"]]) {
    if (!want(name)) continue;
    const p = await open(`${BASE}${path}`, w, h);
    await sleep(4000);
    if (scroll) { await p.ev(`[...document.querySelectorAll('h2,h3')].find(e=>e.textContent.trim()===${JSON.stringify(scroll)})?.scrollIntoView({block:'start'})`); await sleep(800); }
    await save(p, `${name}.png`); await p.close();
  }
  for (const [name, hash, query] of [["nest-flock", "flock", ""], ["nest-chat", "chat", "card=0"], ["nest-connections", "connections", "card=0"],
    ["nest-activity", "week", "card=0"], ["nest-activity-plans", "plans", "card=0"], ["nest-dictation", "dictation", "card=0"]]) {
    if (!want(name)) continue;
    const p = await open(`${BASE}nest.html?${query}#${hash}`, 1600, 1000);
    await sleep(4000); await save(p, `${name}.png`); await p.close();
  }
  if (want("settings-general")) {
    const p = await open(`${BASE}settings.html#general`, 1600, 1000);
    await sleep(3000); await save(p, "settings-general.png"); await p.close();
  }
  if (want("nest-tour")) {
    const p = await open(`${BASE}nest.html?card=0#flock`, 1600, 1000);
    await sleep(4000); await pointer(p); await moveTo(p, 800, 500);
    await record(p, "nest-tour.gif", { x: 0, y: 0, width: 1600, height: 1000 }, async () => {
      await sleep(1800);
      for (const tab of ["chat", "connections", "activity"]) { await clickOn(p, `#nest-tab-${tab}, [data-tab="${tab}"]`); await sleep(2600); }
    }, { fps: 10, width: 1000 });
    await p.close();
  }
} finally { quit(); }
