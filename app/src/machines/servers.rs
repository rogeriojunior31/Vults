//! A distro session's local servers (docs/dev/wsl.md, B15). A server an agent started inside a
//! distro listens on the distro's own loopback. Windows reaches it as `localhost` only while
//! WSL forwards that port (its default in NAT mode, always in mirrored mode; off with
//! `localhostForwarding=false`, and never when Windows already uses the port). So before the
//! browser opens, this computer tries the port itself, and when nothing answers it asks the
//! distro whether the server is still there: the user is told which of the two it is, instead
//! of a browser's "refused to connect".
//!
//! The distro is asked first, and its answer wins: measured on a distro in NAT mode, Windows
//! still took a connection on a forwarded port for a moment after the server behind it had
//! stopped (WSL's own forwarder answers), so a connection from here alone does not prove a
//! server is there.
//!
//! Nothing is sent on either connection. No address other than this computer's loopback is ever
//! opened: an address by the distro's IP (Q8) is not built, since it would let an agent's
//! output name any host.

use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream};
use std::time::Duration;

use tauri::AppHandle;
use vults_core::MachineId;
use vults_protocol::bridge::ops;

use super::agents::{call, reach};

/// Loopback answers at once, yes or no; WSL's forwarder later (measured: 0.5 to 1 s for a first
/// connection to a port a distro had just opened).
const WINDOWS_WAIT: Duration = Duration::from_millis(2500);
const DISTRO_WAIT: Duration = Duration::from_secs(5);

/// The server is in the distro and this computer cannot reach it at `localhost`.
pub const NOT_FORWARDED: &str = "server:not_forwarded";
/// Nothing listens on that port in the distro any more.
pub const STOPPED: &str = "server:stopped";
/// Nothing answers here, and the distro could not be asked.
pub const UNKNOWN: &str = "server:unknown";

/// The port of a local origin (`http://localhost:5173`).
pub fn port_of(url: &str) -> Option<u16> {
    url.rsplit_once(':')?.1.parse().ok().filter(|port| *port != 0)
}

/// Whether something takes a connection on this computer's loopback at `port`.
pub fn reachable_here(port: u16, wait: Duration) -> bool {
    [
        SocketAddr::from((Ipv4Addr::LOCALHOST, port)),
        SocketAddr::from((Ipv6Addr::LOCALHOST, port)),
    ]
    .iter()
    .any(|addr| TcpStream::connect_timeout(addr, wait).is_ok())
}

/// What to do with *Open*: open the browser, or say why not. `here` is whether this computer
/// reached the port; `there` whether the distro says something listens on it (none when it
/// could not be asked).
pub fn verdict(here: bool, there: Option<bool>) -> Result<(), &'static str> {
    match (here, there) {
        // The distro says nothing listens: whatever answers here is not that server.
        (_, Some(false)) => Err(STOPPED),
        (true, _) => Ok(()),
        (false, Some(true)) => Err(NOT_FORWARDED),
        (false, None) => Err(UNKNOWN),
    }
}

/// Whether a distro session's server at `url` can be opened from this computer now.
pub async fn check(app: &AppHandle, machine: &MachineId, url: &str) -> Result<(), &'static str> {
    let port = port_of(url).ok_or(UNKNOWN)?;
    let there = match reach(app, machine) {
        Ok(requests) => call::<ops::Listening>(
            &requests,
            ops::NET_LISTENS,
            &ops::Ports { ports: vec![port] },
            DISTRO_WAIT,
        )
        .await
        .ok()
        .map(|listening| listening.open.contains(&port)),
        Err(_) => None,
    };
    if there == Some(false) {
        return Err(STOPPED);
    }
    let here = tauri::async_runtime::spawn_blocking(move || reachable_here(port, WINDOWS_WAIT))
        .await
        .unwrap_or(false);
    verdict(here, there)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn the_browser_opens_only_when_this_computer_reaches_the_port() {
        assert_eq!(verdict(true, Some(true)), Ok(()));
        assert_eq!(
            verdict(true, None),
            Ok(()),
            "reached, and the distro could not say otherwise"
        );
        assert_eq!(
            verdict(true, Some(false)),
            Err(STOPPED),
            "what answers here is WSL's forwarder, not the server"
        );
        assert_eq!(verdict(false, Some(true)), Err(NOT_FORWARDED));
        assert_eq!(verdict(false, Some(false)), Err(STOPPED));
        assert_eq!(verdict(false, None), Err(UNKNOWN));
    }

    #[test]
    fn a_port_on_this_computer_is_tried_for_real() {
        let server = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = server.local_addr().unwrap().port();
        assert!(reachable_here(port, WINDOWS_WAIT));
        drop(server);
        assert!(!reachable_here(port, Duration::from_millis(200)));
        assert_eq!(port_of("http://localhost:5173"), Some(5173));
        assert_eq!(port_of("https://[::1]:8443"), Some(8443));
        assert_eq!(port_of("http://localhost:0"), None);
        assert_eq!(port_of("http://localhost"), None);
    }
}
