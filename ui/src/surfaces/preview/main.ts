// The preview window's bar (B3). The page it drives is a separate webview with no IPC.
import { Bridge } from "../../bridge";
import { applyTheme, DEFAULT_THEME } from "../../theme";
import { setLang } from "../../i18n";
import { createBar } from "./bar";

const bar = createBar({
  go: typed => Bridge.previewGo(typed),
  step: step => Bridge.previewStep(step),
  external: () => Bridge.previewExternal(),
  screenshot: () => Bridge.previewScreenshot(),
});
document.getElementById("preview")!.append(bar.element);
Bridge.onPreviewPage(page => bar.page(page.url, page.loading));
Bridge.onPreviewTitle(title => { document.title = title || "Vults preview"; });
Bridge.onPreviewRefused(url => bar.refused(url));
Bridge.onPreviewHistory(h => bar.history(h.back, h.forward));
void Bridge.previewState().then(url => bar.page(url, false), () => {});
void Bridge.appSettings().then(s => {
  applyTheme(s.theme ?? DEFAULT_THEME, true);
  setLang(s.lang);
});
Bridge.onSettings(s => {
  applyTheme(s.theme);
  if (s.lang !== undefined) setLang(s.lang);
});
