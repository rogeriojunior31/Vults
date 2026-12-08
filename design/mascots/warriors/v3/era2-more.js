// The Brutes' newer clips: plan, subagent and web, written straight in their 40 x 48 grid (after
// bigger(), so none of it is scaled). Each keeps his own world: thunder, ice, the gallows, the grave bell.
{
  const NAME = "Thunderfist Colossus";
  const BOLT = "#fff1a8", ZAP = "#ffd25a", SCORCH = "#3a3a44", CLOUD = "#6e6d7a", CLOUD2 = "#a4a3b0", RAIN = "#7cc4ff";
  // A lightning bolt from (x, y0) down to (x, y1), kinked every 3 px.
  const strike = (x, y0, y1) => ["dots", BOLT, ...Array.from({ length: y1 - y0 + 1 }, (_, i) => { const o = [0, 1, 2, 1][Math.floor(i / 3) % 4]; return [x + o, y0 + i, x + o + 1, y0 + i]; }).flat()];
  const SPOTS = [40, 42, 44];
  const cloud = (x, y, rain) => [...pix(x, y, ["..cCc....", ".cCCCcCc.", "cCCCCCCCc", ".ccccccc."], { c: CLOUD, C: CLOUD2 }), ...(rain ? [["dots", RAIN, x + 1, y + 5, x + 4, y + 6, x + 7, y + 5]] : [])];
  Object.assign(UNIQUE[NAME], {
    // Planning: he calls three small strikes down where the fight will be, one after another, and the
    // scorch marks stay.
    plan: { loop: true, frames: [1, 2, 3, 3].map((n, k) => ({
      head: [1, 1], recolor: { e: BOLT, E: BOLT }, glow: 1,
      vfx: [...(k < 3 ? [strike(SPOTS[n - 1], 30, 46)] : []), ["dots", SCORCH, ...SPOTS.slice(0, k < 3 ? n - 1 : 3).flatMap((x) => [x - 1, 47, x, 47, x + 1, 47])],
        ...(k < 3 ? [["dots", ZAP, SPOTS[n - 1] - 1, 47, SPOTS[n - 1] + 1, 47]] : [])],
      lamp: k < 3 ? { x: SPOTS[n - 1], y: 44, r: 10, c: "#ffd25a" } : null, ms: k === 3 ? 500 : 220,
    })) },
    // A helper: a little thundercloud comes off his fist and drifts away, raining as it goes.
    subagent: { loop: true, frames: [
      { gear: [0, -2], vfx: [["dots", BOLT, 34, 2, 36, 1]], ms: 200 },
      { vfx: cloud(32, -2, false), ms: 160 },
      { vfx: cloud(34, -5, true), ms: 160 },
      { vfx: cloud(36, -7, false), ms: 160 },
      { vfx: [...cloud(37, -8, true), strike(41, -3, 8)], lamp: { x: 43, y: 0, r: 8, c: "#ffd25a" }, ms: 160 },
      { head: [1, -1], ms: 300 },
    ] },
    // The web: the right fist goes up and a bolt leaves it for the sky; far off, the sky answers.
    web: { loop: true, frames: [
      { gear: [0, -3], ms: 200 },
      { gear: [0, -3], vfx: [strike(34, -8, 2)], lamp: { x: 34, y: -2, r: 12, c: "#ffd25a" }, recolor: { e: BOLT, E: BOLT }, glow: 1, ms: 120 },
      { gear: [0, -3], vfx: [["dots", ZAP, 34, -8, 35, -6]], ms: 200 },
      { head: [1, -1], ms: 260 },
      { head: [1, -1], vfx: [strike(43, -8, 8)], lamp: { x: 43, y: 0, r: 10, c: "#ffd25a" }, ms: 120 },
      { head: [1, -1], fx: [["star", 40, -6, BOLT]], ms: 360 },
      { ms: 200 },
    ] },
  });
}

