// The first-run setup, in its own window: one step per feature, each used or not and set up in
// place, then the island. Every step can be skipped and Settings opens it again. It is a trusted
// page like Settings (`settings_page` in app/src/lib.rs), so an agent's config is written here
// only after its diff is shown and Write the file is clicked, as in Settings.
import { AGENTS as REGISTRY } from "../../agents";
import { Bridge, type ConnectorStatus, type Flock, type InstallAgent, type InstallPreview, type InstallStatus, type VoiceStatus } from "../../bridge";
import { brandMark } from "../../brands";
import { SPECIES, speciesSet } from "../../character/flock";
import { dress, LOOK_GROUPS } from "../../character/looks";
import { drawFrame, frameAt, type Clip, type SpriteSet } from "../../character/sprites";
import { perchOf } from "../../character/zeca";
import { CONNECTORS, connectorError } from "../../connectors";
import { el } from "../../dom";
import { failure } from "../../errors";
import { LANGUAGES, setLang, t, tk } from "../../i18n";
import { icon, type IconName } from "../../island/icons";
import { applyTheme, DEFAULT_THEME } from "../../theme";
import { VOICE_MODEL_LABELS } from "../../voice-command-readiness";
import { FLOCK_POOLS, FLOCKS } from "../settings/flock-pools";
import { diff, toggle } from "../settings/pieces";

type Step = "welcome" | "agents" | "zeca" | "flock" | "voice" | "connections" | "done";
const STEPS: { id: Step; title: string; icon: IconName }[] = [
  { id: "welcome", title: tk("Welcome"), icon: "star" },
  { id: "agents", title: tk("Agents"), icon: "terminal" },
  { id: "zeca", title: "Zeca", icon: "bird" },
  { id: "flock", title: tk("Flock"), icon: "flock" },
  { id: "voice", title: tk("Dictation"), icon: "mic" },
  { id: "connections", title: tk("Connections"), icon: "plug" },
  { id: "done", title: tk("All set"), icon: "check" },
];

const AGENTS = REGISTRY.filter((a) => a.setup !== "none" && a.setup !== "remove-only").map((a) => ({ kind: a.id as InstallAgent, name: a.name, plugin: a.setup === "plugin" }));
const LOOKS = LOOK_GROUPS.flatMap((g) => g.looks);

let step = 0;
let entered = -1;
const seen = new Set<Step>(["welcome"]);
let language: string | null = null;
let zeca = true, zecaSpecies = "atratus", zecaLook = "auto", flock: Flock = "brazil", visitors = true;
let sounds = true, autostart = false;
const agents = new Map<InstallAgent, { status: InstallStatus | null; pending: InstallPreview | null; message: { text: string; error: boolean } | null; busy: boolean }>(
  AGENTS.map((a) => [a.kind, { status: null, pending: null, message: null, busy: false }]),
);
let present: Set<string> | null = null;
let voice: VoiceStatus | null = null;
let dictation = true;
let voiceError: string | null = null;
let gpu: boolean | null = null;
const downloading = new Map<string, number>();
let heard: { id: string; phase: "recording" | "transcribing" | "done" | "failed"; text: string } | null = null;
let keys: Record<string, string> = {};
let connectors = new Map<string, ConnectorStatus>();

const root = document.getElementById("setup")!;

// ── Birds ─────────────────────────────────────────────────────────────────────

/** Canvases that animate while their step is shown: one timer repaints them all. */
let birds: { canvas: HTMLCanvasElement; set: () => SpriteSet; clip: () => Clip; scale: number; wire: number }[] = [];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
function paintBirds(): void {
  if (document.hidden) return;
  const now = performance.now();
  for (const b of birds) {
    const set = b.set(), ctx = b.canvas.getContext("2d")!;
    ctx.clearRect(0, 0, b.canvas.width, b.canvas.height);
    drawFrame(ctx, set, reduced ? b.clip().frames[0]! : frameAt(b.clip(), now), 10, b.wire - perchOf(set), b.scale);
  }
}
window.setInterval(paintBirds, 100);

