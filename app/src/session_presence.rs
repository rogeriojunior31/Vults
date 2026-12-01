//! Session liveness is independent of activity: a quiet terminal can remain open for hours.
use std::collections::HashMap;
use std::time::Instant;
use vults_core::SessionKey;

pub type Candidate = (SessionKey, Instant, u32);

/// A session whose process this computer can look for. A distro's is not one: its pid is a
/// Linux pid, and a Windows process of the same number would keep it alive or retire it
/// (docs/dev/wsl.md, B9). Its bridge going away is what retires it.
pub fn candidate(key: &SessionKey, session: &vults_core::Session) -> Option<Candidate> {
    if !key.machine.is_local() {
        return None;
    }
    Some((key.clone(), session.event_at, session.terminal.pid?))
}
/// A distro's session whose process its bridge can look for.
pub fn distro_candidate(key: &SessionKey, session: &vults_core::Session) -> Option<Candidate> {
    if key.machine.is_local() {
        return None;
    }
    Some((key.clone(), session.event_at, session.terminal.pid?))
}
pub type Report = (SessionKey, Instant, u32, bool);

#[derive(Default)]
pub struct Watcher(HashMap<SessionKey, (Instant, u32, u64)>);

impl Watcher {
    pub fn read(&mut self, candidates: &[Candidate]) -> Vec<Report> {
        // Whatever the caller listed: a pid of another machine is never looked up here.
        let local: Vec<Candidate> = candidates
            .iter()
            .filter(|(key, _, _)| key.machine.is_local())
            .cloned()
            .collect();
        self.judge(&local, |_, pid| probe(pid))
    }

    /// The same judgement over what `births` says of each candidate's process: its start time
    /// while it runs, none once gone, outer none when it cannot be told. A distro's sessions come
    /// here with what its bridge read in its own `/proc`.
    pub fn judge(
        &mut self,
        candidates: &[Candidate],
        births: impl Fn(&SessionKey, u32) -> Option<Option<u64>>,
    ) -> Vec<Report> {
        self.0
            .retain(|key, _| candidates.iter().any(|(k, _, _)| k == key));
        candidates
            .iter()
            .filter_map(|(key, event, pid)| {
                let alive = match births(key, *pid)? {
                    None => {
                        // A vanished hook wrapper is not proof that its conversation closed.
                        // Only retire an owner this watcher has actually observed alive.
                        if !self.0.get(key).is_some_and(|(_, known_pid, _)| known_pid == pid) {
                            return None;
                        }
                        false
                    }
                    Some(birth) => {
                        let same = self.0.get(key).is_none_or(|(old_event, old_pid, old_birth)| {
                            old_event != event || old_pid != pid || *old_birth == birth
                        });
                        if same {
                            self.0.insert(key.clone(), (*event, *pid, birth));
                        }
                        same
                    }
                };
                Some((key.clone(), *event, *pid, alive))
            })
            .collect()
    }
}

/// Unknown errors never mean closed. A birth token prevents a recycled PID from keeping a ghost.
pub(crate) fn probe(pid: u32) -> Option<Option<u64>> {
    if pid <= 1 {
        return None;
    }
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::MetadataExt;
        let uid = std::fs::metadata("/proc/self").ok()?.uid();
        let path = format!("/proc/{pid}");
        match std::fs::metadata(&path) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Some(None),
            Err(_) => return None,
            Ok(meta) if meta.uid() != uid => return None,
            Ok(_) => {}
        }
        let stat = match std::fs::read_to_string(format!("{path}/stat")) {
            Ok(s) => s,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Some(None),
            Err(_) => return None,
        };
        let fields: Vec<_> = stat.rsplit_once(')')?.1.split_whitespace().collect();
        if matches!(*fields.first()?, "Z" | "X" | "x") {
            return Some(None);
        }
        Some(Some(fields.get(19)?.parse().ok()?))
    }
    #[cfg(windows)]
    return vults_peer::process_birth(pid);
    #[cfg(not(any(target_os = "linux", windows)))]
    None
}

#[cfg(all(test, any(target_os = "linux", windows)))]
mod tests {
    use super::*;

