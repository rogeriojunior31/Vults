//! A read-only Claude control request: no initialization, user message, tool or model turn.
//! Experimental CLI versions can refuse it; statusLine remains an independent source.

use serde_json::{Value, json};
use std::path::Path;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::Command,
};

use crate::launch::{Launcher, Pipes};

fn command(launcher: &dyn Launcher) -> Command {
    let mut cmd = launcher.command("claude");
    cmd.args([
        "--print",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--safe-mode",
        "--strict-mcp-config",
        "--mcp-config",
        "{\"mcpServers\":{}}",
        "--no-session-persistence",
    ]);
    cmd
}

/// Asked of the Claude Code on `launcher`'s machine; `dir` is a folder there.
pub(crate) async fn read(launcher: &dyn Launcher, dir: &Path) -> Result<Value, String> {
    let mut cmd = command(launcher);
    read_command(launcher, cmd.current_dir(dir)).await
}

/// The CLI's own `initialize` answer: its models (what `--model` takes, with their names and
/// efforts) and commands. No user message, tool or model turn. Asked of the Claude Code on
/// `launcher`'s machine; `dir` is a folder there.
pub(crate) async fn initialize(launcher: &dyn Launcher, dir: &Path) -> Result<Value, String> {
    let mut cmd = command(launcher);
    request(
        launcher,
        cmd.current_dir(dir),
        "vults-initialize",
        json!({"subtype":"initialize"}),
    )
    .await
}

async fn read_command(launcher: &dyn Launcher, cmd: &mut Command) -> Result<Value, String> {
    request(
        launcher,
        cmd,
        "vults-account-usage",
        json!({"subtype":"get_usage","skip_behaviors":true}),
    )
    .await
}

async fn request(launcher: &dyn Launcher, cmd: &mut Command, id: &str, body: Value) -> Result<Value, String> {
    let mut child = launcher.start(cmd, Pipes::IN).await.map_err(|e| e.to_string())?;
    let mut stdin = child.stdin.take().ok_or("Claude usage: no stdin")?;
    let stdout = child.stdout.take().ok_or("Claude usage: no stdout")?;
    let request = json!({"type":"control_request","request_id":id,"request":body});
    stdin
        .write_all(format!("{request}\n").as_bytes())
        .await
        .map_err(|e| e.to_string())?;
    stdin.flush().await.map_err(|e| e.to_string())?;
    // Cap the entire response stream, including unrecognized messages; never retain stderr.
    let mut lines = BufReader::new(stdout).take(256 * 1024).lines();
    let result = loop {
        let Some(line) = lines.next_line().await.map_err(|e| e.to_string())? else {
            break Err("Claude usage: no supported response".into());
        };
        let Ok(message) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let response = &message["response"];
        if message["type"] == "control_response" && response["request_id"] == id {
            break if response["subtype"] == "success" {
                Ok(response["response"].clone())
            } else {
                Err("Claude usage: control request unavailable".into())
            };
        }
    };
    let _ = child.kill().await;
    let _ = child.wait().await;
    result
}

#[cfg(test)]
mod tests {
    #[cfg(unix)]
    use super::*;
    #[cfg(unix)]
    use crate::launch::Local;

    #[cfg(unix)]
    #[tokio::test]
    async fn allowance_probe_sends_one_control_request_and_keeps_only_its_reply() {
        let path = std::env::temp_dir().join(format!("vults-claude-usage-{}", std::process::id()));
        let mut cmd = Command::new("sh");
        cmd.args(["-c", r#"read line
printf '%s\n' "$line" > "$VULTS_USAGE_REQUEST"
printf '%s\n' '{"type":"control_response","response":{"request_id":"another-reader","subtype":"success","response":{"wrong":true}}}'
printf '%s\n' '{"type":"control_response","response":{"request_id":"vults-account-usage","subtype":"success","response":{"rate_limits_available":true,"rate_limits":{"seven_day":{"utilization":12}}}}}'
cat > /dev/null"#]).env("VULTS_USAGE_REQUEST",&path);
        let response = read_command(&Local, &mut cmd).await.unwrap();
        assert_eq!(response["rate_limits"]["seven_day"]["utilization"], 12);
        let request: Value = serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
        assert_eq!(
            request,
            json!({"type":"control_request","request_id":"vults-account-usage","request":{"subtype":"get_usage","skip_behaviors":true}})
        );
        std::fs::remove_file(path).unwrap();
        let cmd = command(&Local);
        let args: Vec<_> = cmd
            .as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        for flag in ["--safe-mode", "--strict-mcp-config", "--no-session-persistence"] {
            assert!(args.iter().any(|arg| arg == flag));
        }
        assert!(!args.iter().any(|arg| arg == "--resume" || arg == "--continue"));
    }

    #[tokio::test]
    #[ignore = "Read-only installed Claude account probe; may contact Anthropic"]
    async fn installed_claude_allowance_is_reported_without_a_model_turn() {
        let dir = std::env::temp_dir();
        let windows = crate::claude_usage(&dir).await.unwrap();
        assert!(!windows.is_empty());
        assert!(
            windows
                .iter()
                .all(|w| w.agent == vults_protocol::AgentKind::Claude)
        );
        eprintln!("{} numeric quota windows reported", windows.len());
    }
}