/** A bird perched on a short wire, `scale` device pixels per cell. */
function bird(set: () => SpriteSet, clip: (s: SpriteSet) => Clip, scale: number, label: string): HTMLElement {
  const W = 44, WIRE = 36;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = (WIRE + 4) * scale;
  canvas.className = "setup-bird";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  birds.push({ canvas, set, clip: () => clip(set()), scale, wire: WIRE });
  return canvas;
}
const zecaSet = () => dress(speciesSet(zecaSpecies), !zecaLook || zecaLook === "auto" ? null : zecaLook);

// ── Pieces ────────────────────────────────────────────────────────────────────

function btn(text: string, onclick: () => void, kind: "" | "primary" | "quiet" = ""): HTMLButtonElement {
  return el("button", { class: `btn${kind ? ` ${kind}` : ""}`, text, onclick });
}
function badge(text: string, kind: "ok" | "warn" | "off" | "error"): HTMLElement {
  return el("span", { class: `badge ${kind}`, text });
}
/** A feature's own switch, at the head of its step. */
function feature(title: string, about: string, on: boolean, change: (on: boolean) => Promise<void>): HTMLElement {
  const control = toggle(on, change);
  control.setAttribute("aria-label", title);
  return el("label", { class: `setup-feature${on ? " on" : ""}` },
    el("span", { class: "setup-feature-text" }, el("strong", { text: title }), el("span", { text: about })),
    control);
}
function head(title: string, lede: string): HTMLElement[] {
  return [el("h1", { text: title }), el("p", { class: "lede", text: lede })];
}

// ── Welcome ───────────────────────────────────────────────────────────────────

function welcome(): HTMLElement[] {
  const choices: { code: string | null; name: string }[] = [{ code: null, name: t("System") }, ...LANGUAGES];
  const pills = el("div", { class: "setup-pills" }, ...choices.map((l) => {
    const b = el("button", { class: `setup-pill${l.code === language ? " on" : ""}`, text: l.name, onclick: async () => {
      if (l.code === language) return;
      await Bridge.setLanguage(l.code);
      language = l.code;
      render();
    } });
    b.setAttribute("aria-pressed", String(l.code === language));
    return b;
  }));
  pills.setAttribute("role", "group");
  pills.setAttribute("aria-label", t("Language"));
  return [
    el("div", { class: "setup-hero" }, bird(zecaSet, (s) => s.clips.hello ?? s.clips.idle, 6, t("Zeca, waving"))),
    el("h1", { class: "setup-hello", text: t("Hi, I'm Zeca") }),
    el("p", { class: "lede", text: t("My flock and I perch at the top of your screen, show what your coding agents are doing and ask you before they act. Let's set up what you'll use: a few steps, each one skippable.") }),
    el("h2", { class: "setup-label", text: t("Language") }),
    pills,
  ];
}

// ── Agents ────────────────────────────────────────────────────────────────────

async function readAgent(kind: InstallAgent): Promise<void> {
  const a = agents.get(kind)!;
  try {
    a.status = await Bridge.installStatus(kind);
  } catch (e) {
    a.message = { text: failure(t("Could not read this agent's setup."), e), error: true };
  }
  render();
}

async function review(kind: InstallAgent): Promise<void> {
  const a = agents.get(kind)!;
  a.message = null;
  a.busy = true;
  render();
  try {
    a.pending = await Bridge.installPreview(kind, true);
  } catch (e) {
    a.message = { text: failure(t("Could not prepare the review."), e), error: true };
  }
  a.busy = false;
  render();
}

async function write(kind: InstallAgent): Promise<void> {
  const a = agents.get(kind)!;
  const pending = a.pending;
  if (!pending) return;
  a.pending = null;
  a.busy = true;
  render();
  try {
    const backup = await Bridge.installApply(kind, true, pending.fingerprint);
    const done = AGENTS.find((x) => x.kind === kind)?.plugin ? t("Plugin installed.") : t("Hooks installed.");
    a.message = { text: backup ? t("{done} Backup: {path}", { done, path: backup }) : done, error: false };
  } catch (e) {
    a.message = { text: failure(t("Could not write the file."), e), error: true };
  }
  a.busy = false;
  await readAgent(kind);
}

