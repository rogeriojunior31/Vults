//! The shared tool-free text client for journal, memory, sleep and voice questions.
//! User/project settings and implicit file/memory context are excluded; managed policy remains
//! enforced. Each app caller admits requests through its own network gate (ADR 0004).

use std::path::Path;
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::Command;
use tokio::sync::watch;

use crate::launch::{Launcher, Os, Pipes};

/// Claude Code's name for its smallest model.
pub const MODEL: &str = "haiku";
/// A summary is a few sentences: past this, the call is stuck.
const TIMEOUT: Duration = Duration::from_secs(120);
/// Most of the reply read: a runaway answer never fills memory.
const MAX_REPLY: u64 = 64 * 1024;

/// Is `claude` on the `PATH`? Checked before the gate: a call that can't start sends nothing and
/// must not spend the budget.
pub fn installed() -> bool {
    on_path("claude")
}

/// Whether `program` is on the `PATH`, as Windows names it too (`.exe`, an npm `.cmd` shim, `.bat`).
pub fn on_path(program: &str) -> bool {
    std::env::var_os("PATH").is_some_and(|path| {
        std::env::split_paths(&path).any(|d| {
            d.join(program).is_file()
                || d.join(format!("{program}.exe")).is_file()
                || d.join(format!("{program}.cmd")).is_file()
                || d.join(format!("{program}.bat")).is_file()
        })
    })
}

/// `prompt`: the file holding `system`, where it can't be an argument (see [`crate::PromptFile`]).
#[cfg(test)]
fn command(system: &str, dir: &Path, prompt: Option<&Path>) -> Command {
    command_on(&crate::launch::Local, system, dir, prompt)
}

fn command_on(launcher: &dyn Launcher, system: &str, dir: &Path, prompt: Option<&Path>) -> Command {
    let mut cmd = launcher.command("claude");
    cmd.args(["-p", "--output-format", "text", "--model", MODEL])
        // No offered built-in/MCP tools or saved session; managed policy remains enforced.
        .args(["--tools", ""])
        .args(["--setting-sources", ""])
        .arg("--disable-slash-commands")
        .args(["--disallowedTools", "mcp__*"])
        .arg("--strict-mcp-config")
        .arg("--no-session-persistence")
        .env(vults_protocol::ZECA_ENV, "1")
        .env("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1")
        .env("CLAUDE_CODE_DISABLE_FILE_MENTIONS", "1")
        .env("CLAUDE_CODE_DISABLE_CLAUDE_MDS", "1")
        .env("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1")
        .current_dir(dir);
    match prompt {
        Some(file) => cmd.arg("--system-prompt-file").arg(file),
        None => cmd.args(["--system-prompt", system]),
    };
    cmd
}

/// The model's answer to `text` under `system`, run in `dir` (an empty folder of the app's).
pub async fn summarize(system: &str, text: &str, dir: &Path) -> Result<String, String> {
    let (_stop, mut cancel) = watch::channel(false);
    question(system, text, dir, &mut cancel).await
}

/// The same tool-free client, with explicit child-exit acknowledgement on cancellation.
pub async fn question(
    system: &str,
    text: &str,
    dir: &Path,
    cancel: &mut watch::Receiver<bool>,
) -> Result<String, String> {
    question_on(&crate::launch::Local, system, text, dir, cancel).await
}

/// [`question`], asked of the Claude Code on `launcher`'s machine; `dir` is a folder there.
pub async fn question_on(
    launcher: &dyn Launcher,
    system: &str,
    text: &str,
    dir: &Path,
    cancel: &mut watch::Receiver<bool>,
) -> Result<String, String> {
    // Older clients silently ignore the switches that stop @file expansion and memory loading.
    let mut version = launcher.command("claude");
    version.arg("--version").current_dir(dir);
    if !supported(&run(launcher, version, "", cancel).await?) {
        return Err(
            "Tool-free text questions require Claude Code 2.1.299 or later in the 2.1 series.".into(),
        );
    }
    // A file only where the CLI is a Windows program of this computer; by the machine it runs
    // on, not this build's.
    let file = if launcher.os() == Os::Windows && launcher.is_local() {
        Some(crate::PromptFile::write(system)?)
    } else {
        None
    };
    let prompt = file.as_ref().map(|file| file.path());
    run(launcher, command_on(launcher, system, dir, prompt), text, cancel).await
}

