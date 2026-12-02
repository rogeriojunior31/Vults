//! The rest of the matrix in a real distro, through the real bridge (docs/dev/wsl.md, WSL-11):
//! each request kind of protocol 7, a CLI's version and the doctor's rows, a local server tried
//! from both sides, the relay named from its file, the words of a project, and Connections'
//! `gh` run in the distro. Ignored: it needs the WSL2 distro `archlinux` and a debug bridge
//! built for it.
//!
//! **Nothing of the owner's is read or written, and no real CLI is run.** The bridge under test
//! is copied to `/tmp/vults-wsl11-<pid>/bin` (never `~/.vults/bin`, which holds the build in
//! use) and started from there with a home, a socket folder and a folder for the app's own
//! files under the same place: it takes no socket a real hook looks for, reads no real config,
//! and the `claude` and `gh` it finds are fixtures in that home (the real ones are never
//! started, so no sign-in and no account is touched). Everything is removed at the end.
//!
//! ```text
//! $env:VULTS_WSL11_BRIDGE = "<folder>\vults-wsl"   # the debug x86_64 musl build
//! cargo test -p vults-app --lib machines::rest_real -- --ignored --nocapture
//! ```

#![allow(clippy::unwrap_used)]

use std::collections::BTreeMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde::de::DeserializeOwned;
use tokio::io::AsyncWriteExt;
use tokio::sync::mpsc;
use vults_connectors::Error;
use vults_core::MachineId;
use vults_ipc::bridge::{Exit, Processes, Requests, Start, connect};
use vults_protocol::bridge::{Agreement, ops};

use super::COLD_HELLO;
use super::agents::call;
use super::bridge::START_FLAGS;
use super::chat::DistroLauncher;
use super::install::{Distro as _, Wsl};

const SOON: Duration = Duration::from_secs(30);

/// One request, its answer and how long it took.
async fn timed<T: DeserializeOwned>(
    requests: &Requests,
    op: ops::Op,
    args: &impl Serialize,
) -> (T, Duration) {
    let started = Instant::now();
    let answer: T = call(requests, op, args, SOON)
        .await
        .unwrap_or_else(|why| panic!("{}: {why:?}", op.name));
    (answer, started.elapsed())
}

