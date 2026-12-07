//! Where the island lives and how much it shows: the presence presets (ADR 0006). *Island*,
//! *Quiet* and *Paused* keep it at the top of the screen; *Panel* puts it by the panel's tray,
//! drawn only when opened. Same window either way (ADR 0006): only its edges move, never its
//! size, and a card still opens it on its own, in every preset but *Paused*, where core sends
//! cards to the terminal instead.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::ISLAND;

pub use vults_core::Presence;

/// Which edge the island's shape hangs from inside its window: the top, or (by a panel at the
/// bottom or the side) the bottom.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Dock {
    Top,
    Bottom,
}

/// Where the island's shape stands across its window: at the middle, or (beside the taskbar's
/// status icons) at its right edge, so it opens away from them.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Align {
    Center,
    // Only the Windows taskbar's status spot sits at an edge.
    #[cfg_attr(not(windows), allow(dead_code))]
    End,
}

/// What the island needs to know to draw itself there.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Place {
    pub presence: Presence,
    pub dock: Dock,
    /// On the taskbar (Windows): its thickness in logical pixels, for the pill to sit in the
    /// middle of it; 0 anywhere else.
    pub strip: u32,
    pub align: Align,
}

/// The island on the taskbar, when the setting puts it there and the taskbar is along the top or
/// bottom of the island's monitor: the bar, that monitor and its scale.
#[cfg(windows)]
struct OnTaskbar {
    bar: vults_platform::windows_taskbar::Taskbar,
    monitor: vults_platform::windows_taskbar::Rect,
    scale: f64,
    spot: vults_platform::windows_taskbar::Spot,
}

#[cfg(windows)]
fn on_taskbar(app: &AppHandle, presence: Presence) -> Option<OnTaskbar> {
    use crate::settings::IslandSpot;
    use vults_platform::windows_taskbar::{Rect, Spot, on_monitor};
    let spot = match crate::settings::island_spot(app) {
        _ if presence == Presence::Panel => return None,
        IslandSpot::Top => return None,
        IslandSpot::TaskbarCenter => Spot::Center,
        IslandSpot::TaskbarStatus => Spot::Status,
    };
    let monitor = crate::runtime::surface_monitor(&app.get_webview_window(ISLAND)?)?;
    let (at, size) = (monitor.position(), monitor.size());
    let monitor_rect = Rect {
        left: at.x,
        top: at.y,
        right: at.x + size.width as i32,
        bottom: at.y + size.height as i32,
    };
    let bar = on_monitor(monitor_rect)?;
    Some(OnTaskbar {
        bar,
        monitor: monitor_rect,
        scale: monitor.scale_factor(),
        spot,
    })
}

/// Whether the island sits on the taskbar now.
#[cfg(windows)]
pub fn on_the_taskbar(app: &AppHandle) -> bool {
    on_taskbar(app, presence(app)).is_some()
}

/// Space between the island and the panel's corner, in logical pixels.
const MARGIN: i32 = 8;

pub fn presence(app: &AppHandle) -> Presence {
    let state = app.state::<crate::settings::SettingsState>();
    state.0.lock().map(|s| s.presence).unwrap_or_default()
}

/// The side of the panel holding the tray: Plasma says; elsewhere the bottom, the most common.
#[cfg(target_os = "linux")]
fn panel_side() -> vults_platform::linux::Side {
    vults_platform::linux::plasma_panel_side().unwrap_or(vults_platform::linux::Side::Bottom)
}

pub fn place(app: &AppHandle) -> Place {
    let presence = presence(app);
    #[cfg(target_os = "linux")]
    let dock = match presence {
        Presence::Panel if panel_side() != vults_platform::linux::Side::Top => Dock::Bottom,
        _ => Dock::Top,
    };
    #[cfg(target_os = "linux")]
    let (strip, align) = (0, Align::Center);
    // By the taskbar's tray: at the top when the taskbar is there, else the bottom. On the
    // taskbar, at its edge, as thick as it is.
    #[cfg(windows)]
    let (dock, strip, align) = match (presence, on_taskbar(app, presence)) {
        (_, Some(t)) => {
            use vults_platform::windows_taskbar::{Edge, Spot};
            let dock = if t.bar.edge == Edge::Top {
                Dock::Top
            } else {
                Dock::Bottom
            };
            let strip = (f64::from(t.bar.strip.bottom - t.bar.strip.top) / t.scale).round() as u32;
            (
                dock,
                strip,
                if t.spot == Spot::Status {
                    Align::End
                } else {
                    Align::Center
                },
            )
        }
        (Presence::Panel, None) if vults_platform::windows_displays::taskbar_at_top() != Some(true) => {
            (Dock::Bottom, 0, Align::Center)
        }
        _ => (Dock::Top, 0, Align::Center),
    };
    #[cfg(not(any(target_os = "linux", windows)))]
    let (dock, strip, align) = match presence {
        Presence::Panel => (Dock::Bottom, 0, Align::Center),
        _ => (Dock::Top, 0, Align::Center),
    };
    Place {
        presence,
        dock,
        strip,
        align,
    }
}

