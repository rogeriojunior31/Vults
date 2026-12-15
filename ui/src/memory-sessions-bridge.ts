// Tauri command wrappers for the deep memory's sessions in the Nest's History search (MEM-14).
// Kept separate from ui/src/bridge.ts to stay strictly under the file-size ratchet.
import { invoke } from "@tauri-apps/api/core";

/** A message of an agent's session holding the search's words. */
export type SessionHit = {
  message: number;
  agent: string;
  /** The folder's name; empty when not known. */
  project: string;
  root: string;
  /** The WSL distro it ran in; null on this computer. */
  machineName: string | null;
  ms: number;
  user: boolean;
  text: string;
};

/** A message around an opened hit. An agent's words after outside content come without text. */
export type SessionLine = { message: number; ms: number; user: boolean; text: string; outside: boolean };

/** Null with the deep memory off. */
export const memorySessionsSearch = (query: string) => invoke<SessionHit[] | null>("memory_sessions_search", { query });
export const memorySessionAround = (message: number) => invoke<SessionLine[] | null>("memory_session_around", { message });
