// `@Specialist` at the start of a message in Zeca's chat, and the chat's own commands
// (`/remember`, `/forget`, `/continue`): the user's words, answered by the app, never a turn of Zeca's.
import type { Addressed, Addressee } from "../bridge";
import { el } from "../dom";
import { t } from "../i18n";
import { MEMORY_SAID, type MemorySaid, type Message } from "./types";

export interface SaidHost {
  input: HTMLTextAreaElement;
  messages(): Message[];
  /** Changes when the chat shows another conversation: a late answer then stays where it was kept. */
  source(): number;
  keepDraft(): void;
  shown(): void;
  error(message: string): void;
}

/** The specialists as the user reads them: one that ships with Vults by its translated title. */
export const shownAddressees = (list: unknown): Addressee[] => (Array.isArray(list) ? list as Addressee[] : [])
  .map(a => (a.builtIn ? { ...a, title: t(a.title), about: t(a.about) } : a));

/** How a specialist's name opens a message: `@Reviewer`, or quoted when it has spaces. */
export const addresseeToken = (title: string): string => (/[\s"]/u.test(title) ? `@${JSON.stringify(title)}` : `@${title}`);

/** The specialist a message starts with, and the words for it. */
export function addressedIn(text: string, list: readonly Addressee[]): { who: Addressee; words: string } | null {
  for (const who of list) {
    const token = addresseeToken(who.title);
    if (text === token || (text.startsWith(token) && /\s/u.test(text[token.length]))) return { who, words: text.slice(token.length).trim() };
  }
  return null;
}

function said(h: SaidHost, text: string, ...after: Message[]): void {
  if (h.input.value.trim() === text) {
    h.input.value = "";
    h.keepDraft();
  }
  h.messages().push({ who: "you", at: Date.now(), text, files: [] }, ...after);
  h.shown();
}

/** A command the app answers; false when the app says it is no command, so it goes as a message.
 *  With files attached the command takes only the text, and the files wait for the next message. */
export async function sayCommand(h: SaidHost, text: string, run: () => Promise<MemorySaid | null>): Promise<boolean> {
  const source = h.source();
  let answer: MemorySaid | null;
  try {
    answer = await run();
  } catch (e) {
    if (source === h.source()) h.error(String(e));
    return true;
  }
  if (source !== h.source()) return true;
  if (!answer) return false;
  const line = MEMORY_SAID.has(answer.said) ? t(answer.said) : answer.said;
  said(h, text, { who: "zeca", text: answer.detail ? `${line}\n${answer.detail}` : line });
  return true;
}

/** Sends a message that starts with a specialist's name to it; false for any other message. Its
 *  answer shows here, signed; Zeca never reads it, and the specialist's own conversation keeps it. */
export async function sayToSpecialist(
  h: SaidHost, text: string, list: () => Promise<Addressee[]>, ask: (profile: string, text: string) => Promise<Addressed>,
): Promise<boolean> {
  if (!text.startsWith("@")) return false;
  const found = addressedIn(text, shownAddressees(await list().catch(() => [])));
  if (!found) return false;
  const { who, words } = found;
  if (!words) {
    said(h, text, { who: "note", text: t("Write what to ask {name} after its name.", { name: who.title }) });
    return true;
  }
  const source = h.source();
  const waiting: Message = { who: "note", text: t("{name} is working on it. Its own conversation keeps the whole run.", { name: who.title }) };
  said(h, text, waiting);
  let reply: Addressed;
  try {
    reply = await ask(who.id, words);
  } catch (e) {
    reply = { kind: "failed", message: String(e), conversation: null };
  }
  if (source !== h.source()) return true;
  const note: Message = reply.kind === "answered" ? { who: "note", text: reply.text, from: who.title }
    : reply.kind === "stopped" ? { who: "note", text: t("{name} was stopped before it answered.", { name: who.title }) }
    : { who: "note", text: t("{name} could not answer: {error}", { name: who.title, error: reply.message }) };
  const messages = h.messages();
  const at = messages.indexOf(waiting);
  if (at >= 0) messages.splice(at, 1, note);
  else messages.push(note);
  h.shown();
  return true;
}

/** A specialist's answer in Zeca's chat: its name over its words, kept apart from Zeca's replies. */
export function addressedNode(name: string, text: string, render: (text: string) => Node, copy: HTMLElement): HTMLElement {
  return el("div", { class: "msg note note-from" }, el("strong", { class: "note-from-name", text: t("{name} answered", { name }) }), render(text), el("div", { class: "msg-tools" }, copy));
}