/// The same kind of tool-free question, asked of the user's own Codex on `launcher`'s machine,
/// for a conversation that already talks to Codex (its title). Read-only, no hooks (the island
/// must not see it), no MCP servers, no project docs, and not kept among Codex's sessions.
pub async fn codex_question_on(
    launcher: &dyn Launcher,
    system: &str,
    text: &str,
    dir: &Path,
    cancel: &mut watch::Receiver<bool>,
) -> Result<String, String> {
    let raw = run(
        launcher,
        codex_command_on(launcher, dir),
        &format!("{system}\n\n{text}"),
        cancel,
    )
    .await?;
    codex_answer(&raw)
}

pub(crate) fn codex_command_on(launcher: &dyn Launcher, dir: &Path) -> Command {
    let mut cmd = launcher.command("codex");
    cmd.args(["exec", "--json", "--skip-git-repo-check", "--ephemeral"]);
    for setting in [
        "sandbox_mode=\"read-only\"",
        "approval_policy=\"never\"",
        "features.hooks=false",
        "mcp_servers={}",
        "project_doc_max_bytes=0",
        "web_search=\"disabled\"",
        "model_reasoning_effort=\"low\"",
    ] {
        cmd.args(["-c", setting]);
    }
    // The prompt on standard input: a Windows `codex.cmd` takes no argument with a line break.
    cmd.args(["--", "-"])
        .env(vults_protocol::ZECA_ENV, "1")
        .current_dir(dir);
    cmd
}

/// The first message Codex said, or why there is none.
pub(crate) fn codex_answer(raw: &str) -> Result<String, String> {
    let mut answer = None;
    for line in raw.lines() {
        match crate::codex::parse(line) {
            crate::codex::Line::Text(text) if answer.is_none() => answer = Some(text),
            crate::codex::Line::Failed(message) => return Err(format!("Codex: {message}")),
            _ => {}
        }
    }
    answer
        .filter(|a| !a.trim().is_empty())
        .ok_or_else(|| "Codex returned no answer. Is it logged in?".into())
}

pub(crate) fn supported(version: &str) -> bool {
    let Some(version) = version.split_whitespace().next() else {
        return false;
    };
    let parts: Vec<_> = version.split('.').map(str::parse::<u32>).collect();
    matches!(parts.as_slice(), [Ok(2), Ok(1), Ok(patch)] if *patch >= 299)
}

