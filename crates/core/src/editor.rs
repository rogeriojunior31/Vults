//! What a session runs inside, from the terminal environment its hook saw: an editor (VS Code,
//! Cursor) or Claude Desktop. The island names it, and a jump or a folder opens there.

use crate::Terminal;

/// Where a Claude Desktop conversation runs, in the island's words (a product name).
pub const DESKTOP: &str = "Claude Desktop";
/// Its sessions' agent name (`SessionView::agent_name`, a turn's): the engine underneath stays Claude.
pub(crate) const DESKTOP_AGENT: &str = "claude-desktop";

/// Claude Desktop starts a Claude Code of its own for each conversation and says so in
/// `CLAUDE_CODE_ENTRYPOINT`: with Anthropic, with a third-party provider, or in Cowork.
const DESKTOP_ENTRYPOINTS: [&str; 3] = ["claude-desktop", "claude-desktop-3p", "local-agent"];

/// The link that opens a Claude Desktop conversation in the app, from the id the app gave it.
/// Only Code conversations (Cowork has no such link), and only an id of the shape the app
/// itself accepts: anything else would go into a URL the system hands to a program.
pub(crate) fn desktop_link(t: &Terminal) -> Option<String> {
    let env = |k: &str| t.env.get(k).map(String::as_str);
    let id = env("CLAUDE_CODE_HOST_SESSION_ID")?.strip_prefix("local_")?;
    let code = matches!(
        env("CLAUDE_CODE_ENTRYPOINT"),
        Some("claude-desktop" | "claude-desktop-3p")
    );
    let fits = (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    (code && fits).then(|| format!("claude://code/continue?session=local_{id}"))
}

/// What a jump does: a Desktop conversation opens in the app, any other session goes to its terminal.
pub(crate) fn jump(t: &Terminal) -> crate::Effect {
    desktop_link(t).map_or_else(
        || crate::Effect::JumpToTerminal(t.clone()),
        crate::Effect::OpenDesktop,
    )
}

/// VS Code and its forks all set `TERM_PROGRAM=vscode`; the binary behind git's askpass names the fork.
pub(crate) fn editor(t: &Terminal) -> Option<&'static str> {
    let env = |k: &str| t.env.get(k).map(String::as_str);
    // Without this, a Desktop conversation reads as one more terminal session in the flock.
    if env("CLAUDE_CODE_ENTRYPOINT").is_some_and(|e| DESKTOP_ENTRYPOINTS.contains(&e)) {
        return Some(DESKTOP);
    }
    if env("TERM_PROGRAM") != Some("vscode") && env("VSCODE_PID").is_none() {
        // Claude Code's VS Code extension says so itself, with no editor terminal around it.
        return (env("CLAUDE_CODE_ENTRYPOINT") == Some("claude-vscode")).then_some("VS Code");
    }
    // The program's own name, on Windows too: a VS Code under a folder named after Cursor is VS Code.
    let binary = env("VSCODE_GIT_ASKPASS_NODE")
        .and_then(|p| p.rsplit(['/', '\\']).next())
        .unwrap_or_default()
        .to_ascii_lowercase();
    Some(
        if binary.starts_with("cursor") || env("CURSOR_TRACE_ID").is_some() {
            "Cursor"
        } else {
            "VS Code"
        },
    )
}

/// A session's project, from its folder's `name`: a Claude Desktop conversation opened with no
/// folder works in one of the app's scratch folders (`scratch-2026-12-06-827663`), which says
/// nothing; the app's name says where it is.
pub(crate) fn project(name: String, t: &Terminal) -> String {
    if editor(t) == Some(DESKTOP) && name.starts_with("scratch-") {
        DESKTOP.to_string()
    } else {
        name
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn term(vars: &[(&str, &str)]) -> Terminal {
        Terminal {
            env: vars.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
            ..Default::default()
        }
    }

    #[test]
    fn claude_desktop_says_where_its_conversations_run() {
        for word in DESKTOP_ENTRYPOINTS {
            let t = term(&[("CLAUDE_CODE_ENTRYPOINT", word)]);
            assert_eq!(editor(&t), Some(DESKTOP), "{word}");
            assert_eq!(project("scratch-2026-12-06-827663".into(), &t), DESKTOP);
            assert_eq!(
                project("Vults".into(), &t),
                "Vults",
                "a real folder keeps its name"
            );
        }
        let cli = term(&[("CLAUDE_CODE_ENTRYPOINT", "cli")]);
        assert_eq!(editor(&cli), None);
        assert_eq!(
            project("scratch-1".into(), &cli),
            "scratch-1",
            "only Desktop's scratch"
        );
    }

    #[test]
    fn a_desktop_conversation_opens_in_the_app_by_its_own_link() {
        let id = "local_38275a3c-0604-4c15-ab45-1781a105cab4";
        let desk = term(&[
            ("CLAUDE_CODE_ENTRYPOINT", "claude-desktop"),
            ("CLAUDE_CODE_HOST_SESSION_ID", id),
        ]);
        assert_eq!(
            jump(&desk),
            crate::Effect::OpenDesktop(format!("claude://code/continue?session={id}"))
        );
        // Cowork has no such link, a terminal's Claude Code has a terminal, and an id of another
        // shape never goes into the URL.
        for t in [
            term(&[
                ("CLAUDE_CODE_ENTRYPOINT", "local-agent"),
                ("CLAUDE_CODE_HOST_SESSION_ID", id),
            ]),
            term(&[
                ("CLAUDE_CODE_ENTRYPOINT", "cli"),
                ("CLAUDE_CODE_HOST_SESSION_ID", id),
            ]),
            term(&[
                ("CLAUDE_CODE_ENTRYPOINT", "claude-desktop"),
                ("CLAUDE_CODE_HOST_SESSION_ID", "local_a&x=1"),
            ]),
            term(&[
                ("CLAUDE_CODE_ENTRYPOINT", "claude-desktop"),
                ("CLAUDE_CODE_HOST_SESSION_ID", "38275a3c"),
            ]),
            term(&[("CLAUDE_CODE_ENTRYPOINT", "claude-desktop")]),
        ] {
            assert!(matches!(jump(&t), crate::Effect::JumpToTerminal(_)), "{t:?}");
        }
    }

    #[test]
    fn a_desktop_conversation_is_its_own_agent_with_claude_underneath() {
        let t = std::time::Instant::now();
        let machine = crate::MachineId::local();
        let key = crate::SessionKey {
            agent: crate::AgentKind::Claude,
            session_id: "d".into(),
            machine: machine.clone(),
        };
        let mut s = crate::Session::new(key, machine, None, t, t);
        assert_eq!(
            crate::turns::session_agent_name(&s),
            None,
            "a terminal's Claude Code"
        );
        s.terminal = term(&[("CLAUDE_CODE_ENTRYPOINT", "claude-desktop")]);
        assert_eq!(
            crate::turns::session_agent_name(&s).as_deref(),
            Some(DESKTOP_AGENT)
        );
        assert_eq!(
            s.key.agent,
            crate::AgentKind::Claude,
            "permissions still go to Claude"
        );
    }
}
