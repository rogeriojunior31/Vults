//! Approving Antigravity's shell commands from the island (Settings → Agents → Antigravity, off by
//! default). agy has no permission request: it runs its `PreToolUse` hook before its own
//! permission check and takes the hook's decision. The gate here only decides whether a card shows;
//! it never allows anything. No card means the hook prints nothing and agy asks as it always does.

use std::path::Path;

use serde_json::Value;
use tauri::AppHandle;
use vults_protocol::Event;

/// Whether this agy `PreToolUse` is a shell command to put on a card.
pub(crate) fn gate(app: &AppHandle, event: &Event) -> bool {
    if !crate::settings::antigravity_approvals(app) {
        return false;
    }
    let home = crate::paths::agent_dirs().home().to_path_buf();
    gate_in(event, &home)
}

/// The command and folder of an agy shell command that may go on a card: none for another event,
/// another agent, or a command the hook cut (one not seen whole is never one to approve).
pub(crate) fn asked(event: &Event) -> Option<(String, String)> {
    if event.agent_name.as_deref() != Some("antigravity") {
        return None;
    }
    let command = vults_agents::antigravity_command(event)?;
    if command.ends_with('…') && command.len() >= vults_protocol::MAX_FIELD_LEN {
        return None;
    }
    let cwd = event
        .payload
        .pointer("/workspacePaths/0")
        .and_then(Value::as_str)
        .or(event.terminal.cwd.as_deref())
        .unwrap_or_default()
        .to_string();
    Some((command, cwd))
}

fn gate_in(event: &Event, home: &Path) -> bool {
    asked(event).is_some_and(|(command, cwd)| vults_agents::agy_card(home, &command, &cwd))
}

/// The same question for an agy in a WSL distro, asked of its bridge (`agy.card`): its rules and
/// its hooks file are there. No answer is no card: agy then asks in its own terminal.
pub(crate) async fn gate_in_distro(
    app: &AppHandle,
    machine: &vults_protocol::MachineId,
    event: &Event,
) -> bool {
    if !crate::settings::antigravity_approvals(app) {
        return false;
    }
    let Some((command, cwd)) = asked(event) else {
        return false;
    };
    #[cfg(any(target_os = "linux", windows))]
    {
        use vults_protocol::bridge::ops;
        let Ok(requests) = crate::machines::agents::reach(app, machine) else {
            return false;
        };
        let asked = ops::AgyCard { command, cwd };
        crate::machines::agents::call::<ops::Card>(
            &requests,
            ops::AGY_CARD,
            &asked,
            crate::machines::agents::CALL_TIMEOUT,
        )
        .await
        .is_ok_and(|answer| answer.card)
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    {
        let _ = (machine, command, cwd);
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn event(tool: &str, command: &str) -> Event {
        Event {
            v: vults_protocol::VERSION,
            id: "r1".into(),
            agent: vults_protocol::AgentKind::Other,
            agent_name: Some("antigravity".into()),
            event: "PreToolUse".into(),
            wants_reply: true,
            wants_context: false,
            zeca: false,
            terminal: Default::default(),
            payload: json!({"conversationId": "c1", "workspacePaths": ["/work/site"],
                "toolCall": {"name": tool, "args": {"CommandLine": command}}}),
        }
    }

    fn home(timeout: u64, allow: &[&str]) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "vults-agy-gate-{}-{timeout}-{}",
            std::process::id(),
            allow.len()
        ));
        let config = dir.join(".gemini").join("config");
        std::fs::create_dir_all(&config).unwrap();
        let hook = json!({"type": "command", "command": "vults-hook --agent antigravity PreToolUse || exit 0", "timeout": timeout});
        std::fs::write(
            config.join("hooks.json"),
            json!({ vults_brand::SLUG: {"PreToolUse": [{"matcher": "*", "hooks": [hook]}]} }).to_string(),
        )
        .unwrap();
        let grants: Vec<String> = allow.iter().map(|c| format!("command({c})")).collect();
        std::fs::create_dir_all(dir.join(".gemini").join("antigravity-cli")).unwrap();
        std::fs::write(
            dir.join(".gemini").join("antigravity-cli").join("settings.json"),
            json!({"permissions": {"allow": grants}}).to_string(),
        )
        .unwrap();
        dir
    }

    #[test]
    fn only_a_shell_command_agy_has_no_rule_for_goes_on_a_card() {
        let ready = home(120, &["git status"]);
        assert!(gate_in(&event("run_command", "cargo test"), &ready));
        // agy's own rule covers it: agy decides, no card.
        assert!(!gate_in(&event("run_command", "git status"), &ready));
        // Not a shell command, or another tool's event.
        assert!(!gate_in(&event("view_file", "x"), &ready));
        let mut other = event("run_command", "cargo test");
        other.agent_name = Some("cursor".into());
        assert!(!gate_in(&other, &ready));
        // A command the hook cut is never approved unseen.
        let cut = format!("{}…", "x".repeat(vults_protocol::MAX_FIELD_LEN));
        assert!(!gate_in(&event("run_command", &cut), &ready));
        // Hooks written with the old 5 s timeout: agy would kill the hook before a click.
        let old = home(5, &[]);
        assert!(!gate_in(&event("run_command", "cargo test"), &old));
        let _ = std::fs::remove_dir_all(ready);
        let _ = std::fs::remove_dir_all(old);
    }
}
