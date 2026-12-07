import type { ChatMention, ChatProvider, SessionView } from "../bridge";
import { NAME_BY_KIND } from "../agents";
import { el } from "../dom";
import { t, tk } from "../i18n";

/** The chat's own commands, for the `/` menu: what each does, in a few words. */
/** `zeca`: only in Zeca's chat. A specialist never reads his memory nor another session's context. */
export const COMMANDS: { name: string; about: string; zeca?: true }[] = [
  { name: "remember", about: tk("Zeca keeps a fact in his memory"), zeca: true },
  { name: "forget", about: tk("Zeca drops a fact from his memory"), zeca: true },
  { name: "continue", about: tk("Go on with a session that stopped in this folder"), zeca: true },
  { name: "new", about: tk("Start a new conversation") },
];

export type MentionRow = {
  label: string;
  detail: string;
  mention: ChatMention;
  path?: string;
  command?: string;
};

/** Builds a session `@` mention entry and disambiguates duplicate session titles. */
export function sessionMention(s: SessionView, all: readonly SessionView[]): { label: string; mention: ChatMention } {
  const agent = s.agent_name ?? (s.agent === "other" ? t("Agent") : NAME_BY_KIND[s.agent]);
  const duplicates = all.filter(other => other.agent === s.agent && other.project === s.project).length > 1;
  // Two sessions in one project: the agent's own title tells which.
  const name = duplicates && s.title ? `${s.project} · ${s.title}` : s.project;
  const label = t("Session: {session}", { session: `${agent} · ${name}` });
  const tokenLabel = duplicates ? `${label} · ${s.id}` : label;
  return { label, mention: { token: `@${JSON.stringify(tokenLabel)}`, target: { kind: "session", agent: s.agent, id: s.id } } };
}

