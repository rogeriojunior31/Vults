// 4-column Live Specialist Status Board: groups specialist profiles by live session state.
import type { AgentProfile } from "../../bridge";
import type { SessionView } from "../../view.gen";
import { el } from "../../dom";
import { t, tk } from "../../i18n";
import { specialistSpriteSet } from "../../character/warriors";
import { drawFrame, frameAt } from "../../character/sprites";
import { icon, type IconName } from "../../island/icons";
import { statusText } from "../../island/views";

export type SpecialistColumn = "asleep" | "working" | "waiting" | "done";

export interface SpecialistBoardOptions {
  profiles: readonly AgentProfile[];
  sessions: readonly SessionView[];
  nowMs?: number;
  onOpenChat: (profile: AgentProfile) => void;
  executorLabel?: (profile: AgentProfile) => string;
}

interface ColumnSpec {
  id: SpecialistColumn;
  label: string;
  iconName: IconName;
}

const COLUMNS: readonly ColumnSpec[] = [
  { id: "waiting", label: tk("Waiting for your OK"), iconName: "warning" },
  { id: "working", label: tk("At work"), iconName: "zap" },
  { id: "done", label: tk("Done today"), iconName: "check" },
  { id: "asleep", label: tk("Asleep"), iconName: "moon" },
];

const COLUMN_PRIORITY: Record<SpecialistColumn, number> = {
  waiting: 3,
  working: 2,
  done: 1,
  asleep: 0,
};

