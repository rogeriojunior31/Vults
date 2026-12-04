// Shared pre-approval and finished diff hunk rendering across Decision Card surfaces.
import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";
import type { Diff, Hunk } from "../view.gen";

export interface DiffPreviewOptions {
  /** Start expanded when true (collapsed by default). */
  open?: boolean;
  /** Focus-retention identifier for redraw-heavy surfaces like Nest Flock. */
  fid?: string;
  /** Called whenever the user expands or collapses the preview disclosure. */
  onToggle?: (open: boolean) => void;
}

function diffLineRow(line: string, oldLine: number | null, newLine: number | null, withRowClass: boolean): HTMLElement {
  const mark = line[0];
  const kind = mark === "+" ? "add" : mark === "-" ? "del" : "ctx";
  const rowKind = mark === "+" ? " plus" : mark === "-" ? " minus" : "";
  const n = kind === "del" ? oldLine : newLine;
  const cls = withRowClass ? `diff-line ${kind} diff-row${rowKind}` : `diff-line ${kind}`;
  return el(
    "div",
    { class: cls },
    el("span", { class: "ln", text: n === null ? "" : String(n) }),
    el("span", { class: "mark", text: mark === " " ? "" : mark === "-" ? "−" : mark }),
    el("span", { class: "text", text: line.slice(1) }),
  );
}

/** A hunk's lines with their numbers in the new file (the old one for a removed line), when known. */
export function hunkRows(h: Hunk, gap: boolean, withRowClass = false): HTMLElement[] {
  let oldLine = h.old_start;
  let newLine = h.new_start;
  const rows: HTMLElement[] = [];
  for (const line of h.lines) {
    if (line.startsWith("\\")) continue;
    const mark = line[0];
    rows.push(diffLineRow(line, oldLine, newLine, withRowClass));
    if (mark !== "+" && oldLine !== null) oldLine++;
    if (mark !== "-" && newLine !== null) newLine++;
  }
  return gap ? [el("div", { class: withRowClass ? "diff-gap diff-row hunk" : "diff-gap", text: "⋯" }), ...rows] : rows;
}

/** Total added and removed lines across a diff, falling back to counting hunk lines when omitted. */
export function diffCounts(diff: Diff): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const file of diff.files) {
    if (file.added || file.removed) {
      added += file.added;
      removed += file.removed;
      continue;
    }
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.startsWith("+")) added++;
        else if (line.startsWith("-")) removed++;
      }
    }
  }
  return { added, removed };
}

/** Whether `diff` contains at least one renderable hunk line. */
export function hasDiffHunks(diff: Diff | null | undefined): diff is Diff {
  return !!diff && diff.files.some((f) => f.hunks.some((h) => h.lines.length > 0));
}

/** Collapsible pre-approval diff preview shown before clicking Allow. */
export function renderDiffPreview(
  diff: Diff | null | undefined,
  options: DiffPreviewOptions = {},
): HTMLElement | null {
  if (!hasDiffHunks(diff)) return null;
  const { added, removed } = diffCounts(diff);
  const firstPath = diff.files[0]?.path ?? "";
  const fileLabel = diff.files.length === 1
    ? firstPath.split(/[\\/]/).pop() || firstPath
    : t("{n} files", { n: diff.files.length });

  const summary = el(
    "summary",
    { class: "ask-diff-summary" },
    el("span", { class: "ask-diff-chevron" }, icon("chevron", 12, 2)),
    el("span", { class: "ask-diff-title", text: t("Changes") }),
    el(
      "span",
      { class: "diff" },
      el("span", { class: "add added", text: `+${added}` }),
      el("span", { class: "del removed", text: `−${removed}` }),
    ),
    el("span", { class: "ask-diff-file", text: fileLabel }),
  );

  const body = el(
    "div",
    { class: "activity-diff diff-lines diff-block" },
    ...diff.files.flatMap((file) => [
      el("div", { class: "diff-file diff-row hunk", text: file.path }),
      ...file.hunks.flatMap((h, i) => {
        const header = h.old_start !== null || h.new_start !== null
          ? [el(
              "div",
              { class: "diff-row hunk" },
              el("span", { class: "ln", text: "" }),
              el("span", { class: "text", text: `@@ −${h.old_start ?? "?"} +${h.new_start ?? "?"} @@` }),
            )]
          : [];
        return [...header, ...hunkRows(h, i > 0 && header.length === 0, true)];
      }),
    ]),
  );

  const details = el("details", { class: "ask-diff-preview" }, summary, body) as HTMLDetailsElement;
  if (diff.cut) {
    details.append(el("div", { class: "hint detail-footnote", text: t("Only the start of this change: the rest was too long to keep.") }));
  }
  if (options.open) details.open = true;
  if (options.fid) details.dataset.fid = options.fid;
  if (options.onToggle) {
    details.addEventListener("toggle", () => options.onToggle?.(details.open));
  }
  return details;
}
