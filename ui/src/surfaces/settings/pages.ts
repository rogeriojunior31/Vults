// The Settings pages and their sidebar groups, shared with the Nest's palette.
import { tk } from "../../i18n";
import type { IconName } from "../../island/icons";
import { labOn } from "../../labs";

export type Page = "zeca" | "dictation" | "general" | "appearance" | "island" | "sound" | "shortcuts" | "agents" | "chat" | "approvals" | "projects" | "tasks" | "activity" | "connectors" | "phone" | "machines" | "flock" | "labs" | "about";

/** The sidebar's groups, in the prototype's order: how it feels, the work, the system. */
export const GROUPS = [
  { id: "companion", label: tk("Zeca, chat and agents") },
  { id: "experience", label: tk("Experience") },
  { id: "work", label: tk("Work") },
  { id: "system", label: tk("System") },
] as const;

/** `lab`: the page exists only while that Lab is on (`pageShown`). */
export const PAGES: { id: Page; label: string; group: (typeof GROUPS)[number]["id"]; icon: IconName; lab?: string }[] = [
  { id: "zeca", label: "Zeca", group: "companion", icon: "bird" },
  { id: "chat", label: tk("Chat & voice"), group: "companion", icon: "chat" },
  { id: "agents", label: tk("Agents"), group: "companion", icon: "terminal" },
  { id: "general", label: tk("General"), group: "experience", icon: "gear" },
  { id: "appearance", label: tk("Appearance"), group: "experience", icon: "palette" },
  { id: "island", label: tk("Island"), group: "experience", icon: "island" },
  { id: "sound", label: tk("Sound and notifications"), group: "experience", icon: "sound" },
  { id: "shortcuts", label: tk("Keyboard shortcuts"), group: "experience", icon: "keyboard" },
  { id: "dictation", label: tk("Dictation"), group: "experience", icon: "mic" },
  { id: "flock", label: tk("Flock"), group: "experience", icon: "flock" },

  { id: "approvals", label: tk("Approvals"), group: "work", icon: "check" },
  { id: "projects", label: tk("Projects"), group: "work", icon: "folder" },
  { id: "tasks", label: tk("Scheduled tasks"), group: "work", icon: "clock" },
  { id: "activity", label: tk("History and budget"), group: "system", icon: "bars" },
  { id: "connectors", label: tk("Connection setup"), group: "system", icon: "plug" },
  { id: "phone", label: tk("Phone"), group: "system", icon: "phone" },
  { id: "machines", label: tk("Machines"), group: "system", icon: "terminal", lab: "wsl" },
  { id: "labs", label: tk("Labs"), group: "system", icon: "flask" },
  { id: "about", label: tk("About"), group: "system", icon: "info" },
];

/** Whether a page (by id) is offered: one behind a Lab only while it is on. An unknown id is not this
 *  list's to hide. */
export const pageShown = (id: string, labs: Record<string, boolean>): boolean => {
  const lab = PAGES.find(p => p.id === id)?.lab;
  return lab === undefined || labOn(labs, lab);
};
