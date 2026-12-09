//! The preview window (B3, Lab `preview`): a plain browser view of Vults for local servers and
//! links. One window holds two webviews: our bar (address, back, forward, reload, *Open in
//! browser*, *Screenshot into the chat*) and the page. The page is untrusted: it loads only
//! http(s) and never this app's own origin (a local origin may call every app command), no
//! capability names its webview, so it reaches no IPC, it keeps nothing after the window closes,
//! and no agent drives it (B4 is not built). Links reach it only when Settings → General chose it
//! (B1, [`open_link`]); Ctrl+click always takes the system browser.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl};

/// The preview's window. No capability names it: what a capability gives a window, it gives to
/// every webview in it, the page's too.
pub const WINDOW: &str = "preview-window";
/// Our bar: a page of the app, named alone in `app/capabilities/preview.json`.
pub const BAR: &str = "preview";
/// The page shown: in no capability, so its IPC is refused.
pub const PAGE: &str = "preview-page";

/// The bar's height, logical pixels (`ui/src/surfaces/preview/preview.css`).
const BAR_HEIGHT: f64 = 44.0;

/// Hosts that are this app's own pages or protocols (`tauri://localhost` is `tauri.localhost`
/// on Windows, and every custom protocol `<name>.localhost` there).
const APP_HOSTS: &[&str] = &["tauri.localhost", "ipc.localhost", "asset.localhost"];

/// Whether the preview may show `url`: http or https with a host, no credentials in it, and never
/// one of this app's origins (`dev` is the dev server's, while developing). Every navigation of
/// the page passes here, redirects and new windows included.
pub fn allowed(url: &Url, dev: Option<&Url>) -> bool {
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    let Some(host) = url.host_str().filter(|h| !h.is_empty()) else {
        return false;
    };
    if !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let host = host.to_ascii_lowercase();
    if APP_HOSTS.contains(&host.as_str()) {
        return false;
    }
    if let Some(dev) = dev {
        let loopback = |h: &str| matches!(h, "localhost" | "127.0.0.1" | "[::1]");
        let same_port = url.port_or_known_default() == dev.port_or_known_default();
        if url.origin() == dev.origin()
            || (same_port && loopback(&host) && dev.host_str().is_some_and(loopback))
        {
            return false;
        }
    }
    true
}

/// What the user typed in the address bar, as a URL: one with a scheme as it is; a bare local
/// address (`localhost:5173`, `127.0.0.1:8080`) on http; anything else on https. Whether it may
/// be shown is [`allowed`]'s question.
pub fn address(typed: &str) -> Option<Url> {
    let typed = typed.trim();
    if typed.is_empty() || typed.chars().any(char::is_whitespace) {
        return None;
    }
    if typed.contains("://") || has_scheme(typed) {
        return Url::parse(typed).ok();
    }
    let host = typed.split(['/', '?', '#']).next().unwrap_or_default();
    let name = host.rsplit_once(':').map_or(host, |(name, _)| name);
    let local =
        matches!(name, "localhost" | "127.0.0.1" | "[::1]" | "0.0.0.0") || name.ends_with(".localhost");
    let scheme = if local { "http" } else { "https" };
    Url::parse(&format!("{scheme}://{typed}")).ok()
}

/// `javascript:…`, `data:…`, `file:/…`: a scheme without `//`, which a bare host never has
/// before its port's digits.
fn has_scheme(typed: &str) -> bool {
    let Some((scheme, rest)) = typed.split_once(':') else {
        return false;
    };
    let port = rest.split(['/', '?', '#']).next().unwrap_or_default();
    let is_port = !port.is_empty() && port.chars().all(|c| c.is_ascii_digit());
    !is_port
        && scheme.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
        && scheme
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
}

/// The dev server's origin, while developing: the app's own pages are served there.
fn dev_origin(app: &AppHandle) -> Option<Url> {
    if tauri::is_dev() {
        app.config().build.dev_url.clone()
    } else {
        None
    }
}

fn may_show(app: &AppHandle, url: &Url) -> bool {
    allowed(url, dev_origin(app).as_ref())
}