/** Inserts a path token into the draft at the caret, as `@` puts it. */
export function referencePathIntoInput(input: HTMLTextAreaElement, path: string): void {
  const token = /[\s"]/u.test(path) ? `@${JSON.stringify(path)}` : `@${path}`;
  const at = input.selectionStart ?? input.value.length;
  const before = input.value.slice(0, at);
  const inserted = `${before && !/\s$/.test(before) ? " " : ""}${token} `;
  input.value = before + inserted + input.value.slice(input.selectionEnd ?? at);
  const caret = at + inserted.length;
  input.setSelectionRange(caret, caret);
}

export interface MentionsHost {
  element: HTMLElement;
  input: HTMLTextAreaElement;
  specialist: boolean;
  enabled: boolean;
  provider: ChatProvider;
  native: boolean;
  folder: string | null;
  sessions: readonly SessionView[];
  mentions: ChatMention[];
  hasMenuOpen(): boolean;
  closeMenus(): void;
  fetchSkills?: (folder: string | null) => Promise<{ name: string; about: string }[]>;
  fetchPaths?: (folder: string | null, query: string) => Promise<{ path: string; dir: boolean }[]>;
  onNewCommand(): void;
  onDraftEdited(): void;
}

/** Manages the `@` file/session/project mention popup and `/` slash-command menu. */
export class ChatMentionsController {
  readonly menu = el("div", { class: "menu mention-menu" });
  rows: MentionRow[] = [];
  pathHits: { folder: string | null; query: string; hits: { path: string; dir: boolean }[] } | null = null;
  skills: { folder: string | null; list: { name: string; about: string }[] } | null = null;
  pathsAsked = 0;
  index = 0;
  start = 0;

  constructor(menuId: string, private readonly host: MentionsHost) {
    this.menu.id = menuId;
    this.menu.setAttribute("role", "listbox");
    this.menu.setAttribute("aria-label", t("Sessions and projects"));
    this.host.input.setAttribute("aria-autocomplete", "list");
    this.host.input.setAttribute("aria-controls", this.menu.id);
    this.close();
  }

  isOpen(): boolean {
    return this.menu.classList.contains("on");
  }

  close(): void {
    this.menu.classList.remove("on");
    this.host.input.setAttribute("aria-expanded", "false");
    this.host.input.setAttribute("aria-activedescendant", "");
    this.rows = [];
    this.index = 0;
  }

  handleKey(e: KeyboardEvent): boolean {
    if (e.shiftKey && (e.key === "Enter" || e.key === "Tab")) {
      this.close();
      return false;
    }
    if (!this.isOpen() || !["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) {
      return false;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") this.close();
    else if (e.key === "Enter" || e.key === "Tab") this.pick();
    else {
      this.index = (this.index + (e.key === "ArrowDown" ? 1 : -1) + this.rows.length) % this.rows.length;
      this.paint();
    }
    return true;
  }

  refresh(): void {
    if (!this.host.enabled) {
      this.close();
      return;
    }
    const { input } = this.host;
    const end = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, end);
    // `/` at the start of the draft: the chat's own commands.
    const slash = /^\/([a-z0-9_:-]*)$/u.exec(before)?.[1];
    // A specialist takes no flock mentions nor Zeca's own commands: its @ lists only its folder's files.
    if (slash !== undefined) {
      if (this.host.hasMenuOpen()) this.host.closeMenus();
      this.start = 0;
      const skilled = this.host.provider === "claude" && this.host.native && !!this.host.fetchSkills;
      if (skilled && this.skills?.folder !== this.host.folder) {
        const folder = this.host.folder;
        this.skills = { folder, list: [] };
        void this.host.fetchSkills!(folder).then(list => {
          if (this.skills?.folder !== folder) return;
          this.skills = { folder, list };
          if (/^\/[a-z0-9_:-]*$/u.test(this.host.input.value)) this.refresh();
        }, () => {});
      }
      const skills = skilled ? (this.skills?.list ?? []).filter(s => !COMMANDS.some(c => c.name === s.name)) : [];
      this.rows = [
        ...COMMANDS.filter(c => c.name.startsWith(slash) && !(c.zeca && this.host.specialist)).map(c => ({ name: c.name, about: t(c.about) })),
        ...skills.filter(s => s.name.startsWith(slash)).map(s => ({ name: s.name, about: s.about || t("A Claude Code skill") })),
      ].slice(0, 30).map(c => ({
        label: `/${c.name}`,
        detail: c.about,
        command: c.name,
        mention: { token: `/${c.name}`, target: { kind: "project", cwd: "" } },
      }));
      if (!this.rows.length) {
        this.close();
        return;
      }
      this.index = Math.min(this.index, this.rows.length - 1);
      this.paint();
      return;
    }
    const typed = /(?:^|\s)@([^@"\n]*)$/u.exec(before)?.[1];
    if (typed === undefined || this.host.mentions.length >= 8 || (input.selectionEnd !== null && input.selectionEnd !== undefined && input.selectionEnd !== end)) {
      this.close();
      return;
    }
    const query = typed.toLocaleLowerCase();
    if (this.host.hasMenuOpen()) this.host.closeMenus();
    const previous = this.rows[this.index]?.mention.token;
    const rows: MentionRow[] = [];
    const sessions = this.host.specialist ? [] : this.host.sessions;
    const projects = new Map(sessions.filter(s => s.cwd).map(s => [s.cwd!, s.project]));
    for (const [cwd, project] of projects) {
      const duplicates = [...projects.values()].filter(p => p === project).length > 1;
      const label = t("Project: {project}", { project });
      const tokenLabel = duplicates ? t("Project: {project}", { project: cwd }) : label;
      rows.push({ label, detail: cwd, mention: { token: `@${JSON.stringify(tokenLabel)}`, target: { kind: "project", cwd } } });
    }
    for (const s of sessions) {
      rows.push({ ...sessionMention(s, sessions), detail: [s.cwd, s.id].filter(Boolean).join(" · ") });
    }
    this.start = end - (typed.length + 1);
    const pathRows: MentionRow[] = [];
    if (query && this.host.folder && this.host.fetchPaths) {
      const hits = this.pathHits;
      if (hits && hits.folder === this.host.folder && hits.query === query) {
        for (const hit of hits.hits) {
          const token = /[\s"]/u.test(hit.path) ? `@${JSON.stringify(hit.path)}` : `@${hit.path}`;
          pathRows.push({
            label: hit.dir ? t("Folder: {path}", { path: hit.path }) : t("File: {path}", { path: hit.path }),
            detail: this.host.folder,
            mention: { token, target: { kind: "project", cwd: this.host.folder } },
            path: token,
          });
        }
      } else {
        const asked = ++this.pathsAsked;
        const folder = this.host.folder;
        void this.host.fetchPaths(folder, query).then(found => {
          if (asked !== this.pathsAsked) return;
          this.pathHits = { folder, query, hits: Array.isArray(found) ? found : [] };
          this.refresh();
        }, () => {});
      }
    }
    const flock = rows.filter(
      r => `${r.label} ${r.detail}`.toLocaleLowerCase().includes(query) && !this.host.mentions.some(m => m.token === r.mention.token),
    );
    this.rows = [...pathRows, ...flock].slice(0, 8);
    if (!this.rows.length) {
      this.close();
      return;
    }
    this.index = Math.max(0, this.rows.findIndex(r => r.mention.token === previous));
    this.paint();
  }

  paint(): void {
    this.menu.replaceChildren(
      ...this.rows.map((row, i) => {
        const button = el(
          "button",
          { class: `menu-item${i === this.index ? " on" : ""}`, onclick: () => { this.index = i; this.pick(); } },
          el("strong", { text: row.label }),
          el("small", { text: row.detail }),
        );
        button.id = `${this.menu.id}-${i}`;
        button.setAttribute("role", "option");
        button.tabIndex = -1;
        button.setAttribute("aria-selected", String(i === this.index));
        button.addEventListener("pointerdown", event => event.preventDefault());
        return button;
      }),
    );
    this.menu.classList.add("on");
    this.size();
    this.host.input.setAttribute("aria-expanded", "true");
    this.host.input.setAttribute("aria-activedescendant", `${this.menu.id}-${this.index}`);
    this.menu.children[this.index]?.scrollIntoView?.({ block: "nearest" });
  }

  size(): void {
    if (!this.isOpen()) return;
    const box = this.host.element.getBoundingClientRect();
    const composer = this.menu.parentElement?.getBoundingClientRect();
    const zoom = box.height / this.host.element.offsetHeight || 1;
    if (composer && Number.isFinite(composer.top - box.top)) {
      this.menu.style.maxHeight = `${Math.max(40, Math.min(240, (composer.top - box.top) / zoom - 6))}px`;
    }
  }

  pick(): void {
    const row = this.rows[this.index];
    if (!row) return;
    const { input } = this.host;
    if (row.command) {
      this.close();
      if (row.command === "new") {
        input.value = "";
        this.host.onDraftEdited();
        this.host.onNewCommand();
        return;
      }
      input.value = `/${row.command} `;
      const caret = input.value.length;
      input.setSelectionRange(caret, caret);
      this.host.onDraftEdited();
      input.focus();
      return;
    }
    const end = input.selectionStart ?? input.value.length;
    const inserted = `${row.path ?? row.mention.token} `;
    input.value = input.value.slice(0, this.start) + inserted + input.value.slice(end);
    if (!row.path) this.host.mentions.push(row.mention);
    const caret = this.start + inserted.length;
    input.setSelectionRange(caret, caret);
    this.close();
    this.host.onDraftEdited();
    input.focus();
  }
}