/// Moves the island where the setting says, and tells it. Cheap when nothing changed: the
/// panel is read again each time, so a panel moved since is followed. From any thread.
pub fn apply(app: &AppHandle) {
    let place = place(app);
    let _ = app.emit_to(ISLAND, "place", place);
    let Some(win) = app.get_webview_window(ISLAND) else {
        return;
    };
    let by_panel = place.presence == Presence::Panel;
    let _ = app.run_on_main_thread(move || {
        #[cfg(target_os = "linux")]
        if let Ok(gtk) = win.gtk_window() {
            use vults_platform::linux::{Edges, is_layer, set_edges};
            if is_layer(&gtk) {
                if by_panel {
                    set_edges(&gtk, Edges::by_panel(panel_side()), MARGIN, true);
                } else {
                    set_edges(&gtk, Edges::TOP, 0, false);
                }
                return;
            }
        }
        // No layer shell: the window is placed by hand, as at start.
        #[cfg(windows)]
        if place.strip > 0
            && let Some(t) = on_taskbar(win.app_handle(), place.presence)
        {
            place_on_taskbar(&win, &t);
            return;
        }
        if by_panel {
            place_corner(&win, place.dock);
        } else {
            crate::runtime::place_top_center(&win);
        }
    });
}

/// On the taskbar: the window's outer edge on the strip's, beside the status icons or at the
/// middle of the free stretch, and above the taskbar.
#[cfg(windows)]
fn place_on_taskbar(win: &tauri::WebviewWindow, t: &OnTaskbar) {
    let (width, height) = crate::runtime::ISLAND_SIZE;
    let _ = win.set_size(tauri::LogicalSize::new(width, height));
    let size = (
        (f64::from(width) * t.scale).round() as i32,
        (f64::from(height) * t.scale).round() as i32,
    );
    let margin = (f64::from(MARGIN) * t.scale).round() as i32;
    let (x, y) = vults_platform::windows_taskbar::window_at(&t.bar, t.monitor, size, t.spot, margin);
    let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
    // A game or a video in full screen hides the taskbar: the island goes under it too.
    let full = vults_platform::windows_displays::full_screen();
    set_on_top(win, !full);
    if !full && let Ok(hwnd) = win.hwnd() {
        vults_platform::windows_surface::raise(hwnd.0 as isize);
    }
}

/// tao rewrites a window's whole extended style when it changes one of these: the tool-window bit
/// goes, and the surface's next show puts a button on the taskbar beside the tray's icon. A
/// surface (the island, the widget) is set back to one each time.
#[cfg(windows)]
pub(crate) fn set_on_top(win: &tauri::WebviewWindow, on: bool) {
    let _ = win.set_always_on_top(on);
    off_taskbar(win);
}

#[cfg(windows)]
pub(crate) fn set_focusable(win: &tauri::WebviewWindow, on: bool) {
    let _ = win.set_focusable(on);
    off_taskbar(win);
}

#[cfg(windows)]
fn off_taskbar(win: &tauri::WebviewWindow) {
    if let Ok(hwnd) = win.hwnd() {
        vults_platform::windows_surface::set_tool_window(hwnd.0 as isize);
    }
}

/// Without a compositor to anchor it: the bottom-right (or top-right) corner of its monitor's
/// work area, so the panel stays clear.
fn place_corner(win: &tauri::WebviewWindow, dock: Dock) {
    let (width, height) = crate::runtime::ISLAND_SIZE;
    #[cfg(windows)]
    let monitor = crate::runtime::surface_monitor(win);
    #[cfg(not(windows))]
    let monitor = win.current_monitor().ok().flatten();
    if let Some(monitor) = monitor {
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        let size = area.size.to_logical::<f64>(scale);
        let origin = area.position.to_logical::<f64>(scale);
        let margin = f64::from(MARGIN);
        let x = origin.x + size.width - f64::from(width) - margin;
        let y = match dock {
            Dock::Top => origin.y + margin,
            Dock::Bottom => origin.y + size.height - f64::from(height) - margin,
        };
        let position = tauri::LogicalPosition::new(x, y);
        #[cfg(windows)]
        let _ = win.set_position(position.to_physical::<i32>(scale));
        #[cfg(not(windows))]
        let _ = win.set_position(position);
    }
}

/// Switches the preset, from Settings or the tray, with no restart: core first (pausing sends
/// the waiting cards to their terminals), then the file, the island, the connectors, the tray's
/// menu and an open Settings.
pub fn set(app: &AppHandle, presence: Presence) -> Result<(), String> {
    let was_paused = self::presence(app) == Presence::Paused;
    crate::runtime::set_presence(app, presence)?;
    tracing::info!(?presence, "presence preset");
    apply(app);
    // Only a pause or its end: a switch wakes a connector's poll, rate limit or not.
    if was_paused != (presence == Presence::Paused) {
        crate::connectors::apply(app);
    }
    crate::tray::refresh_menu(app);
    let _ = app.emit("settings", serde_json::json!({ "presence": presence }));
    Ok(())
}

#[tauri::command]
pub fn set_presence(app: AppHandle, presence: Presence) -> Result<(), String> {
    set(&app, presence)
}

/// For the island on load.
#[tauri::command]
pub fn island_place(app: AppHandle) -> Place {
    place(&app)
}