/// Opens a link where Settings → General says: the preview window, while its Lab is on and it was
/// chosen, for a URL it may show; the system browser otherwise, and always when `system` (a
/// Ctrl+click).
pub fn open_link(app: &AppHandle, url: &str, system: bool) -> Result<(), String> {
    if !system
        && crate::settings::links_in_preview(app)
        && let Ok(parsed) = Url::parse(url)
        && may_show(app, &parsed)
    {
        show(app, parsed);
        return Ok(());
    }
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

/// A link in a chat reply, on the user's click: only a web address with a host, never `file:`,
/// `javascript:` or one carrying a sign-in a reply could write; the reply shows the host first.
#[tauri::command]
pub fn chat_open_link(app: AppHandle, url: String, system: Option<bool>) -> Result<(), String> {
    let link = web_link(&url).ok_or_else(|| "Only a web address opens from the chat.".to_string())?;
    open_link(&app, link.as_str(), system.unwrap_or(false))
}

fn web_link(url: &str) -> Option<Url> {
    let link = Url::parse(url.trim()).ok()?;
    (matches!(link.scheme(), "http" | "https")
        && link.host_str().is_some_and(|h| !h.is_empty())
        && link.username().is_empty()
        && link.password().is_none())
    .then_some(link)
}

/// Shows `url` in the preview window, building it when it is not open. From any thread.
fn show(app: &AppHandle, url: Url) {
    let app = app.clone();
    // Off the event loop: Tauri's builders send to it and wait, which would deadlock on it
    // (`widget.rs` builds the same way on Windows). One at a time, so two clicks build one window.
    tauri::async_runtime::spawn_blocking(move || {
        static BUILDING: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let Ok(_one) = BUILDING.lock() else { return };
        if let Some(page) = app.get_webview(PAGE) {
            let _ = page.navigate(url);
            if let Some(window) = app.get_window(WINDOW) {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            return;
        }
        build(&app, url);
    });
}

/// Never on the event loop's thread ([`show`]).
fn build(app: &AppHandle, url: Url) {
    use tauri::{LogicalPosition, LogicalSize, WebviewBuilder, window::WindowBuilder};
    let window = match WindowBuilder::new(app, WINDOW)
        .title(format!("{} preview", vults_brand::NAME))
        .inner_size(1100.0, 760.0)
        .min_inner_size(420.0, 280.0)
        .build()
    {
        Ok(w) => w,
        Err(e) => {
            tracing::warn!("the preview window could not be built: {e}");
            return;
        }
    };
    let size = window
        .inner_size()
        .ok()
        .zip(window.scale_factor().ok())
        .map(|(s, f)| s.to_logical::<f64>(f))
        .unwrap_or(LogicalSize::new(1100.0, 760.0));
    let bar = WebviewBuilder::new(BAR, WebviewUrl::App("preview.html".into()));
    if let Err(e) = window.add_child(
        bar,
        LogicalPosition::new(0.0, 0.0),
        LogicalSize::new(size.width, BAR_HEIGHT),
    ) {
        tracing::warn!("the preview's bar could not be built: {e}");
        let _ = window.destroy();
        return;
    }
    let page = page_builder(app, url);
    let below = LogicalSize::new(size.width, (size.height - BAR_HEIGHT).max(0.0));
    let page = match window.add_child(page, LogicalPosition::new(0.0, BAR_HEIGHT), below) {
        Ok(p) => p,
        Err(e) => {
            tracing::warn!("the preview's page could not be built: {e}");
            let _ = window.destroy();
            return;
        }
    };
    fit_bar(app);
    watch_history(app, &page);
    let app2 = app.clone();
    window.on_window_event(move |e| {
        if let tauri::WindowEvent::Resized(_) = e {
            layout(&app2);
        }
    });
    let _ = page.set_focus();
}

/// The page's webview: every navigation filtered, new windows kept in it, downloads refused,
/// nothing kept after it closes.
fn page_builder(app: &AppHandle, url: Url) -> tauri::webview::WebviewBuilder<tauri::Wry> {
    use tauri::webview::{NewWindowResponse, WebviewBuilder};
    let dev = dev_origin(app);
    let navigating = app.clone();
    let dev_nav = dev.clone();
    let opening = app.clone();
    let titled = app.clone();
    let loaded = app.clone();
    WebviewBuilder::new(PAGE, WebviewUrl::External(url))
        .incognito(true)
        .on_navigation(move |url| {
            let ok = allowed(url, dev_nav.as_ref());
            if !ok {
                let _ = navigating.emit_to(BAR, "preview-refused", url.as_str());
            }
            ok
        })
        .on_new_window(move |url, _| {
            // A link that asks for a new window opens here, under the same rule.
            if allowed(&url, dev.as_ref())
                && let Some(page) = opening.get_webview(PAGE)
            {
                // After the handler returns: never re-enter the webview from its own callback.
                tauri::async_runtime::spawn(async move {
                    let _ = page.navigate(url);
                });
            }
            NewWindowResponse::Deny
        })
        .on_download(|_, _| false)
        .on_document_title_changed(move |_, title| {
            let _ = titled.emit_to(BAR, "preview-title", title);
        })
        .on_page_load(move |_, payload| {
            let loading = matches!(payload.event(), tauri::webview::PageLoadEvent::Started);
            let shown = Shown {
                url: payload.url().to_string(),
                loading,
            };
            let _ = loaded.emit_to(BAR, "preview-page", shown);
            if !loading {
                report_history(&loaded);
            }
        })
}

/// Whether the page has history each way: the bar greys out back and forward without it.
#[derive(Serialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
struct History {
    back: bool,
    forward: bool,
}

fn emit_history(app: &AppHandle, history: History) {
    let _ = app.emit_to(BAR, "preview-history", history);
}

/// Tells the bar the page's history as the engine holds it now.
fn report_history(app: &AppHandle) {
    let Some(page) = app.get_webview(PAGE) else {
        return;
    };
    let app = app.clone();
    let _ = page.with_webview(move |p| emit_history(&app, history_of(&p)));
}

#[cfg(target_os = "linux")]
fn history_of(p: &tauri::webview::PlatformWebview) -> History {
    use webkit2gtk::WebViewExt;
    let view = p.inner();
    History {
        back: view.can_go_back(),
        forward: view.can_go_forward(),
    }
}

#[cfg(windows)]
fn history_of(p: &tauri::webview::PlatformWebview) -> History {
    unsafe { p.controller().CoreWebView2() }
        .map(|core| core_history(&core))
        .unwrap_or_default()
}

#[cfg(windows)]
fn core_history(core: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2) -> History {
    let (mut back, mut forward) = (windows_core::BOOL::default(), windows_core::BOOL::default());
    // SAFETY: both point to live BOOLs for the call.
    let read = unsafe {
        core.CanGoBack(&raw mut back)
            .and_then(|()| core.CanGoForward(&raw mut forward))
    };
    if read.is_err() {
        return History::default();
    }
    History {
        back: back.as_bool(),
        forward: forward.as_bool(),
    }
}

#[cfg(not(any(target_os = "linux", windows)))]
fn history_of(_: &tauri::webview::PlatformWebview) -> History {
    // Unknown here: both stay usable, as before.
    History {
        back: true,
        forward: true,
    }
}

/// Follows every change of the page's history, a page's own `pushState` and `history.back()`
/// too, which load no page: WebKitGTK's address change, WebView2's `HistoryChanged`.
fn watch_history(app: &AppHandle, page: &tauri::Webview) {
    let app = app.clone();
    let _ = page.with_webview(move |p| {
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::WebViewExt;
            p.inner().connect_uri_notify(move |view| {
                emit_history(
                    &app,
                    History {
                        back: view.can_go_back(),
                        forward: view.can_go_forward(),
                    },
                );
            });
        }
        #[cfg(windows)]
        {
            use webview2_com::HistoryChangedEventHandler;
            if let Ok(core) = unsafe { p.controller().CoreWebView2() } {
                let handler = HistoryChangedEventHandler::create(Box::new(move |sender, _| {
                    if let Some(core) = sender {
                        emit_history(&app, core_history(&core));
                    }
                    Ok(())
                }));
                let mut token = 0i64;
                // SAFETY: the token outlives the call; the handler lives as long as the page.
                let _ = unsafe { core.add_HistoryChanged(&handler, &raw mut token) };
            }
        }
        #[cfg(not(any(target_os = "linux", windows)))]
        let _ = (app, p);
    });
}

/// Places the bar on top and the page under it. On Linux both sit in the window's vertical box,
/// which sizes them ([`fit_bar`]).
fn layout(app: &AppHandle) {
    #[cfg(not(target_os = "linux"))]
    {
        use tauri::{LogicalPosition, LogicalSize};
        let Some(window) = app.get_window(WINDOW) else {
            return;
        };
        let Some(size) = window
            .inner_size()
            .ok()
            .zip(window.scale_factor().ok())
            .map(|(s, f)| s.to_logical::<f64>(f))
        else {
            return;
        };
        if let Some(bar) = app.get_webview(BAR) {
            let _ = bar.set_position(LogicalPosition::new(0.0, 0.0));
            let _ = bar.set_size(LogicalSize::new(size.width, BAR_HEIGHT));
        }
        if let Some(page) = app.get_webview(PAGE) {
            let _ = page.set_position(LogicalPosition::new(0.0, BAR_HEIGHT));
            let _ = page.set_size(LogicalSize::new(size.width, (size.height - BAR_HEIGHT).max(0.0)));
        }
    }
    #[cfg(target_os = "linux")]
    let _ = app;
}

/// On Linux the window's vertical box gives each child an equal share: the bar keeps its height,
/// the page takes the rest.
fn fit_bar(app: &AppHandle) {
    #[cfg(target_os = "linux")]
    if let Some(bar) = app.get_webview(BAR) {
        let _ = bar.with_webview(|p| {
            use gtk::prelude::{BoxExt, Cast, WidgetExt};
            let w = p.inner();
            w.set_size_request(-1, BAR_HEIGHT as i32);
            if let Some(parent) = w.parent().and_then(|p| p.downcast::<gtk::Box>().ok()) {
                parent.set_child_packing(&w, false, true, 0, gtk::PackType::Start);
            }
        });
    }
    #[cfg(not(target_os = "linux"))]
    layout(app);
}

/// Closes the preview (its Lab turned off).
pub fn close(app: &AppHandle) {
    if let Some(window) = app.get_window(WINDOW) {
        let _ = window.destroy();
    }
}

/// What the bar shows.
#[derive(Serialize, Clone)]
struct Shown {
    url: String,
    loading: bool,
}

/// Only our bar drives the page.
fn bar_only(webview: &tauri::Webview) -> Result<(), String> {
    if webview.label() == BAR {
        Ok(())
    } else {
        Err("Only the preview's bar can do this.".into())
    }
}

fn page(app: &AppHandle) -> Result<tauri::Webview, String> {
    app.get_webview(PAGE)
        .ok_or_else(|| "The preview is closed.".into())
}

/// The page's address, for the bar when it loads.
#[tauri::command]
pub fn preview_state(app: AppHandle, webview: tauri::Webview) -> Result<String, String> {
    bar_only(&webview)?;
    let url = page(&app)?.url().map_err(|e| e.to_string())?.to_string();
    // A bar that loads after the page's first events still learns its history.
    report_history(&app);
    Ok(url)
}

/// The address bar's Enter.
#[tauri::command]
pub fn preview_go(app: AppHandle, webview: tauri::Webview, url: String) -> Result<String, String> {
    bar_only(&webview)?;
    let url = address(&url).ok_or("That is not an address.")?;
    if !may_show(&app, &url) {
        return Err("The preview opens only http and https pages.".into());
    }
    page(&app)?.navigate(url.clone()).map_err(|e| e.to_string())?;
    Ok(url.to_string())
}

/// Back, forward and reload.
#[tauri::command]
pub fn preview_step(app: AppHandle, webview: tauri::Webview, step: String) -> Result<(), String> {
    bar_only(&webview)?;
    let page = page(&app)?;
    match step.as_str() {
        "back" => page.eval("history.back()"),
        "forward" => page.eval("history.forward()"),
        "reload" => page.reload(),
        _ => return Err("Not a step.".into()),
    }
    .map_err(|e| e.to_string())
}

/// *Open in browser*: the page's address in the system browser.
#[tauri::command]
pub fn preview_external(app: AppHandle, webview: tauri::Webview) -> Result<(), String> {
    bar_only(&webview)?;
    let url = page(&app)?.url().map_err(|e| e.to_string())?;
    if !may_show(&app, &url) {
        return Err("The preview opens only http and https pages.".into());
    }
    open_link(&app, url.as_str(), true)
}

/// *Screenshot into the chat*: what the page shows, as a PNG attached to Zeca's chat draft by the
/// same path as a pasted image (the Nest's chat while the Nest is open, else the island's).
/// Returns where it went.
#[tauri::command]
pub async fn preview_screenshot(app: AppHandle, webview: tauri::Webview) -> Result<&'static str, String> {
    bar_only(&webview)?;
    if !crate::settings::zeca(&app) {
        return Err("Turn Zeca on to send a screenshot to his chat.".into());
    }
    let page = page(&app)?;
    let png = tauri::async_runtime::spawn_blocking(move || capture(&page))
        .await
        .map_err(|e| e.to_string())??;
    let path = crate::chat::chat_paste("preview.png".into(), png).await?;
    let to = if app
        .get_window(crate::NEST_WINDOW)
        .is_some_and(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false))
    {
        crate::NEST
    } else {
        crate::ISLAND
    };
    let _ = app.emit(
        "files",
        serde_json::json!({ "copied": [path], "refused": [], "folders": [], "to": to }),
    );
    Ok(to)
}

