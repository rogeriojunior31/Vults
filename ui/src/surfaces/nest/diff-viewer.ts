// Diff Viewer v2: Stacked (unified) vs Side-by-side two-column hunk rendering,
// whitespace-insensitive comparison fallback, and line/hunk click-to-comment review chips.
import { el } from "../../dom";
import { t } from "../../i18n";

export type DiffLayout = "stacked" | "split";

export type DiffLine = {
  kind: "hunk" | "add" | "del" | "ctx";
  text: string;
  line: number | null;
};

export type DiffChange = {
  path: string;
  added: number;
  removed: number;
  diffs: string[];
};

export type SplitCell = {
  kind: "add" | "del" | "ctx";
  line: number | null;
  text: string;
  index: number;
};

export type SplitRow =
  | { kind: "hunk"; text: string; from: number; to: number }
  | { kind: "row"; left: SplitCell | null; right: SplitCell | null };

export type PickedDiffRange = {
  path: string;
  diff: number;
  from: number;
  to: number;
};

export type ReviewChip = {
  path: string;
  label: string;
  snippet: string;
};

/** A diff's lines with the file's line number each one is at: the new side's, or the old side's
 *  for a removed line. A hunk header carries none. */
export function numberLines(diff: string): DiffLine[] {
  let old = 0;
  let now = 0;
  return diff.split("\n").map((text): DiffLine => {
    const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text);
    if (head) {
      old = Number(head[1]);
      now = Number(head[2]);
      return { kind: "hunk", text, line: null };
    }
    if (text.startsWith("@@")) return { kind: "hunk", text, line: null };
    if (text.startsWith("+")) return { kind: "add", text, line: now++ };
    if (text.startsWith("-")) return { kind: "del", text, line: old++ };
    old++;
    return { kind: "ctx", text, line: now++ };
  });
}

/** Most lines of a diff *Ask about these lines* puts in the draft. */
const ASK_LINES = 60;

