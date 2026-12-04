import "./rich-table.css";
import { el } from "../dom";
import { t } from "../i18n";
import { icon } from "../island/icons";

export const RICH_TABLE_MIN_ROWS = 8;

type SortDir = "none" | "ascending" | "descending";

const FORMULA_LEAD = /^[=+\-@\t\r]/;
const PLAIN_NEGATIVE = /^-\d+(?:\.\d+)?$/;
const NUM_BODY = /^(?:R\$|[$€£¥₹])?\s*(?:[+-]\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$|^(?:R\$|[$€£¥₹])?\s*(?:[+-]\s*)?\.\d+%?$/;

/** Parses numbers, currencies (`$`, `€`, `£`, `¥`, `₹`, `R$`), accounting negatives `(123)`, and percentages. */
export function parseNumericCell(raw: string): number | null {
  let s = raw.trim();
  if (!s) return null;
  let negative = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  if (!NUM_BODY.test(s)) return null;
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) {
    s = s.slice(1).trim();
  }
  s = s.replace(/^(?:R\$|[$€£¥₹])\s*/, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) {
    s = s.slice(1).trim();
  }
  s = s.replace(/%$/, "").replace(/,/g, "").trim();
  const value = Number(s);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

/** Smart comparator: numeric/currency/percentage when both cells parse, else locale-aware natural string sort. */
export function compareTableCells(a: string, b: string): number {
  const numA = parseNumericCell(a);
  const numB = parseNumericCell(b);
  if (numA !== null && numB !== null) return numA - numB;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** RFC-4180 CSV cell escaping with spreadsheet formula-injection neutralization. */
export function escapeCsvCell(raw: string): string {
  const safe = FORMULA_LEAD.test(raw) && !PLAIN_NEGATIVE.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

function headerLabel(th: HTMLElement): string {
  const label = th.querySelector(".rich-table-sort-label");
  return (label ?? th).textContent?.trim() ?? "";
}

/** Serializes a table (header + body rows) to RFC-4180 CSV with CRLF line endings. */
export function tableToCsv(table: HTMLTableElement, onlyVisible = false): string {
  const rows: string[] = [];
  const thead = table.querySelector("thead");
  const headRows = thead ? [...thead.children].filter((tr) => tr.tagName === "TR") : [];
  for (const tr of headRows) {
    const cells = [...tr.children].map((cell) => escapeCsvCell(headerLabel(cell as HTMLElement)));
    rows.push(cells.join(","));
  }
  const tbody = table.querySelector("tbody");
  const bodyRows = tbody
    ? ([...tbody.children].filter((tr) => tr.tagName === "TR") as HTMLTableRowElement[]).filter(
        (tr) => !onlyVisible || !tr.hidden,
      )
    : [];
  for (const tr of bodyRows) {
    const cells = [...tr.children].map((cell) => escapeCsvCell((cell.textContent ?? "").trim()));
    rows.push(cells.join(","));
  }
  return rows.join("\r\n");
}

function downloadCsvFile(csv: string): void {
  if (typeof Blob !== "function" || typeof URL?.createObjectURL !== "function") return;
  try {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "table.csv");
    link.hidden = true;
    document.body?.append?.(link);
    link.click?.();
    link.remove?.();
    URL.revokeObjectURL(url);
  } catch {
    /* non-browser or restricted environment */
  }
}

/** Wraps a `<table>` with `> 8` `<tbody>` rows in `.rich-table-wrap` adding search, sort, and CSV export. */
export function enhanceRichTable(table: HTMLTableElement, region: HTMLElement): HTMLElement {
  const tbody = table.querySelector("tbody");
  if (!tbody) return region;
  const originalRows = [...tbody.children].filter((node) => node.tagName === "TR") as HTMLTableRowElement[];
  if (originalRows.length <= RICH_TABLE_MIN_ROWS) return region;

  const total = originalRows.length;
  const rowIndex = new Map<HTMLTableRowElement, number>(originalRows.map((row, idx) => [row, idx]));

  const filterInput = el("input", {
    class: "rich-table-filter",
  }) as HTMLInputElement;
  filterInput.type = "search";
  filterInput.placeholder = t("Filter rows…");
  filterInput.setAttribute("aria-label", t("Filter rows…"));

  const count = el("span", { class: "rich-table-count", text: `${total} / ${total}` });
  count.setAttribute("role", "status");

  const exportIconWrap = el("span", { class: "rich-table-export-icon" }, icon("copy", 12, 2));
  const exportLabel = el("span", { text: t("Export CSV") });
  const exportBtn = el("button", { class: "rich-table-export" }, exportIconWrap, exportLabel) as HTMLButtonElement;
  exportBtn.type = "button";
  exportBtn.setAttribute("aria-label", t("Export CSV"));

  const bar = el(
    "div",
    { class: "rich-table-bar" },
    el("div", { class: "rich-table-search" }, icon("search", 12, 2), filterInput),
    count,
    exportBtn,
  );

  const empty = el("p", { class: "rich-table-empty", text: t("No matching rows.") });
  empty.hidden = true;

  const applyFilter = () => {
    const query = filterInput.value.trim().toLowerCase();
    let shown = 0;
    for (const row of originalRows) {
      const text = [...row.children].map((cell) => cell.textContent ?? "").join(" ").toLowerCase();
      const match = !query || text.includes(query);
      row.hidden = !match;
      if (match) shown++;
    }
    count.textContent = `${shown} / ${total}`;
    empty.hidden = shown > 0;
  };
  filterInput.addEventListener("input", applyFilter);

  let exportTimer: number | undefined;
  exportBtn.addEventListener("click", () => {
    const csv = tableToCsv(table, true);
    downloadCsvFile(csv);
    const clip = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    void Promise.resolve(clip?.writeText ? clip.writeText(csv) : undefined)
      .catch(() => {})
      .finally(() => {
        window?.clearTimeout?.(exportTimer);
        exportIconWrap.replaceChildren(icon("check", 12, 2));
        exportLabel.textContent = t("Exported CSV");
        exportTimer = window?.setTimeout?.(() => {
          exportIconWrap.replaceChildren(icon("copy", 12, 2));
          exportLabel.textContent = t("Export CSV");
        }, 2000);
      });
  });

  const thead = table.querySelector("thead");
  const headRow = thead ? [...thead.children].find((node) => node.tagName === "TR") : null;
  const headers = headRow
    ? ([...headRow.children].filter((node) => node.tagName === "TH") as HTMLElement[])
    : [];
  let activeCol = -1;
  let activeDir: SortDir = "none";

  const paintSortIcons = () => {
    headers.forEach((th, idx) => {
      const dir: SortDir = idx === activeCol ? activeDir : "none";
      th.setAttribute("aria-sort", dir);
      const slot = th.querySelector(".rich-table-sort-icon");
      if (!slot) return;
      slot.className = `rich-table-sort-icon${dir === "none" ? " sort-none" : ""}`;
      slot.replaceChildren(icon(dir === "ascending" ? "chevronUp" : "chevronDown", 12, 2));
    });
  };

  const toggleSort = (colIndex: number) => {
    if (activeCol !== colIndex) {
      activeCol = colIndex;
      activeDir = "ascending";
    } else if (activeDir === "ascending") {
      activeDir = "descending";
    } else {
      activeCol = -1;
      activeDir = "none";
    }
    paintSortIcons();
    const sorted = [...originalRows];
    if (activeDir !== "none") {
      sorted.sort((rowA, rowB) => {
        const a = (rowA.children[colIndex]?.textContent ?? "").trim();
        const b = (rowB.children[colIndex]?.textContent ?? "").trim();
        if (!a && !b) return (rowIndex.get(rowA) ?? 0) - (rowIndex.get(rowB) ?? 0);
        if (!a) return 1;
        if (!b) return -1;
        const cmp = compareTableCells(a, b);
        if (cmp !== 0) return activeDir === "ascending" ? cmp : -cmp;
        return (rowIndex.get(rowA) ?? 0) - (rowIndex.get(rowB) ?? 0);
      });
    }
    tbody.replaceChildren(...sorted);
  };

  headers.forEach((th, idx) => {
    th.setAttribute("aria-sort", "none");
    const label = el("span", { class: "rich-table-sort-label" }, ...[...th.childNodes]);
    const sortIcon = el("span", { class: "rich-table-sort-icon sort-none" }, icon("chevronDown", 12, 2));
    const btn = el("button", { class: "rich-table-sort" }, label, sortIcon) as HTMLButtonElement;
    btn.type = "button";
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleSort(idx);
    });
    th.addEventListener("click", () => toggleSort(idx));
    th.replaceChildren(btn);
  });

  return el("div", { class: "rich-table-wrap" }, bar, region, empty);
}