/// The page's pixels as a PNG: WebKitGTK's snapshot, or WebView2's capture.
fn capture(page: &tauri::Webview) -> Result<Vec<u8>, String> {
    let (tx, rx) = std::sync::mpsc::channel::<Result<Vec<u8>, String>>();
    snapshot(page, tx)?;
    rx.recv_timeout(std::time::Duration::from_secs(15))
        .map_err(|_| "The screenshot did not come.".to_string())?
}

#[cfg(target_os = "linux")]
fn snapshot(
    page: &tauri::Webview,
    tx: std::sync::mpsc::Sender<Result<Vec<u8>, String>>,
) -> Result<(), String> {
    page.with_webview(move |p| {
        use webkit2gtk::{SnapshotOptions, SnapshotRegion, WebViewExt};
        p.inner().snapshot(
            SnapshotRegion::Visible,
            SnapshotOptions::NONE,
            None::<&gtk::gio::Cancellable>,
            move |shot| {
                let png = shot.map_err(|e| e.to_string()).and_then(|surface| {
                    let image = gtk::cairo::ImageSurface::try_from(surface)
                        .map_err(|_| "Not an image.".to_string())?;
                    let pixbuf =
                        gtk::gdk::pixbuf_get_from_surface(&image, 0, 0, image.width(), image.height())
                            .ok_or("Not an image.")?;
                    pixbuf.save_to_bufferv("png", &[]).map_err(|e| e.to_string())
                });
                let _ = tx.send(png);
            },
        );
    })
    .map_err(|e| e.to_string())
}

