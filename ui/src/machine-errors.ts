// Why a folder inside a WSL distro could not be read or written, or a chat's turn there could not
// run: the app's own sentences (`app/src/machines/workspace.rs` and `app/src/machines/chat.rs`,
// where tests check each one is here), kept in the catalogs so they are shown in the user's
// language.
import { t, tk } from "./i18n";

const SENTENCES: readonly string[] = [
  tk("This folder is in a WSL distro. Turn on Agents in WSL in Settings → Labs to work with it."),
  tk("This folder is in a WSL distro that is not connected. Turn the distro on in Settings → Machines, then try again."),
  tk("The copy of Vults inside this folder's WSL distro is older than this app. Turn the distro off and on again in Settings → Machines to update it."),
  tk("The WSL distro stopped answering before it was done. Try again."),
  tk("The WSL distro took too long to answer. Try again."),
  tk("The WSL distro is busy with other requests. Try again in a moment."),
  tk("The WSL distro answered something Vults could not read."),
  tk("That folder cannot be reached inside its WSL distro."),
  tk("This file is in a WSL distro and has no path Windows can open."),
  tk("This WSL distro already runs as many chat processes as Vults starts there at once. Stop one, then try again."),
  tk("This conversation's folder is no longer there in its WSL distro."),
  tk("A file could not be copied into the WSL distro, so nothing was sent. Try again."),
  tk("The WSL distro stopped while this turn was running."),
  tk("The command could not be prepared in the WSL distro. Try again."),
  tk("The specialist's tools could not be prepared in the WSL distro, so nothing was sent. Try again."),
];

const raw = (error: unknown): string => (error instanceof Error ? error.message : String(error)).trim();

/** Why a session's local server did not open, as the app's code says it (`machines/servers.rs`).
 *  `name` is the session's WSL distro; a failure with none is the browser's. */
export function serverFailure(error: unknown, name: string | null): string {
  if (name !== null) {
    switch (raw(error)) {
      case "server:not_forwarded":
        return t("This server runs inside the WSL distro {name}, and Windows cannot reach it at localhost. WSL forwards a distro's localhost only in some network setups, and never while Windows itself uses that port. Open it in a browser inside the distro, or check WSL's localhost forwarding.", { name });
      case "server:stopped":
        return t("Nothing answers at that address in the WSL distro {name} any more: the server has stopped.", { name });
      case "server:unknown":
        return t("Nothing answers at that address on this computer, and the WSL distro {name} could not be asked whether the server still runs.", { name });
    }
  }
  return t("The browser could not be opened.");
}

/** The distro's sentence in the user's language, when `error` is one of them; else null. */
export function distroFailure(error: unknown): string | null {
  const said = raw(error);
  return SENTENCES.includes(said) ? t(said) : null;
}
