//! A distro session's local servers (docs/dev/wsl.md, B15). A server an agent started inside a
//! distro listens on the distro's own loopback. Windows reaches it as `localhost` only while
//! WSL forwards that port (its default in NAT mode, always in mirrored mode; off with
//! `localhostForwarding=false`, and never when Windows already uses the port). So before the
//! browser opens, this computer tries the port itself, and when nothing answers it asks the
//! distro whether the server is still there: the user is told which of the two it is, instead
//! of a browser's "refused to connect".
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

/// Loopback answers at once, yes or no; WSL's forwarder a little later.
const WINDOWS_WAIT: Duration = Duration::from_millis(700);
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
        (true, _) => Ok(()),
        (false, Some(true)) => Err(NOT_FORWARDED),
        (false, Some(false)) => Err(STOPPED),
        (false, None) => Err(UNKNOWN),
    }
}

/// Whether a distro session's server at `url` can be opened from this computer now.
pub async fn check(app: &AppHandle, machine: &MachineId, url: &str) -> Result<(), &'static str> {
    let port = port_of(url).ok_or(UNKNOWN)?;
    let here = tauri::async_runtime::spawn_blocking(move || reachable_here(port, WINDOWS_WAIT))
        .await
        .unwrap_or(false);
    if here {
        return Ok(());
    }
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
    verdict(here, there)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn the_browser_opens_only_when_this_computer_reaches_the_port() {
        assert_eq!(verdict(true, Some(true)), Ok(()));
        assert_eq!(verdict(true, None), Ok(()), "reached: the distro need not be asked");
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
