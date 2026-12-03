import type { Theme } from "./bridge";
import { tk } from "./i18n";

export const DEFAULT_THEME: Theme = "dark";

/** Every theme with its name, for Settings' tiles and the palette. SP Night's flavors keep their
 *  names in every language. */
export const THEMES: [Theme, string][] = [
  ["dark", tk("Dark")],
  ["light", tk("Light")],
  ["sp-night-paulista", "SP Night: Noite Paulista"],
  ["sp-night-garoa", "SP Night: Garoa"],
  ["sp-night-jaragua", "SP Night: Pico do Jaraguá"], // check-english:allow
];

let current: Theme = DEFAULT_THEME;
let changed = false;

/** The theme this window shows. */
export const currentTheme = (): Theme => current;

/** A late startup read must not undo a theme event already received. */
export function applyTheme(theme: Theme | undefined, initial = false): Theme {
  if (!theme || initial && changed) return current;
  current = theme;
  changed ||= !initial;
  const different = document.documentElement?.getAttribute("data-theme") !== theme;
  document.documentElement?.setAttribute("data-theme", theme);
  if (different) document.dispatchEvent(new Event("themechange"));
  return current;
}