function agentsStep(): HTMLElement[] {
  const here = AGENTS.filter((a) => present === null || present.has(a.kind) || agents.get(a.kind)?.status?.installed);
  const away = present ? AGENTS.filter((a) => !here.includes(a)) : [];
  const cards = here.map((a) => {
    const { status: s, pending, message, busy } = agents.get(a.kind)!;
    const connected = !!s?.installed && !s.outdated;
    const state = !s ? badge(t("Checking…"), "off")
      : s.error ? badge(t("Can't read"), "error")
      : s.installed ? s.outdated ? badge(t("Update available"), "warn") : badge(t("Connected"), "ok")
      : badge(t("Not connected yet"), "off");
    const action = !s || s.error || connected || pending ? null
      : btn(busy ? t("Preparing…") : s.installed ? t("Update") : t("Connect"), () => void review(a.kind), "primary");
    if (action && busy) action.disabled = true;
    const trust = s?.codex && s.installed && !s.codex.hooksDisabled && s.codex.untrusted > 0
      ? el("p", { class: "note warn", text: t("Codex runs only hooks you trust and turn on: open Codex, type /hooks and trust or turn on the {n} Vults hooks.", { n: s.codex.untrusted }) })
      : null;
    return el("section", { class: `setup-agent${pending ? " reviewing" : ""}` },
      el("div", { class: "setup-agent-head" },
        brandMark(a.kind, a.name, 22),
        el("strong", { text: a.name }),
        state,
        el("span", { class: "spacer" }),
        action),
      pending
        ? el("div", { class: "review" },
            el("p", { class: "review-title", text: t("This is what changes in {path}. A dated backup is kept.", { path: s?.configPath ?? a.name }) }),
            diff(pending.diff),
            el("div", { class: "actions" },
              btn(t("Cancel"), () => { agents.get(a.kind)!.pending = null; render(); }),
              btn(t("Write the file"), () => void write(a.kind), "primary")))
        : null,
      message ? el("p", { class: message.error ? "note error" : "note ok", text: message.text }) : null,
      trust);
  });
  return [
    ...head(t("Your agents"), t("Vults sees an agent's sessions through hooks in its settings. Connect the ones you use: you see what changes in the file before anything is written.")),
    present === null ? el("p", { class: "note", text: t("Checking this computer…") }) : null,
    present !== null && !here.length ? el("p", { class: "note", text: t("No coding agent found on this computer yet. Install one, then connect it in Settings, Agents.") }) : null,
    el("div", { class: "setup-agents" }, ...cards),
    away.length ? el("p", { class: "note setup-away", text: t("Not on this computer: {names}.", { names: away.map((a) => a.name).join(", ") }) }) : null,
  ].filter((x): x is HTMLElement => x !== null);
}

// ── Zeca ──────────────────────────────────────────────────────────────────────

function speciesCard(s: (typeof SPECIES)[number]): HTMLElement {
  const b = el("button", { class: `species${s.id === zecaSpecies ? " on" : ""}`, onclick: async () => {
    if (s.id === zecaSpecies) return;
    await Bridge.setZecaSpecies(s.id);
    zecaSpecies = s.id;
    render();
  } },
  bird(() => speciesSet(s.id), (set) => set.clips.idle, 2, ""),
  el("span", { class: "species-name", text: t(s.name) }),
  el("span", { class: "species-latin", text: s.latin }));
  b.setAttribute("aria-pressed", String(s.id === zecaSpecies));
  return b;
}

