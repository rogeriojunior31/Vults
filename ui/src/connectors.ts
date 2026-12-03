// Every connector Settings offers. Adding one: an entry here, plus the Rust side
// (docs/contributing/connectors.md). The id must match `Connector::id()`.

import { t, tk } from "./i18n";
import { el } from "./dom";

export interface ConnectorInfo {
  id: string;
  name: string;
  /** One sentence: what it watches and how it signs in. */
  about: string;
}

export const CONNECTORS: ConnectorInfo[] = [
  {
    id: "github",
    name: "GitHub",
    about: tk(
      "Your open pull requests (checks, approvals, changes requested), reviews requested from you, and checks on the default branch of your recently pushed repositories. Uses the GitHub CLI (gh) you are already logged into; Vults never sees a token.",
    ),
  },
  {
    id: "gitlab",
    name: "GitLab",
    about: tk("Your open merge requests, review requests, diff sizes, reviewers and individual pipeline jobs on GitLab.com, plus default-branch checks and releases from 10 recently active contributed projects. Uses your GitLab CLI (glab) login. Read only. Sign in with glab auth login --hostname gitlab.com."),
  },
  { id: "gitea", name: "Gitea", about: tk("Your open pull requests, reviews, head-commit checks, Actions jobs, default branches and releases on your Gitea instance. Uses the URL and access token saved in Settings. Read only; larger polls slow down to stay within the daily request budget.") },
];

const ERRORS = [
  tk("Gitea returned incomplete or invalid data. The previous snapshot is kept."),
  tk("Could not read Gitea. Check the connection and try again."),
  tk("Check the Gitea URL and token in Settings."),
  tk("Could not read the Gitea connection."),
  tk("Could not save the Gitea connection."),
  tk("This Gitea token is too long for Windows Credential Manager. Use a shorter token."),
  tk("The Gitea connection changed. Reload Settings and try again."),
  tk("Enter a valid HTTPS Gitea base URL without credentials, query or fragment."),
  tk("Enter a Gitea access token for this URL."),
  tk("Turn off Gitea before changing its connection."),
  tk("gh isn't logged in: run `gh auth login` in a terminal"),
  tk("The GitHub CLI (gh) isn't installed"),
  tk("GitHub took too long to answer"),
  // A WSL distro's `gh`, when the user chose it on Settings → Machines (`app/src/machines/gh.rs`).
  tk("The WSL distro chosen for the GitHub CLI is not connected right now. Check it in Settings → Machines, or use this computer's GitHub CLI there."),
  tk("The GitHub CLI (gh) isn't installed in the WSL distro chosen for it. Install it there, or use this computer's GitHub CLI in Settings → Machines."),
  tk("The WSL distro chosen for the GitLab CLI is not connected right now. Check it in Settings → Machines, or use this computer's GitLab CLI there."),
  tk("The GitLab CLI (glab) isn't installed in the WSL distro chosen for it. Install it there, or use this computer's GitLab CLI in Settings → Machines."),
  tk("The GitLab CLI (glab) is not installed."),
  tk("Sign in to GitLab.com with glab auth login --hostname gitlab.com."),
  tk("GitLab did not respond in time."),
  tk("Could not read GitLab. Check glab and try again."),
  tk("GitLab returned incomplete or invalid data. The previous snapshot is kept."),
  tk("GitLab returned more than 50 items in a group. The previous snapshot is kept."),
];
/** A sentence with `code` in backticks, as nodes: the command shows as code, not as raw marks. */
export function withCode(text: string): Node[] {
  return text.split("`").map((part, i) => (i % 2 ? el("code", { text: part }) : document.createTextNode(part)));
}

/** A connector's read error, in the user's language. */
export function connectorError(error: string): string {
  const known = connectorMessage(error);
  // A tool's own words (gh, glab, the network), not one of ours: said inside a sentence of ours.
  return known ?? t("It could not be read: {error}", { error });
}

/** One of the app's own connector sentences, translated; none for a tool's own words. */
export function connectorMessage(error: string): string | null {
  if (ERRORS.includes(error)) return t(error);
  const limited = /^rate limited, retrying in (\d+)s$/.exec(error);
  return limited ? t("Rate limited. Retrying in {seconds} seconds.", { seconds: limited[1] }) : null;
}
