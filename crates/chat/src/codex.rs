//! `codex exec --json`, the fallback when `codex app-server` is unavailable: one `agent_message`
//! per reply, no stream, and read-only, because nothing in exec mode can ask the user.

use serde_json::Value;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

use vults_agents::driver::{EndReason, Event, Settings, Sink, Spec};

use crate::drivers::Stop;
use crate::launch::{Launcher, Os, Pipes};
use crate::{Turn, Usage, is_image, prompt};

#[derive(Debug, PartialEq)]
pub(crate) enum Line {
    Session(String),
    Text(String),
    Failed(String),
    Other,
    Usage(Usage),
}

/// One turn through `codex exec`, updating `session` with the thread id. Stop ends the process:
/// exec has no way to interrupt a turn and go on.
pub(crate) async fn turn(
    launcher: &dyn Launcher,
    spec: &Spec,
    session: &mut Option<String>,
    turn: &Turn,
    sink: &dyn Sink,
    stop: &Stop,
) -> Result<(), String> {
    let result = run(launcher, spec, session, turn, sink, stop).await;
    let end = match &result {
        Ok(end) => end.clone(),
        Err(e) => EndReason::Failed(e.clone()),
    };
    sink.event(Event::TurnEnd(end)).await;
    result.map(|_| ())
}

async fn run(
    launcher: &dyn Launcher,
    spec: &Spec,
    session: &mut Option<String>,
    turn: &Turn,
    sink: &dyn Sink,
    stop: &Stop,
) -> Result<EndReason, String> {
    let mut cmd = command_on(launcher, spec, turn, session.as_deref());
    cmd.current_dir(&spec.dir);
    // Only where the prompt goes in on standard input (see `command_on`).
    let pipes = if prompt_on_stdin(launcher) {
        Pipes::IN
    } else {
        Pipes::NONE
    };
    let mut child = launcher
        .start(&mut cmd, pipes)
        .await
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => "The Codex CLI isn't installed.".to_string(),
            _ => format!("Can't start Codex: {e}"),
        })?;
    if let Some(mut stdin) = child.stdin.take() {
        use tokio::io::AsyncWriteExt;
        let text = first_prompt(spec, turn, session.as_deref());
        stdin
            .write_all(text.as_bytes())
            .await
            .map_err(|e| format!("Can't send the message to Codex: {e}"))?;
        // Closed, so Codex reads to the end and starts.
        drop(stdin);
    }
    let mut lines = BufReader::new(child.stdout.take().ok_or("no stdout")?).lines();
    let mut said = false;
    loop {
        let next = tokio::select! {
            biased;
            () = stop.wait() => {
                let _ = child.kill().await;
                return Ok(EndReason::Interrupted);
            }
            line = lines.next_line() => line,
        };
        let Ok(Some(raw)) = next else { break };
        match parse(&raw) {
            Line::Session(id) => *session = Some(id),
            Line::Text(text) => {
                said = true;
                sink.event(Event::Text(text)).await;
            }
            Line::Failed(m) => return Err(format!("Codex: {m}")),
            Line::Usage(usage) => {
                sink.event(Event::Usage(usage)).await;
            }
            Line::Other => {}
        }
    }
    let _ = child.wait().await;
    if said {
        Ok(EndReason::Done)
    } else {
        Err("Codex returned no answer. Is it logged in?".into())
    }
}

/// The command on this computer.
#[cfg(test)]
pub(crate) fn command(spec: &Spec, turn: &Turn, session: Option<&str>) -> Command {
    command_on(&crate::launch::Local, spec, turn, session)
}

/// Whether the prompt is written to the CLI's standard input rather than given as an argument:
/// where the CLI is a Windows program. By the machine it runs on, not this build's.
fn prompt_on_stdin(launcher: &dyn Launcher) -> bool {
    launcher.os() == Os::Windows
}

pub(crate) fn command_on(
    launcher: &dyn Launcher,
    spec: &Spec,
    turn: &Turn,
    session: Option<&str>,
) -> Command {
    let mut cmd = launcher.command("codex");
    cmd.arg("exec");
    if let Some(id) = session {
        cmd.args(["resume", id]);
    }
    cmd.args(["--json", "--skip-git-repo-check"])
        .args(["-c", "sandbox_mode=\"read-only\""])
        .args(["-c", "approval_policy=\"never\""]);
    // No user hooks unless native: the chat must never show up on the island as a session.
    if spec.settings == Settings::Isolated {
        cmd.args(["-c", "features.hooks=false"]);
    }
    if let Some(model) = &spec.model {
        cmd.args(["-m", model]);
    }
    if let Some(effort) = spec.effort {
        cmd.arg("-c")
            .arg(format!("model_reasoning_effort=\"{}\"", effort.name()));
    }
    cmd.envs(spec.env.iter().map(|(k, v)| (k, v)));
    for image in turn.files.iter().filter(|f| is_image(f)) {
        cmd.arg("-i").arg(image);
    }
    // `codex exec` takes no instructions of their own: the first turn carries the same system text
    // the app-server would get (persona and frozen context, M2).
    // On Windows the prompt goes on stdin (`-`): a `codex.cmd` from npm takes no argument with a
    // line break, and a command line holds 32 767 characters.
    if prompt_on_stdin(launcher) {
        cmd.args(["--", "-"]);
    } else {
        cmd.arg("--").arg(first_prompt(spec, turn, session));
    }
    cmd
}

