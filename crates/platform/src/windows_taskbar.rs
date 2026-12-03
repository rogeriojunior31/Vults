//! The taskbar as the island sees it, for Settings → *Island spot*: its strip on a monitor, the
//! edge it is at, where its app buttons end and where its status icons start. Windows 11 lets no
//! app into the taskbar (deskbands are gone), so the island is its own window laid over the strip
//! and brought back above the taskbar each time the taskbar comes to the front. Physical pixels.
use std::sync::OnceLock;
use std::time::Duration;

use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumChildWindows, FindWindowExW, GetClassNameW, GetWindowRect, IsWindowVisible,
};
use windows::core::{BOOL, w};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Rect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Rect {
    fn width(&self) -> i32 {
        self.right - self.left
    }
    fn height(&self) -> i32 {
        self.bottom - self.top
    }
    fn holds(&self, x: i32, y: i32) -> bool {
        x >= self.left && x < self.right && y >= self.top && y < self.bottom
    }
}

impl From<RECT> for Rect {
    fn from(r: RECT) -> Self {
        Rect {
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Edge {
    Top,
    Bottom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Taskbar {
    pub strip: Rect,
    pub edge: Edge,
    /// Where the app buttons end (the strip's left when they cannot be read).
    pub buttons_end: i32,
    /// Where the status icons start: the tray and clock, or a widget another app put beside them.
    pub status_start: i32,
}

/// The two ways the island sits on the taskbar.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Spot {
    /// At the middle of the stretch between the app buttons and the status icons.
    Center,
    /// Right before the status icons.
    Status,
}

/// Where the island's window goes for `spot`: its left and top. The window keeps its size; its
/// edge on the taskbar's side is the strip's outer edge, so the page draws the pill inside the
/// strip and opens away from it. Kept inside the monitor.
pub fn window_at(bar: &Taskbar, monitor: Rect, size: (i32, i32), spot: Spot, margin: i32) -> (i32, i32) {
    let (width, height) = size;
    let x = match spot {
        Spot::Status => bar.status_start - margin - width,
        Spot::Center => {
            let (from, to) = (bar.buttons_end, bar.status_start);
            // Buttons that run into the status icons leave no stretch: the strip's middle.
            let middle = if to - from > 0 {
                (from + to) / 2
            } else {
                (bar.strip.left + bar.strip.right) / 2
            };
            middle - width / 2
        }
    };
    let x = x.clamp(monitor.left, (monitor.right - width).max(monitor.left));
    let y = match bar.edge {
        Edge::Bottom => bar.strip.bottom - height,
        Edge::Top => bar.strip.top,
    };
    (
        x,
        y.clamp(monitor.top, (monitor.bottom - height).max(monitor.top)),
    )
}

/// The taskbar on `monitor`, when it lies along its top or bottom edge (a side taskbar, which
/// Windows 10 allows, is left to the top spot).
pub fn on_monitor(monitor: Rect) -> Option<Taskbar> {
    bars().into_iter().find_map(|(strip, children)| {
        let (cx, cy) = ((strip.left + strip.right) / 2, (strip.top + strip.bottom) / 2);
        if !monitor.holds(cx, cy) || strip.width() <= strip.height() {
            return None;
        }
        let edge = if strip.top - monitor.top <= monitor.bottom - strip.bottom {
            Edge::Top
        } else {
            Edge::Bottom
        };
        Some(read(strip, edge, &children))
    })
}

/// Reads the buttons' end and the status icons' start from the strip's child windows.
fn read(strip: Rect, edge: Edge, children: &[(String, Rect)]) -> Taskbar {
    let middle = (strip.left + strip.right) / 2;
    let shown = |r: &Rect| r.width() > 0 && r.height() > 0;
    let buttons_end = children
        .iter()
        .filter(|(class, r)| (class == "MSTaskSwWClass" || class == "MSTaskListWClass") && shown(r))
        .map(|(_, r)| r.right)
        .max()
        .unwrap_or(strip.left);
    // Anything narrow standing in the right half is the status side: the tray, the clock, and
    // what other apps hang beside them (a battery widget). The full-width XAML layer is not.
    let status_start = children
        .iter()
        .filter(|(_, r)| shown(r) && r.left > middle && r.width() < strip.width() / 2)
        .map(|(_, r)| r.left)
        .min()
        .unwrap_or(strip.right);
    Taskbar {
        strip,
        edge,
        buttons_end,
        status_start,
    }
}

/// Every taskbar (the primary's and one per other monitor), each with its visible children.
fn bars() -> Vec<(Rect, Vec<(String, Rect)>)> {
    let mut out = Vec::new();
    for class in [w!("Shell_TrayWnd"), w!("Shell_SecondaryTrayWnd")] {
        let mut after: Option<HWND> = None;
        loop {
            // SAFETY: a lookup of top-level windows by class; `after` is the last one found.
            let Ok(bar) = (unsafe { FindWindowExW(None, after, class, None) }) else {
                break;
            };
            if bar.is_invalid() {
                break;
            }
            after = Some(bar);
            let mut rect = RECT::default();
            // SAFETY: `bar` was just found; `rect` is ours to fill.
            if unsafe { GetWindowRect(bar, &mut rect) }.is_ok() {
                out.push((rect.into(), children(bar)));
            }
        }
    }
    out
}

fn children(parent: HWND) -> Vec<(String, Rect)> {
    unsafe extern "system" fn each(child: HWND, data: LPARAM) -> BOOL {
        // SAFETY: `data` is the Vec `children` passed, alive for the whole enumeration.
        let out = unsafe { &mut *(data.0 as *mut Vec<(String, Rect)>) };
        // SAFETY: reads of a window handle the enumeration gave.
        unsafe {
            if IsWindowVisible(child).as_bool() {
                let mut rect = RECT::default();
                if GetWindowRect(child, &mut rect).is_ok() {
                    out.push((class_of(child), rect.into()));
                }
            }
        }
        true.into()
    }
    let mut out: Vec<(String, Rect)> = Vec::new();
    // SAFETY: the callback only writes into `out`, which outlives the call.
    unsafe {
        let _ = EnumChildWindows(Some(parent), Some(each), LPARAM(&mut out as *mut _ as isize));
    }
    out
}

fn class_of(hwnd: HWND) -> String {
    let mut name = [0u16; 64];
    // SAFETY: the buffer's length is passed with it.
    let len = unsafe { GetClassNameW(hwnd, &mut name) };
    String::from_utf16_lossy(&name[..len.max(0) as usize])
}

/// Calls `changed` from a thread of its own each time a taskbar moves, resizes, or its buttons or
/// status icons grow or shrink (an app opened, a tray icon added, Explorer restarted).
pub fn on_changed(changed: impl Fn() + Send + 'static) {
    std::thread::spawn(move || {
        let read = || {
            bars()
                .into_iter()
                .map(|(strip, children)| read(strip, Edge::Bottom, &children))
                .collect::<Vec<_>>()
        };
        let mut last = read();
        loop {
            std::thread::sleep(Duration::from_secs(2));
            let now = read();
            if now != last {
                last = now;
                changed();
            }
        }
    });
}

static FRONT: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();

/// Calls `front` each time a taskbar comes to the front (a click on it raises it over every other
/// always-on-top window, the island included), on a thread of its own. Once per process.
pub fn on_taskbar_front(front: impl Fn() + Send + Sync + 'static) {
    use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook};
    use windows::Win32::UI::WindowsAndMessaging::{
        DispatchMessageW, EVENT_SYSTEM_FOREGROUND, GetMessageW, MSG, WINEVENT_OUTOFCONTEXT,
        WINEVENT_SKIPOWNPROCESS,
    };
    if FRONT.set(Box::new(front)).is_err() {
        return;
    }
    unsafe extern "system" fn hook(_: HWINEVENTHOOK, _: u32, hwnd: HWND, _: i32, _: i32, _: u32, _: u32) {
        let class = class_of(hwnd);
        if (class == "Shell_TrayWnd" || class == "Shell_SecondaryTrayWnd")
            && let Some(front) = FRONT.get()
        {
            front();
        }
    }
    std::thread::spawn(|| {
        // SAFETY: an out-of-context hook, called on this thread while its message loop runs; it
        // lives as long as the process.
        unsafe {
            let _ = SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                None,
                Some(hook),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            );
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                DispatchMessageW(&msg);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = Rect {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1080,
    };
    const SIZE: (i32, i32) = (880, 640);

    // This desktop's taskbar as read on 2026-12-03: at the bottom, app buttons on the left, a
    // battery widget beside the tray and clock.
    fn bottom_bar() -> Taskbar {
        let strip = Rect {
            left: 0,
            top: 1032,
            right: 1920,
            bottom: 1080,
        };
        let children = [
            (
                "WirelessBatteryWidget",
                Rect {
                    left: 1571,
                    top: 1032,
                    right: 1692,
                    bottom: 1080,
                },
            ),
            ("Windows.UI.Composition.DesktopWindowContentBridge", strip),
            (
                "Windows.UI.Input.InputSite.WindowClass",
                Rect {
                    left: 0,
                    top: 1032,
                    right: 0,
                    bottom: 1032,
                },
            ),
            (
                "TrayNotifyWnd",
                Rect {
                    left: 1694,
                    top: 1032,
                    right: 1920,
                    bottom: 1080,
                },
            ),
            (
                "ReBarWindow32",
                Rect {
                    left: 55,
                    top: 1032,
                    right: 367,
                    bottom: 1080,
                },
            ),
            (
                "MSTaskSwWClass",
                Rect {
                    left: 55,
                    top: 1032,
                    right: 367,
                    bottom: 1080,
                },
            ),
        ]
        .map(|(c, r)| (c.to_owned(), r));
        read(strip, Edge::Bottom, &children)
    }

    #[test]
    fn the_buttons_and_status_icons_are_read_from_the_strip() {
        let bar = bottom_bar();
        assert_eq!(
            (bar.buttons_end, bar.status_start),
            (367, 1571),
            "a widget by the tray counts"
        );
    }

    #[test]
    fn at_the_bottom_the_window_stands_on_the_strip_and_opens_upward() {
        let bar = bottom_bar();
        let (x, y) = window_at(&bar, SCREEN, SIZE, Spot::Center, 8);
        assert_eq!(y + SIZE.1, 1080, "its bottom edge is the strip's");
        assert_eq!(x + SIZE.0 / 2, (367 + 1571) / 2, "the middle of the free stretch");
        let (x, _) = window_at(&bar, SCREEN, SIZE, Spot::Status, 8);
        assert_eq!(x + SIZE.0, 1571 - 8, "right before the status icons");
    }

    #[test]
    fn at_the_top_the_window_hangs_from_the_strip() {
        let mut bar = bottom_bar();
        bar.strip = Rect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 48,
        };
        bar.edge = Edge::Top;
        assert_eq!(window_at(&bar, SCREEN, SIZE, Spot::Center, 8).1, 0);
    }

    #[test]
    fn the_window_stays_on_its_monitor() {
        let mut bar = bottom_bar();
        // Buttons filling the bar: no stretch left, the strip's middle; status icons at the very
        // left edge of a narrow screen: never off it.
        bar.buttons_end = 1700;
        let (x, _) = window_at(&bar, SCREEN, SIZE, Spot::Center, 8);
        assert_eq!(x, 960 - 440);
        bar.status_start = 300;
        assert_eq!(window_at(&bar, SCREEN, SIZE, Spot::Status, 8).0, 0);
        let second = Rect {
            left: 1920,
            top: 0,
            right: 3840,
            bottom: 1080,
        };
        let mut there = bar;
        there.strip = Rect {
            left: 1920,
            top: 1032,
            right: 3840,
            bottom: 1080,
        };
        there.status_start = 3800;
        assert!(window_at(&there, second, SIZE, Spot::Status, 8).0 >= 1920);
    }

    #[test]
    fn a_taskbar_is_found_on_this_desktop() {
        // Read only: this desktop has a taskbar along one edge of some monitor.
        let found = bars();
        assert!(!found.is_empty(), "a Shell_TrayWnd exists");
    }
}
