// Tauri command wrappers for the deep memory's items in the Nest (MEM-25).
// Kept separate from ui/src/bridge.ts to stay strictly under the file-size ratchet.
import { invoke } from "@tauri-apps/api/core";

/** One of the deep memory's items, as the Nest lists it. */
export type MemoryItem = {
  id: number;
  /** Where its project is: "local", or a WSL distro's machine id. */
  machine: string;
  /** "observed" (a model read it) or "user" (you wrote or edited it). */
  origin: "observed" | "user";
  /** Given first, never set aside for going unused, never changed by a model. */
  pinned: boolean;
  kind: "decision" | "fact" | "lesson" | "pitfall" | "task" | "preference";
  status: "active" | "done" | "superseded" | "dropped";
  /** The project's folder; null for one about the user. */
  root: string | null;
  text: string;
  /** The agent of the newest session that said it, by registry id. */
  agent: string;
  sources: number;
  sinceMs: number;
  untilMs: number | null;
  reason: string;
  /** Read from an agent's words after outside content: never shared or recalled. */
  outside: boolean;
  /** How many times an agent or Zeca's chat was given it, the newest, and to whom (an agent id, or "zeca"). */
  uses: number;
  usedMs: number | null;
  usedBy: string | null;
};

/** The items, or null when the deep memory is off. */
export const memoryItems = () => invoke<MemoryItem[] | null>("memory_items");
/** Drops an active item, or restores a dropped or done one. */
export const memoryItemSet = (id: number, restore: boolean) => invoke<void>("memory_item_set", { id, restore });
/** Your own words for an active item; it becomes yours. */
export const memoryItemEdit = (id: number, text: string) => invoke<void>("memory_item_edit", { id, text });
/** Pins or unpins an active item. */
export const memoryItemPin = (id: number, pinned: boolean) => invoke<void>("memory_item_pin", { id, pinned });
/** An item you write: for a project the list shows (its machine and folder), or about you (both null). */
export const memoryItemAdd = (machine: string | null, root: string | null, kind: MemoryItem["kind"], text: string) =>
  invoke<void>("memory_item_add", { machine, root, kind, text });

/** The messages of the piece of session an item came from. */
export type ItemSource = {
  agent: string;
  root: string;
  /** The WSL distro it was said in; null on this computer. */
  machineName: string | null;
  /** An agent's words after outside content come with empty text and outside set. */
  lines: { user: boolean; text: string; ms: number; outside: boolean }[];
};
/** Null when its messages are no longer kept, or the deep memory is off. */
export const memoryItemSource = (id: number) => invoke<ItemSource | null>("memory_item_source", { id });
