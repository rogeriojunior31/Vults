// Shared scheduled-task formatting, clock badges, and first-message banner (S10-S11).
import type { ScheduleOrigin } from "../contracts";
import { el } from "../dom";
import { locale, t, tk } from "../i18n";
import { icon } from "../island/icons";

const DAY_BITS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

function weekdayName(bit: number): string {
  // 2026-11-29 is Sunday, so adding `bit` yields the localized weekday in UTC.
  return new Date(Date.UTC(2026, 10, 29 + bit)).toLocaleDateString(locale(), { weekday: "long", timeZone: "UTC" });
}

/** When a task runs, in words, from the store's form (`once YYYY-MM-DD HH:MM`, `daily 18:00`, `weekdays 09:30`, `weekly mon,thu 09:00`, `every 6h`). */
export function scheduleWords(schedule: string): string {
  const parts = schedule.trim().split(" ");
  const kind = parts[0] ?? "";
  if (kind === "once") {
    const [y, m, d] = (parts[1] ?? "").split("-").map(Number);
    const time = parts[2] ?? "";
    const date = y && m && d
      ? new Date(y, m - 1, d).toLocaleDateString(locale(), { month: "short", day: "numeric" })
      : (parts[1] ?? "");
    return t("Once on {date} at {time}", { date, time });
  }
  if (kind === "daily") return t("Every day at {time}", { time: parts[1] ?? "" });
  if (kind === "weekdays") return t("Weekdays at {time}", { time: parts[1] ?? "" });
  if (kind === "weekly") {
    const days = (parts[1] ?? "").split(",").map((d) => DAY_BITS[d]).filter((b) => b !== undefined).map(weekdayName);
    return t("Every {days} at {time}", { days: days.join(", "), time: parts[2] ?? "" });
  }
  const hours = Number((parts[1] ?? "").replace(/h$/, ""));
  return hours === 1 ? t("Every hour") : t("Every {n} hours", { n: hours });
}

/** Next run in human words (`Today at 18:00`, `Tomorrow at 09:00`, `Mon, Dec 7 at 09:00`, or `Paused`). */
export function nextRunWords(nextMs: number | null, enabled: boolean, offLabel = tk("Paused")): string {
  if (!enabled || nextMs === null) return t(offLabel);
  const target = new Date(nextMs);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const time = target.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", hour12: false });
  if (target.toDateString() === now.toDateString()) return t("Today at {time}", { time });
  if (target.toDateString() === tomorrow.toDateString()) return t("Tomorrow at {time}", { time });
  const day = target.toLocaleDateString(locale(), { weekday: "short", month: "short", day: "numeric" });
  return t("{day} at {time}", { day, time });
}

/** The last run's result, in one line. */
export function outcomeWords(outcome: string | null): string {
  switch (outcome) {
    case null: return t("Not run yet.");
    case "running": return t("Running now.");
    case "done": return t("Last run finished.");
    case "timed-out": return t("Last run stopped: nobody answered its card in time.");
    case "missed": return t("Last run was missed: the computer was asleep or off.");
    case "refused": return t("Last run did not start: Scheduled runs is off or its daily budget is spent.");
    default: return t("Last run failed.");
  }
}

/** What the app answers when a change is refused: shown in the user's language. */
export const REFUSALS = [
  tk("Scheduled tasks are off (Settings → Labs)."),
  tk("Scheduled tasks are available in the Nest and Settings only."),
  tk("Choose when the task runs."),
  tk("Choose a date and time in the future."),
  tk("That specialist is unavailable."),
  tk("That task is gone."),
  tk("Its specialist is busy. Try again when it is done."),
  tk("A task needs a name of at most 80 characters."),
  tk("A task needs a prompt of at most 8000 characters."),
  tk("A task needs a specialist."),
  tk("That folder path is too long."),
  tk("A card waits from 1 minute to a day."),
  tk("Choose an available species and accessory."),
  tk("Choose whether each run starts a new conversation or continues the last one."),
  tk("Give this specialist Full access first: a task cannot have more access than its specialist."),
  tk("The task changed before saving. Review the diff and try again."),
];

export function refusal(e: unknown, fallback: string): string {
  return typeof e === "string" && REFUSALS.includes(e) ? t(e) : fallback;
}

/** Clock badge shown on scheduled conversations in specialist conversation lists (S11). */
export function scheduledBadge(origin: ScheduleOrigin): HTMLElement {
  const badge = el("span", { class: "scheduled-badge" }, icon("clock", 11, 2), el("span", { text: t("Scheduled") }));
  badge.title = t("Sent by \"{name}\", {schedule}", { name: origin.taskName, schedule: scheduleWords(origin.schedule) });
  return badge;
}

/** First-message banner in a scheduled conversation, with an Edit task action (S11). */
export function scheduledBanner(origin: ScheduleOrigin, onEdit?: (taskId: number) => void): HTMLElement {
  const text = t("Sent by \"{name}\", {schedule}", { name: origin.taskName, schedule: scheduleWords(origin.schedule) });
  const edit = onEdit
    ? el("button", { class: "btn secondary scheduled-edit", text: t("Edit task"), onclick: () => onEdit(origin.taskId) })
    : null;
  if (edit instanceof HTMLButtonElement) edit.type = "button";
  const node = el("div", { class: "msg note note-act scheduled-banner" },
    el("span", { class: "scheduled-badge" }, icon("clock", 12, 2), el("span", { text: t("Scheduled") })),
    el("p", { text }),
    edit,
  );
  node.setAttribute("role", "status");
  return node;
}
