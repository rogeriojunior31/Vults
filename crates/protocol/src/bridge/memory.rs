//! Protocol 16 (docs/dev/memory.md, `MEM-16`): the deep memory's read of a distro's sessions.
//! The bridge lists them and reads one from its cursor with the app's own readers
//! (`vults_agents::memory_source`); each text is redacted there before it crosses, and cut at
//! what the store keeps of a message. The app asks only with the user's memory and its
//! *Deep memory* lab on, for a distro turned on in Settings.

use serde::{Deserialize, Serialize};

use super::Op;

/// The sessions changed since a time, newest first. Takes [`MemorySince`], gives
/// [`MemorySessions`]. Reads no message.
pub const MEMORY_SESSIONS: Op = Op {
    name: "memory.sessions",
    v: 1,
};
/// What one session gained after its cursor. Takes [`MemoryAt`], gives [`MemoryStep`]. Only a
/// transcript [`MEMORY_SESSIONS`] would list, or a session of an agent's database, is read.
pub const MEMORY_READ: Op = Op {
    name: "memory.read",
    v: 1,
};

/// Most sessions one answer lists: the newest.
pub const MAX_MEMORY_SESSIONS: usize = 1000;
/// Characters of a message that cross: what the store keeps of one (`vults_store`'s `MAX_TEXT`).
pub const MAX_MEMORY_TEXT: usize = 4000;
/// Bytes of a transcript one read takes, and messages of a database: an answer stays well
/// inside a frame.
pub const MEMORY_CHUNK: u64 = 256 * 1024;
pub const MEMORY_DB_MESSAGES: usize = 32;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MemorySince {
    pub since_ms: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct MemorySessions {
    pub sessions: Vec<MemorySession>,
    /// More changed than one answer lists.
    pub more: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MemorySession {
    pub agent: String,
    pub session: String,
    /// Its transcript in the distro; empty for a session of an agent's database.
    pub path: String,
    pub modified_ms: i64,
    pub root: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MemoryAt {
    pub agent: String,
    pub session: String,
    pub path: String,
    pub cursor: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct MemoryStep {
    pub messages: Vec<MemoryMessage>,
    pub next: u64,
    pub outside: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cwd: Option<String>,
}

/// One message, its secrets already redacted.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MemoryMessage {
    /// The user's words; otherwise the agent's.
    pub user: bool,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ms: Option<i64>,
    pub outside: bool,
}
