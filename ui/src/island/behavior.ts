// Which clip a session's bird plays. States first (they need a human or report an outcome),
// then what the agent is doing right now.
import type { SessionView } from "../bridge";
import { dayPart } from "./daypart";

const BY_STATUS: Partial<Record<SessionView["status"], string>> = {
  approval: "approval",
  question: "question",
  finished: "done",
  failed: "fail",
  // A drawn figure waits it out under its own weather; a bird sleeps (director.ts, NEAREST_STEP).
  ratelimited: "waiting",
  idle: "idle",
  thinking: "think",
};

const BY_ACTIVITY: Record<NonNullable<SessionView["activity"]>, string> = {
  read: "read",
  search: "search",
  edit: "edit",
  run: "run",
  // A web or connector tool is a step like any other (a click of computer use is one). A drawn
  // figure acts these three out as its own; a bird plays its nearest (director.ts, NEAREST_STEP).
  // A bird flies only when it has rested a long time (sky.ts), never per step.
  web: "web",
  plan: "plan",
  subagent: "subagent",
  think: "think",
  work: "run",
};

/** Context this full, in percent: a drawn figure shoulders the load over its step. */
const HEAVY_AT = 85;

/** Music is playing: Zeca dances, and the flock's idle birds court on the wire instead of soaring. */
let music = false;
export function setMusic(on: boolean): void {
  music = on;
}
export const musicOn = (): boolean => music;
/** At dawn a resting bird opens its wings to the sun: the spread-wing pose, with no mark over it. */
const sunning = () => dayPart() === "dawn";

/** Zeca's, on his own (the empty wire, the pill). */
export function idleClip(): string {
  return music ? "dance" : sunning() ? "sun" : "idle";
}

export function clipFor(s: SessionView): string {
  // Its request went back to its terminal: it keeps asking there, head cocked, until it moves on.
  if (s.returned) return "question";
  // A finished turn shows its end, then rests like an idle bird: it dozes off on its own time.
  if (s.status === "finished" && s.rested === true) return clipFor({ ...s, status: "idle" });
  if (s.status === "idle") return music ? "court" : sunning() ? "sun" : "idle";
  if (s.status !== "working") return BY_STATUS[s.status] ?? "idle";
  let step = s.activity ? BY_ACTIVITY[s.activity] : "run";
  // While its subagents run, a drawn figure's company works beside it, one for each (up to three),
  // whatever its own step; a bird plays its step and the scouts in the sky stand for them (sky.ts).
  if (s.subagents > 0) step = `crew${Math.min(3, s.subagents)}|${step}`;
  // "a|b": a if the figure has it, else b (director.ts, playable): a bird keeps playing its step.
  return (s.context_percent ?? 0) >= HEAVY_AT ? `heavy|${step}` : step;
}

/** The mark over a bird's head: the states worth seeing at a glance. Working needs none. */
const EMOTE: Partial<Record<SessionView["status"], string>> = {
  approval: "alert",
  question: "ask",
  finished: "done",
  failed: "fail",
  ratelimited: "sweat",
  thinking: "think",
};

export function emoteFor(s: SessionView): string | null {
  // The terminal badge says where it asks; a bubble over it would say it twice.
  if (s.returned) return null;
  if ((s.status === "idle" || s.status === "finished") && s.rested === false) return "done";
  if (s.status === "finished" && s.rested === true) return null;
  if (s.status === "idle" && music) return "music";
  return EMOTE[s.status] ?? null;
}