function zecaStep(): HTMLElement[] {
  const look = el("select", { class: "field" }, ...LOOKS.map((l) => {
    const o = el("option", { text: t(l.label) });
    o.value = l.value;
    o.selected = l.value === zecaLook;
    return o;
  }));
  look.addEventListener("change", async () => {
    const before = zecaLook;
    zecaLook = look.value;
    try { await Bridge.setZecaLook(look.value); } catch { zecaLook = before; render(); }
  });
  const current = SPECIES.find((x) => x.id === zecaSpecies);
  const others = SPECIES.filter((x) => x.family !== "new-world");
  const more = el("details", { class: "setup-more" },
    el("summary", { text: t("Vultures of Africa, Europe and Asia") }),
    el("div", { class: "species-grid" }, ...others.map(speciesCard)));
  // The one picked from the far list keeps it open.
  more.open = others.some((x) => x.id === zecaSpecies);
  return [
    ...head("Zeca", t("The bird who chats, listens and remembers. Choose who he is and how he looks.")),
    feature(t("Zeca and Chat"), t("Chats and listens. Off, Chat stops; the flock, cards and dictation keep working."), zeca, async (on) => {
      await Bridge.setZeca(on);
      zeca = on;
      render();
    }),
    ...(zeca
      ? [
          el("section", { class: "setup-zeca" },
            el("div", { class: "setup-zeca-portrait" }, bird(zecaSet, (x) => x.clips.idle, 4, t("Zeca, in the look you picked"))),
            el("div", { class: "setup-zeca-about" },
              el("strong", { class: "setup-zeca-name", text: "Zeca" }),
              current ? el("span", { class: "muted", text: `${t(current.name)} · ${current.latin}` }) : null,
              el("label", { class: "setup-look" }, el("span", { text: t("What he wears") }), look),
              el("span", { class: "muted", text: t("Only Zeca wears it; the flock keeps its feathers.") }))),
          el("h2", { class: "setup-label", text: t("Vultures of the Americas") }),
          el("div", { class: "species-grid" }, ...SPECIES.filter((x) => x.family === "new-world").map(speciesCard)),
          more,
        ]
      : []),
  ];
}

// ── The flock ─────────────────────────────────────────────────────────────────

function flockStep(): HTMLElement[] {
  const choices = el("div", { class: "setup-choices" }, ...FLOCKS.map((f) => {
    const pool = FLOCK_POOLS[f.value];
    const b = el("button", { class: `setup-choice${f.value === flock ? " on" : ""}`, onclick: async () => {
      if (f.value === flock) return;
      await Bridge.setFlock(f.value);
      flock = f.value;
      render();
    } },
    el("strong", { text: t(f.label) }),
    el("span", { class: "muted", text: t("{n} species", { n: pool.length }) }));
    b.setAttribute("aria-pressed", String(f.value === flock));
    return b;
  }));
  choices.setAttribute("role", "group");
  choices.setAttribute("aria-label", t("Flock"));
  const pool = FLOCK_POOLS[flock] ?? FLOCK_POOLS.brazil;
  const wire = el("ul", { class: "flock-birds setup-wire" }, ...pool.map((id) => {
    const x = SPECIES.find((y) => y.id === id);
    return el("li", { class: "flock-bird" }, bird(() => speciesSet(id), (set) => set.clips.idle, 2, ""), el("span", { class: "species-name", text: x ? t(x.name) : id }));
  }));
  wire.setAttribute("aria-label", t("Birds this flock draws from"));
  return [
    ...head(t("Flock"), t("Your sessions' birds: where they come from, and who drops by.")),
    choices,
    wire,
    el("p", { class: "note", text: t("{n} species, plus a king vulture once three sessions are on the wire.", { n: pool.length }) }),
    feature(t("Rare visitors"), t("Now and then a vulture from outside your flock crosses the sky once. It never lands."), visitors, async (on) => {
      await Bridge.setVisitors(on);
      visitors = on;
      render();
    }),
  ];
}

// ── Dictation ─────────────────────────────────────────────────────────────────

async function readVoice(): Promise<void> {
  try {
    voice = await Bridge.voiceStatus();
    for (const id of voice.downloading) if (!downloading.has(id)) downloading.set(id, 0);
    dictation = voice.ready || dictation;
  } catch (e) {
    voiceError = failure(t("Could not read the voice models."), e);
  }
  render();
}

const recommended = (v: VoiceStatus) => /^(en|auto)/.test(v.language ?? v.system ?? "en") ? "base" : "small";

async function download(id: string): Promise<void> {
  downloading.set(id, 0);
  voiceError = null;
  render();
  try {
    await Bridge.voiceDownload(id);
    await Bridge.voiceSelect(id);
  } catch (e) {
    voiceError = failure(t("Could not download the model."), e);
  }
  downloading.delete(id);
  await readVoice();
}

