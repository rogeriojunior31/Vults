# Inlines the scripts into index.html (the published page) and act.html (the actions' frames).
cd "$(dirname "$0")"
awk 'FNR==1{f++} f==1{core=core $0 "\n"; next} f==2{anim=anim $0 "\n"; next} f>=3&&FILENAME~/.js$/{act=act $0 "\n"; next} /\/\*CORE\*\//{printf "%s", core; next} /\/\*ANIM\*\//{printf "%s%s", anim, act; next} {print}' core.js anim.js weapons.js actions.js moves.js idles.js era1-more.js cleric.js knight.js pyro.js hunter.js sentinel.js astromancer.js colossus.js juggernaut.js headsman.js warden.js forgemaster.js warchief.js era2-more.js flock.js transform.js crypt.js necro.js lich.js revenant.js banshee.js reaver.js keeper.js guns.js gunkit.js mobster.js slinger.js cardsharp.js punk.js kingpin.js marksman.js techno.js techkit.js cyborg.js hacker.js engineer.js pilot.js ronin.js savant.js page.html > index.html
{ echo '<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;background:#0d0e10;color:#9a9aa6;font:11px system-ui;padding:8px}.r{display:flex;flex-wrap:wrap;gap:3px;margin-bottom:8px}canvas{image-rendering:pixelated;background:#141518}</style></head><body><div id="root"></div><script>'
  cat core.js anim.js weapons.js actions.js moves.js idles.js era1-more.js cleric.js knight.js pyro.js hunter.js sentinel.js astromancer.js colossus.js juggernaut.js headsman.js warden.js forgemaster.js warchief.js era2-more.js flock.js transform.js
  cat <<'JS'
const S = +(new URLSearchParams(location.search).get("s") ?? 4), root = document.getElementById("root"), FR = new URLSearchParams(location.search).get("f");
const CLIP = new URLSearchParams(location.search).get("c") ?? "action";
const war = WARRIORS[+(new URLSearchParams(location.search).get("w") ?? 0)];
const r = document.createElement("div"); r.className = "r";
(UNIQUE[war.name]?.[CLIP] ? UNIQUE[war.name][CLIP].frames : CLIP === "run" ? runFrames(RUN[war.name]) : CLIP === "idle" ? IDLE[war.name] : CLIP === "sleep" ? SLEEP[war.name] : CLIP === "approval" ? APPROVAL[war.name] : CLIP === "search" ? SEARCH[war.name] : CLIP === "fail" ? FAIL[war.name] : CLIP === "hello" ? HELLO[war.name] : CLIP === "done" ? DONE[war.name] : clips(ANIM[war.name])[CLIP] ? clips(ANIM[war.name])[CLIP].frames : ACTIONS[war.name]).filter((_, i) => !FR || FR.split(",").includes(String(i))).forEach((f, i) => {
  useSize(war); const c = document.createElement("canvas"); const cw = (UNIQUE[war.name]?.[CLIP]?.cw) ?? Math.round(AW * (war.k ?? 1)); c.width = cw * S; c.height = CH * S;
  const ctx = c.getContext("2d"), px = render(war, f, i % 2, cw);
  for (let p = 0; p < px.length; p++) if (px[p]) { ctx.fillStyle = px[p]; ctx.fillRect((p % cw) * S, Math.floor(p / cw) * S, S, S); }
  r.appendChild(c);
});
root.appendChild(r);
const set = { action: { frames: ACTIONS[war.name] }, run: { frames: runFrames(RUN[war.name]) }, done: { frames: DONE[war.name] }, ...clips(ANIM[war.name]), idle: { frames: IDLE[war.name] }, sleep: { frames: SLEEP[war.name] }, approval: { frames: APPROVAL[war.name] }, search: { frames: SEARCH[war.name] }, fail: { frames: FAIL[war.name] }, hello: { frames: HELLO[war.name] }, ...(UNIQUE[war.name] ?? {}) };
root.insertAdjacentHTML("beforeend", `<pre id="check" style="white-space:pre-wrap;color:#fff">${weaponLine(war, set) || "no weapon"}</pre>`);
JS
  echo '</script></body></html>'; } > act.html
# The new eras' previews (crypt.html, guns.html, techno.html).
node eras.mjs
