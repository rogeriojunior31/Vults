// Where a link opens (B1): Settings → General chooses the system browser or the preview window;
// a Ctrl+click (Cmd on macOS) always takes the system browser. The click is read in the capture
// phase, before the control's own handler calls the bridge, so no handler passes its event on.

type ClickTarget = { addEventListener(type: "click", listener: (event: MouseEvent) => void, capture: boolean): void };

let system = false;

/** Notes, for each click on the page, whether it asked for the system browser. */
export function followLinkClicks(target: ClickTarget): void {
  target.addEventListener("click", event => { system = !!(event.ctrlKey || event.metaKey); }, true);
}

/** Whether the click being handled asked for the system browser; read once. */
export function systemBrowser(): boolean {
  const asked = system;
  system = false;
  return asked;
}

/** The two places a link can open; the preview only while its Lab is on. */
export type OpenLinks = "system" | "preview";