function testVoice(id: string): void {
  if (heard && (heard.phase === "recording" || heard.phase === "transcribing")) return;
  const run = { id, phase: "recording" as "recording" | "transcribing" | "done" | "failed", text: "" };
  heard = run;
  render();
  window.setTimeout(() => { if (heard === run && run.phase === "recording") { run.phase = "transcribing"; render(); } }, 4000);
  Bridge.voiceTest(id).then(
    (text) => { if (heard === run) { run.phase = "done"; run.text = text.trim(); render(); } },
    (e) => { if (heard === run) { run.phase = "failed"; run.text = failure(t("Could not test the model."), e); render(); } },
  );
}

function voiceStep(): HTMLElement[] {
  const v = voice;
  const models = !v ? [] : v.models.map((m) => {
    const mb = t("{n} MB", { n: Math.round(m.size / 1_000_000) });
    const progress = downloading.get(m.id);
    const inUse = m.installed && v.selected === m.id && v.ready;
    const action = progress !== undefined
      ? el("span", { class: "muted", text: progress >= 100 ? t("Verifying…") : t("Downloading… {pct}%", { pct: progress }) })
      : inUse ? badge(t("In use"), "ok")
      : m.installed ? btn(t("Use"), async () => { await Bridge.voiceSelect(m.id); await readVoice(); })
      : btn(t("Download {size}", { size: mb }), () => void download(m.id), m.id === recommended(v) && !v.models.some((x) => x.installed) ? "primary" : "");
    const tags = [
      m.id === recommended(v) ? badge(t("Recommended"), "ok") : null,
      m.id === "base" ? badge(t("Fastest"), "off") : m.id === "small" ? badge(t("Balanced"), "off") : badge(t("Most accurate"), "off"),
      m.id === "turbo" ? gpu === false ? badge(t("No GPU found: slow here"), "warn") : badge(t("Best with a GPU"), "off") : null,
    ];
    return el("div", { class: `setup-model${inUse ? " on" : ""}` },
      el("div", { class: "setup-model-text" },
        el("strong", { text: t(VOICE_MODEL_LABELS[m.id] ?? m.label) }),
        el("span", { class: "model-tags" }, ...tags),
        el("span", { class: "muted", text: m.installed ? t("{size}, on this computer", { size: mb }) : t("{size} whisper.cpp model from Hugging Face, checked before use", { size: mb }) })),
      action);
  });
  const ready = !!v?.ready && !!v.selected;
  const say = heard
    ? heard.phase === "recording" ? t("Speak now: recording four seconds…")
      : heard.phase === "transcribing" ? t("Transcribing…")
      : heard.phase === "failed" ? heard.text
      : heard.text ? t("It heard: “{text}”", { text: heard.text }) : t("It heard nothing. Check the microphone in Dictation.")
    : null;
  const busy = !!heard && (heard.phase === "recording" || heard.phase === "transcribing");
  const test = ready ? btn(busy ? t("Testing…") : t("Test the microphone"), () => testVoice(v!.selected!)) : null;
  if (test && busy) test.disabled = true;
  const key = keys.talk?.trim();
  return [
    ...head(t("Dictation"), t("Hold a key, speak, and your words are typed where you are. It runs on this computer: audio never leaves it and is never saved.")),
    feature(t("Use dictation"), t("Downloads one local voice model. Chat's voice uses it too."), dictation, async (on) => {
      if (!on && voice?.ready) await Bridge.voiceOff();
      dictation = on;
      await readVoice();
    }),
    ...(dictation
      ? [
          el("h2", { class: "setup-label", text: t("Voice model") }),
          v ? el("div", { class: "setup-models" }, ...models) : el("p", { class: "note", text: t("Reading the voice models…") }),
          voiceError ? el("p", { class: "note error", text: voiceError }) : null,
          ready
            ? el("div", { class: "setup-try" },
                el("div", { class: "setup-try-text" },
                  el("strong", { text: t("Your dictation key") }),
                  key ? el("span", { class: "keycaps" }, ...key.split(/\+(?!$)/).map((k) => el("kbd", { text: k }))) : el("span", { class: "muted", text: t("Not bound") }),
                  el("span", { class: "muted", text: t("Hold it and speak; let go and the text is typed. Change it in Settings, Keyboard shortcuts.") })),
                test)
            : null,
          say ? el("p", { class: `note${heard?.phase === "failed" ? " error" : ""}`, text: say }) : null,
        ]
      : []),
  ].filter((x): x is HTMLElement => x !== null);
}

