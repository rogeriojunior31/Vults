// The workspace bar's connections (W4, W5): only what GitHub can do for this branch. *Create pull
// request* is drafted from the conversation, shown as a prepared write and sent with a click;
// *Open pull request* when one exists, with its checks dot. Nothing here writes on its own.
import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";
import { brandMark } from "../../brands";
import type { Workspace } from "./workspace-bar";

export type BranchPr = { number: number; title: string; url: string | null; draft: boolean; base: string | null; checks: "passing" | "failing" | "pending" | null };
export type BranchState = { base: string | null; pushed: boolean; pr: BranchPr | null };
export type CreatePr = { operation: "create"; repository: string; base: string; head: string; title: string; body: string; draft: boolean };

export type ForgeBackend = {
  branch: (repository: string, branch: string) => Promise<BranchState>;
  propose: (act: CreatePr) => Promise<{ id: number; login: string | null }>;
  confirm: (id: number) => Promise<unknown>;
  cancel: (id: number) => Promise<void>;
  /** A pull request on GitHub, by its number (the app builds the link). */
  open: (repository: string, number: number) => Promise<void>;
  /** The Connections tab, to turn GitHub on. */
  connections: () => void;
  /** Pushes the folder's branch to origin, on the user's click after a confirmation. */
  push?: (folder: string, branch: string) => Promise<void>;
};

/** What the conversation offers a new pull request: its title and the files it changed. */
export type Drafting = { title: () => string; files: () => string[] };

/** A branch name read as words: `feat/open-in` → `Open in`. */
export function titleFromBranch(branch: string): string {
  const words = (branch.split("/").pop() ?? branch).replace(/[-_]+/g, " ").trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : branch;
}

/** The body a new pull request starts with: the files the conversation changed, at most twenty. */
export function bodyFromFiles(files: string[]): string {
  if (!files.length) return "";
  const listed = files.slice(0, 20).map(f => `- \`${f.replace(/`/g, "")}\``);
  const more = files.length > 20 ? [t("…and {n} more files.", { n: files.length - 20 })] : [];
  return [t("Files changed in this conversation:"), ...listed, ...more].join("\n");
}

type Form = { title: string; body: string; base: string; draft: boolean };
type Stage =
  | { kind: "closed" }
  | { kind: "menu" }
  | { kind: "form"; form: Form; busy: boolean; error: string | null }
  | { kind: "preview"; form: Form; id: number; login: string | null; busy: boolean; error: string | null }
  | { kind: "push"; busy: boolean; error: string | null }
  | { kind: "pushed"; pr: number | null }
  | { kind: "done"; number: number | null };

