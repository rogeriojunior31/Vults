// Settings → Approvals → Policies (ADR 0002): the user writes a policy, sees it as a
// diff against the one in place, and accepts it with a click; revoking one makes its cards ask
// again. The app records each click as a consent, and only those answer.
import {
  Bridge,
  type PolicyError,
  type PolicyPreview,
  type PolicyRow,
} from "../../bridge";
import { failure } from "../../errors";
import { el } from "../../dom";
import { locale, t, tk } from "../../i18n";
import { button, confirmed, diff } from "./pieces";
import { machinesOn } from "./machines";

const ERRORS: Record<PolicyError["kind"], string> = {
  "unknown-word": tk("Line {line}: start it with allow, deny, ask, project or agents."),
  "unknown-what": tk("Line {line}: after allow, deny or ask comes read, read-external, write, external, command or tool."),
  destructive: tk("Line {line}: destructive actions always ask; a policy can't answer them."),
  missing: tk("Line {line}: something is missing after the first word."),
  metacharacters: tk("Line {line}: a command can't hold shell symbols, quotes or globs, only a last * for more words."),
  "not-absolute": tk("Line {line}: the project is a whole folder path, such as ~/Projects/site."),
  twice: tk("Line {line}: project and agents come once each."),
  "unknown-agent": tk("Line {line}: the agents are claude, codex, opencode, qwen and copilot."),
  empty: tk("Line {line}: a policy needs at least one allow, deny or ask line."),
  "never-allowed": tk("Line {line}: allow a shell by its commands; an MCP tool can only be denied or asked."),
};

function template(): string {
  return [
    `# ${t("A policy: one rule per line. Lines that start with # are notes.")}`,
    "project ~/Projects/site",
    "allow read",
    "allow command git status",
    "allow command git diff *",
    "deny external",
    "",
  ].join("\n");
}

let policies: PolicyRow[] = [];
/** The text being written; null while the editor is closed. */
let draft: string | null = null;
/** The policy being edited (its consent), when the draft started from one. */
let editing: number | null = null;
/** The review of `draft` the Accept click would take. */
let review: { text: string; preview: PolicyPreview } | null = null;
let message: { text: string; error: boolean } | null = null;
/** Where the policy being written holds: null for this computer, else a WSL distro's machine
 *  (`wsl:<name>`). A policy answers on one machine only (docs/dev/wsl.md, B5). */
let where: string | null = null;

/** The choice of machine, shown only while a distro is turned on: with none, every policy is
 *  this computer's and nothing is asked. */
function whereChoice(render: () => void): HTMLElement | null {
  const distros = machinesOn();
  if (!distros.length && where === null) return null;
  const box = el("select", { class: "field dropdown" });
  const options: [string | null, string][] = [[null, t("This computer")], ...distros.map((m): [string | null, string] => [m.machine, t("The WSL distro {name}", { name: m.name })])];
  // A policy being edited for a distro that is off now still shows where it holds.
  if (where !== null && !options.some(([machine]) => machine === where)) options.push([where, t("The WSL distro {name}", { name: where.replace(/^wsl:/, "") })]);
  for (const [machine, label] of options) {
    const option = el("option", { text: label });
    option.value = machine ?? "";
    option.selected = machine === where;
    box.append(option);
  }
  box.setAttribute("aria-label", t("Where this policy holds"));
  // An edited policy stays on its machine: moving one is revoking it and writing another.
  box.disabled = editing !== null;
  box.addEventListener("change", () => {
    where = box.value || null;
    // The review was of the other machine's policies: a new one is needed.
    review = null;
    render();
  });
  return el("label", { class: "policy-where" },
    el("span", { text: t("Where this policy holds") }),
    box,
    where !== null ? el("span", { class: "note", text: t("It answers only for agents in that distro. A folder is written as the distro names it, and ~ is the home folder there.") }) : null);
}

export async function refreshPolicies(render: () => void): Promise<void> {
  try {
    policies = await Bridge.policiesList();
  } catch (e) {
    policies = [];
    message = { text: failure(t("Could not read your policies."), e), error: true };
  }
  render();
}