// ── Connections ───────────────────────────────────────────────────────────────

async function readConnectors(): Promise<void> {
  try {
    connectors = new Map((await Bridge.connectorsStatus()).map((c) => [c.id, c]));
  } catch { /* the switches stay as they are; the step still shows them */ }
  render();
}

function connectionsStep(): HTMLElement[] {
  return [
    ...head(t("Connections"), t("News from outside services on the island: pull requests, reviews and checks. Each one is off until you switch it on, and checks within a daily budget.")),
    el("div", { class: "setup-connections" }, ...CONNECTORS.map((c) => {
      const st = connectors.get(c.id);
      // Gitea needs its address and token first: Settings has the fields for them.
      const needsSetup = c.id === "gitea" && !st?.enabled;
      const control = needsSetup
        ? btn(t("Set up in Settings"), () => void Bridge.openSettings("connectors"))
        : toggle(st?.enabled ?? false, async (on) => { await Bridge.connectorEnable(c.id, on); await readConnectors(); });
      control.setAttribute("aria-label", c.name);
      const state = !st?.enabled ? null : st.error ? badge(t("Error"), "error") : st.lastOk ? badge(t("Watching {what}", { what: st.watching }), "ok") : badge(t("Checking…"), "warn");
      return el("section", { class: `setup-connection${st?.enabled ? " on" : ""}` },
        el("div", { class: "setup-agent-head" }, brandMark(c.id, c.name, 22), el("strong", { text: c.name }), state, el("span", { class: "spacer" }), control),
        el("p", { class: "muted", text: t(c.about) }),
        st?.enabled && st.account && st.host ? el("p", { class: "note ok", text: t("Signed in as {account} on {host}.", { account: st.account, host: st.host }) }) : null,
        st?.enabled && st.error ? el("p", { class: "note error", text: connectorError(st.error) }) : null);
    })),
  ];
}

// ── All set ───────────────────────────────────────────────────────────────────

function doneStep(): HTMLElement[] {
  const connected = AGENTS.filter((a) => agents.get(a.kind)?.status?.installed);
  const on = CONNECTORS.filter((c) => connectors.get(c.id)?.enabled);
  const line = (ok: boolean, text: string) => el("li", { class: ok ? "on" : "" }, icon(ok ? "check" : "close", 14), el("span", { text }));
  const extra = (title: string, about: string, value: boolean, change: (on: boolean) => Promise<void>) => feature(title, about, value, change);
  return [
    el("div", { class: "setup-hero" }, bird(zecaSet, (s) => s.clips.done ?? s.clips.idle, 6, t("Zeca, happy"))),
    el("h1", { class: "setup-hello", text: t("All set") }),
    el("p", { class: "lede", text: t("Zeca waits at the top of your screen. Everything here is in Settings too, and this setup opens again from Settings, General.") }),
    el("ul", { class: "setup-summary" },
      line(connected.length > 0, connected.length ? t("Agents connected: {names}", { names: connected.map((a) => a.name).join(", ") }) : t("No agent connected yet")),
      line(zeca, zeca ? t("Zeca and Chat are on") : t("Zeca and Chat are off")),
      line(!!voice?.ready, voice?.ready ? t("Dictation is ready") : t("Dictation is off")),
      line(on.length > 0, on.length ? t("Connections on: {names}", { names: on.map((c) => c.name).join(", ") }) : t("No connection on"))),
    el("div", { class: "setup-extras" },
      extra(t("Start with the desktop"), t("Opens Vults when you log in."), autostart, async (v) => { await Bridge.setAutostart(v); autostart = v; }),
      extra(t("Play sounds"), t("8-bit blips when a session needs you, finishes or fails, and for connector news."), sounds, async (v) => { await Bridge.setSounds(v); sounds = v; })),
  ];
}

// ── Frame ─────────────────────────────────────────────────────────────────────

async function finish(): Promise<void> {
  try { await Bridge.setSetupDone(true); } catch { /* closing still ends the setup for this run */ }
  await Bridge.closeSetup();
}

