//! `vults-wsl`: the bridge, started by the app inside a WSL distro with its standard input and
//! output as the stream to the app. It prints nothing but frames on standard output; what it has
//! to say for a log goes to standard error.

#[cfg(unix)]
fn main() {
    // Run by a chat's CLI as its MCP server: a process that only carries bytes to the bridge
    // already running (src/relay.rs). No runtime, no socket of its own.
    if std::env::args().nth(1).as_deref() == Some(vults_wsl::relay::ARG) {
        std::process::exit(vults_wsl::relay::run(|name| std::env::var_os(name)));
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
