//! `vults-wsl`: the bridge, started by the app inside a WSL distro with its standard input and
//! output as the stream to the app. It prints nothing but frames on standard output; what it has
//! to say for a log goes to standard error.

#[cfg(unix)]
fn main() {
    // Run by a chat's CLI as its MCP server: a process that only carries bytes to the bridge
    // already running (src/relay.rs). No runtime, no socket of its own.
    if std::env::args().nth(1).as_deref() == Some(vults_wsl::relay::ARG) {
        // With a config file and a server's name, the socket and the word are read from that
        // file; with neither, from this process's environment.
        let named = match (std::env::args_os().nth(2), std::env::args().nth(3)) {
            (Some(config), Some(server)) => {
                let Some(named) = vults_wsl::relay::named(std::path::Path::new(&config), &server) else {
                    eprintln!("vults-wsl: no relay connection named in that file");
                    std::process::exit(2);
                };
                Some(named)
            }
            _ => None,
        };
        std::process::exit(vults_wsl::relay::run(|name| match &named {
            Some(named) => named
                .iter()
                .find(|(known, _)| *known == name)
                .map(|(_, value)| value.clone()),
            None => std::env::var_os(name),
        }));
    }
    // Run by an agent as its question-only MCP server (docs/dev/wsl.md, C14): the same relay,
    // to the socket of the bridge running now, with no word of the app's.
    if std::env::args().nth(1).as_deref() == Some(vults_wsl::relay::QUESTIONS_ARG) {
        std::process::exit(vults_wsl::relay::run_questions(&vults_wsl::unix::hook_sockets()));
    }
    let runtime = match tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(err) => {
            eprintln!("vults-wsl: no runtime: {err}");
            std::process::exit(1);
        }
    };
    let code = runtime.block_on(async {
        let (sockets, paths) = vults_wsl::unix::listen();
        let hello = vults_wsl::unix::hello(&paths);
        eprintln!(
            "vults-wsl {}: listening on {:?}, left alone {:?}",
            hello.build, hello.sockets, hello.busy
        );
        // The login shell is asked at the first request, not here: a bridge nobody asks anything
        // of starts no shell.
        let service = std::sync::Arc::new(vults_wsl::unix::service(&paths));
        let stop = vults_wsl::run(
            tokio::io::stdin(),
            tokio::io::stdout(),
            sockets,
            hello,
            service,
            vults_wsl::Config::default(),
        )
        .await;
        // A hook must find no socket rather than one nobody answers on.
        paths.remove();
        eprintln!("vults-wsl: stopped: {stop:?}");
        stop.code()
    });
    // Not a return: the thread that reads standard input may sit in a read that never ends (the
    // app went silent with the pipe open), and dropping the runtime would wait for it.
    std::process::exit(code);
}

#[cfg(not(unix))]
fn main() {
    eprintln!("vults-wsl runs inside a WSL distro; this build does nothing.");
    std::process::exit(2);
}
