//! Where the app's surfaces live on each OS. Takes the toolkit's window, never Tauri itself.

pub mod applications;
#[cfg(target_os = "linux")]
pub mod linux;
#[cfg(windows)]
#[path = "windows/player_audio.rs"]
pub mod player_audio;
pub mod system_audio;
pub mod terminal;

#[cfg(target_os = "linux")]
pub mod jump;
#[cfg(windows)]
#[path = "windows/jump.rs"]
pub mod jump;

#[cfg(target_os = "linux")]
pub mod focus;
#[cfg(windows)]
#[path = "windows/focus.rs"]
pub mod focus;

#[cfg(target_os = "linux")]
pub mod clipboard;
#[cfg(windows)]
#[path = "windows/clipboard.rs"]
pub mod clipboard;

#[cfg(target_os = "linux")]
pub mod insert;
#[cfg(windows)]
#[path = "windows/insert.rs"]
pub mod insert;

#[cfg(target_os = "linux")]
pub mod raw_keys;
#[cfg(windows)]
pub mod raw_keys {
    /// The shared recorder's optional raw-key vocabulary; Windows hold/release uses native hotkeys.
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub enum Key {
        Escape,
        Space,
        Other,
    }
}

pub mod music;

#[cfg(target_os = "linux")]
pub mod shortcuts;

#[cfg(target_os = "linux")]
pub mod tray;

#[cfg(target_os = "linux")]
pub mod save;

#[cfg(windows)]
#[path = "windows/notifications.rs"]
pub mod notifications;
#[cfg(windows)]
pub mod windows_displays;
#[cfg(windows)]
#[path = "windows/environment.rs"]
pub mod windows_environment;
#[cfg(windows)]
pub mod windows_process;
#[cfg(windows)]
pub mod windows_session;
#[cfg(windows)]
pub mod windows_shortcuts;
#[cfg(windows)]
pub mod windows_surface;
#[cfg(windows)]
pub mod windows_taskbar;
#[cfg(windows)]
mod windows_time;
#[cfg(windows)]
pub mod windows_tray;
/// WSL and its distros: reading `wsl.exe`'s list is plain text, asking Windows is Windows code.
pub mod wsl;

/// The local UTC offset at `unix` (seconds east of UTC), from the desktop's time zone; none when
/// it can't be read. Daylight saving included: it is the offset of that instant, not of today.
pub fn utc_offset(unix: i64) -> Option<i32> {
    #[cfg(target_os = "linux")]
    return linux::utc_offset(unix);
    #[cfg(windows)]
    return windows_time::utc_offset(unix);
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        let _ = unix;
        None
    }
}

/// The language the desktop session reads, as a tag or POSIX locale (`pt_BR.UTF-8`); none when it
/// says nothing (`C`, `POSIX`, unset).
pub fn system_language() -> Option<String> {
    #[cfg(windows)]
    return windows_time::locale();
    #[cfg(not(windows))]
    {
        ["LC_ALL", "LC_MESSAGES", "LANG"]
            .iter()
            .filter_map(|v| std::env::var(v).ok())
            .find(|v| !v.is_empty())
            .filter(|v| v != "C" && v != "POSIX" && !v.starts_with("C."))
    }
}
