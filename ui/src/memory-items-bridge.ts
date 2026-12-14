// Tauri command wrappers for the deep memory's items in the Nest (MEM-25).
// Kept separate from ui/src/bridge.ts to stay strictly under the file-size ratchet.
import { invoke } from "@tauri-apps/api/core";

/** One of the deep memory's items, as the Nest lists it. */
export type MemoryItem = {
  id: number;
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
};

/** The items, or null when the deep memory is off. */
export const memoryItems = () => invoke<MemoryItem[] | null>("memory_items");
/** Drops an active item, or restores a dropped or done one. */
export const memoryItemSet = (id: number, restore: boolean) => invoke<void>("memory_item_set", { id, restore });