    /// A distro's session leaves only after its process was seen running and then not: what a
    /// bridge cannot tell, or a process never seen, proves nothing.
    #[test]
    fn a_distros_session_is_judged_by_what_its_bridge_read() {
        use vults_core::{AgentKind, MachineId};
        let distro = MachineId::wsl("Ubuntu").unwrap();
        let key = SessionKey {
            agent: AgentKind::Claude,
            session_id: "s".into(),
            machine: distro,
        };
        let event = Instant::now();
        let candidates = [(key.clone(), event, 842)];
        let mut watcher = Watcher::default();
        // This computer's own look never touches it.
        assert!(watcher.read(&candidates).is_empty());
        // Unknown, then gone without ever having been seen: nothing is said.
        assert!(watcher.judge(&candidates, |_, _| None).is_empty());
        assert!(watcher.judge(&candidates, |_, _| Some(None)).is_empty());
        // Seen running, still running, then gone: only then it is reported gone.
        assert_eq!(
            watcher.judge(&candidates, |_, _| Some(Some(77))),
            [(key.clone(), event, 842, true)]
        );
        assert_eq!(
            watcher.judge(&candidates, |_, _| Some(Some(77))),
            [(key.clone(), event, 842, true)]
        );
        assert_eq!(
            watcher.judge(&candidates, |_, _| Some(None)),
            [(key.clone(), event, 842, false)]
        );
        // The pid given to another process (another start time) is not the agent.
        let mut watcher = Watcher::default();
        watcher.judge(&candidates, |_, _| Some(Some(77)));
        assert_eq!(
            watcher.judge(&candidates, |_, _| Some(Some(99))),
            [(key, event, 842, false)]
        );
    }
    #[test]
    fn a_real_open_process_is_present_and_its_exit_is_confirmed() {
        #[cfg(target_os = "linux")]
        let mut child = std::process::Command::new("sleep").arg("30").spawn().unwrap();
        #[cfg(windows)]
        let mut child = {
            use std::os::windows::process::CommandExt;
            std::process::Command::new("powershell.exe")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    "Start-Sleep -Seconds 30",
                ])
                .creation_flags(0x08000000)
                .spawn()
                .unwrap()
        };
        let candidate = (
            SessionKey {
                machine: vults_core::MachineId::local(),
                agent: vults_core::AgentKind::Claude,
                session_id: "presence-test".into(),
            },
            Instant::now(),
            child.id(),
        );
        let mut watch = Watcher::default();
        assert!(watch.read(std::slice::from_ref(&candidate))[0].3);
        let birth = watch.0.get(&candidate.0).unwrap().2;
        watch.0.get_mut(&candidate.0).unwrap().2 = birth + 1;
        assert!(
            !watch.read(std::slice::from_ref(&candidate))[0].3,
            "PID reuse does not keep the previous owner alive"
        );
        let resumed = (
            candidate.0.clone(),
            candidate.1 + std::time::Duration::from_secs(1),
            candidate.2,
        );
        assert!(
            watch.read(&[resumed])[0].3,
            "A newer native event establishes the resumed owner"
        );
        child.kill().unwrap();
        child.wait().unwrap();
        assert!(!watch.read(&[candidate])[0].3);
        assert_eq!(probe(0), None);
        let unobserved = (
            SessionKey {
                machine: vults_core::MachineId::local(),
                agent: vults_core::AgentKind::Claude,
                session_id: "unobserved".into(),
            },
            Instant::now(),
            u32::MAX,
        );
        // A distro's session with a pid that is a live process here: never looked at, so a
        // Windows process of that number neither keeps it nor retires it.
        let distro = vults_core::MachineId::wsl("Ubuntu").unwrap();
        let far = (
            SessionKey {
                machine: distro,
                agent: vults_core::AgentKind::Claude,
                session_id: "presence-test".into(),
            },
            Instant::now(),
            std::process::id(),
        );
        let mut watch = Watcher::default();
        assert!(watch.read(std::slice::from_ref(&far)).is_empty());
        assert!(watch.0.is_empty());
        assert!(
            Watcher::default().read(&[unobserved]).is_empty(),
            "Unknown ownership never closes a session"
        );
    }
}