function isSameLocalDay(tsMs: number, nowMs: number): boolean {
  const a = new Date(tsMs);
  const b = new Date(nowMs);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function sessionTimestampMs(session: SessionView, nowMs: number): number | null {
  if (Array.isArray(session.step_at)) {
    for (let i = session.step_at.length - 1; i >= 0; i--) {
      const sec = session.step_at[i];
      if (typeof sec === "number" && Number.isFinite(sec) && sec > 0) return sec * 1000;
    }
  }
  if (
    typeof session.event_age_secs === "number" &&
    Number.isFinite(session.event_age_secs) &&
    session.event_age_secs >= 0
  ) {
    return nowMs - session.event_age_secs * 1000;
  }
  return null;
}

function classifySingleSession(session: SessionView, nowMs: number): SpecialistColumn {
  if (
    session.status === "approval" ||
    session.status === "question" ||
    session.attention === "needs-you" ||
    session.waiting === true ||
    Boolean(session.returned)
  ) {
    return "waiting";
  }

  const rawStatus = session.status as string;
  if (rawStatus === "working" || rawStatus === "thinking" || rawStatus === "running") {
    return "working";
  }

  if (
    session.status === "finished" ||
    session.status === "failed" ||
    session.attention === "done" ||
    session.attention === "failed"
  ) {
    const tsMs = sessionTimestampMs(session, nowMs);
    if (tsMs === null || isSameLocalDay(tsMs, nowMs)) return "done";
    return "asleep";
  }

  return "asleep";
}

function pickSpecialistSession(
  profile: Pick<AgentProfile, "id">,
  sessions: readonly SessionView[],
  nowMs: number,
): { column: SpecialistColumn; session: SessionView | null } {
  let bestColumn: SpecialistColumn = "asleep";
  let bestSession: SessionView | null = null;

  for (const session of sessions) {
    if (session.specialist?.profile !== profile.id) continue;
    const col = classifySingleSession(session, nowMs);
    if (bestSession === null || COLUMN_PRIORITY[col] > COLUMN_PRIORITY[bestColumn]) {
      bestColumn = col;
      bestSession = session;
    }
  }

  return { column: bestColumn, session: bestSession };
}

export interface SpecialistLiveState {
  column: SpecialistColumn;
  session: SessionView | null;
  label: string;
  statusLine: string;
  tone: string;
  iconName: IconName;
}

/**
 * Pure classifier mapping a specialist profile and live sessions to one of the 4 status board columns.
 * Priority across multiple sessions for the same specialist: waiting > working > done > asleep.
 */
export function classifySpecialistColumn(
  profile: Pick<AgentProfile, "id">,
  sessions: readonly SessionView[],
  nowMs: number = Date.now(),
): SpecialistColumn {
  return pickSpecialistSession(profile, sessions, nowMs).column;
}

export function specialistLiveState(
  profile: Pick<AgentProfile, "id">,
  sessions: readonly SessionView[],
  nowMs: number = Date.now(),
): SpecialistLiveState {
  const { column, session } = pickSpecialistSession(profile, sessions, nowMs);
  const spec = COLUMNS.find((c) => c.id === column) ?? COLUMNS[3];
  const tone = statusToneClass(column, session);
  // A failed run is not "done": it says so, with its own icon.
  const failed = tone === "is-failed";
  return {
    column,
    session,
    label: failed ? t("Failed") : t(spec.label),
    statusLine: statusLineFor(column, session),
    tone,
    iconName: failed ? "close" : spec.iconName,
  };
}

function profileName(profile: AgentProfile): string {
  return profile.built_in ? t(profile.title) : profile.title;
}

function birdFace(profile: AgentProfile, column: SpecialistColumn): HTMLCanvasElement {
  const canvas = el("canvas", { class: "specialist-board-face" });
  canvas.width = 112;
  canvas.height = 112;
  canvas.setAttribute("aria-hidden", "true");

  const ctx = canvas.getContext?.("2d");
  if (!ctx) return canvas;

  const { set, warrior } = specialistSpriteSet(profile.species, profile.look);
  const clip = warrior
    ? (column === "working" ? set.clips.edit : column === "done" ? set.clips.done : set.clips.idle)
    : ((column === "asleep" ? set.clips.sleep : undefined) ?? set.clips.idle);
  const frame = frameAt(clip, 0);
  const left = Math.min(...frame.layers.map(([, x]) => x));
  const top = Math.min(...frame.layers.map(([, , y]) => y));
  const right = Math.max(
    ...frame.layers.map(([part, x]) => x + Math.max(...set.parts[part].map((row) => row.length))),
  );
  const bottom = Math.max(...frame.layers.map(([part, , y]) => y + set.parts[part].length));
  const span = Math.max(1, right - left, bottom - top);
  const scale = Math.max(1, Math.min(2, Math.floor(104 / span)));
  const dx = Math.floor((112 / scale - right + left) / 2) - left - frame.dx;
  const dy = Math.floor((112 / scale - bottom + top) / 2) - top - frame.dy;
  drawFrame(ctx, set, frame, dx, dy, scale);
  return canvas;
}

function statusLineFor(column: SpecialistColumn, session: SessionView | null): string {
  if (!session) return t("No active session");
  if (column === "asleep" && (session.status === "finished" || session.status === "failed")) {
    return t("No active session");
  }
  return statusText(session);
}

function statusToneClass(column: SpecialistColumn, session: SessionView | null): string {
  if (column === "waiting") return "is-waiting";
  if (column === "working") return "is-working";
  if (column === "done") {
    return session?.status === "failed" || session?.attention === "failed"
      ? "is-failed"
      : "is-done";
  }
  return "is-asleep";
}

function renderCard(
  profile: AgentProfile,
  column: SpecialistColumn,
  session: SessionView | null,
  onOpenChat: (profile: AgentProfile) => void,
  executorLabel?: (profile: AgentProfile) => string,
): HTMLElement {
  const name = profileName(profile);
  const statusLine = statusLineFor(column, session);
  const tone = statusToneClass(column, session);
  const metaText = session?.project || executorLabel?.(profile) || "";

  const openChat = () => onOpenChat(profile);

  const chatBtn = el(
    "button",
    {
      class: "specialist-board-chat-btn",
      onclick: (event?: Event) => {
        event?.stopPropagation?.();
        openChat();
      },
    },
    icon("chat", 13, 2),
    el("span", { text: t("Chat") }),
  );
  chatBtn.type = "button";
  chatBtn.setAttribute("aria-label", t("Open chat with {name}", { name }));

  const info = el(
    "div",
    { class: "specialist-board-card-info" },
    el("strong", { class: "specialist-board-name", text: name }),
    el("span", { class: `specialist-board-status ${tone}`, text: statusLine }),
    ...(metaText ? [el("small", { class: "specialist-board-meta", text: metaText })] : []),
  );

  const card = el(
    "article",
    {
      class: `specialist-board-card ${tone}`,
      onclick: () => openChat(),
    },
    el(
      "div",
      { class: "specialist-board-card-head" },
      birdFace(profile, column),
      info,
    ),
    el("div", { class: "specialist-board-card-actions" }, chatBtn),
  );
  card.dataset.profile = profile.id;
  card.dataset.column = column;
  return card;
}

export function renderSpecialistBoard(options: SpecialistBoardOptions): HTMLElement {
  const { profiles, sessions, nowMs = Date.now(), onOpenChat, executorLabel } = options;

  const grouped: Record<
    SpecialistColumn,
    Array<{ profile: AgentProfile; session: SessionView | null }>
  > = {
    waiting: [],
    working: [],
    done: [],
    asleep: [],
  };

  for (const profile of profiles) {
    const picked = pickSpecialistSession(profile, sessions, nowMs);
    grouped[picked.column].push({ profile, session: picked.session });
  }

  const board = el("div", { class: "specialist-board" });
  board.setAttribute("role", "region");
  board.setAttribute("aria-label", t("Live specialist status board"));

  for (const spec of COLUMNS) {
    const entries = grouped[spec.id];
    const count = el("span", {
      class: "specialist-board-count",
      text: String(entries.length),
    });

    const head = el(
      "header",
      { class: "specialist-board-col-head" },
      icon(spec.iconName, 14, 2),
      el("h3", { text: t(spec.label) }),
      count,
    );

    const body = el("div", { class: "specialist-board-col-body" });
    if (entries.length === 0) {
      body.append(el("p", { class: "specialist-board-empty", text: t("None right now") }));
    } else {
      for (const entry of entries) {
        body.append(
          renderCard(entry.profile, spec.id, entry.session, onOpenChat, executorLabel),
        );
      }
    }

    const col = el("section", { class: "specialist-board-col" }, head, body);
    col.dataset.column = spec.id;
    board.append(col);
  }

  return board;
}