#[cfg(windows)]
fn snapshot(
    page: &tauri::Webview,
    tx: std::sync::mpsc::Sender<Result<Vec<u8>, String>>,
) -> Result<(), String> {
    page.with_webview(move |p| {
        use webview2_com::CapturePreviewCompletedHandler;
        use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG;
        use windows::Win32::System::Com::{
            IStream, STREAM_SEEK_SET, StructuredStorage::CreateStreamOnHGlobal,
        };
        let start = (|| -> windows_core::Result<()> {
            let core = unsafe { p.controller().CoreWebView2()? };
            let stream: IStream = unsafe { CreateStreamOnHGlobal(Default::default(), true)? };
            let kept = stream.clone();
            let done = tx.clone();
            let handler = CapturePreviewCompletedHandler::create(Box::new(move |result| {
                let png = result.and_then(|()| read_all(&kept)).map_err(|e| e.to_string());
                let _ = done.send(png);
                Ok(())
            }));
            unsafe { core.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &stream, &handler) }
        })();
        if let Err(e) = start {
            let _ = tx.send(Err(e.to_string()));
        }
        fn read_all(stream: &IStream) -> windows_core::Result<Vec<u8>> {
            unsafe { stream.Seek(0, STREAM_SEEK_SET, None)? };
            let mut out = Vec::new();
            let mut chunk = vec![0u8; 64 * 1024];
            loop {
                let mut read = 0u32;
                unsafe {
                    stream
                        .Read(chunk.as_mut_ptr().cast(), chunk.len() as u32, Some(&raw mut read))
                        .ok()?;
                }
                if read == 0 {
                    return Ok(out);
                }
                out.extend_from_slice(&chunk[..read as usize]);
            }
        }
    })
    .map_err(|e| e.to_string())
}