const CLAUDE: &str = "#!/bin/sh\necho \"9.9.9 (fixture Claude Code)\"\n";
/// A stand-in for `gh`: says what it was given, fails when told to.
const GH: &str = r#"#!/bin/sh
if [ "$1" = fail ]; then echo "gh: To get started with GitHub CLI, please run: gh auth login" >&2; exit 4; fi
if [ "$1" = long ]; then head -c 200000 /dev/zero | tr '\0' 'x'; exit 0; fi
printf 'args:'; for a in "$@"; do printf '[%s]' "$a"; done; printf '\n'
printf 'prompt:%s color:%s cwd:%s\n' "$GH_PROMPT_DISABLED" "$NO_COLOR" "$PWD"
if [ "$1" = input ]; then printf 'stdin:'; cat; printf '\n'; fi
"#;

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "needs the WSL2 distro archlinux on this computer, and VULTS_WSL11_BRIDGE"]
async fn a_real_distro_answers_the_rest_of_the_matrix_with_fixtures_only() {
    let built = std::env::var_os("VULTS_WSL11_BRIDGE").expect("VULTS_WSL11_BRIDGE names the built vults-wsl");
    let bridge_bytes = std::fs::read(&built).expect("the built bridge");
    // Only a debug bridge listens in the folder it is given and keeps the app's files where it
    // is told: a release one would go for the real sockets and the real home.
    for marker in [&b"VULTS_WSL_TEST_RUNTIME_DIR"[..], b"VULTS_WSL_TEST_OWN_DIR"] {
        assert!(
            bridge_bytes.windows(marker.len()).any(|w| w == marker),
            "VULTS_WSL11_BRIDGE must be a debug build: a release bridge takes the real sockets and home"
        );
    }
    let machine = MachineId::wsl("archlinux").unwrap();
    let distro = Wsl(machine.clone());
    // A script holds no quote and no backslash; what a file holds goes on standard input.
    let sh = |script: String, input: Option<Vec<u8>>| {
        let distro = distro.clone();
        async move {
            distro
                .run(&script, input.as_deref(), SOON)
                .await
                .unwrap_or_else(|()| panic!("the distro refused: {script}"))
        }
    };
    let root = format!("/tmp/vults-wsl11-{}", std::process::id());
    let home = format!("{root}/home");
    let repo = format!("{root}/repos/kestrel");
    let git = format!("env GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 git -C {repo}");
    sh(
        format!(
            "umask 077; rm -rf {root}; mkdir -p {root}/bin {home}/.local/bin {root}/run {root}/own {repo}/src {root}/www"
        ),
        None,
    )
    .await;
    for (path, bytes) in [
        (format!("{root}/bin/vults-wsl"), bridge_bytes.clone()),
        (format!("{home}/.local/bin/claude"), CLAUDE.as_bytes().to_vec()),
        (format!("{home}/.local/bin/gh"), GH.as_bytes().to_vec()),
    ] {
        sh(format!("cat > {path}; chmod 755 {path}"), Some(bytes)).await;
    }
    sh(
        format!("cat > {repo}/package.json"),
        Some(br#"{"name":"@kestrel/app","dependencies":{"Vetria":"1"}}"#.to_vec()),
    )
    .await;
    sh(
        format!("cat > {repo}/src/talon.rs"),
        Some(b"PRIVATE_SOURCE_BODY\n".to_vec()),
    )
    .await;
    sh(
        format!("{git} init -q -b feat/words; {git} config user.name t; {git} config user.email t@t"),
        None,
    )
    .await;

    // The bridge, from its own folder, with a home, a socket folder and its own files there.
    let mut child = tokio::process::Command::new(vults_platform::wsl::exe().unwrap())
        .args([
            "--distribution",
            "archlinux",
            "--cd",
            "~",
            "--exec",
            "/usr/bin/env",
            &format!("HOME={home}"),
            &format!("VULTS_WSL_TEST_RUNTIME_DIR={root}/run"),
            &format!("VULTS_WSL_TEST_OWN_DIR={root}/own"),
            "GIT_CONFIG_GLOBAL=/dev/null",
            &format!("{root}/bin/vults-wsl"),
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .creation_flags(START_FLAGS)
        .spawn()
        .unwrap();
    let (to, from) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
    let started = Instant::now();
    let mut bridge = connect(from, to, COLD_HELLO).await.unwrap();
    let hello = bridge.hello().clone();
    println!(
        "hello after {:?}: build {} bridge protocol {} sockets {:?}",
        started.elapsed(),
        hello.build,
        hello.bridge,
        hello.sockets
    );
    assert_eq!(hello.bridge, vults_protocol::bridge::VERSION);
    assert!(matches!(bridge.agreement(), Agreement::Full { .. }));
    assert!(
        !hello.sockets.is_empty()
            && hello.sockets.iter().all(|s| s.starts_with(&root))
            && hello.busy.is_empty(),
        "the bridge under test listens in its own folder and nowhere else: {:?}, left alone {:?}",
        hello.sockets,
        hello.busy
    );
    let (requests, processes) = (bridge.requests(), bridge.processes());
    let words = super::relay::Words::default();
    tokio::spawn(super::relay::serve(
        machine.clone(),
        words.clone(),
        bridge.relayed().unwrap(),
    ));
    let (incoming, _heard) = mpsc::channel(8);
    let serving = tokio::spawn(bridge.serve(machine.clone(), incoming));

    // --- cli.versions: each CLI found says its version; one that is not there says nothing.
    let names = ops::Names {
        names: vec!["claude".into(), "git".into(), "codex".into()],
    };
    let (said, first) = timed::<ops::Versions>(&requests, ops::CLI_VERSIONS, &names).await;
    let (again, next) = timed::<ops::Versions>(&requests, ops::CLI_VERSIONS, &names).await;
    println!(
        "cli.versions ({first:?} with the login shell asked, then {next:?}): {:?}",
        said.versions
    );
    assert_eq!(said.versions["claude"], "9.9.9 (fixture Claude Code)");
    assert!(
        said.versions["git"].starts_with("git version "),
        "{:?}",
        said.versions
    );
    assert!(
        !said.versions.contains_key("codex"),
        "not in this home: nothing is said of it"
    );
    assert_eq!(said, again);

    // --- machine.diag: the folders commands are looked for in, git, the kernel.
    let (diag, took) = timed::<ops::Diag>(&requests, ops::MACHINE_DIAG, &ops::Nothing {}).await;
    println!(
        "machine.diag ({took:?}): login shell answered {}, kernel {} {}, git {:?}, {} folders, first {:?}",
        diag.login,
        diag.kernel,
        diag.arch,
        diag.git,
        diag.path.len(),
        diag.path.first()
    );
    assert!(
        diag.path.contains(&format!("{home}/.local/bin")),
        "{:?}",
        diag.path
    );
    assert!(
        !diag.path.iter().any(|folder| folder.starts_with("/mnt/")),
        "no folder of the Windows host: {:?}",
        diag.path
    );
    assert!(
        diag.git
            .as_deref()
            .is_some_and(|git| git.starts_with("git version "))
    );
    assert!(!diag.kernel.is_empty() && diag.arch == "x86_64");

    // --- The doctor's rows for the distro, as Settings reads them.
    let which = ops::Which {
        names: vults_agents::registry::listed()
            .map(|(entry, _)| entry.command.to_string())
            .collect(),
        fresh: false,
    };
    let (found, _) = timed::<ops::Found>(&requests, ops::WHICH, &which).await;
    let mut statuses = BTreeMap::new();
    for (entry, _) in vults_agents::registry::listed() {
        let asked = ops::Agent {
            agent: entry.id.to_string(),
        };
        let (status, _) =
            timed::<ops::Outcome<vults_agents::install::Status>>(&requests, ops::CONFIG_STATUS, &asked).await;
        statuses.insert(entry.id, status.into_result());
    }
    let rows = super::doctor::rows(&found, &said, &statuses, &home);
    let claude = rows.iter().find(|row| row.id == "claude").unwrap();
    println!(
        "the doctor's row: {} at {:?}, version {:?}, hooks {}; {} of {} agents found",
        claude.name,
        claude.path,
        claude.version,
        claude.hooks,
        rows.iter().filter(|row| row.path.is_some()).count(),
        rows.len()
    );
    assert_eq!(claude.path.as_deref(), Some("~/.local/bin/claude"));
    assert_eq!(claude.version.as_deref(), Some("9.9.9 (fixture Claude Code)"));
    assert_eq!(claude.hooks, "missing", "a throwaway home has no hooks");
    assert!(
        rows.iter()
            .filter(|row| row.id != "claude")
            .all(|row| row.path.is_none())
    );
    let lines = super::doctor::section(
        &machine,
        &super::State::Starting { attempt: 1 },
        Some(&diag),
        Some(&rows),
        &home,
    );
    assert!(lines.iter().any(|line| line.contains("~/.local/bin")));
    assert!(
        !lines.iter().any(|line| line.contains(&home)),
        "the home folder is not in the report: {lines:?}"
    );

    // --- net.listens, and whether this computer reaches the distro's localhost (B15, Q8).
    let port = 47_000 + (std::process::id() % 1_000) as u16;
    let ports = ops::Ports {
        ports: vec![port, port + 1],
    };
    let (none, took) = timed::<ops::Listening>(&requests, ops::NET_LISTENS, &ports).await;
    assert!(none.open.is_empty(), "nothing listens yet");
    let server = Start {
        argv: [
            "python3",
            "-m",
            "http.server",
            &port.to_string(),
            "--bind",
            "127.0.0.1",
            "--directory",
            &format!("{root}/www"),
        ]
        .iter()
        .map(|arg| arg.to_string())
        .collect(),
        cwd: format!("{root}/www"),
        ..Start::default()
    };
    let server = processes.start(server, SOON).await.unwrap();
    let waited = Instant::now();
    let open = loop {
        let (open, _) = timed::<ops::Listening>(&requests, ops::NET_LISTENS, &ports).await;
        if !open.open.is_empty() || waited.elapsed() > Duration::from_secs(10) {
            break open;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    };
    assert_eq!(open.open, [port], "only the port something listens on");
    let try_here = Instant::now();
    let here =
        tokio::task::spawn_blocking(move || super::servers::reachable_here(port, Duration::from_secs(2)))
            .await
            .unwrap();
    println!(
        "net.listens ({took:?} with nothing there): the distro's server on 127.0.0.1:{port} is open there; from this computer at localhost: {} ({:?}); *Open* would {:?}",
        if here { "reached" } else { "NOT reached" },
        try_here.elapsed(),
        super::servers::verdict(here, Some(true))
    );
    server.stop();
    drop(server);
    let waited = Instant::now();
    loop {
        let (open, _) = timed::<ops::Listening>(&requests, ops::NET_LISTENS, &ports).await;
        if open.open.is_empty() {
            break;
        }
        assert!(waited.elapsed() < Duration::from_secs(10), "the server stopped");
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    // How long this computer keeps taking connections on the port once the server is gone:
    // WSL's forwarder may answer for a moment, which is why the distro is asked first.
    let stopped = Instant::now();
    let mut still = 0;
    let lag = loop {
        let here = tokio::task::spawn_blocking(move || {
            super::servers::reachable_here(port, Duration::from_millis(700))
        })
        .await
        .unwrap();
        if !here {
            break Some(stopped.elapsed());
        }
        still += 1;
        if stopped.elapsed() > Duration::from_secs(20) {
            break None;
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    };
    println!(
        "with the server stopped: this computer still took a connection {still} times, and stopped after {lag:?}; *Open* says {:?} either way",
        super::servers::verdict(still > 0, Some(false))
    );
    assert_eq!(
        super::servers::verdict(true, Some(false)),
        Err(super::servers::STOPPED)
    );

    // --- chat.servers: the relay as a command with no word in it, started as Codex would.
    let token = words
        .give(super::relay::Served {
            machine: machine.clone(),
            conversation: None,
            folder: std::env::temp_dir(),
        })
        .unwrap();
    let asked = ops::McpConfig {
        key: "c11".into(),
        servers: vec![ops::McpServer {
            name: crate::mcp::NAME.into(),
            token: token.clone(),
        }],
    };
    let (done, took) = timed::<ops::McpServers>(&requests, ops::CHAT_SERVERS, &asked).await;
    assert_eq!(done.path, format!("{root}/own/chat/c11/mcp.json"));
    let servers = super::chat::servers_of(done);
    assert_eq!(servers.len(), 1);
    let relay = &servers[0];
    assert_eq!(relay.command, format!("{root}/bin/vults-wsl"));
    assert!(
        !relay.args.iter().any(|arg| arg.contains(&token)),
        "the word is in the file, on no command line"
    );
    let mut argv = vec![relay.command.clone()];
    argv.extend(relay.args.iter().cloned());
    let start = Start {
        argv,
        cwd: repo.clone(),
        stdin: true,
        stderr: true,
        ..Start::default()
    };
    let t = Instant::now();
    let mut process = processes.start(start, SOON).await.unwrap();
    let mut to_relay = process.stdin.take().unwrap();
    let mut from_relay = tokio::io::BufReader::new(process.stdout.take().unwrap());
    let mut ask = async |message: serde_json::Value| -> serde_json::Value {
        use tokio::io::AsyncBufReadExt;
        to_relay
            .write_all(format!("{message}\n").as_bytes())
            .await
            .unwrap();
        let mut line = String::new();
        tokio::time::timeout(SOON, from_relay.read_line(&mut line))
            .await
            .expect("an answer in time")
            .unwrap();
        serde_json::from_str(&line).unwrap()
    };
    let init = ask(serde_json::json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}})).await;
    assert_eq!(init["result"]["serverInfo"]["name"], crate::mcp::NAME);
    let tools = ask(serde_json::json!({"jsonrpc":"2.0","id":2,"method":"tools/list"})).await;
    let tool_names: Vec<&str> = tools["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|tool| tool["name"].as_str())
        .collect();
    assert!(tool_names.contains(&"flock_list"), "{tool_names:?}");
    println!(
        "chat.servers ({took:?}): {} {:?}; started with no variable, the app answered initialize and tools/list in {:?}: {tool_names:?}",
        relay.command,
        relay.args,
        t.elapsed()
    );
    drop(to_relay);
    assert_eq!(process.wait().await, Exit::Code(0));
    // A file the relay must not take for the bridge's: another server's name, or no file.
    for argv in [
        vec![
            relay.command.clone(),
            relay.args[0].clone(),
            relay.args[1].clone(),
            "another".to_string(),
        ],
        vec![
            relay.command.clone(),
            relay.args[0].clone(),
            format!("{root}/nothing.json"),
            relay.args[2].clone(),
        ],
    ] {
        let start = Start {
            argv,
            cwd: repo.clone(),
            ..Start::default()
        };
        let mut refused = processes.start(start, SOON).await.unwrap();
        assert_eq!(
            refused.wait().await,
            Exit::Code(2),
            "no connection is named there"
        );
    }

    // --- files.words: the project's names, and no file's body.
    let folder = ops::Folder {
        cwd: format!("{repo}/src"),
    };
    let (read, took) = timed::<ops::Words>(&requests, ops::FILES_WORDS, &folder).await;
    println!(
        "files.words ({took:?}): root {:?}, name {}, {:?}",
        read.root, read.name, read.words
    );
    assert_eq!(read.root.as_deref(), Some(repo.as_str()));
    for word in [
        "kestrel",
        "feat/words",
        "@kestrel/app",
        "Vetria",
        "talon",
        "package.json",
    ] {
        assert!(read.words.iter().any(|w| w == word), "{word}: {:?}", read.words);
    }
    assert!(!read.words.iter().any(|w| w.contains("PRIVATE")));
    let outside = ops::Folder { cwd: root.clone() };
    let (none, _) = timed::<ops::Words>(&requests, ops::FILES_WORDS, &outside).await;
    assert_eq!(none, ops::Words::default(), "outside a repository there are none");

    // --- Connections' gh, run in the distro by the launcher the app uses.
    let launcher = {
        let processes: Processes = processes.clone();
        Arc::new(DistroLauncher::with(machine.clone(), move || {
            Ok(processes.clone())
        }))
    };
    let gh = |args: &[&str]| {
        let mut command = tokio::process::Command::new("gh");
        command.args(args);
        command
    };
    let home_dir = Path::new(&home);
    let t = Instant::now();
    let ran = super::gh::run_on(
        super::gh::GH,
        launcher.as_ref(),
        home_dir,
        &gh(&["api", "graphql", "-f", "query={ viewer { login } }"]),
        None,
        64 * 1024,
    )
    .await
    .unwrap();
    let out = String::from_utf8_lossy(&ran.stdout).into_owned();
    println!(
        "gh in the distro ({:?}): {}",
        t.elapsed(),
        out.trim().replace('\n', " | ")
    );
    assert!(ran.success && !ran.cut);
    assert!(
        out.contains("args:[api][graphql][-f][query={ viewer { login } }]"),
        "each argument whole: {out}"
    );
    assert!(out.contains(&format!("prompt:1 color:1 cwd:{home}")), "{out}");
    let ran = super::gh::run_on(
        super::gh::GH,
        launcher.as_ref(),
        home_dir,
        &gh(&["input", "--input", "-"]),
        Some(br#"{"title":"x"}"#),
        64 * 1024,
    )
    .await
    .unwrap();
    assert!(String::from_utf8_lossy(&ran.stdout).contains(r#"stdin:{"title":"x"}"#));
    let failed = super::gh::run_on(
        super::gh::GH,
        launcher.as_ref(),
        home_dir,
        &gh(&["fail"]),
        None,
        64 * 1024,
    )
    .await
    .unwrap();
    assert!(!failed.success);
    assert!(String::from_utf8_lossy(&failed.stderr).contains("gh auth login"));
    let long = super::gh::run_on(
        super::gh::GH,
        launcher.as_ref(),
        home_dir,
        &gh(&["long"]),
        None,
        1024,
    )
    .await
    .unwrap();
    assert!(long.cut && long.stdout.len() == 1024, "cut at the limit");
    let missing = super::gh::run_on(
        super::gh::GH,
        launcher.as_ref(),
        home_dir,
        &tokio::process::Command::new("gh-that-is-not-there"),
        None,
        1024,
    )
    .await;
    assert!(
        matches!(&missing, Err(Error::Unavailable(why)) if why == super::gh::NOT_INSTALLED),
        "{missing:?}"
    );
    println!(
        "gh in the distro: its input, its failure in its own words, a long answer cut, a CLI that is not there said"
    );

    // --- The app goes: nothing of the test's is left running, and its folder is removed.
    serving.abort();
    let _ = serving.await;
    let status = tokio::time::timeout(SOON, child.wait())
        .await
        .expect("wsl.exe exits")
        .unwrap();
    // The pattern's own brackets keep it from matching the shell that runs it.
    let left = sh(
        format!(
            "pgrep -u $(id -u) -f {root}/bin/vults-ws[l] | wc -l; pgrep -u $(id -u) -f {root}/ww[w] | wc -l"
        ),
        None,
    )
    .await;
    let left: Vec<&str> = left.split_whitespace().collect();
    println!(
        "the app gone: wsl.exe ended ({status}); the test's bridge and its server left running: {left:?}"
    );
    assert_eq!(left, ["0", "0"]);
    sh(format!("rm -rf {root}"), None).await;
    let still = sh(format!("ls -d {root} 2>/dev/null | wc -l"), None).await;
    assert_eq!(still.trim(), "0", "the test's folder is removed");
}
