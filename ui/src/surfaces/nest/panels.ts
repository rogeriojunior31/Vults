import { el } from "../../dom";
import { t } from "../../i18n";
import { icon } from "../../island/icons";

/** Only presentation is kept here; folding never changes the selected item or its owner. */
export function sidePanel(
  panel: HTMLElement,
  id: string,
  label: string,
  width: number,
  side: "left" | "right" = "left",
  min = 180,
  max = 400,
  maxFraction = 0.48,
  onClose?: () => void,
): { relabel: () => void; ensureWidth: (target: number) => void; toggleExpand: () => void } {
  const key = `vults.panel.${id}`;
  let size = width;
  let beforeExpand = width;
  let folded = false;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Number.isFinite(saved?.width)) size = Math.max(min, Math.min(max, saved.width));
    folded = onClose ? false : saved?.folded === true;
  } catch { /* The current panel remains usable without saved layout. */ }
  const remember = () => { try { localStorage.setItem(key, JSON.stringify({ width: size, folded })); } catch { /* Keep the in-memory layout. */ } };
  const canExpand = max >= 640;
  const expand = canExpand ? el("button", { class: "panel-fold panel-expand" }) : null;
  const fold = el("button", { class: "panel-fold" });
  const handle = el("div", { class: "panel-handle" });
  handle.tabIndex = 0;
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-orientation", "vertical");
  const heading = el("strong", { text: t(label) });
  const tools = el("div", { class: "panel-tools" }, heading, ...(expand ? [el("div", { class: "panel-tools-actions" }, expand, fold)] : [fold]));
  panel.classList.add("flexible", `panel-${side}`);
  panel.prepend(tools);
  panel.append(handle);
  const limit = () => {
    const available = panel.parentElement?.clientWidth;
    return available ? Math.max(min, Math.min(max, Math.round(available * maxFraction))) : max;
  };
  const expandedTarget = () => {
    const available = panel.parentElement?.clientWidth;
    return available ? Math.max(Math.min(limit(), 780), Math.min(limit(), Math.round(available * 0.6))) : Math.min(max, 820);
  };
  const isExpanded = () => !folded && canExpand && size >= Math.min(limit() - 24, Math.max(width + 160, 600));
  const visibleSize = () => Math.min(size, limit());
  const updateRange = () => {
    handle.setAttribute("aria-valuemin", String(min));
    handle.setAttribute("aria-valuemax", String(limit()));
    handle.setAttribute("aria-valuenow", String(visibleSize()));
  };
  const apply = () => {
    heading.textContent = t(label);
    if (panel.tagName === "NAV") panel.setAttribute("aria-label", t(label));
    handle.setAttribute("aria-label", t("Resize {panel}", { panel: t(label) }));
    handle.title = t("Drag to resize · double-click to reset");
    panel.style.setProperty("--panel-width", `${folded ? 48 : size}px`);
    panel.classList.toggle("panel-folded", folded);
    const wide = isExpanded();
    panel.classList.toggle("panel-expanded", wide);
    if (expand) {
      expand.replaceChildren(icon("fullscreen", 14));
      const expandLabel = wide ? t("Reset") : t("Full");
      expand.title = expandLabel;
      expand.setAttribute("aria-label", expandLabel);
      expand.setAttribute("aria-pressed", String(wide));
      expand.classList.toggle("on", wide);
    }
    fold.replaceChildren(icon(onClose ? "close" : folded === (side === "left") ? "sideRight" : "sideLeft", onClose ? 14 : 15));
    const name = onClose ? t("Close") : folded ? t("Show {panel}", { panel: t(label) }) : t("Fold {panel}", { panel: t(label) });
    fold.title = name;
    fold.setAttribute("aria-label", name);
    fold.setAttribute("aria-expanded", String(!folded));
    updateRange();
  };
  const resize = (next: number) => {
    size = Math.max(min, Math.min(limit(), Math.round(next)));
    folded = false;
    apply();
  };
  const reset = () => { resize(width); remember(); };
  const toggleExpand = () => {
    if (!canExpand) return;
    if (isExpanded()) {
      resize(Math.min(beforeExpand, Math.max(width, 440)));
    } else {
      beforeExpand = size;
      resize(expandedTarget());
    }
    remember();
  };
  const ensureWidth = (target: number) => {
    if (folded || size < target) {
      if (!isExpanded()) beforeExpand = size;
      resize(target);
      remember();
    }
  };
  expand?.addEventListener("click", toggleExpand);
  fold.addEventListener("click", () => { if (onClose) { onClose(); return; } folded = !folded; apply(); remember(); });
  handle.addEventListener("dblclick", reset);
  handle.addEventListener("focus", updateRange);
  handle.addEventListener("keydown", e => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End", "Enter"].includes(e.key)) return;
    e.preventDefault();
    if (e.key === "Enter") { fold.click(); fold.focus(); return; }
    if (e.key === "Home") resize(min);
    else if (e.key === "End") resize(max);
    else resize(visibleSize() + ((e.key === "ArrowRight") === (side === "left") ? 20 : -20));
    remember();
  });
  let dragging = false;
  handle.addEventListener("pointerdown", e => {
    if (e.button !== 0 || e.isPrimary === false || dragging) return;
    e.preventDefault();
    handle.focus({ preventScroll: true });
    updateRange();
    dragging = true;
    panel.classList.add("panel-dragging");
    const start = e.clientX, from = visibleSize();
    handle.setPointerCapture?.(e.pointerId);
    handle.classList.add("dragging");
    const move = (event: PointerEvent) => {
      if (event.pointerId === e.pointerId) resize(from + (event.clientX - start) * (side === "left" ? 1 : -1));
    };
    const end = (event?: PointerEvent) => {
      if (event && event.pointerId !== e.pointerId) return;
      dragging = false;
      panel.classList.remove("panel-dragging");
      handle.classList.remove("dragging");
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      handle.removeEventListener("lostpointercapture", end);
      window.removeEventListener("blur", cancel);
      if (handle.hasPointerCapture?.(e.pointerId)) handle.releasePointerCapture(e.pointerId);
      remember();
    };
    const cancel = () => end();
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    handle.addEventListener("lostpointercapture", end);
    window.addEventListener("blur", cancel);
  });
  apply();
  return { relabel: apply, ensureWidth, toggleExpand };
}