/// The turn's text; the first turn carries the system text too.
fn first_prompt(spec: &Spec, turn: &Turn, session: Option<&str>) -> String {
    let system = session.is_none().then(|| crate::instructions(spec));
    prompt(turn, system.as_deref())
}

pub(crate) fn parse(raw: &str) -> Line {
    let Ok(v) = serde_json::from_str::<Value>(raw) else {
        return Line::Other;
    };
    match v.get("type").and_then(Value::as_str) {
        Some("thread.started") => v
            .get("thread_id")
            .and_then(Value::as_str)
            .map_or(Line::Other, |s| Line::Session(s.to_string())),
        Some("item.completed") if v["item"]["type"] == "agent_message" => v["item"]["text"]
            .as_str()
            .map_or(Line::Other, |t| Line::Text(t.to_string())),
        Some("turn.failed") => Line::Failed(
            v["error"]["message"]
                .as_str()
                .unwrap_or("the turn failed")
                .to_string(),
        ),
        // The fallback path (no app-server). Read as the turn's own usage; whether `exec resume`
        // reports the thread's running total instead is unchecked, and would overcount here.
        Some("turn.completed") => {
            let u = &v["usage"];
            let n = |k: &str| u[k].as_u64().unwrap_or(0);
            let usage = Usage {
                input: n("input_tokens"),
                output: n("output_tokens"),
                cache_read: n("cached_input_tokens"),
                ..Usage::default()
            };
            if usage.is_empty() {
                Line::Other
            } else {
                Line::Usage(usage)
            }
        }
        Some("error") => Line::Failed(v["message"].as_str().unwrap_or("error").to_string()),
        _ => Line::Other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Lines recorded from codex-cli 0.159.
    #[test]
    fn json_lines() {
        assert_eq!(
            parse(r#"{"type":"thread.started","thread_id":"01a0f93e-1"}"#),
            Line::Session("01a0f93e-1".into())
        );
        assert_eq!(
            parse(
                r#"{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"hello there"}}"#
            ),
            Line::Text("hello there".into())
        );
        assert_eq!(
            parse(r#"{"type":"item.completed","item":{"type":"reasoning","text":"…"}}"#),
            Line::Other
        );
        assert_eq!(
            parse(r#"{"type":"turn.failed","error":{"message":"usage limit reached"}}"#),
            Line::Failed("usage limit reached".into())
        );
        assert_eq!(parse("Reading additional input from stdin..."), Line::Other);
    }

    /// M2: `codex exec` gets the frozen context inline on the first turn, never on a resume.
    #[test]
    fn exec_carries_the_frozen_context_on_its_first_turn() {
        let spec = Spec {
            system_append: Some("# Your memory".into()),
            ..Spec::in_dir("/w".into())
        };
        let last = |session| {
            command(&spec, &Turn::default(), session)
                .as_std()
                .get_args()
                .last()
                .map(|a| a.to_string_lossy().into_owned())
                .unwrap_or_default()
        };
        assert!(first_prompt(&spec, &Turn::default(), None).contains("\n\n# Your memory"));
        assert!(!first_prompt(&spec, &Turn::default(), Some("t1")).contains("# Your memory"));
        if cfg!(windows) {
            // On stdin: no line break reaches a `codex.cmd`.
            assert_eq!(last(None), "-");
        } else {
            assert_eq!(last(None), first_prompt(&spec, &Turn::default(), None));
        }
    }

    #[test]
    fn resumes_read_only_without_hooks() {
        let turn = Turn {
            text: "hi".into(),
            files: vec!["/inbox/shot.png".into()],
            ..Turn::default()
        };
        let args: Vec<String> = command(&Spec::in_dir("/w".into()), &turn, Some("t1"))
            .as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        assert_eq!(&args[..3], ["exec", "resume", "t1"]);
        assert!(args.windows(2).any(|w| w == ["-c", "features.hooks=false"]));
        assert!(args.windows(2).any(|w| w == ["-c", "sandbox_mode=\"read-only\""]));
        assert!(args.windows(2).any(|w| w == ["-i", "/inbox/shot.png"]));
    }

    #[test]
    fn the_shells_folders_reach_the_cli() {
        vults_agents::set_shell_env(|| vec![("VULTS_SHELL_ENV_TEST".into(), "1".into())]);
        let cmd = command(&Spec::in_dir("/w".into()), &Turn::default(), None);
        assert!(
            cmd.as_std()
                .get_envs()
                .any(|(k, v)| k == "VULTS_SHELL_ENV_TEST" && v == Some("1".as_ref()))
        );
    }

    #[test]
    fn native_runs_the_users_hooks_marked() {
        let spec = Spec {
            settings: vults_agents::driver::Settings::User,
            env: vec![(vults_protocol::ZECA_ENV.into(), "1".into())],
            ..Spec::in_dir("/w".into())
        };
        let cmd = command(&spec, &Turn::default(), None);
        let args: Vec<String> = cmd
            .as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        assert!(!args.iter().any(|a| a == "features.hooks=false"), "{args:?}");
        assert!(
            cmd.as_std()
                .get_envs()
                .any(|(k, v)| k == vults_protocol::ZECA_ENV && v == Some("1".as_ref()))
        );
    }

    #[test]
    fn a_completed_turn_says_its_tokens() {
        assert_eq!(
            parse(
                r#"{"type":"turn.completed","usage":{"input_tokens":2400,"cached_input_tokens":2000,"output_tokens":31}}"#
            ),
            Line::Usage(Usage {
                input: 2400,
                output: 31,
                cache_read: 2000,
                ..Usage::default()
            })
        );
    }
}
