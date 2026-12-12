# Inlines the scripts into index.html (the published page) and act.html (the actions' frames).
cd "$(dirname "$0")"
awk 'FNR==1{f++} f==1{core=core $0 "\n"; next} f==2{anim=anim $0 "\n"; next} f>=3&&FILENAME~/.js$/{act=act $0 "\n"; next} /\/\*CORE\*\//{printf "%s", core; next} /\/\*ANIM\*\//{printf "%s%s", anim, act; next} {print}' core.js anim.js weapons.js actions.js moves.js idles.js era1-more.js cleric.js knight.js pyro.js hunter.js sentinel.js astromancer.js colossus.js juggernaut.js headsman.js warden.js forgemaster.js warchief.js era2-more.js flock.js transform.js crypt.js necro.js lich.js revenant.js banshee.js reaver.js keeper.js guns.js gunkit.js mobster.js slinger.js cardsharp.js punk.js kingpin.js marksman.js techno.js techkit.js cyborg.js wing.js engineer.js pilot.js ronin.js savant.js finish.js page.html > index.html
{ echo '<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;background:#0d0e10;color:#9a9aa6;font:11px system-ui;padding:8px}.r{display:flex;flex-wrap:wrap;gap:3px;margin-bottom:8px}canvas{image-rendering:pixelated;background:#141518}</style></head><body><div id="root"></div><script>'
  cat core.js anim.js weapons.js actions.js moves.js idles.js era1-more.js cleric.js knight.js pyro.js hunter.js sentinel.js astromancer.js colossus.js juggernaut.js headsman.js warden.js forgemaster.js warchief.js era2-more.js flock.js transform.js finish.js
  cat <<'JS'
const S = +(new URLSearchParams(location.search).get("s") ?? 4), root = document.getElementById("root"), FR = new URLSearchParams(location.search).get("f");
const CLIP = new URLSearchParams(location.search).get("c") ?? "action";
const war = WARRIORS[+(new URLSearchParams(location.search).get("w") ?? 0)];
const r = document.createElement("div"); r.className = "r";
const { signature, ...own } = clipSetOf(war), set = { action: signature, ...own }, shown = Object.hasOwn(set, CLIP) ? set[CLIP] : set.action;
shown.frames.filter((_, i) => !FR || FR.split(",").includes(String(i))).forEach((f, i) => {
  useSize(war); const c = document.createElement("canvas"); const cw = shown.cw ?? Math.round(AW * (war.k ?? 1)); c.width = cw * S; c.height = CH * S;
  const ctx = c.getContext("2d"), px = render(war, f, i % 2, cw);
  for (let p = 0; p < px.length; p++) if (px[p]) { ctx.fillStyle = px[p]; ctx.fillRect((p % cw) * S, Math.floor(p / cw) * S, S, S); }
  r.appendChild(c);
});
root.appendChild(r);
root.insertAdjacentHTML("beforeend", `<pre id="check" style="white-space:pre-wrap;color:#fff">${weaponLine(war, set) || "no weapon"}</pre>`);
JS
  echo '</script></body></html>'; } > act.html
# The new eras' previews (crypt.html, guns.html, techno.html).
node eras.mjs