{
  const NAME = "Avalanche Juggernaut";
  const ICE = "#a8e0ff", ICE2 = "#e8fffa", SNOW = "#f4f6fa", SNOWD = "#c8d0dc";
  const shard = (x, y, c = ICE) => ["dots", c, x, y, x, y + 1, x + 1, y + 1, x, y + 2];
  const ARROW = [[4, -2], [10, -4], [16, -5], [22, -4], [28, -2], [25, -5], [26, 0]];
  const BALLS = [["sS", "ss"], [".s.", "sSs", ".s."], [".ss.", "sSSs", "sSSs", ".ss."]];
  const ball = (x, r) => pix(x, 48 - BALLS[r - 1].length, BALLS[r - 1], { s: SNOWD, S: SNOW });
  Object.assign(UNIQUE[NAME], {
    // Planning: ice shards hang in the air above him, one by one, and form an arrow: that way.
    plan: { loop: true, frames: [2, 3, 4, 5, 7, 7].map((n, k) => ({
      head: [1, -1], vfx: ARROW.slice(0, n).map(([x, y], i) => shard(x, y, i === n - 1 && k < 5 ? ICE2 : ICE)),
      recolor: k === 5 ? { E: ICE2 } : {}, glow: k === 5 ? 1 : 0, ms: k === 4 ? 400 : 220,
    })) },
    // A helper: a snowball rolls off his boot and away, getting bigger as it goes.
    subagent: { loop: true, frames: [
      { head: [-1, 1], vfx: ball(12, 1), ms: 200 },
      { head: [-1, 1], vfx: ball(9, 1), ms: 160 },
      { head: [-1, 1], vfx: ball(6, 2), ms: 160 },
      { head: [-1, 1], vfx: [...ball(3, 2), ["dots", SNOWD, 8, 47, 10, 46]], ms: 160 },
      { head: [-1, 1], vfx: [...ball(0, 3), ["dots", SNOWD, 6, 47]], ms: 200 },
      { ms: 300 },
    ] },
    // The web: a plume of frost breath goes straight up as a signal; snow comes back down.
    web: { loop: true, frames: [
      { head: [0, -1], ms: 200 },
      { head: [0, -1], vfx: [["dots", ICE2, 17, -1, 18, -3, 17, -5]], ms: 140 },
      { head: [0, -1], vfx: [["dots", ICE2, 18, -3, 17, -5, 18, -7], ["dots", ICE, 17, -1, 19, -2]], ms: 140 },
      { head: [0, -1], vfx: [["burst", 18, -6, 3, ICE]], ms: 200 },
      { vfx: [["dots", SNOW, 6, -2, 14, 0, 26, -3, 32, 1, 21, 2]], ms: 220 },
      { vfx: [["dots", SNOW, 6, 2, 14, 4, 26, 1, 32, 5, 21, 6]], recolor: { E: ICE2 }, glow: 1, ms: 300 },
      { ms: 200 },
    ] },
  });
}

