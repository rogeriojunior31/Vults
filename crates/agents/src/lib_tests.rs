use super::*;

#[test]
fn a_plan_card_shows_the_plan_allow_approves() {
    let input = serde_json::json!({"plan": "## Fix login
1. Read auth.rs
2. Patch it", "planFilePath": "/p.md"});
    assert_eq!(target("ExitPlanMode", &input), "ExitPlanMode · ## Fix login…");
    let asked = ask("ExitPlanMode", &input);
    assert_eq!(
        asked.full.as_deref(),
        Some(
            "## Fix login
1. Read auth.rs
2. Patch it"
        )
    );
    assert!(
        asked.cut,
        "a rule for its first line would allow every plan that starts the same"
    );
    let long = ask(
        "ExitPlanMode",
        &serde_json::json!({"plan": "x".repeat(MAX_FULL + 10)}),
    )
    .full
    .unwrap();
    assert!(long.ends_with('…') && long.chars().count() == MAX_FULL + 1);
    assert_eq!(ask("ExitPlanMode", &serde_json::json!({"plan": "  "})).full, None);
}

#[test]
fn command_folders_survive_each_answerable_agent_adapter() {
    for (kind, tool, field) in [
        (AgentKind::Codex, "Bash", "workdir"),
        (AgentKind::Qwen, "run_shell_command", "directory"),
        (AgentKind::OpenCode, "bash", "cwd"),
    ] {
        let input = serde_json::json!({"command":"cargo test",field:"/w/child"});
        let event = Event {
            v: vults_protocol::VERSION,
            id: "scope".into(),
            agent: kind,
            agent_name: None,
            event: "PermissionRequest".into(),
            wants_reply: true,
            wants_context: false,
            zeca: false,
            terminal: Default::default(),
            payload: serde_json::json!({"session_id":"s","cwd":"/w","tool_name":tool,"tool_input":input}),
        };
        let update = parse(&event).unwrap();
        let vults_core::AgentEvent::PermissionRequested { ask, .. } = update.event else {
            panic!("permission")
        };
        assert_eq!(ask.workdir.as_deref(), Some("/w/child"));
        assert_eq!(update.cwd.as_deref(), Some("/w"));
    }
}

/// Every agent's file follows its own folder variable, and no other agent's.
#[test]
fn each_config_file_is_in_the_folder_its_agent_reads() {
    let home = &dirs::abs("/home/me");
    let usual = Dirs::home_only(home);
    let moved = Dirs::new(home, |name| {
        Some(
            dirs::abs(match name {
                "CLAUDE_CONFIG_DIR" => "/w/claude",
                "CODEX_HOME" => "/w/codex",
                "GEMINI_CLI_HOME" => "/w/gemini",
                "QWEN_HOME" => "/w/qwen",
                _ => return None,
            })
            .into(),
        )
    });
    let file = |name: &str, dirs: &Dirs| installable(name).unwrap().config_file(dirs);
    for (name, usual_path, moved_path) in [
        (
            "claude",
            "/home/me/.claude/settings.json",
            "/w/claude/settings.json",
        ),
        ("codex", "/home/me/.codex/hooks.json", "/w/codex/hooks.json"),
        (
            "gemini",
            "/home/me/.gemini/settings.json",
            "/w/gemini/.gemini/settings.json",
        ),
        ("qwen", "/home/me/.qwen/settings.json", "/w/qwen/settings.json"),
        // Antigravity's folder is its own: GEMINI_CLI_HOME is Gemini CLI's.
        (
            "antigravity",
            "/home/me/.gemini/config/hooks.json",
            "/home/me/.gemini/config/hooks.json",
        ),
    ] {
        assert_eq!(file(name, &usual), dirs::abs(usual_path), "{name}");
        assert_eq!(file(name, &moved), dirs::abs(moved_path), "{name}");
    }
}

#[test]
fn commands_are_quoted_for_the_shell() {
    assert_eq!(
        hook_command(Path::new("/home/me/bin/vults-hook"), "claude", "Stop"),
        "'/home/me/bin/vults-hook' --agent claude Stop"
    );
    assert_eq!(
        hook_command(Path::new("/it's/hook"), "claude", "Stop"),
        r"'/it'\''s/hook' --agent claude Stop"
    );
    assert!(hook_command(Path::new("/x/vults-hook"), "claude", "Stop").contains(MARKER));
}

#[test]
fn windows_codex_commands_keep_paths_out_of_the_parent_shell() {
    for exe in [
        r"C:\Users\First Last\vults-hook.exe",
        r"C:\Users\O'Brien $env & percent%\vults-hook.exe",
    ] {
        let command = windows_hook_command(Path::new(exe), "codex", "PreToolUse");
        assert_eq!(hook_exe_of(&command), Some(PathBuf::from(exe)));
        assert!(!command.contains(exe));
        assert!(vults_agent_config::runs_ours(&command, MARKER));
        assert!(command.starts_with("powershell.exe -NoProfile -NonInteractive -Command \""));
    }
}

/// A user name with a space: the 8.3 name keeps the command unquoted (Qwen's cmd mode, Codex
/// without a PowerShell per call), wherever the volume keeps such names.
#[cfg(windows)]
#[test]
fn a_spaced_hook_path_goes_unquoted_through_its_short_name() {
    let dir = std::env::temp_dir().join(format!("vults hook First Last {}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let exe = dir.join("vults-hook.exe");
    std::fs::write(&exe, b"").unwrap();
    if let Some(short) = short_path(&dir).filter(|s| is_plain(s)) {
        // Only the folder is shortened: the file keeps its name, which an update keeps.
        let plain = format!("{}/vults-hook.exe", short.replace('\\', "/"));
        for shell in [WindowsShell::Cmd, WindowsShell::PowerShell] {
            assert_eq!(
                windows_shell_command(shell, &exe, "qwen", "Stop"),
                format!("{plain} --agent qwen Stop")
            );
        }
        let codex = hook_command(&exe, "codex", "Stop");
        assert_eq!(codex, format!("{plain} --agent codex Stop"));
        assert_eq!(hook_exe_of(&codex), Some(PathBuf::from(&plain)));
    }
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn windows_commands_fit_the_agents_shell() {
    use WindowsShell::{Cmd, PowerShell};
    let plain = Path::new(r"C:\Users\me\AppData\Local\vults\bin\vults-hook.exe");
    for shell in [Cmd, PowerShell] {
        let command = windows_shell_command(shell, plain, "droid", "Stop");
        assert_eq!(
            command,
            "C:/Users/me/AppData/Local/vults/bin/vults-hook.exe --agent droid Stop"
        );
        assert_eq!(
            hook_exe_of(&command),
            Some(PathBuf::from(
                "C:/Users/me/AppData/Local/vults/bin/vults-hook.exe"
            ))
        );
    }
    let spaced = Path::new(r"C:\Users\O'Brien Last\vults-hook.exe");
    let cmd = windows_shell_command(Cmd, spaced, "kimi", "Stop");
    assert_eq!(cmd, r#""C:/Users/O'Brien Last/vults-hook.exe" --agent kimi Stop"#);
    assert_eq!(
        hook_exe_of(&cmd),
        Some(PathBuf::from("C:/Users/O'Brien Last/vults-hook.exe"))
    );
    let ps = windows_shell_command(PowerShell, spaced, "cursor", "stop");
    assert_eq!(
        ps,
        r"& 'C:\Users\O''Brien Last\vults-hook.exe' --agent cursor stop"
    );
    assert_eq!(hook_exe_of(&ps), Some(spaced.to_path_buf()));
    for command in [cmd, ps] {
        assert!(vults_agent_config::runs_ours(&command, MARKER));
    }
    // A UNC share is plain too; a bare or relative name is no hook path.
    let unc = windows_shell_command(Cmd, Path::new(r"\\nas\home\vults-hook.exe"), "qwen", "Stop");
    assert_eq!(
        hook_exe_of(&unc),
        Some(PathBuf::from("//nas/home/vults-hook.exe"))
    );
    assert_eq!(hook_exe_of("bin/vults-hook.exe --agent qwen Stop"), None);
}

/// Each command the installer writes, run as each agent's shell runs it, with the JSON on
/// stdin: from a plain folder and from one with a space and a quote.
#[cfg(windows)]
#[test]
#[ignore = "set VULTS_TEST_HOOK to a built vults-hook.exe for native shell execution"]
fn windows_hooks_run_in_each_agents_shell() {
    use std::io::Write;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    let source = std::env::var_os("VULTS_TEST_HOOK").expect("VULTS_TEST_HOOK");
    let bash = Path::new(r"C:\Program Files\Git\bin\bash.exe");
    let pid = std::process::id();
    for folder in [format!("vults-plain-{pid}"), format!("vults O'Brien {pid}")] {
        let dir = std::env::temp_dir().join(folder);
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("vults-hook.exe");
        std::fs::copy(&source, &exe).unwrap();
        let plain = is_plain(&exe.to_string_lossy());
        let cmd = windows_shell_command(WindowsShell::Cmd, &exe, "droid", "Stop");
        let ps = windows_shell_command(WindowsShell::PowerShell, &exe, "cursor", "stop");
        // (what runs, the command line it gets)
        let mut runs: Vec<(&str, Command)> = Vec::new();
        for (name, verbatim) in [
            // Antigravity and Droid.
            ("cmd /d /s /c", format!("/d /s /c \"{cmd} || exit 0\"")),
            // Kimi (Python's shell=True).
            ("cmd /c", format!("/c \"{cmd}\"")),
        ] {
            let mut c = Command::new("cmd.exe");
            c.raw_arg(verbatim);
            runs.push((name, c));
        }
        // Qwen from Git Bash.
        if bash.exists() {
            let mut c = Command::new(bash);
            c.args(["-c", &cmd]);
            runs.push(("bash -c", c));
        }
        for shell in ["powershell.exe", "pwsh.exe"] {
            // Cursor pipes its input in; Copilot runs the key as it is.
            for script in [format!("$input | {ps}"), format!("{ps}; exit 0")] {
                let mut c = Command::new(shell);
                c.args(["-NoProfile", "-NonInteractive", "-Command", &script]);
                runs.push((shell, c));
            }
            // The plain form is the same text for every shell.
            if plain {
                let mut c = Command::new(shell);
                c.args(["-NoProfile", "-NonInteractive", "-Command", &cmd]);
                runs.push((shell, c));
            }
        }
        for (name, mut process) in runs {
            let spawned = process
                // A debug hook then never reaches the running app's pipe.
                .env("VULTS_HOOK_TEST_PIPE_SUFFIX", "agent-shells")
                .creation_flags(0x0800_0000)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn();
            // pwsh is not on every machine.
            let Ok(mut child) = spawned else { continue };
            child.stdin.take().unwrap().write_all(b"{}").unwrap();
            let output = child.wait_with_output().unwrap();
            let stderr = String::from_utf8_lossy(&output.stderr);
            assert!(output.status.success(), "{name} in {}: {stderr}", dir.display());
            assert!(output.stdout.is_empty(), "{name}: unexpected hook output");
            assert!(stderr.is_empty(), "{name} in {}: {stderr}", dir.display());
        }
        std::fs::remove_file(exe).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}

#[cfg(windows)]
#[test]
#[ignore = "set VULTS_TEST_HOOK to a built vults-hook.exe for native shell execution"]
fn windows_codex_hook_runs_in_cmd_and_powershell() {
    use std::io::Write;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    let source = std::env::var_os("VULTS_TEST_HOOK").expect("VULTS_TEST_HOOK");
    let dir = std::env::temp_dir().join(format!(
        "vults-hook O'Brien $env & percent% {}",
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    let exe = dir.join("vults-hook.exe");
    std::fs::copy(source, &exe).unwrap();
    let command = hook_command(&exe, "codex", "Stop");
    for shell in ["cmd.exe", "powershell.exe"] {
        let mut process = Command::new(shell);
        if shell == "cmd.exe" {
            process.args(["/d", "/s", "/c"]).raw_arg(format!("\"{command}\""));
        } else {
            process.args(["-NoProfile", "-NonInteractive", "-Command", &command]);
        }
        let mut child = process
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        // An incomplete event must exit quietly, without sending anything to the app.
        child.stdin.take().unwrap().write_all(b"{}").unwrap();
        let output = child.wait_with_output().unwrap();
        assert!(
            output.status.success(),
            "{shell}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        assert!(output.stdout.is_empty(), "{shell}: unexpected hook output");
        assert!(
            output.stderr.is_empty(),
            "{shell}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
    std::fs::remove_file(exe).unwrap();
    std::fs::remove_dir(dir).unwrap();
}

#[test]
fn the_hook_a_command_runs() {
    for exe in ["/home/me/.local/share/vults/vults-hook", "/it's/hook"] {
        for event in ["Stop", "--ask PreToolUse"] {
            let command = hook_command(Path::new(exe), "claude", event);
            assert_eq!(hook_exe_of(&command), Some(PathBuf::from(exe)));
        }
    }
    assert_eq!(hook_exe_of("vults-hook --agent claude Stop"), None);
    assert_eq!(hook_exe_of("'/x/vults-hook'"), None);
}

#[test]
fn hooks_from_another_folder_are_not_an_older_version() {
    use vults_agent_config::with_ours;
    // A Windows hook path always has its drive.
    let (here, there) = if cfg!(windows) {
        (Path::new("C:/here/vults-hook"), Path::new("C:/there/vults-hook"))
    } else {
        (Path::new("/here/vults-hook"), Path::new("/there/vults-hook"))
    };
    for kind in [AgentKind::Claude, AgentKind::Codex, AgentKind::Qwen] {
        let a = agent(kind).unwrap();
        let elsewhere = with_ours(&serde_json::json!({}), &a.hook_entries(there), MARKER);
        assert_eq!(
            other_hook(a, &elsewhere, here),
            Some(there.to_path_buf()),
            "{kind:?}"
        );
        // Up to date: nothing to say.
        assert_eq!(other_hook(a, &elsewhere, there), None, "{kind:?}");
        // Another path and an older entry: that is an older version.
        let mut older = elsewhere.clone();
        let event = a.hook_entries(there)[0].event;
        older["hooks"][event][0]["hooks"][0]["timeout"] = 1234.into();
        assert_eq!(other_hook(a, &older, here), None, "{kind:?}");
    }
}

/// Claude Code settings with the user's own status line, through the installer's whole change
/// (hooks and statusLine): their line is saved beside the hook and comes back byte for byte.
#[test]
fn the_users_own_status_line_survives_install_and_removal() {
    use vults_agent_config::status_line;
    let a = agent(AgentKind::Claude).unwrap();
    let exe = Path::new("/data/vults-hook");
    let dir = std::env::temp_dir().join(format!("vults-agents-sl-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let (config, sidecar) = (dir.join("settings.json"), dir.join(status_line::PREVIOUS_FILE));
    let original = include_str!("../tests/fixtures/claude-settings-own-status-line.json");
    std::fs::write(&config, original).unwrap();

    let command = a.status_line(exe).unwrap();
    let entries = a.hook_entries(exe);
    let run = |install: bool| {
        let change = |v: &Value, saved: Option<&Value>| {
            if install {
                let v = vults_agent_config::with_ours(v, &entries, MARKER);
                status_line::install(&v, saved, &command, MARKER)
            } else {
                let v = vults_agent_config::remove_ours(v, MARKER);
                status_line::uninstall(&v, saved, MARKER)
            }
        };
        let plan = status_line::preview(&config, &sidecar, change).unwrap();
        status_line::apply(
            &config,
            &sidecar,
            &plan.fingerprint,
            change,
            std::time::SystemTime::now(),
        )
        .unwrap();
    };

    run(true);
    let installed = vults_agent_config::read_json(&config).unwrap();
    assert_eq!(installed["statusLine"]["command"], command.as_str());
    assert_eq!(installed["statusLine"]["padding"], 0);
    let saved: Value = serde_json::from_slice(&std::fs::read(&sidecar).unwrap()).unwrap();
    assert_eq!(saved["command"], "bash ~/.claude/statusline.sh");

    run(false);
    assert_eq!(std::fs::read_to_string(&config).unwrap(), original);
    assert!(!sidecar.exists());
    let _ = std::fs::remove_dir_all(&dir);
}

/// A config as the user keeps it: their keys around `hooks`, every key sorted (as some tools
/// write them), our entries running the hook from another folder. Moving them to this hook
/// must change only the lines that name it.
#[test]
fn an_update_touches_only_our_lines() {
    fn sorted(v: &Value) -> Value {
        match v {
            Value::Object(m) => {
                let mut keys: Vec<_> = m.keys().collect();
                keys.sort();
                Value::Object(keys.into_iter().map(|k| (k.clone(), sorted(&m[k]))).collect())
            }
            Value::Array(a) => Value::Array(a.iter().map(sorted).collect()),
            v => v.clone(),
        }
    }
    use vults_agent_config as config;
    let (old, new) = if cfg!(windows) {
        (Path::new("C:/old/vults-hook"), Path::new("C:/new/vults-hook"))
    } else {
        (Path::new("/old/vults-hook"), Path::new("/new/vults-hook"))
    };
    let dir = std::env::temp_dir().join(format!("vults-agents-order-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();

    for kind in [AgentKind::Claude, AgentKind::Codex, AgentKind::Qwen] {
        let a = agent(kind).unwrap();
        let install = |v: &Value, exe: &Path| {
            let v = config::with_ours(v, &a.hook_entries(exe), MARKER);
            match a.status_line(exe) {
                Some(c) => config::status_line::with_ours(&v, &c, MARKER),
                None => v,
            }
        };
        let user = serde_json::json!({ "hooks": {
            "AAA": [ { "hooks": [ { "type": "command", "command": "other-tool" } ] } ],
            "zzz": [ { "hooks": [ { "type": "command", "command": "keep-me" } ] } ]
        } });
        // The user's key first, then the hooks with our events in install order.
        let mut installed =
            serde_json::json!({ "security": { "auth": { "selectedType": "oauth-personal" } } });
        for (k, v) in install(&user, old).as_object().unwrap() {
            installed[k] = v.clone();
        }

        for file in [installed.clone(), sorted(&installed)] {
            let path = dir.join(format!("{kind:?}.json"));
            std::fs::write(&path, serde_json::to_string_pretty(&file).unwrap() + "\n").unwrap();
            let plan = config::preview(&path, |v| install(v, new)).unwrap();
            let changed: Vec<&str> = plan
                .diff
                .lines()
                .filter(|l| !l.starts_with("+++") && !l.starts_with("---"))
                .filter(|l| l.starts_with('+') || l.starts_with('-'))
                .collect();
            let ours = a.hook_entries(new).len() + usize::from(a.status_line(new).is_some());
            assert_eq!(changed.len(), 2 * ours, "{kind:?}:\n{}", plan.diff);
            for line in changed {
                let exe = if line.starts_with('+') { new } else { old };
                let (_, command) = line.split_once("\"command\": ").expect("only commands change");
                let command: String = serde_json::from_str(command.trim_end_matches(',')).unwrap();
                assert_eq!(hook_exe_of(&command).as_deref(), Some(exe), "{kind:?}: {line}");
            }
            // Reinstalling what is there is no change at all.
            config::apply(
                &path,
                &plan.fingerprint,
                |v| install(v, new),
                std::time::SystemTime::now(),
            )
            .unwrap();
            assert!(config::preview(&path, |v| install(v, new)).unwrap().is_noop());
        }
    }
    let _ = std::fs::remove_dir_all(&dir);
}

/// The user put another tool's hook in the same group as ours, under a matcher. Update and
/// Remove touch only our hook there; a group that holds only ours still goes on Remove.
#[test]
fn a_group_shared_with_another_tool_keeps_its_hook() {
    use vults_agent_config as config;
    let (old, new) = (Path::new("/old/vults-hook"), Path::new("/new/vults-hook"));
    let dir = std::env::temp_dir().join(format!("vults-agents-shared-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let theirs = serde_json::json!({ "command": "other-tool --check", "timeout": 7, "type": "command" });

    for kind in [AgentKind::Claude, AgentKind::Codex, AgentKind::Qwen] {
        let a = agent(kind).unwrap();
        let event = a.hook_entries(old)[0].event;
        let mut file = config::with_ours(&serde_json::json!({}), &a.hook_entries(old), MARKER);
        let group = &mut file["hooks"][event][0];
        group["matcher"] = "Bash".into();
        group["hooks"].as_array_mut().unwrap().insert(0, theirs.clone());
        let path = dir.join(format!("{kind:?}.json"));
        std::fs::write(&path, serde_json::to_string_pretty(&file).unwrap() + "\n").unwrap();
        let text = std::fs::read_to_string(&path).unwrap();

        // Update: only the lines naming our hook change.
        let install = |v: &Value| config::with_ours(v, &a.hook_entries(new), MARKER);
        let plan = config::preview(&path, install).unwrap();
        let changed: Vec<&str> = plan
            .diff
            .lines()
            .filter(|l| !l.starts_with("+++") && !l.starts_with("---"))
            .filter(|l| l.starts_with('+') || l.starts_with('-'))
            .collect();
        assert_eq!(
            changed.len(),
            2 * a.hook_entries(new).len(),
            "{kind:?}:\n{}",
            plan.diff
        );
        assert!(
            changed.iter().all(|l| l.contains("vults-hook")),
            "{kind:?}:\n{}",
            plan.diff
        );
        let updated = install(&file);
        assert_eq!(updated["hooks"][event][0]["matcher"], "Bash");
        assert_eq!(updated["hooks"][event][0]["hooks"][0], theirs, "{kind:?}");
        assert!(
            config::ours_match(&updated, &a.hook_entries(new), MARKER),
            "{kind:?}"
        );

        // Remove: their hook and its group stay; groups that held only ours go.
        let removed = config::remove_ours(&file, MARKER);
        let mut group = file["hooks"][event][0].clone();
        group["hooks"] = serde_json::json!([theirs]);
        assert_eq!(
            removed,
            serde_json::json!({ "hooks": { event: [group] } }),
            "{kind:?}"
        );
        let plan = config::preview(&path, |v| config::remove_ours(v, MARKER)).unwrap();
        assert!(
            plan.diff
                .lines()
                .filter(|l| l.starts_with('+') || l.starts_with('-'))
                .all(|l| !l.contains("other-tool") && !l.contains("matcher")),
            "{kind:?}:\n{}",
            plan.diff
        );
        config::apply(
            &path,
            &plan.fingerprint,
            |v| config::remove_ours(v, MARKER),
            std::time::SystemTime::now(),
        )
        .unwrap();
        let after = std::fs::read_to_string(&path).unwrap();
        let theirs_text = |t: &str| -> Vec<String> {
            t.lines()
                .filter(|l| l.contains("other-tool"))
                .map(str::to_string)
                .collect()
        };
        assert_eq!(theirs_text(&after), theirs_text(&text), "{kind:?}");
        assert!(!config::has_ours(&serde_json::from_str(&after).unwrap(), MARKER));
    }
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn an_mcp_tool_is_named_by_its_server() {
    assert_eq!(
        mcp_label("mcp__github__list_prs").as_deref(),
        Some("github · list_prs")
    );
    assert_eq!(mcp_label("mcp__plain"), None);
    assert_eq!(mcp_label("Bash"), None);
}

#[test]
fn a_summary_is_the_first_paragraph_on_one_line() {
    let s = |t: &str| summary_line(t);
    let one = |t: &str| Some(t.to_string());
    assert_eq!(
        s("line one\nline two\nline three"),
        one("line one line two line three")
    );
    assert_eq!(s("**hello** world"), one("hello world"));
    assert_eq!(s("## My Title\nsome text"), one("My Title some text"));
    assert_eq!(s(""), None);
    assert_eq!(s("First para.\n\nSecond para."), one("First para."));
    assert_eq!(
        s("Done. Single commit 450a657 on github-pulse.\n\n---\n\nFiles touched (7)…"),
        one("Done. Single commit 450a657 on github-pulse.")
    );
    assert_eq!(s("Summary line.\n***\nMore details."), one("Summary line."));
    assert_eq!(s("Above.\n___\nBelow."), one("Above."));
    assert_eq!(
        s("Result:\n| Col1 | Col2 |\n|---|---|\n| A | B |"),
        one("Result:")
    );
    assert_eq!(s("- item one\n- item two"), one("item one item two"));
    assert_eq!(s("* first\n* second"), one("first second"));
    assert_eq!(s("• first\n• second"), one("first second"));
    assert_eq!(s("1. step one\n12.  step two"), one("step one step two"));
    assert_eq!(s("\n\nActual content."), one("Actual content."));
    assert_eq!(s("## Summary\n\nIt works.\n\nMore."), one("It works."));
    assert_eq!(s("# Done\n\n---"), one("Done"));
    assert_eq!(
        s("#48 merged, branch deleted.\n\nCI was green."),
        one("#48 merged, branch deleted.")
    );
    assert_eq!(s("#[derive(Debug)]\n\nLater."), one("#[derive(Debug)]"));
    assert_eq!(s("#!/bin/sh\n\nLater."), one("#!/bin/sh"));
    assert_eq!(s("####### Seven\n\nLater."), one("####### Seven"));
}

#[test]
fn a_summary_drops_what_is_only_markup() {
    assert_eq!(summary_line("  \n---\n| a | b |\n****\n**\n``\n#\n"), None);
    assert_eq!(summary_line("**\n\nReal text."), Some("Real text.".into()));
    assert_eq!(
        summary_line("Use `cargo test` and __this__.\r\n\r\nLater."),
        Some("Use cargo test and this.".into())
    );
    // Not lists: no space after the marker, or no number before the dot.
    assert_eq!(
        summary_line("-1 failed, 2.5x faster"),
        Some("-1 failed, 2.5x faster".into())
    );
    assert_eq!(summary_line(". done"), Some(". done".into()));
    // `--` is a dash, not a rule.
    assert_eq!(summary_line("a\n--\nb"), Some("a -- b".into()));
}

#[test]
fn a_summary_is_cut_on_a_char_boundary() {
    assert_eq!(
        summary_line(&"x ".repeat(200)).unwrap().chars().count(),
        SUMMARY_MAX
    );
    let wide = "界".repeat(SUMMARY_MAX + 5);
    let cut = summary_line(&wide).unwrap();
    assert_eq!(cut, format!("{}…", "界".repeat(SUMMARY_MAX)));
    let emoji = format!("{}🦅🦅", "a".repeat(SUMMARY_MAX - 1));
    assert_eq!(
        summary_line(&emoji).unwrap(),
        format!("{}🦅…", "a".repeat(SUMMARY_MAX - 1))
    );
    let lines = format!("{}\n{}\n\nLater.", "a".repeat(150), "b".repeat(100));
    assert_eq!(
        summary_line(&lines).unwrap(),
        format!("{} {}…", "a".repeat(150), "b".repeat(SUMMARY_MAX - 151))
    );
    let exact = "界".repeat(SUMMARY_MAX);
    assert_eq!(summary_line(&exact).unwrap(), exact);
}

#[test]
fn shortening() {
    assert_eq!(shorten("cargo test", 40), "cargo test");
    assert_eq!(shorten("abcdef", 3), "abc…");
    assert_eq!(shorten("first\nsecond", 40), "first…");
    assert_eq!(shorten("ééé", 2), "éé…"); // check-english:allow (multi-byte test input)
    assert_eq!(file_name("/a/b/main.rs"), "main.rs");
    assert_eq!(file_name(r"C:\a\lib.rs"), "lib.rs");
}
