// Recent's word for each conversation: waiting, replying, or a turn that ended (done or failed)
// while the user was in another one and that they have not opened since.
import type { ConversationView } from "../../bridge";
import { el } from "../../dom";
import { t } from "../../i18n";

const KEY = "vults.nest.recent.seen.v1";
/** Each conversation's last change the user has seen, by id. */
let seen: Record<string, number> | null = null;

function read(): Record<string, number> {
  if (seen) return seen;
  try { seen = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, number>; } catch { seen = {}; }
  return seen ?? {};
}

/** Notes what the user has seen in the full list: the one open now, and every one met for the
 *  first time (so a list never opens full of old conversations marked new). Deleted ones are forgotten. */
export function noteSeen(rows: ConversationView[]): void {
  const before = read();
  const next: Record<string, number> = {};
  for (const c of rows) next[c.id] = c.current || !(c.id in before) ? c.updatedMs : before[c.id]!;
  seen = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Without storage, nothing reads as new. */ }
}

/** The status beside a conversation's name, or null when there is nothing to say. */
export function recentStatus(c: ConversationView): HTMLElement | null {
  const badge = (kind: string, text: string): HTMLElement => el("span", { class: `nest-recent-status-badge ${kind}`, text });
  if (c.waiting) return badge("waiting", t("Waiting for you"));
  if (c.running) return badge("running", t("Replying…"));
  const last = read()[c.id];
  if (c.current || last === undefined || c.updatedMs <= last) return null;
  return c.failed ? badge("failed", t("Failed")) : badge("done", t("Done"));
}
