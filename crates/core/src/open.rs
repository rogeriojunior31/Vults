//! Quick actions that open one of a session's files in the editor: a file of a kept diff, at its
//! first changed line, or any file the session changed, by a path the session itself recorded.

use crate::{Effect, SessionKey, State, fspath, is_absolute};

/// One file of a kept step's diff, at its first changed line.
pub(crate) fn diff_file(state: &State, session: &SessionKey, step: u32, file: usize) -> Vec<Effect> {
    let Some(f) = state.diff(session, step).and_then(|d| d.files.get(file)) else {
        return Vec::new();
    };
    // The hunk starts with context: the first changed line is past it.
    let line = f.hunks.first().and_then(|h| {
        let context = h.lines.iter().take_while(|l| l.starts_with(' ')).count() as u32;
        h.new_start.filter(|n| *n > 0).map(|n| n + context)
    });
    open(state, session, &f.path, line)
}

/// A file the session changed, by a command too, whose diff Vults never saw. Only a path the
/// session recorded: the renderer never names a file of its own choosing.
pub(crate) fn touched(state: &State, session: &SessionKey, path: &str) -> Vec<Effect> {
    let listed = state
        .sessions
        .get(session)
        .is_some_and(|s| s.touched.iter().any(|t| t.path == path));
    if !listed {
        return Vec::new();
    }
    open(state, session, path, None)
}

fn open(state: &State, session: &SessionKey, path: &str, line: Option<u32>) -> Vec<Effect> {
    let cwd = state.sessions.get(session).and_then(|s| s.cwd.as_deref());
    // Some agents name the file from the project's folder.
    let path = match cwd {
        _ if is_absolute(path) => path.to_owned(),
        Some(cwd) if is_absolute(cwd) => fspath::join(cwd, path),
        _ => return Vec::new(),
    };
    if session.machine.is_local() {
        vec![Effect::OpenFile { path, line }]
    } else {
        vec![Effect::OpenFileOn {
            machine: session.machine.clone(),
            path,
            line,
        }]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{AgentKind, MachineId, Session, Touched};
    use std::time::Instant;

    #[test]
    fn a_touched_file_opens_only_by_a_path_its_session_recorded() {
        let t = Instant::now();
        let key = SessionKey {
            agent: AgentKind::Claude,
            session_id: "s".into(),
            machine: MachineId::local(),
        };
        let mut s = Session::new(key.clone(), MachineId::local(), None, t, t);
        s.cwd = Some("/home/me/p".into());
        s.touched.push(Touched {
            path: "docs/a.md".into(),
            added: 0,
            removed: 0,
            edits: 0,
            step: 0,
            outside: true,
        });
        let mut state = State::default();
        state.sessions.insert(key.clone(), s);
        let opened = touched(&state, &key, "docs/a.md");
        assert!(
            matches!(&opened[..], [Effect::OpenFile { path, line: None }] if path.ends_with("a.md") && path.starts_with("/home/me/p")),
            "{opened:?}"
        );
        assert!(
            touched(&state, &key, "/etc/passwd").is_empty(),
            "never a path of the renderer's own"
        );
    }
}
