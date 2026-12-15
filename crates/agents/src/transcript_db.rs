//! The deep memory's readers of agents that keep their sessions in a database rather than a file
//! per session (OpenCode, Hermes): one shape, so the index reads each the same way, by a cursor on
//! each session's messages.

use crate::transcript::Message;

/// A main session, as a reader lists them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    pub id: String,
    /// The folder it works in; empty when not known.
    pub cwd: String,
    pub updated_ms: i64,
}

/// What one [`SessionDb::step`] read of a session.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Step {
    pub messages: Vec<Message>,
    /// Where the next step starts (the last message read); the same as asked when nothing was new.
    pub next: u64,
    /// The session took in outside content in this step.
    pub outside: bool,
}

/// An agent's database of sessions, opened read-only.
pub trait SessionDb {
    /// The registry's agent id.
    fn agent(&self) -> &'static str;
    /// The main sessions active at or after `since_ms`, newest first.
    fn sessions(&self, since_ms: i64, limit: usize) -> Result<Vec<Session>, String>;
    /// The session's messages after the cursor `after`, at most `limit`; `outside` says the
    /// session already took in outside content before them.
    fn step(&self, session: &str, after: u64, limit: usize, outside: bool) -> Result<Step, String>;
    /// Whether a session it handed work to (at any depth) took in outside content.
    fn children_outside(&self, session: &str) -> Result<bool, String>;
}

/// The databases of this machine's agents that exist, each opened read-only.
pub fn machine(dirs: &crate::Dirs, data_home: &std::path::Path) -> Vec<Box<dyn SessionDb>> {
    let opencode =
        crate::transcript_opencode::OpenCode::open(&data_home.join("opencode").join("opencode.db"))
            .map(|d| Box::new(d) as Box<dyn SessionDb>);
    let hermes = crate::transcript_hermes::Hermes::open(&crate::transcript_hermes::database(dirs))
        .map(|d| Box::new(d) as Box<dyn SessionDb>);
    opencode.into_iter().chain(hermes).collect()
}
