// `@Specialist` at the start of a message in Zeca's chat, and the chat's own commands
// (`/remember`, `/forget`, `/continue`): the user's words, answered by the app, never a turn of Zeca's.
import type { Addressed, AddressedLine, Addressee } from "../bridge";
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

/** Sends a message that starts with a specialist's name to it; false for any other message. The
 *  message and its end show here as one entry, never a turn of Zeca's (no rewind, no edit), kept
 *  in his conversation once it ends if that is still the one shown; Zeca never reads it. */
export async function sayToSpecialist(
  h: SaidHost, text: string, list: () => Promise<Addressee[]>, ask: (profile: string, text: string) => Promise<Addressed>,
  keep?: (line: AddressedLine) => Promise<void>,
): Promise<boolean> {
  if (!text.startsWith("@")) return false;
  const found = addressedIn(text, shownAddressees(await list().catch(() => [])));
  if (!found) return false;
  const { who, words } = found;
  if (!words) {
    // The draft stays: the words go after the name.
    h.messages().push({ who: "note", text: t("Write what to ask {name} after its name.", { name: who.title }) });
    h.shown();
    return true;
  }
  const source = h.source();
  const entry: Message = { who: "note", text: "", addressed: { name: who.title, asked: text, state: "working" } };
  if (h.input.value.trim() === text) { h.input.value = ""; h.keepDraft(); }
  h.messages().push(entry);
  h.shown();
  let reply: Addressed;
  try {
    reply = await ask(who.id, words);
  } catch (e) {
    reply = { kind: "failed", message: String(e), conversation: null };
  }
  if (source !== h.source()) return true;
  const line: AddressedLine = { name: who.title, asked: text, state: reply.kind, text: reply.kind === "answered" ? reply.text : reply.kind === "failed" ? reply.message : "" };
  const messages = h.messages();
  const at = messages.indexOf(entry);
  const ended = addressedMessage(line);
  if (at >= 0) messages.splice(at, 1, ended);
  else messages.push(ended);
  h.shown();
  // Not kept is said where it shows; the entry stays on screen either way.
  await keep?.(line).catch(e => { if (source === h.source()) h.error(String(e)); });
  return true;
}

/** A kept line (`addressed`) back as the entry it was; a line that does not read is a plain note. */
export function addressedMessage(line: AddressedLine | string): Message {
  let l: Partial<AddressedLine> | null = null;
  try { l = typeof line === "string" ? JSON.parse(line) : line; } catch { /* below */ }
  if (!l || typeof l.name !== "string" || typeof l.asked !== "string" || !["answered", "stopped", "failed"].includes(l.state ?? "")) {
    return { who: "note", text: t("A message for a specialist that could not be read.") };
  }
  return { who: "note", text: typeof l.text === "string" ? l.text : "", addressed: { name: l.name, asked: l.asked, state: l.state as AddressedLine["state"] } };
}

/** The entry: the user's words to the specialist, then its answer under its name, or how it ended. */
export function addressedNode(m: Extract<Message, { who: "note" }>, render: (text: string) => Node, copy: (text: string) => HTMLElement): HTMLElement {
  const a = m.addressed!;
  const ask = el("div", { class: "msg you addressed-ask" }, el("p", { class: "addressed-words", text: a.asked }));
  const end = a.state === "answered"
    ? el("div", { class: "msg note note-from" }, el("strong", { class: "note-from-name", text: t("{name} answered", { name: a.name }) }), render(m.text), el("div", { class: "msg-tools" }, copy(m.text)))
    : el("p", { class: "msg note", text: a.state === "working" ? t("{name} is working on it. Its own conversation keeps the whole run.", { name: a.name })
      : a.state === "stopped" ? t("{name} was stopped before it answered.", { name: a.name })
      : t("{name} could not answer: {error}", { name: a.name, error: m.text }) });
  return el("div", { class: "addressed" }, ask, end);
}
