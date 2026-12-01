// A session's identity is its agent, its id and its machine: two machines may hand out the same id.
// Every key and every match in the UI goes through here, so a distro's session never meets a local one.
import { t } from "./i18n";
import type { AgentKind, SessionRef } from "./view.gen";

/** What names a session: a `SessionView`, a `SessionRef`, or a fixture written before machines. */
export type SessionId = { agent: AgentKind; id: string; machine?: string | null };
/** A card or an ended request names its session by `session`, not `id`. */
type Asked = { agent: string; session: string; machine?: string | null };

export const LOCAL_MACHINE = "local";

/** This computer: also what an absent machine means. */
export const isLocal = (machine: string | null | undefined): boolean => !machine || machine === LOCAL_MACHINE;

// A local key stays `agent:id`: DOM keys, stored places and older fixtures were written that way.
const keyOf = (agent: string, id: string, machine: string | null | undefined): string =>
  isLocal(machine) ? `${agent}:${id}` : `${agent}:${id}@${machine}`;

export const sessionKey = (s: { agent: string; id: string; machine?: string | null }): string => keyOf(s.agent, s.id, s.machine);

/** The key of the session a card (or an ended request) belongs to. */
export const askKey = (a: Asked): string => keyOf(a.agent, a.session, a.machine);

export const sameSession = (
  a: { agent: string; id: string; machine?: string | null } | null | undefined,
  b: { agent: string; id: string; machine?: string | null } | null | undefined,
): boolean => !!a && !!b && sessionKey(a) === sessionKey(b);

/** Whether that card is this session's. */
export const askedBy = (a: Asked | null | undefined, s: { agent: string; id: string; machine?: string | null }): boolean =>
  !!a && askKey(a) === sessionKey(s);

/** What a command needs to name the session. */
export const sessionRef = (s: SessionId): SessionRef => ({ agent: s.agent, id: s.id, machine: s.machine || LOCAL_MACHINE });

/** The machine's name when it is not this computer (a distro's name is a proper noun). */
export const machineLabel = (s: { machine?: string | null; machine_name?: string | null }): string | null =>
  isLocal(s.machine) ? null : s.machine_name || s.machine!.replace(/^wsl:/, "");

/** Where a session, or a card's command, runs: null on this computer. */
export const machineSentence = (s: { machine?: string | null; machine_name?: string | null }): string | null => {
  const name = machineLabel(s);
  return name === null ? null : t("Runs in the WSL distro {name}.", { name });
};
