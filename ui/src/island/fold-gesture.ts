/**
 * Two clicks on Quick's top fold it back to the island, as Mini in its menu does: nobody has to
 * wait for it to fold by itself or open the menu. Not over a control of the top (a tab, a button,
 * the song's controls), and not while a card waits: that card keeps the island open (`pinned`).
 */
const CONTROLS = "button, a, input, textarea, select, [contenteditable], [role=tab], [role=button]";

export function foldsOnDoubleClick(target: Element | null, open: boolean, pinned: boolean): boolean {
  if (!open || pinned) return false;
  return !target?.closest?.(CONTROLS);
}