function editor(render: () => void): HTMLElement {
  const area = el("textarea", { class: "policy-editor" });
  area.setAttribute("aria-label", t("Policy text"));
  area.spellcheck = false;
  area.value = draft ?? "";
  area.rows = 10;
  area.addEventListener("input", () => {
    draft = area.value;
    // A change after the review needs a new one: the click accepts only what was shown.
    if (review && review.text !== draft) {
      const at = area.selectionStart;
      review = null;
      render();
      // The page is drawn anew: the caret moves to the new editor.
      const fresh =
        document.querySelector<HTMLTextAreaElement>(".policy-editor");
      fresh?.focus();
      fresh?.setSelectionRange(at, at);
    }
  });
  const appendRule = (line: string) => {
    const base = area.value.trimEnd();
    area.value = base ? `${base}\n${line}\n` : `${line}\n`;
    draft = area.value;
    if (review && review.text !== draft) {
      review = null;
      render();
      const fresh = document.querySelector<HTMLTextAreaElement>(".policy-editor");
      fresh?.focus();
      fresh?.setSelectionRange(draft.length, draft.length);
      return;
    }
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  };
  const help = el(
    "details",
    { class: "row-more policy-help" },
    el("summary", { text: t("Rule reference") }),
    el("p", {
      text: t("Each line starts with allow, deny, ask, project or agents. Targets: read, read-external, write, external, command or tool. Click a starter rule to append it:"),
    }),
    el(
      "div",
      { class: "policy-chips" },
      ...[
        "allow read",
        "allow command git status",
        "allow command git diff *",
        "deny external",
      ].map((rule) => {
        const chip = el("button", { class: "btn quiet policy-chip", text: rule, onclick: () => appendRule(rule) });
        chip.type = "button";
        return chip;
      }),
    ),
  );
  help.dataset.setting = "policy-help";
  const preview = review?.preview;
  const reviewed = review?.text;
  return el(
    "section",
    { class: "card policy-edit" },
    help,
    whereChoice(render),
    area,
    preview?.error
      ? el("p", {
          class: "note error",
          text: t(ERRORS[preview.error.kind], { line: preview.error.line }),
        })
      : null,
    preview && !preview.error && preview.diff ? diff(preview.diff) : null,
    preview && !preview.error && preview.revokes
      ? el("p", {
          class: "note warn",
          text: t("Accepting also revokes the policy you edited, for {project}.", {
            project: preview.revokes === "everywhere" ? t("Everywhere") : preview.revokes,
          }),
        })
      : null,
    preview && !preview.error && !preview.diff
      ? el("p", {
          class: "note",
          text: t("This is the policy in place already."),
        })
      : null,
    el(
      "div",
      { class: "actions" },
      button(t("Review"), () => {
        const text = draft ?? "";
        void Bridge.policyPreview(text, editing, where).then(
          (p) => {
            review = { text, preview: p };
            message = null;
            render();
          },
          (e) => {
            message = { text: failure(t("Could not check the policy."), e), error: true };
            render();
          },
        );
      }),
      preview && !preview.error && preview.diff && reviewed !== undefined
        ? button(
            t("Accept"),
            () => {
              void Bridge.policyAccept(reviewed, preview.diff, editing, where).then(
                () => {
                  draft = null;
                  editing = null;
                  where = null;
                  review = null;
                  message = {
                    text: t("Policy accepted. It answers from now on."),
                    error: false,
                  };
                  void refreshPolicies(render);
                },
                (e) => {
                  message = { text: failure(t("Could not accept the policy. Nothing changed."), e), error: true };
                  render();
                },
              );
            },
            true,
          )
        : null,
      button(t("Cancel"), () => {
        draft = null;
        editing = null;
        where = null;
        review = null;
        render();
      }),
    ),
  );
}

function policyCard(p: PolicyRow, render: () => void): HTMLElement {
  const when = new Date(p.at * 1000).toLocaleDateString(locale());
  return el(
    "section",
    { class: "card rows" },
    el(
      "div",
      { class: "row" },
      el(
        "div",
        { class: "row-text" },
        el("div", { class: "row-title", text: p.project ?? t("Everywhere") }),
        el("div", {
          class: "row-about",
          text: t("Accepted on {date}", { date: when }),
        }),
        p.machine ? el("div", { class: "row-about", text: t("Answers only in the WSL distro {name}.", { name: p.machine }) }) : null,
      ),
      button(t("Edit"), () => {
        draft = p.text;
        editing = p.consent;
        where = p.machine ? `wsl:${p.machine}` : null;
        review = null;
        render();
      }),
      confirmed(t("Revoke"), t("Cards this policy answered ask you again."), t("Revoke policy"), () =>
        Bridge.policyRevoke(p.consent).then(
          () => {
            message = {
              text: t("Policy revoked. Its cards ask again."),
              error: false,
            };
            void refreshPolicies(render);
          },
          (e) => {
            message = { text: failure(t("Could not revoke the policy. It still applies."), e), error: true };
            render();
          },
        ),
      ),
    ),
    el("pre", { class: "policy-text", text: p.text }),
  );
}

/** The section, under the Always rules. */
/** How many policies hold, and whether one is being written: its disclosure opens for the editor. */
export const policyCount = (): number => policies.length;
export const policyEditing = (): boolean => draft !== null;

export function policiesSection(render: () => void, titled = true): HTMLElement[] {
  return [
    titled ? el("h2", { text: t("Policies") }) : null,
    el("p", {
      class: "lede",
      text: t(
        "A policy answers cards for you: what to allow, deny or always ask. Destructive actions always ask, deny beats allow, and every answer is logged.",
      ),
    }),
    message
      ? el("p", {
          class: `note ${message.error ? "error" : "ok"}`,
          text: message.text,
        })
      : null,
    ...policies.map((p) => policyCard(p, render)),
    !policies.length && draft === null
      ? el(
          "section",
          { class: "card" },
          el("p", {
            class: "note",
            text: t("No policy. Your agents' cards ask you."),
          }),
        )
      : null,
    draft !== null
      ? editor(render)
      : el(
          "div",
          { class: "actions" },
          button(t("New policy"), () => {
            draft = template();
            editing = null;
            where = null;
            review = null;
            render();
          }),
        ),
  ].filter((x): x is HTMLElement => x !== null);
}