function go(to: number): void {
  step = Math.max(0, Math.min(STEPS.length - 1, to));
  seen.add(STEPS[step].id);
  render();
  root.querySelector<HTMLElement>(".setup-stage")?.scrollTo(0, 0);
  root.querySelector<HTMLElement>(".setup-stage h1")?.focus({ preventScroll: true });
}

function render(): void {
  birds = [];
  const id = STEPS[step].id;
  const body = id === "welcome" ? welcome() : id === "agents" ? agentsStep() : id === "zeca" ? zecaStep() : id === "flock" ? flockStep() : id === "voice" ? voiceStep() : id === "connections" ? connectionsStep() : doneStep();
  const nav = el("nav", { class: "setup-steps" }, ...STEPS.map((s, i) => {
    const b = el("button", { class: `setup-step${i === step ? " on" : ""}${seen.has(s.id) && i !== step ? " seen" : ""}`, onclick: () => go(i) },
      el("span", { class: "setup-step-icon" }, icon(seen.has(s.id) && i < step ? "check" : s.icon, 15)),
      el("span", { text: t(s.title) }));
    if (i === step) b.setAttribute("aria-current", "step");
    return b;
  }));
  nav.setAttribute("aria-label", t("Setup steps"));
  const last = step === STEPS.length - 1;
  const next = btn(step === 0 ? t("Start") : last ? t("Start using Vults") : t("Next"), () => (last ? void finish() : go(step + 1)), "primary");
  const back = btn(t("Back"), () => go(step - 1), "quiet");
  back.hidden = step === 0;
  const skip = el("button", { class: "setup-skip", text: t("Skip setup"), onclick: () => void finish() });
  skip.hidden = last;
  const stage = el("section", { class: `setup-stage${entered !== step ? " enter" : ""}` }, ...body);
  entered = step;
  const close = el("button", { class: "dialog-close", onclick: () => void finish() }, icon("close", 16));
  close.setAttribute("aria-label", t("Close setup"));
  const title = el("div", { class: "setup-brand" }, el("strong", { text: "Vults" }), el("span", { text: t("Setup") }));
  const header = el("header", { class: "dialog-head" }, title, el("span", { class: "spacer" }), close);
  header.setAttribute("data-tauri-drag-region", "");
  title.setAttribute("data-tauri-drag-region", "");
  // Keep focus where it was across a repaint (a switch, a button), as Settings does.
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement.textContent : null;
  root.replaceChildren(header,
    el("div", { class: "setup-body" }, nav, stage),
    el("footer", { class: "setup-foot" },
      back,
      el("span", { class: "setup-count", text: t("Step {n} of {total}", { n: step + 1, total: STEPS.length }) }),
      el("span", { class: "spacer" }),
      skip,
      next));
  const h1 = stage.querySelector("h1");
  if (h1) h1.tabIndex = -1;
  if (focused) [...root.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === focused)?.focus({ preventScroll: true });
  paintBirds();
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") void finish();
});

async function start(): Promise<void> {
  try {
    const s = await Bridge.appSettings();
    setLang(s.lang);
    applyTheme(s.theme ?? DEFAULT_THEME, true);
    language = s.language;
    zeca = s.zeca;
    zecaSpecies = s.zecaSpecies;
    zecaLook = s.zecaLook;
    flock = s.flock;
    visitors = s.visitors;
    sounds = s.sounds;
    autostart = s.autostart;
  } catch { /* the defaults stand */ }
  render();
  Bridge.onSettings((c) => {
    if (c.lang) {
      setLang(c.lang);
      render();
    }
  });
  for (const a of AGENTS) void readAgent(a.kind);
  void Bridge.agentsDoctor(false).then((rows) => { present = new Set(rows.filter((r) => r.path !== null).map((r) => r.id)); render(); }, () => { present = new Set(); render(); });
  void readVoice();
  void readConnectors();
  void Bridge.shortcutKeys().then((k) => { keys = k; render(); }, () => {});
  Bridge.onShortcutKeys((k) => { keys = k; render(); });
  void Bridge.dictationDoctor().then((r) => { gpu = r.system.gpu; render(); }, () => {});
  Bridge.onVoiceDownload(({ id, done, total }) => {
    if (!downloading.has(id)) return;
    downloading.set(id, total ? Math.floor((done / total) * 100) : 0);
    render();
  });
}

void start();
