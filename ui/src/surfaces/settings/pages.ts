// The Settings pages and their sidebar groups, shared with the Nest's palette.
import { tk } from "../../i18n";
import type { IconName } from "../../island/icons";
import { labOn } from "../../labs";

export type Page = "zeca" | "memory" | "web" | "dictation" | "general" | "appearance" | "island" | "sound" | "shortcuts" | "agents" | "chat" | "approvals" | "projects" | "tasks" | "activity" | "connectors" | "phone" | "machines" | "flock" | "labs" | "about";

/** The sidebar's groups, as t3code's: the basics on top with General first and no title, then
 *  Zeca, the agents, the code and the connections, and the system last, set apart. `quiet`: no title
 *  in the sidebar (the narrow picker still names it). */
export const GROUPS = [
  { id: "basics", label: tk("Basics"), quiet: true },
  { id: "zeca", label: tk("Zeca and the flock"), quiet: false },
  { id: "agents", label: tk("Agents"), quiet: false },
  { id: "code", label: tk("Code"), quiet: false },
  { id: "connections", label: tk("Connections"), quiet: false },
  { id: "system", label: tk("System"), quiet: true },
] as const;

/** `lab`: the page exists only while that Lab is on (`pageShown`). */
export const PAGES: { id: Page; label: string; group: (typeof GROUPS)[number]["id"]; icon: IconName; lab?: string }[] = [
  { id: "general", label: tk("General"), group: "basics", icon: "gear" },
  { id: "appearance", label: tk("Appearance"), group: "basics", icon: "palette" },
  { id: "island", label: tk("Island"), group: "basics", icon: "island" },
  { id: "sound", label: tk("Sound and notifications"), group: "basics", icon: "sound" },
  { id: "shortcuts", label: tk("Keyboard shortcuts"), group: "basics", icon: "keyboard" },
  { id: "dictation", label: tk("Dictation"), group: "basics", icon: "mic" },

  { id: "zeca", label: "Zeca", group: "zeca", icon: "bird" },
  { id: "memory", label: tk("Memory"), group: "zeca", icon: "archive" },
  { id: "flock", label: tk("Flock"), group: "zeca", icon: "flock" },
  { id: "web", label: tk("Web"), group: "zeca", icon: "search" },

  { id: "agents", label: tk("Agents"), group: "agents", icon: "terminal" },
  { id: "chat", label: tk("Chat"), group: "agents", icon: "chat" },
  { id: "approvals", label: tk("Approvals"), group: "agents", icon: "check" },
  { id: "tasks", label: tk("Scheduled tasks"), group: "agents", icon: "clock" },

  { id: "projects", label: tk("Projects"), group: "code", icon: "folder" },
  { id: "connectors", label: tk("Repositories and issues"), group: "code", icon: "branch" },

  { id: "machines", label: tk("Machines"), group: "connections", icon: "terminal", lab: "wsl" },
  { id: "phone", label: tk("Phone"), group: "connections", icon: "phone" },

  { id: "activity", label: tk("Usage and budget"), group: "system", icon: "bars" },
  { id: "labs", label: tk("Labs"), group: "system", icon: "flask" },
  { id: "about", label: tk("About"), group: "system", icon: "info" },
];

/** Whether a page (by id) is offered: one behind a Lab only while it is on. An unknown id is not this
 *  list's to hide. */
export const pageShown = (id: string, labs: Record<string, boolean>): boolean => {
  const lab = PAGES.find(p => p.id === id)?.lab;
  return lab === undefined || labOn(labs, lab);
};