/** Builds a short label + fenced diff snippet for lines `from`..`to` (indexes) of a diff. */
export function buildReviewChip(path: string, lines: DiffLine[], from: number, to: number): ReviewChip {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const picked = lines.slice(lo, hi + 1).filter((l) => l.kind !== "hunk");
  const kept = picked.filter((l) => l.kind !== "del");
  const numbers = (kept.length ? kept : picked).map((l) => l.line).filter((n): n is number => n !== null);
  const first = numbers.length ? Math.min(...numbers) : 1;
  const last = numbers.length ? Math.max(...numbers) : first;
  const where = first === last
    ? t("About {path}, line {line}:", { path, line: first })
    : t("About {path}, lines {from}-{to}:", { path, from: first, to: last });
  const shown = picked.slice(0, ASK_LINES).map((l) => l.text.replace(/`{3,}/g, "``"));
  if (picked.length > ASK_LINES) shown.push("…");
  const label = first === last ? `${path}:${first}` : `${path}:${first}-${last}`;
  return {
    path,
    label,
    snippet: [where, "```diff", ...shown, "```", ""].join("\n"),
  };
}

/** Pairs removed and added lines inside each hunk into two-column side-by-side rows. */
export function buildSplitRows(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let oldLine = 1;
  let newLine = 1;
  let i = 0;

  const hunkBounds = (start: number): { from: number; to: number } => {
    let end = start;
    for (let j = start + 1; j < lines.length; j++) {
      if (lines[j]!.kind === "hunk") break;
      end = j;
    }
    return { from: Math.min(start + 1, end), to: end };
  };

  while (i < lines.length) {
    const line = lines[i]!;
    if (line.kind === "hunk") {
      const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line.text);
      if (head) {
        oldLine = Number(head[1]);
        newLine = Number(head[2]);
      }
      const { from, to } = hunkBounds(i);
      rows.push({ kind: "hunk", text: line.text, from, to });
      i++;
      continue;
    }
    if (line.kind === "ctx") {
      rows.push({
        kind: "row",
        left: { kind: "ctx", line: oldLine++, text: line.text, index: i },
        right: { kind: "ctx", line: newLine++, text: line.text, index: i },
      });
      i++;
      continue;
    }
    const dels: SplitCell[] = [];
    while (i < lines.length && lines[i]!.kind === "del") {
      dels.push({ kind: "del", line: oldLine++, text: lines[i]!.text, index: i });
      i++;
    }
    const adds: SplitCell[] = [];
    while (i < lines.length && lines[i]!.kind === "add") {
      adds.push({ kind: "add", line: newLine++, text: lines[i]!.text, index: i });
      i++;
    }
    const count = Math.max(dels.length, adds.length);
    for (let k = 0; k < count; k++) {
      rows.push({
        kind: "row",
        left: dels[k] ?? null,
        right: adds[k] ?? null,
      });
    }
  }
  return rows;
}

/** Client-side whitespace-insensitive filter for conversation diffs when no backend `-w` ran. */
export function filterWhitespaceChanges(changes: DiffChange[]): DiffChange[] {
  const norm = (s: string) => s.replace(/\s+/g, "");
  const out: DiffChange[] = [];
  for (const change of changes) {
    const nextDiffs: string[] = [];
    let added = 0;
    let removed = 0;
    for (const raw of change.diffs) {
      const lines = raw.split("\n");
      const kept: string[] = [];
      let i = 0;
      while (i < lines.length) {
        const line = lines[i]!;
        if (line.startsWith("-") && !line.startsWith("---")) {
          const delStart = i;
          while (i < lines.length && lines[i]!.startsWith("-") && !lines[i]!.startsWith("---")) i++;
          const addStart = i;
          while (i < lines.length && lines[i]!.startsWith("+") && !lines[i]!.startsWith("+++")) i++;
          const dels = lines.slice(delStart, addStart);
          const adds = lines.slice(addStart, i);
          if (dels.length === adds.length && dels.map((d) => norm(d.slice(1))).join("") === adds.map((a) => norm(a.slice(1))).join("")) {
            for (const a of adds) kept.push(` ${a.slice(1)}`);
          } else {
            removed += dels.length;
            added += adds.length;
            kept.push(...dels, ...adds);
          }
        } else {
          if (line.startsWith("+") && !line.startsWith("+++")) added++;
          kept.push(line);
          i++;
        }
      }
      if (kept.some((l) => l.startsWith("+") || l.startsWith("-"))) {
        nextDiffs.push(kept.join("\n"));
      }
    }
    if (nextDiffs.length > 0) {
      out.push({ path: change.path, added, removed, diffs: nextDiffs });
    }
  }
  return out;
}

export function renderDiffBlock(opts: {
  path: string;
  diff: string;
  diffIndex: number;
  layout: DiffLayout;
  picked: PickedDiffRange | null;
  onPick: (next: PickedDiffRange | null) => void;
  onAskLines: (snippet: string, chip: ReviewChip) => void;
  onCommentChip?: (chip: ReviewChip) => void;
  /** Only to read: no comment on a hunk (an update shown before it is applied). */
  readOnly?: boolean;
}): HTMLElement {
  const { path, diff, diffIndex, layout, picked, onPick, onAskLines, onCommentChip, readOnly } = opts;
  const lines = numberLines(diff);
  const isPicked = picked?.path === path && picked.diff === diffIndex;
  const inRange = (i: number) =>
    isPicked && i >= Math.min(picked!.from, picked!.to) && i <= Math.max(picked!.from, picked!.to);

  const selectLine = (i: number, shiftKey: boolean) => {
    const next = shiftKey && isPicked
      ? { path, diff: diffIndex, from: picked!.from, to: i }
      : { path, diff: diffIndex, from: i, to: i };
    onPick(next);
  };

  const commentHunkBounds = (hunkIndex: number): { from: number; to: number } | null => {
    let end = hunkIndex;
    for (let j = hunkIndex + 1; j < lines.length; j++) {
      if (lines[j]!.kind === "hunk") break;
      end = j;
    }
    return end > hunkIndex ? { from: hunkIndex + 1, to: end } : null;
  };

  let box: HTMLElement;
  if (layout === "split") {
    const splitRows = buildSplitRows(lines);
    box = el(
      "div",
      { class: "diff-split" },
      ...splitRows.map((row) => {
        if (row.kind === "hunk") {
          let commentBtn: HTMLElement | null = null;
          if (row.to >= row.from && !readOnly) {
            commentBtn = el("button", { class: "btn secondary diff-hunk-comment", text: t("Comment hunk") });
            commentBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              const chip = buildReviewChip(path, lines, row.from, row.to);
              if (onCommentChip) onCommentChip(chip);
              else onAskLines(chip.snippet, chip);
            });
          }
          return el(
            "div",
            { class: "diff-split-hunk" },
            el("span", { text: row.text.replace(/^@@\s?/, "") }),
            commentBtn,
          );
        }
        const renderCell = (cell: SplitCell | null) => {
          if (!cell) {
            return el("div", { class: "diff-split-cell d-empty" }, el("span", { class: "diff-split-num", text: "" }), el("span", { text: " " }));
          }
          const cellEl = el(
            "div",
            { class: `diff-split-cell d-${cell.kind}${inRange(cell.index) ? " picked" : ""}` },
            el("span", { class: "diff-split-num", text: cell.line !== null ? String(cell.line) : "" }),
            el("span", { text: cell.text || " " }),
          );
          cellEl.addEventListener("click", (e) => selectLine(cell.index, e.shiftKey));
          return cellEl;
        };
        return el("div", { class: "diff-split-row" }, renderCell(row.left), renderCell(row.right));
      }),
    );
  } else {
    box = el(
      "div",
      { class: "diff-lines" },
      ...lines.map((l, i) => {
        if (l.kind === "hunk") {
          const bounds = commentHunkBounds(i);
          let commentBtn: HTMLElement | null = null;
          if (bounds && !readOnly) {
            commentBtn = el("button", { class: "btn secondary diff-hunk-comment", text: t("Comment hunk") });
            commentBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              const chip = buildReviewChip(path, lines, bounds.from, bounds.to);
              if (onCommentChip) onCommentChip(chip);
              else onAskLines(chip.snippet, chip);
            });
          }
          return el(
            "span",
            { class: "d-line d-hunk diff-hunk-head" },
            el("span", { text: l.text.replace(/^@@\s?/, "") }),
            commentBtn,
          );
        }
        const span = el("span", {
          class: `d-line d-${l.kind}${inRange(i) ? " picked" : ""}`,
          text: l.text || " ",
        });
        span.addEventListener("click", (e) => selectLine(i, e.shiftKey));
        return span;
      }),
    );
  }

  if (!isPicked) return box;
  const p = picked!;
  const chip = buildReviewChip(path, lines, p.from, p.to);
  const ask = el("button", {
    class: "btn primary",
    text: t("Ask about these lines"),
    onclick: () => {
      onAskLines(chip.snippet, chip);
      onPick(null);
    },
  });
  const addChip = onCommentChip
    ? el("button", {
        class: "btn secondary",
        text: t("Add review chip"),
        onclick: () => {
          onCommentChip(chip);
          onPick(null);
        },
      })
    : null;
  const clear = el("button", {
    class: "btn secondary",
    text: t("Clear"),
    onclick: () => onPick(null),
  });
  return el(
    "div",
    {},
    box,
    el(
      "div",
      { class: "workspace-ask" },
      ask,
      addChip,
      clear,
      el("span", { class: "workspace-hint", text: t("Shift+click another line to pick a range.") }),
    ),
  );
}
