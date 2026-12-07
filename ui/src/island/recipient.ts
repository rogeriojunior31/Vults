// Quick's recipient (UX8-QS): Zeca or a specialist profile, through the same runtime, commands and
// ChatPanel the Nest uses, so a profile's conversation, draft and cards have one owner whichever
// window shows them. A card waiting in the shown chat keeps the island until it is answered.
import type { AgentProfile, ChatAccess, ChatDelta, ChatSync } from "../bridge";
import type { ChatBackend, ChatPanel, ChatPanelOptions } from "./chat";
import { specialistBackend, type SpecialistChatBackend } from "./specialist";
import { el } from "../dom";
import { icon } from "./icons";
import { t } from "../i18n";

type Identity = NonNullable<ChatPanelOptions["specialist"]>;

export interface QuickRecipientDeps {
  companion: ChatPanel;
  profiles?: () => Promise<AgentProfile[]>;
  api?: SpecialistChatBackend;
  setAccess?: (profile: string, access: ChatAccess) => Promise<void>;
  /** A specialist's panel, built the way this window builds its own. */
  panel: (backend: ChatBackend, identity: Identity) => ChatPanel;
  /** The window shows `next` where `previous` was. */
  swap: (previous: ChatPanel, next: ChatPanel) => void;
  zecaOn: () => boolean;
  /** The profiles were read: the window may offer the chat now (Zeca off). */
  loaded?: () => void;
  /** Opens the Nest's Specialists tab; the picker ends with it when given. */
  manage?: () => void;
}

export interface QuickRecipients {
  readonly element: HTMLElement;
  readonly note: HTMLElement;
  active(): ChatPanel;
  /** The profile shown, or null for Zeca. */
  profile(): string | null;
  select(profile: string | null): Promise<boolean>;
  receive(profile: string, delta: ChatDelta): void;
  sync(profile: string, sync: ChatSync): void;
  all(): ChatPanel[];
  /** Reads the profiles again. */
  load(): Promise<void>;
  /** Some specialist is there to talk to, as last read. */
  available(): boolean;
  /** The chat to open: the one shown, or with Zeca off and his shown, the first specialist.
   *  False when there is none to show. */
  ready(): Promise<boolean>;
  /** Whether files dropped while `recipient` was shown (null: Zeca) may go into the chat shown:
   *  only into that same one (undefined: a refusal said by the page itself, for whoever shows). */
  takes(recipient: string | null | undefined): boolean;
}