export function createForge(backend: ForgeBackend, drafting: Drafting): {
  element: HTMLElement;
  /** The bar read its folder again: this branch's pull request is read again too. */
  update: (w: Workspace | null) => void;
} {
  const element = el("div", { class: "forge" });
  element.hidden = true;
  let w: Workspace | null = null;
  let state: BranchState | null = null;
  let failure: "off" | "read" | null = null;
  let stage: Stage = { kind: "closed" };
  let asked = 0;
  let readKey = "";

  const read = (force = false) => {
    if (!w?.github || !w.branch) { state = null; failure = null; paint(); return; }
    const key = `${w.github}@${w.branch}`;
    if (!force && key === readKey) return;
    readKey = key;
    const mine = ++asked;
    backend.branch(w.github, w.branch).then(s => {
      if (mine !== asked) return;
      state = s; failure = null; paint();
    }, error => {
      if (mine !== asked) return;
      state = null;
      // The app says why in English for the logs; the bar says it in the person's language.
      failure = /connector/i.test(String(error)) ? "off" : "read";
      paint();
    });
  };

  const close = (focus: boolean) => {
    if (stage.kind === "preview") void backend.cancel(stage.id).catch(() => {});
    stage = { kind: "closed" };
    paint();
    if (focus) element.querySelector<HTMLButtonElement>(".forge-toggle")?.focus();
  };
  element.addEventListener("keydown", e => { if (e.key === "Escape" && stage.kind !== "closed") { e.stopPropagation(); close(true); } });
  document.addEventListener("mousedown", e => {
    // A form being filled stays open; only the plain menu closes on a click elsewhere.
    if ((stage.kind === "menu" || stage.kind === "done" || stage.kind === "pushed") && !element.contains(e.target as Node)) close(false);
  });

  const startForm = () => {
    if (!w?.github || !w.branch || !state) return;
    const title = drafting.title().trim();
    stage = {
      kind: "form",
      form: {
        title: title && title !== t("New conversation") ? title : titleFromBranch(w.branch),
        body: bodyFromFiles(drafting.files()),
        base: state.base ?? "main",
        draft: true,
      },
      busy: false,
      error: null,
    };
    paint();
  };

  const preview = async () => {
    if (stage.kind !== "form" || !w?.github || !w.branch) return;
    const s = stage;
    const form = { ...s.form, title: s.form.title.trim(), base: s.form.base.trim() };
    if (!form.title || !form.base) { s.error = t("A pull request needs a title and a base branch."); paint(); return; }
    s.busy = true; s.error = null; paint();
    try {
      const got = await backend.propose({ operation: "create", repository: w.github, base: form.base, head: w.branch, title: form.title, body: form.body, draft: form.draft });
      if (stage !== s) { void backend.cancel(got.id).catch(() => {}); return; }
      stage = { kind: "preview", form, id: got.id, login: got.login, busy: false, error: null };
    } catch (error) {
      console.warn("create pull request", error);
      s.busy = false;
      s.error = t("GitHub could not prepare this pull request. Check that the branch is pushed and differs from the base.");
    }
    paint();
  };

  const send = async () => {
    if (stage.kind !== "preview") return;
    const s = stage;
    s.busy = true; s.error = null; paint();
    try {
      const out = await backend.confirm(s.id) as { pullRequest?: { number?: number } } | null;
      stage = { kind: "done", number: out?.pullRequest?.number ?? null };
      read(true);
    } catch (error) {
      console.warn("create pull request", error);
      s.busy = false;
      s.error = t("The pull request may not have been created. Check GitHub before trying again.");
    }
    paint();
  };

  const dot = (checks: BranchPr["checks"]) => {
    if (!checks) return null;
    const d = el("span", { class: `forge-dot ${checks}` });
    d.setAttribute("aria-hidden", "true");
    return d;
  };
  const checksWord = (checks: BranchPr["checks"]) =>
    checks === "passing" ? t("checks passing") : checks === "failing" ? t("checks failing") : checks === "pending" ? t("checks running") : "";

  const put = (box: HTMLElement, ...kids: (Node | null)[]) => { for (const k of kids) if (k) box.append(k); };
  const field = (label: string, input: HTMLElement) => el("label", { class: "forge-field" }, el("span", { text: label }), input);

  const panel = (): HTMLElement | null => {
    if (stage.kind === "closed") return null;
    const box = el("div", { class: "forge-pop" });
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", t("GitHub for this branch"));
    if (stage.kind === "menu") {
      if (failure === "off") {
        put(box, el("p", { class: "workspace-empty", text: t("Connect GitHub in Connections to see this branch's pull request.") }),
          el("button", { class: "btn secondary", text: t("Open Connections"), onclick: () => { close(false); backend.connections(); } }));
        return box;
      }
      if (failure === "read") {
        put(box, el("p", { class: "workspace-empty", text: t("This branch could not be read on GitHub.") }),
          el("button", { class: "btn secondary", text: t("Try again"), onclick: () => read(true) }));
        return box;
      }
      if (!state) { put(box, el("p", { class: "workspace-empty", text: t("Reading this branch on GitHub…") })); return box; }
      const pr = state.pr;
      // Commits made since the branch went up (Commit all in Changes, say) go up the same way.
      const ahead = w?.ahead ?? 0;
      const pushItem = (said: string) => backend.push && w?.branch
        ? el("button", { class: "forge-item", onclick: () => { stage = { kind: "push", busy: false, error: null }; paint(); } }, icon("update", 14, 1.8),
          el("span", { class: "forge-item-text" },
            el("strong", { text: t("Push to GitHub") }),
            el("span", { text: said })))
        : null;
      const aheadSaid = () => ahead === 1 ? t("1 commit not on GitHub yet") : t("{n} commits not on GitHub yet", { n: ahead });
      if (pr) {
        const open = el("button", { class: "forge-item", onclick: () => {
          void backend.open(w!.github!, pr.number).catch(error => console.warn("open pull request", error));
          close(false);
        } },
          icon("pull", 14, 1.8),
          el("span", { class: "forge-item-text" },
            el("strong", { text: t("Open pull request #{n}", { n: pr.number }) }),
            el("span", { text: [pr.draft ? t("Draft") : "", checksWord(pr.checks), pr.title].filter(Boolean).join(" · ") })),
          dot(pr.checks));
        put(box, open);
      } else if (!state.pushed) {
        put(box, el("p", { class: "workspace-empty", text: t("This branch is not on GitHub yet. Push it, then create its pull request here.") }),
          pushItem(t("Sends {branch} to origin, asked once more first", { branch: w?.branch ?? "" })));
      } else if (state.base && state.base === w?.branch) {
        put(box, el("p", { class: "workspace-empty", text: t("This is the repository's default branch. Work on another branch to open a pull request.") }));
      } else {
        put(box, el("button", { class: "forge-item", onclick: startForm }, icon("pull", 14, 1.8),
          el("span", { class: "forge-item-text" },
            el("strong", { text: t("Create pull request") }),
            el("span", { text: t("From {head} into {base}, previewed before it is sent", { head: w!.branch!, base: state.base ?? "main" }) }))));
      }
      if (state.pushed && ahead > 0) put(box, pushItem(aheadSaid()));
      return box;
    }
    if (stage.kind === "form") {
      const s = stage;
      const title = el("input", { class: "field" }) as HTMLInputElement;
      title.value = s.form.title;
      title.addEventListener("input", () => { s.form.title = title.value; });
      const body = el("textarea", { class: "field" }) as HTMLTextAreaElement;
      body.value = s.form.body;
      body.rows = 6;
      body.addEventListener("input", () => { s.form.body = body.value; });
      const base = el("input", { class: "field" }) as HTMLInputElement;
      base.value = s.form.base;
      base.addEventListener("input", () => { s.form.base = base.value; });
      const draft = el("input") as HTMLInputElement;
      draft.type = "checkbox";
      draft.checked = s.form.draft;
      draft.addEventListener("change", () => { s.form.draft = draft.checked; });
      const go = el("button", { class: "btn primary", text: s.busy ? t("Preparing…") : t("Preview"), onclick: () => { void preview(); } });
      go.disabled = s.busy;
      put(box, el("h4", { text: t("Create pull request") }),
        field(t("Title"), title), field(t("Description"), body), field(t("Base branch"), base),
        el("label", { class: "forge-check" }, draft, el("span", { text: t("Open as a draft") })),
        s.error ? el("p", { class: "forge-error", text: s.error }) : null,
        el("div", { class: "forge-acts" }, go, el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => close(true) })));
      return box;
    }
    if (stage.kind === "preview") {
      const s = stage;
      const line = s.form.draft
        ? t("Open a draft pull request from {head} into {base} on {repo}", { head: w?.branch ?? "", base: s.form.base, repo: w?.github ?? "" })
        : t("Open a pull request from {head} into {base} on {repo}", { head: w?.branch ?? "", base: s.form.base, repo: w?.github ?? "" });
      const send_ = el("button", { class: "btn primary", text: s.busy ? t("Sending…") : t("Create pull request"), onclick: () => { void send(); } });
      send_.disabled = s.busy;
      put(box, el("h4", { text: t("Preview") }),
        el("p", { text: s.login ? t("{action}, as @{login}", { action: line, login: s.login }) : line }),
        el("p", { class: "forge-preview-title", text: s.form.title }),
        s.error ? el("p", { class: "forge-error", text: s.error }) : null,
        el("div", { class: "forge-acts" }, send_, el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => close(true) })));
      return box;
    }
    if (stage.kind === "push") {
      const s = stage;
      const go = el("button", { class: "btn primary", text: s.busy ? t("Pushing…") : t("Push"), onclick: () => { void doPush(); } });
      go.disabled = s.busy;
      put(box, el("h4", { text: t("Push to GitHub") }),
        el("p", { text: t("Push {branch} to origin on {repo}? Its commits go to GitHub; nothing else changes.", { branch: w?.branch ?? "", repo: w?.github ?? "" }) }),
        s.error ? el("p", { class: "forge-error", text: s.error }) : null,
        el("div", { class: "forge-acts" }, go, el("button", { class: "btn secondary", text: t("Cancel"), onclick: () => close(true) })));
      return box;
    }
    if (stage.kind === "pushed") {
      const n = stage.pr;
      if (n) {
        put(box, el("p", { text: t("Pushed. Pull request #{n} has the new commits.", { n }) }),
          el("button", { class: "btn secondary", text: t("Open pull request #{n}", { n }), onclick: () => { void backend.open(w!.github!, n).catch(() => {}); close(false); } }));
        return box;
      }
      put(box, el("p", { text: t("{branch} is on GitHub now. Create its pull request from here.", { branch: w?.branch ?? "" }) }),
        el("button", { class: "btn secondary", text: t("Create pull request"), onclick: () => { stage = { kind: "menu" }; paint(); } }));
      return box;
    }
    const n = stage.number;
    put(box, el("p", { text: n ? t("Pull request #{n} created.", { n }) : t("Pull request created.") }),
      n ? el("button", { class: "btn secondary", text: t("Open on GitHub"), onclick: () => { void backend.open(w!.github!, n).catch(() => {}); close(false); } }) : null);
    return box;
  };

  const doPush = async () => {
    if (stage.kind !== "push" || stage.busy || !backend.push || !w?.branch) return;
    stage = { kind: "push", busy: true, error: null };
    paint();
    try {
      await backend.push(w.root, w.branch);
      stage = { kind: "pushed", pr: state?.pushed ? state.pr?.number ?? null : null };
      // Until the bar reads the folder again, nothing is ahead any more.
      w = { ...w, ahead: 0 };
      read(true);
    } catch (error) {
      stage = { kind: "push", busy: false, error: t("The push failed: {reason}", { reason: String(error) }) };
    }
    paint();
  };

  function paint(): void {
    const show = !!w?.github && !!w.branch;
    element.hidden = !show;
    if (!show) { element.replaceChildren(); return; }
    const pr = state?.pr ?? null;
    const toggle = el("button", { class: `forge-toggle${stage.kind !== "closed" ? " on" : ""}`, onclick: () => {
      // Opening reads again: the checks move while the agent works.
      if (stage.kind === "closed") { stage = { kind: "menu" }; read(true); paint(); } else close(false);
    } },
      brandMark("github", "GitHub", 13),
      pr ? el("span", { text: `#${pr.number}` }) : null,
      pr ? dot(pr.checks) : null,
      icon("chevronDown", 11, 2));
    toggle.setAttribute("aria-expanded", String(stage.kind !== "closed"));
    toggle.setAttribute("aria-label", pr
      ? t("Pull request #{n}, {checks}. GitHub actions for this branch.", { n: pr.number, checks: checksWord(pr.checks) || t("no checks") })
      : t("GitHub actions for this branch"));
    const p = panel();
    element.replaceChildren(toggle, ...(p ? [p] : []));
  }

  return {
    element,
    update: (next) => {
      const moved = next?.github !== w?.github || next?.branch !== w?.branch;
      w = next;
      if (moved) { if (stage.kind === "preview") void backend.cancel(stage.id).catch(() => {}); stage = { kind: "closed" }; state = null; failure = null; readKey = ""; }
      read();
      paint();
    },
  };
}