pub(crate) async fn run(
    launcher: &dyn Launcher,
    mut cmd: Command,
    text: &str,
    cancel: &mut watch::Receiver<bool>,
) -> Result<String, String> {
    if *cancel.borrow() || cancel.has_changed().is_err() {
        return Err("Text consultation cancelled.".into());
    }
    let child = launcher
        .start(&mut cmd, Pipes::IN)
        .await
        .map_err(|e| format!("Can't start text client: {e}"))?;
    run_child(child, text, cancel).await
}
/// A command of this computer with the standard streams its caller set on it (Codex's
/// consultations, which prepare their own isolated process).
pub(crate) async fn run_local(
    mut cmd: Command,
    text: &str,
    cancel: &mut watch::Receiver<bool>,
) -> Result<String, String> {
    if *cancel.borrow() || cancel.has_changed().is_err() {
        return Err("Text consultation cancelled.".into());
    }
    let child = crate::spawn_owned(&mut cmd).map_err(|e| format!("Can't start text client: {e}"))?;
    run_child(crate::launch::Running::local(child), text, cancel).await
}
async fn run_child(
    mut child: crate::launch::Running,
    text: &str,
    cancel: &mut watch::Receiver<bool>,
) -> Result<String, String> {
    let run = async {
        let mut stdin = child.stdin.take().ok_or("no stdin")?;
        stdin
            .write_all(text.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        drop(stdin);
        let mut out = Vec::new();
        child
            .stdout
            .take()
            .ok_or("no stdout")?
            .take(MAX_REPLY)
            .read_to_end(&mut out)
            .await
            .map_err(|e| e.to_string())?;
        // Past the cap the rest is never read: end it rather than wait on a full pipe.
        if out.len() as u64 >= MAX_REPLY {
            return Err("The text client's answer was too long.".into());
        }
        let status = child.wait().await.map_err(|e| e.to_string())?;
        if !status.success() {
            return Err(format!("The text client ended with {status}"));
        }
        // A cut inside a character never fails the call.
        Ok(String::from_utf8_lossy(&out).trim().to_string())
    };
    let result = tokio::select! { biased;
        _ = cancel.changed() => Err("Text consultation cancelled.".into()),
        result = tokio::time::timeout(TIMEOUT, run) => result.unwrap_or_else(|_| Err("The text client took too long to answer.".into())),
    };
    // The caller retains native ownership until the child has actually exited.
    if result.is_err() {
        let _ = child.kill().await;
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_tools_no_settings_no_session() {
        let cmd = command("Sum up.", Path::new("/w"), None);
        let args: Vec<String> = cmd
            .as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        for pair in [
            ["--tools", ""],
            ["--setting-sources", ""],
            ["--model", MODEL],
            ["--system-prompt", "Sum up."],
        ] {
            assert!(args.windows(2).any(|w| w == pair), "{pair:?} in {args:?}");
        }
        assert!(args.contains(&"--strict-mcp-config".to_string()));
        assert!(args.contains(&"--no-session-persistence".to_string()));
        assert!(args.contains(&"--disable-slash-commands".to_string()));
        assert!(args.windows(2).any(|w| w == ["--disallowedTools", "mcp__*"]));
        for name in [
            "CLAUDE_CODE_DISABLE_FILE_MENTIONS",
            "CLAUDE_CODE_DISABLE_CLAUDE_MDS",
            "CLAUDE_CODE_DISABLE_AUTO_MEMORY",
            "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC",
        ] {
            assert!(
                cmd.as_std()
                    .get_envs()
                    .any(|(k, v)| k == name && v == Some(std::ffi::OsStr::new("1")))
            );
        }
        assert!(!args.iter().any(|a| a.contains("permission")));
        for version in ["2.1.299 (Claude Code)", "2.1.304 (Claude Code)"] {
            assert!(supported(version));
        }
        for version in ["", "2.1.298", "2.1.299-dev", "3.0.0", "2.2.0", "other"] {
            assert!(!supported(version));
        }
    }

    #[test]
    fn codex_is_asked_read_only_without_hooks_or_a_kept_session() {
        let cmd = codex_command_on(&crate::launch::Local, Path::new("/w"));
        let args: Vec<String> = cmd
            .as_std()
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        assert_eq!(&args[..2], ["exec", "--json"]);
        assert!(args.contains(&"--ephemeral".to_string()));
        for setting in [
            "sandbox_mode=\"read-only\"",
            "features.hooks=false",
            "mcp_servers={}",
            "project_doc_max_bytes=0",
        ] {
            assert!(
                args.windows(2).any(|w| w == ["-c", setting]),
                "{setting} in {args:?}"
            );
        }
        assert_eq!(&args[args.len() - 2..], ["--", "-"]);
        assert!(
            cmd.as_std()
                .get_envs()
                .any(|(k, v)| k == vults_protocol::ZECA_ENV && v == Some(std::ffi::OsStr::new("1")))
        );
    }

    #[test]
    fn codex_answers_with_its_first_message_or_why_not() {
        let said = r#"{"type":"thread.started","thread_id":"t1"}
{"type":"item.completed","item":{"type":"reasoning","text":"thinking"}}
{"type":"item.completed","item":{"type":"agent_message","text":"Fix the updater"}}
{"type":"item.completed","item":{"type":"agent_message","text":"more"}}
{"type":"turn.completed","usage":{"input_tokens":3,"output_tokens":2}}"#;
        assert_eq!(codex_answer(said).as_deref(), Ok("Fix the updater"));
        assert!(
            codex_answer(r#"{"type":"turn.failed","error":{"message":"not signed in"}}"#)
                .unwrap_err()
                .contains("not signed in")
        );
        assert!(codex_answer("").is_err());
        assert!(
            codex_answer(r#"{"type":"item.completed","item":{"type":"agent_message","text":"  "}}"#).is_err()
        );
    }

    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn cancellation_and_timeout_reap_the_tool_free_child_before_returning() {
        for timed_out in [false, true] {
            use std::process::Stdio;
            let mut cmd = Command::new("/bin/sleep");
            cmd.arg("600")
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null());
            let child = crate::spawn_owned(crate::dies_with_app(&mut cmd)).unwrap();
            let child = crate::launch::Running::local(child);
            let pid = child.id().unwrap();
            let (stop, mut cancel) = watch::channel(false);
            let worker = tokio::spawn(async move { run_child(child, "", &mut cancel).await });
            tokio::task::yield_now().await;
            if timed_out {
                tokio::time::pause();
                tokio::time::advance(TIMEOUT + Duration::from_secs(1)).await;
                tokio::time::resume();
            } else {
                stop.send(true).unwrap();
            }
            assert!(worker.await.unwrap().is_err());
            assert!(
                !Path::new(&format!("/proc/{pid}")).exists(),
                "return requires child exit, not just a kill request"
            );
        }
    }

    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn a_runaway_answer_is_bounded_and_never_accepted() {
        use std::process::Stdio;
        let mut cmd = Command::new("/usr/bin/head");
        cmd.args(["-c", "65536", "/dev/zero"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        let (_stop, mut cancel) = watch::channel(false);
        assert!(
            run_local(cmd, "", &mut cancel)
                .await
                .unwrap_err()
                .contains("too long")
        );
    }
}