export function quickRecipients(deps: QuickRecipientDeps): QuickRecipients {
  const panels = new Map<string, ChatPanel>();
  const known = new Map<string, AgentProfile>();
  let active = deps.companion;
  let activeId: string | null = null;
  let request = 0;
  let loading = 0;
  const picker = el("select", { class: "place chat-recipient-picker" });
  picker.setAttribute("aria-label", t("Recipient"));
  const note = el("p", { class: "chat-recipient-note" });
  note.setAttribute("role", "alert");
  note.hidden = true;
  const element = el("div", { class: "chat-recipient-control quick-recipient" }, picker, icon("chevronDown", 11, 2), note);
  const say = (text: string | null) => { note.textContent = text ?? ""; note.hidden = !text; };

  /** The profiles one can talk to: not archived (the one shown stays listed). */
  const usable = () => [...known.values()].filter(p => !p.state?.archived || p.id === activeId);
  const fill = () => {
    // With Zeca off his chat is off too: the picker lists only the specialists then.
    const zeca = deps.zecaOn() || !activeId ? [el("option", { text: "Zeca" })] : [];
    for (const option of zeca) { option.value = "zeca"; option.disabled = !deps.zecaOn(); }
    const rows = usable();
    const manage = deps.manage ? [el("option", { text: t("Manage specialists…") })] : [];
    for (const option of manage) option.value = "manage";
    picker.replaceChildren(...zeca, ...rows.map(p => {
      const option = el("option", { text: p.built_in ? t(p.title) : p.title });
      option.value = p.id;
      return option;
    }), ...manage);
    picker.value = activeId ?? "zeca";
  };

  const load = async () => {
    if (!deps.profiles) return;
    const mine = ++loading;
    try {
      const rows = await deps.profiles();
      if (mine !== loading) return;
      for (const p of rows) known.set(p.id, p);
      fill();
      deps.loaded?.();
    } catch {
      if (mine === loading) say(t("Could not load recipients. Your current conversation stays open."));
    }
  };

  // Where the name was: the header names who you talk to once.
  const place = () => {
    const head = active.element.querySelector<HTMLElement>(".chat-head");
    const name = head?.querySelector(".chat-recipient");
    if (name) name.after(element);
    else head?.prepend(element);
  };

  const create = (profile: AgentProfile): ChatPanel => {
    const identity: Identity = {
      github: profile.github, snapshots: profile.connector_snapshots, name: profile.title, builtIn: profile.built_in,
      revision: profile.revision, latestRevision: profile.revision, state: profile.state, providers: profile.providers,
      species: profile.species, look: profile.look,
    };
    const adapter = specialistBackend(deps.api!, profile, identity);
    if (deps.setAccess) adapter.setAccess = async access => { await deps.setAccess!(profile.id, access); profile.access = access; };
    const panel = deps.panel(adapter, identity);
    panels.set(profile.id, panel);
    return panel;
  };

  async function select(id: string | null): Promise<boolean> {
    const mine = ++request;
    if (id === activeId) { fill(); return true; }
    // The card in front is answered first: switching would hide it behind another conversation.
    if (active.hasWaitingApproval()) {
      fill();
      say(t("Answer the card first; the recipient changes after it."));
      return false;
    }
    say(null);
    picker.disabled = true;
    // The picker names the new recipient already: nothing typed meanwhile may go to the old one.
    const leaving = active;
    leaving.element.inert = true;
    try {
      if (!id && !deps.zecaOn()) throw new Error(t("Zeca is off (Settings → Flock & Zeca)."));
      await active.flushDraft();
      if (mine !== request) return false;
      let next = deps.companion;
      // Opened from its bird before the picker was ever used: the profiles are read first.
      if (id && !known.has(id)) await load();
      if (mine !== request) return false;
      if (id) {
        const profile = known.get(id);
        if (!profile || !deps.api) throw new Error(t("Could not load recipients. Your current conversation stays open."));
        next = panels.get(id) ?? create(profile);
        next.setAccess(profile.access);
        next.setProfileRevision(profile.revision);
        next.setProfileState(profile.state);
      }
      await next.restore();
      if (mine !== request) return false;
      const previous = active;
      active = next;
      activeId = id;
      place();
      deps.swap(previous, next);
      fill();
      return true;
    } catch {
      if (mine === request) {
        fill();
        say(t("Could not open this conversation. Your current conversation stays open."));
      }
      return false;
    } finally {
      if (mine === request) { picker.disabled = false; leaving.element.inert = false; }
    }
  }

  picker.addEventListener("focus", () => { void load(); });
  picker.addEventListener("change", () => {
    if (picker.value === "manage") { picker.value = activeId ?? "zeca"; deps.manage?.(); return; }
    void select(picker.value === "zeca" ? null : picker.value);
  });
  fill();
  place();

  return {
    element,
    note,
    active: () => active,
    profile: () => activeId,
    select,
    receive: (profile, delta) => panels.get(profile)?.receive(delta),
    sync: (profile, s) => panels.get(profile)?.sync(s),
    all: () => [deps.companion, ...panels.values()],
    load,
    available: () => usable().length > 0,
    ready: async () => {
      if (activeId || deps.zecaOn()) return true;
      if (!usable().length) await load();
      const first = usable()[0];
      return !!first && await select(first.id);
    },
    takes: recipient => recipient === undefined || recipient === activeId,
  };
}