{
  const NAME = "Gallows Headsman";
  const CHALK = "#d8d0c0", CROW = "#7a7690", CROW2 = "#3a3846", MOON = "#e8f0ff";
  const TALLY = [[40, 40, 40, 46], [42, 40, 42, 46], [44, 40, 44, 46], [39, 45, 45, 41]];
  Object.assign(UNIQUE[NAME], {
    // Planning: he counts the day's work in chalk on the ground, three strokes and the one across.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => ({
      head: [1, 2], vfx: TALLY.slice(0, n).map(([a, b, c, d]) => ["trail", a, b, c, d, CHALK]).concat([["dots", CHALK, ...TALLY.slice(0, n).flatMap(([a, b, c, d]) => [a, b, c, d])]]),
      recolor: k === 4 ? { E: "#ff4a3a" } : {}, glow: k === 4 ? 1 : 0, ms: k === 3 ? 420 : 240,
    })) },
    // A helper: a crow comes down to his shoulder, listens, and flies off with the word.
    subagent: { loop: true, frames: [
      { vfx: flap(30, -6, true, CROW, CROW2), ms: 160 },
      { vfx: flap(26, 2, false, CROW, CROW2), ms: 160 },
      { head: [1, 0], vfx: flap(23, 8, false, CROW, CROW2), ms: 400 },
      { head: [1, 0], vfx: flap(28, 2, true, CROW, CROW2), ms: 140 },
      { vfx: flap(34, -4, false, CROW, CROW2), ms: 140 },
      { vfx: flap(38, -8, true, CROW, CROW2), ms: 140 },
      { ms: 300 },
    ] },
    // The web: the axe goes up and its blade flashes the moon at someone far off; a flash answers.
    web: { loop: true, frames: [
      { gear: [0, -2], ms: 220 },
      { gear: [0, -2], fx: [["star", 37, 4, MOON]], lamp: { x: 37, y: 6, r: 8, c: "#c8d8ff" }, ms: 160 },
      { gear: [0, -2], vfx: [["trail", 38, 5, 45, -2, MOON]], ms: 140 },
      { head: [1, -1], ms: 300 },
      { head: [1, -1], fx: [["star", 42, -6, MOON]], ms: 200 },
      { head: [1, -1], recolor: { E: "#ff4a3a" }, glow: 1, ms: 300 },
      { ms: 200 },
    ] },
  });
}

{
  const NAME = "Gravebell Warden";
  const STONE = "#7a7a84", STONE2 = "#a4a4ae", GHOST = "#e8fffa", GHOSTD = "#8ac8c0", MOSS = "#5a7a4a";
  const grave = (x, y) => pix(x, y, [".s.", "sSs", "sSs", "sss"], { s: STONE, S: STONE2 });
  const GRAVES = [[40, 38], [43, 38], [40, 44], [43, 44]];
  const ghost = (x, y, k) => pix(x, y, [".gg.", "gGGg", "gGGg", k ? "g.g." : ".g.g"], { g: GHOSTD, G: GHOST });
  Object.assign(UNIQUE[NAME], {
    // Planning: the graves of the yard rise in their rows, one by one, the last one marked fresh.
    plan: { loop: true, frames: [1, 2, 3, 4, 4].map((n, k) => ({
      head: [1, 2], vfx: [...GRAVES.slice(0, n).flatMap(([x, y]) => grave(x, y)), ...(k === 4 ? [["dots", MOSS, 43, 47, 45, 47]] : [])],
      recolor: k === 4 ? { e: GHOST } : {}, glow: k === 4 ? 1 : 0, ms: k === 3 ? 400 : 260,
    })) },
    // A helper: a ghost slips out of the great bell and drifts away to do his errand.
    subagent: { loop: true, frames: [
      { recolor: { e: GHOST }, glow: 1, ms: 200 },
      { vfx: ghost(4, 40, 0), ms: 180 },
      { vfx: ghost(3, 32, 1), ms: 180 },
      { vfx: ghost(2, 22, 0), ms: 180 },
      { vfx: ghost(1, 12, 1), ms: 180 },
      { vfx: ghost(1, 3, 0), ms: 180 },
      { head: [-1, -1], ms: 300 },
    ] },
    // The web: he rings the hand bell; its toll goes out in rings and an echo comes back.
    web: { loop: true, frames: [
      { gear: [1, 0], ms: 120 },
      { gear: [-1, 0], vfx: [["ring", 36, 9, 4, 3, GHOSTD, true]], ms: 140 },
      { gear: [1, 0], vfx: [["ring", 36, 9, 7, 5, GHOSTD, true]], ms: 140 },
      { vfx: [["ring", 36, 9, 10, 7, "#4a6a66", true]], ms: 200 },
      { head: [1, 0], vfx: [["arc", 50, 9, 8, 150, 210, GHOST, 1]], ms: 200 },
      { head: [1, 0], recolor: { e: GHOST }, glow: 1, vfx: [["arc", 50, 9, 6, 150, 210, GHOSTD, 1]], ms: 300 },
      { ms: 200 },
    ] },
  });
}
