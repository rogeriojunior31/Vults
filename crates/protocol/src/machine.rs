//! Where an agent runs: this computer, or a WSL distro on it (docs/dev/wsl.md).
//!
//! A machine is never read from a hook's message: the listener that accepted the connection
//! assigns it. On the wire and on disk it is one string, `local` or `wsl:<distro name>`.

use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Deserializer, Serialize, Serializer};

/// Longest distro name taken; a real one is a few words.
const MAX_NAME: usize = 255;

const LOCAL: &str = "local";
const WSL: &str = "wsl:";

/// A machine's identity. A WSL distro is its name: one deleted and created again under the same
/// name is the same machine, so its rules and policies answer there again.
#[derive(Clone, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct MachineId(Kind);

#[derive(Clone, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
enum Kind {
    #[default]
    Local,
    Wsl(String),
}

/// A text that names no machine.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct NotAMachine;

impl fmt::Display for NotAMachine {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("not a machine")
    }
}

impl std::error::Error for NotAMachine {}

impl MachineId {
    /// This computer.
    pub const fn local() -> Self {
        Self(Kind::Local)
    }

    /// The WSL distro of that name; none for a name that could not be one. The name later reaches
    /// a UNC path and a `wsl.exe` argument, so it holds no separator, no control character, and is
    /// never `.` or `..`.
    pub fn wsl(distro: &str) -> Option<Self> {
        let ok = !distro.is_empty()
            && distro.len() <= MAX_NAME
            && distro != "."
            && distro != ".."
            && !distro.chars().any(|c| c.is_control() || c == '/' || c == '\\');
        ok.then(|| Self(Kind::Wsl(distro.to_owned())))
    }

    pub fn is_local(&self) -> bool {
        self.0 == Kind::Local
    }

    /// The distro's name, for a WSL machine.
    pub fn distro(&self) -> Option<&str> {
        match &self.0 {
            Kind::Local => None,
            Kind::Wsl(name) => Some(name),
        }
    }
}

/// `\\wsl.localhost\<distro>\rest` or `\\wsl$\<distro>\rest`, as Windows names a file inside a
/// distro: the distro's name as it is written there (Windows ignores its case) and the rest.
/// None for any other path.
pub fn network_path(path: &str) -> Option<(&str, &str)> {
    let rest = path.strip_prefix(r"\\").or_else(|| path.strip_prefix("//"))?;
    let (host, rest) = rest.split_once(['\\', '/'])?;
    if !host.eq_ignore_ascii_case("wsl.localhost") && !host.eq_ignore_ascii_case("wsl$") {
        return None;
    }
    let (distro, rest) = rest.split_once(['\\', '/']).unwrap_or((rest, ""));
    (!distro.is_empty()).then_some((distro, rest))
}

impl fmt::Display for MachineId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match &self.0 {
            Kind::Local => f.write_str(LOCAL),
            Kind::Wsl(name) => write!(f, "{WSL}{name}"),
        }
    }
}

impl FromStr for MachineId {
    type Err = NotAMachine;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        if s == LOCAL {
            return Ok(Self::local());
        }
        s.strip_prefix(WSL).and_then(Self::wsl).ok_or(NotAMachine)
    }
}

impl Serialize for MachineId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}

impl<'de> Deserialize<'de> for MachineId {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        // An unknown machine is an error, never `local`: a rule must not move to this computer.
        String::deserialize(deserializer)?
            .parse()
            .map_err(serde::de::Error::custom)
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;

    #[test]
    fn a_network_path_names_its_distro() {
        assert_eq!(
            network_path("\\\\wsl.localhost\\Ubuntu-24.04\\home\\ana"),
            Some(("Ubuntu-24.04", "home\\ana"))
        );
        assert_eq!(network_path("\\\\WSL$\\my distro\\"), Some(("my distro", "")));
        assert_eq!(
            network_path("//wsl.localhost/Ubuntu/home"),
            Some(("Ubuntu", "home"))
        );
        assert_eq!(network_path("\\\\wsl.localhost\\Ubuntu"), Some(("Ubuntu", "")));
        for not in [
            "\\\\server\\share",
            "C:\\x",
            "\\\\wsl.localhost\\",
            "\\\\wsl.localhost",
            "/home",
        ] {
            assert_eq!(network_path(not), None, "{not:?}");
        }
    }

    #[test]
    fn local_and_a_distro_read_as_they_are_written() {
        let ubuntu = MachineId::wsl("Ubuntu-24.04").expect("a distro");
        assert_eq!(MachineId::local().to_string(), "local");
        assert_eq!(ubuntu.to_string(), "wsl:Ubuntu-24.04");
        assert_eq!("local".parse(), Ok(MachineId::local()));
        assert_eq!("wsl:Ubuntu-24.04".parse(), Ok(ubuntu.clone()));
        assert_eq!(ubuntu.distro(), Some("Ubuntu-24.04"));
        assert!(MachineId::local().is_local() && !ubuntu.is_local());
        assert_eq!(MachineId::default(), MachineId::local());
        // A name with spaces and dots is a name; a distro called `local` is not this computer.
        let odd = MachineId::wsl("My distro 2.0").expect("spaces and dots");
        assert_eq!(odd.to_string().parse(), Ok(odd));
        assert_ne!(MachineId::wsl("local"), Some(MachineId::local()));
    }

    #[test]
    fn what_names_no_machine_is_refused() {
        for bad in [
            "", "Local", "ubuntu", "wsl:", "wsl:.", "wsl:..", "wsl:a/b", "wsl:a\\b", "wsl:a\nb", "ssh:host",
        ] {
            assert_eq!(bad.parse::<MachineId>(), Err(NotAMachine), "{bad:?}");
        }
        assert_eq!(MachineId::wsl(&"a".repeat(MAX_NAME + 1)), None);
    }

    #[test]
    fn serde_is_the_same_string_as_a_value_and_as_a_key() {
        let ubuntu = MachineId::wsl("Ubuntu").expect("a distro");
        assert_eq!(
            serde_json::to_string(&MachineId::local()).expect("json"),
            r#""local""#
        );
        assert_eq!(serde_json::to_string(&ubuntu).expect("json"), r#""wsl:Ubuntu""#);
        assert_eq!(
            serde_json::from_str::<MachineId>(r#""wsl:Ubuntu""#).expect("a machine"),
            ubuntu
        );
        assert!(serde_json::from_str::<MachineId>(r#""elsewhere""#).is_err());
        let by_machine: BTreeMap<MachineId, u8> = [(ubuntu, 1)].into();
        let json = serde_json::to_string(&by_machine).expect("json");
        assert_eq!(json, r#"{"wsl:Ubuntu":1}"#);
        assert_eq!(
            serde_json::from_str::<BTreeMap<MachineId, u8>>(&json).expect("a map"),
            by_machine
        );
    }
}