#[cfg(not(any(target_os = "linux", windows)))]
fn snapshot(_: &tauri::Webview, _: std::sync::mpsc::Sender<Result<Vec<u8>, String>>) -> Result<(), String> {
    Err("Screenshots are not available here yet.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_chat_link_opens_only_a_web_address() {
        assert!(web_link("https://github.com/x/y").is_some());
        assert!(web_link("http://localhost:1420/a").is_some());
        for bad in [
            "javascript:alert(1)",
            "file:///etc/passwd",
            "data:text/html,hi",
            "https://user:pw@example.com",
            "ftp://example.com",
            "example.com",
            "",
        ] {
            assert!(web_link(bad).is_none(), "{bad}");
        }
    }

    fn url(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    #[test]
    fn only_http_and_https_pages_are_shown() {
        for ok in [
            "http://localhost:5173/",
            "https://127.0.0.1:8443/app",
            "http://[::1]:3000",
            "https://example.com/docs?q=1#top",
            "http://app.localhost:3000/",
        ] {
            assert!(allowed(&url(ok), None), "{ok}");
        }
        for no in [
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,<script>1</script>",
            "tauri://localhost/index.html",
            "ipc://localhost/cmd",
            "asset://localhost/x",
            "about:blank",
            "blob:https://example.com/1",
            "ftp://example.com/",
            "view-source:https://example.com/",
        ] {
            assert!(!allowed(&url(no), None), "{no}");
        }
    }

    #[test]
    fn never_the_apps_own_origin() {
        // Windows serves the app's pages and protocols as http(s)://<name>.localhost: a local
        // origin there may call every app command.
        for no in [
            "http://tauri.localhost/index.html",
            "https://tauri.localhost/settings.html",
            "http://TAURI.localhost/",
            "http://ipc.localhost/set_lab",
            "http://asset.localhost/x",
        ] {
            assert!(!allowed(&url(no), None), "{no}");
        }
        let dev = url("http://127.0.0.1:1420");
        for no in [
            "http://127.0.0.1:1420/index.html",
            "http://localhost:1420/settings.html",
            "http://[::1]:1420/",
        ] {
            assert!(!allowed(&url(no), Some(&dev)), "{no}");
        }
        assert!(allowed(&url("http://localhost:5173/"), Some(&dev)));
        assert!(
            allowed(&url("http://127.0.0.1:1420/"), None),
            "a released app has no dev server: a project's own 1420 opens"
        );
    }

    #[test]
    fn the_bar_is_told_each_way_by_name() {
        let told = serde_json::to_value(History {
            back: true,
            forward: false,
        })
        .unwrap();
        assert_eq!(told, serde_json::json!({ "back": true, "forward": false }));
        assert_eq!(
            History::default(),
            History {
                back: false,
                forward: false
            }
        );
    }

    #[test]
    fn no_credentials_in_the_address() {
        assert!(!allowed(&url("https://user:secret@example.com/"), None));
        assert!(!allowed(&url("https://user@example.com/"), None));
    }

    #[test]
    fn what_is_typed_becomes_an_address() {
        let a = |s: &str| address(s).map(|u| u.to_string());
        assert_eq!(a("localhost:5173").as_deref(), Some("http://localhost:5173/"));
        assert_eq!(
            a(" 127.0.0.1:8080/app ").as_deref(),
            Some("http://127.0.0.1:8080/app")
        );
        assert_eq!(a("example.com/docs").as_deref(), Some("https://example.com/docs"));
        assert_eq!(a("http://example.com").as_deref(), Some("http://example.com/"));
        assert_eq!(a(""), None);
        assert_eq!(a("two words"), None);
        // A scheme typed is kept, so the filter refuses it rather than wrapping it in https.
        for typed in [
            "javascript:alert(1)",
            "data:text/html,x",
            "file:///etc/passwd",
            "tauri://localhost/",
        ] {
            let u = address(typed).expect(typed);
            assert!(!allowed(&u, None), "{typed}");
        }
    }
}
