//! Wire protocol between the app and the bridge it starts in a WSL distro (docs/dev/wsl.md).
//!
//! The stream is the standard input and output of `wsl.exe`, and three things about it are not
//! measured yet (wsl.md, Q1, Q2 and Q14), so the framing assumes the worst of each:
//! * a frame is one JSON object on one line, written in ASCII alone ([`encode`]): text survives a
//!   pipe that is not 8-bit clean, and bytes travel in base64;
//! * a line that is no frame is dropped, never an error: `wsl.exe` and a shell may print before
//!   the bridge speaks, so the app skips lines until a [`Hello`] that carries [`MAGIC`];
//! * the bridge stops when its input closes and also when the app's [`Frame::Ping`] stops coming.
//!
//! Versions: see [`negotiate`]. The frames of version 1 are the base and never change shape.
//! A later version adds frame types (an older side drops a type it does not know) and request
//! kinds ([`Frame::Req`], each with its own number; an unknown one is answered
//! [`ERR_UNSUPPORTED`]).

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Tells a bridge's hello from whatever else reaches the stream.
pub const MAGIC: &str = "vults-bridge";

pub mod checkpoint;
pub mod ops;

/// The bridge protocol this build speaks. Not the hook's [`crate::VERSION`]. 2 brought the first
/// request kinds ([`ops`]); a bridge of protocol 1 relays hooks and answers every request
/// [`ERR_UNSUPPORTED`].
/// 3 added `proc.alive`; 4 the kinds for a folder's git, files and paths; 5 the processes the app
/// starts in the distro (`proc.*`), the relay of a distro process's lines to the app (`relay.*`)
/// and the kinds for the app's own files there; 6 the kinds for usage, live metrics and the
/// account of the distro's agents; 7 the small reads of the rest of the matrix (`cli.versions`,
/// `machine.diag`, `net.listens`, `chat.servers`, `files.words`); 8 the usage in the agents'
/// SQLite databases (`usage.dbs`, `usage.db`); 9 the question-only MCP of an agent in the distro
/// (`relay.ask`, `questions.*`); 10 a session's name written to its agent (`session.name`); 11
/// whether an Antigravity command goes on a card (`agy.card`); 12 the chat's own CLI told apart
/// on the relay (`relay.chat`), a distro's skills (`skills.list`) and a roost's shared
/// instructions file there (`roost.share.*`); 13 a process started with nothing inherited
/// (`proc.start`'s `clean`) and a clean Codex's own home in the distro (`codex.home`); 14 `account.marks`;
/// 15 hidden-ref Git checkpoints (`repo.checkpoint.*`). The number is how the app tells a bridge
/// left in a distro to replace, so a new set of kinds takes a new number.
pub const VERSION: u32 = 15;
/// The oldest bridge protocol this build still speaks.
pub const MIN_VERSION: u32 = 1;

/// Longest frame line, newline included: a hook line of [`crate::MAX_MESSAGE`] in base64, and
/// room for the frame around it.
pub const MAX_LINE: usize = base64_len(crate::MAX_MESSAGE) + 256;

/// What may come before the bridge's hello (a banner, a warning) before the app gives up.
pub const MAX_PREAMBLE: usize = 64 * 1024;

/// The app pings this often; any frame counts as a sign of life on either side.
pub const HEARTBEAT: Duration = Duration::from_secs(5);
/// Silence for this many heartbeats means the other side is gone.
pub const HEARTBEAT_MISSES: u32 = 3;
/// Bridge: time for the app to answer its hello with a [`Welcome`].
pub const WELCOME_TIMEOUT: Duration = Duration::from_secs(10);

/// A request kind, or a version of one, the bridge does not have. A code, never a sentence: the
/// app writes the sentence.
pub const ERR_UNSUPPORTED: &str = "unsupported";
/// The request's `args` are not what its kind takes.
pub const ERR_ARGS: &str = "args";
/// [`MAX_REQUESTS`] are already being answered: this one was not started.
pub const ERR_BUSY: &str = "busy";
/// The answer does not fit a frame ([`MAX_LINE`]).
pub const ERR_TOO_LARGE: &str = "too_large";
/// The bridge could not finish answering (its worker stopped).
pub const ERR_FAILED: &str = "failed";

/// Requests a bridge answers at once; one more is answered [`ERR_BUSY`].
pub const MAX_REQUESTS: usize = 8;
/// App: time for the answer to a short request. The request fails alone; the stream stays.
pub const CALL_TIMEOUT: Duration = Duration::from_secs(10);

/// Processes a bridge runs at once for the app; one more is refused ([`EXIT_LIMIT`]).
pub const MAX_PROCESSES: usize = 16;
/// The most bytes of one [`Frame::ProcOut`], [`Frame::ProcIn`] or [`Frame::RelayData`]: a frame
/// of 44 KiB at most, so a hook frame waits behind no more than that.
pub const PROC_CHUNK: usize = 32 * 1024;
/// Bytes of a process's output the bridge may send before the app says it read them
/// ([`Frame::ProcAck`]), and of its input the app may send before the bridge says it wrote them.
/// With the window used up the sender waits, so a process that prints without end is held at its
/// own pipe and fills nobody's memory.
pub const PROC_WINDOW: usize = 256 * 1024;
/// After [`Frame::ProcStop`], how long the process group has to end on SIGTERM before SIGKILL.
pub const STOP_GRACE: Duration = Duration::from_secs(3);
/// The longest `argv` and environment of one start, in bytes: more than Linux takes for one
/// argument (128 KiB), and a start of nothing but control characters, each six bytes on the
/// wire, still fits a frame.
pub const MAX_START: usize = 192 * 1024;
/// Relayed connections of distro processes to the app at once ([`Frame::RelayOpen`]).
pub const MAX_RELAYS: usize = 16;
/// The longest word a relayed connection names itself with.
pub const MAX_TOKEN: usize = 128;
/// The word `vults-wsl --questions-mcp` opens its relayed connection with: not a secret, since
/// what proves who asks is the process chain the bridge reads ([`Frame::RelayAsk`]), as on the
/// app's own computer. Never one the app gives out (those are 32 hexadecimal digits).
pub const QUESTIONS_WORD: &str = "questions";

/// [`Frame::ProcExit`]'s `err`: the program is nowhere on the login shell's `PATH`.
pub const EXIT_NOT_FOUND: &str = "not_found";
/// [`MAX_PROCESSES`] already run.
pub const EXIT_LIMIT: &str = "limit";
/// The start itself is not one: no program, a folder that is not an absolute path, too large.
pub const EXIT_ARGS: &str = "args";
/// The working folder is not there.
pub const EXIT_CWD: &str = "cwd";
/// The system refused to start it.
pub const EXIT_FAILED: &str = "failed";

/// How long both sides wait in silence before the other is taken for gone.
pub const fn silence() -> Duration {
    Duration::from_secs(HEARTBEAT.as_secs() * HEARTBEAT_MISSES as u64)
}

const fn base64_len(bytes: usize) -> usize {
    bytes.div_ceil(3) * 4
}

/// One line of the stream. `conn` numbers a hook's connection to the bridge's socket; the bridge
/// gives the numbers and never reuses one while it runs.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "t")]
pub enum Frame {
    /// bridge → app, first.
    #[serde(rename = "hello")]
    Hello(Box<Hello>),
    /// app → bridge, the answer to a hello it can work with. Not a second `hello`: a stream that
    /// echoes must not look like a bridge.
    #[serde(rename = "welcome")]
    Welcome(Welcome),
    /// app → bridge.
    #[serde(rename = "ping")]
    Ping { n: u64 },
    /// bridge → app, the answer to a ping.
    #[serde(rename = "pong")]
    Pong { n: u64 },
    /// bridge → app: a hook connected to the socket.
    #[serde(rename = "hook.open")]
    HookOpen { conn: u64 },
    /// bridge → app: the hook's line, untouched, without its newline.
    #[serde(rename = "hook.line")]
    HookLine {
        conn: u64,
        #[serde(with = "base64")]
        data: Vec<u8>,
    },
    /// app → bridge: a line for that hook, without its newline.
    #[serde(rename = "hook.reply")]
    HookReply {
        conn: u64,
        #[serde(with = "base64")]
        data: Vec<u8>,
    },
    /// Either way: that connection is over. The bridge closes the hook's socket, or says the
    /// hook left.
    #[serde(rename = "hook.close")]
    HookClose { conn: u64 },
    /// app → bridge: a request of kind `op` in its version `v` ([`ops`]). A kind or a version
    /// the bridge does not have is answered [`ERR_UNSUPPORTED`]; protocol 1 had none.
    #[serde(rename = "req")]
    Req {
        id: u64,
        op: String,
        v: u32,
        #[serde(default)]
        args: Value,
    },
    /// bridge → app: the answer to the request `id`, with `ok` or with `err` (a code).
    #[serde(rename = "res")]
    Res {
        id: u64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        ok: Option<Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        err: Option<String>,
    },
    /// app → bridge: start a program in the distro, with its standard streams as `ch`'s. The
    /// app gives the numbers and never reuses one on a stream. `argv` is the program and its
    /// arguments, each whole (no shell reads them); a bare name is looked for on the login
    /// shell's `PATH`. `env` is added to, and `unset` taken from, what the login shell gives.
    /// Answered [`Frame::ProcStarted`], or [`Frame::ProcExit`] with `err` when nothing started.
    #[serde(rename = "proc.start")]
    ProcStart(ProcStart),
    /// bridge → app: it runs, as this process of the distro.
    #[serde(rename = "proc.started")]
    ProcStarted { ch: u64, pid: u32 },
    /// app → bridge: bytes for its standard input, at most [`PROC_CHUNK`].
    #[serde(rename = "proc.in")]
    ProcIn {
        ch: u64,
        #[serde(with = "base64")]
        data: Vec<u8>,
    },
    /// app → bridge: its standard input ends here.
    #[serde(rename = "proc.eof")]
    ProcEof { ch: u64 },
    /// bridge → app: bytes it wrote, `fd` 1 for standard output and 2 for standard error, in the
    /// order it wrote them on each, at most [`PROC_CHUNK`].
    #[serde(rename = "proc.out")]
    ProcOut {
        ch: u64,
        fd: u8,
        #[serde(with = "base64")]
        data: Vec<u8>,
    },
    /// Either way: `n` more bytes of `ch` were taken (read by the app, written to the process by
    /// the bridge), so the other side may send as many more ([`PROC_WINDOW`]).
    #[serde(rename = "proc.ack")]
    ProcAck { ch: u64, n: u64 },
    /// app → bridge: end it. Its process group gets SIGTERM, then SIGKILL after [`STOP_GRACE`].
    #[serde(rename = "proc.stop")]
    ProcStop { ch: u64 },
    /// bridge → app, last for `ch`, after all its output: how it ended (`code`, or the `signal`
    /// that ended it), or why it never started (`err`, one of the `EXIT_*` codes).
    #[serde(rename = "proc.exit")]
    ProcExit {
        ch: u64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        code: Option<i32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        signal: Option<i32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        err: Option<String>,
    },
    /// bridge → app: a process of the distro's user connected to the bridge's relay socket and
    /// named itself `token`. The bridge gives the numbers. The app closes one it does not know.
    #[serde(rename = "relay.open")]
    RelayOpen { ch: u64, token: String },
    /// Either way: bytes of that connection, untouched, at most [`PROC_CHUNK`].
    #[serde(rename = "relay.data")]
    RelayData {
        ch: u64,
        #[serde(with = "base64")]
        data: Vec<u8>,
    },
    /// Either way: that connection is over.
    #[serde(rename = "relay.close")]
    RelayClose { ch: u64 },
    /// bridge → app (protocol 9): a process of the distro opened a question-only MCP connection
    /// ([`QUESTIONS_WORD`]), in place of [`Frame::RelayOpen`]. `asker` is what the bridge read of
    /// it from the kernel and `/proc`: the connecting process is the bridge's own executable, and
    /// above it, past system shells, the agent that started it. The bridge reads the chain again
    /// while the connection lasts and closes it ([`Frame::RelayClose`]) as soon as one of those
    /// processes is gone or another. The rest of the connection is `relay.data` and
    /// `relay.close`, as for any relayed one.
    #[serde(rename = "relay.ask")]
    RelayAsk { ch: u64, asker: Asker },
    /// bridge → app (protocol 12): a connection named with one of the app's words, as
    /// [`Frame::RelayOpen`], whose client (past system shells) is a direct child of this bridge:
    /// a process the app started here (`proc.start`), the chat's own CLI. `asker` is the chain
    /// as read; the bridge reads it again while the connection lasts and closes it when it no
    /// longer stands. The app may then offer that CLI the chat's question tools, as it does for
    /// its own child on its computer.
    #[serde(rename = "relay.chat")]
    RelayChat { ch: u64, token: String, asker: Asker },
    /// A type from a later version: dropped.
    #[serde(other)]
    Unknown,
}

/// One process of the distro, by its pid and its start time (in clock ticks since boot, the
/// 22nd field of `/proc/<pid>/stat`): a pid given to another process later has another.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Process {
    pub pid: u32,
    pub started: u64,
}

/// Who asks through a [`Frame::RelayAsk`]: the relay process that connected, and the agent above
/// it.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Asker {
    pub relay: Process,
    pub client: Process,
}

/// What [`Frame::ProcStart`] carries.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct ProcStart {
    pub ch: u64,
    pub argv: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub env: Vec<(String, String)>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub unset: Vec<String>,
    /// An absolute path of the distro.
    pub cwd: String,
    /// Whether it gets a standard input to read (else none: it reads the end at once).
    #[serde(default)]
    pub stdin: bool,
    /// Whether what it writes on standard error is sent (else dropped in the distro).
    #[serde(default)]
    pub stderr: bool,
    /// Whether it starts with only `env`, beside the `PATH` the bridge finds programs by: none
    /// of the bridge's or the login shell's other variables (protocol 13; a clean Codex).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub clean: bool,
}

impl ProcStart {
    /// Whether a bridge may start this at all: a program, an absolute folder, names and values
    /// an environment can hold, within [`MAX_START`].
    pub fn is_valid(&self) -> bool {
        let text = |s: &str| !s.contains('\0');
        let name = |s: &str| !s.is_empty() && text(s) && !s.contains('=');
        let size: usize = self.argv.iter().map(|a| a.len() + 1).sum::<usize>()
            + self.env.iter().map(|(k, v)| k.len() + v.len() + 2).sum::<usize>();
        self.argv.first().is_some_and(|program| !program.is_empty())
            && self.argv.iter().all(|a| text(a))
            && self.env.iter().all(|(k, v)| name(k) && text(v))
            && self.unset.iter().all(|k| name(k))
            && ops::is_distro_path(&self.cwd)
            && text(&self.cwd)
            && size <= MAX_START
    }
}

/// What the bridge says about itself and the distro. Facts for the app to show and to act on;
/// the machine these belong to is the one whose `wsl.exe` the app started, never a name in here.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Hello {
    /// [`MAGIC`].
    pub magic: String,
    /// Its bridge protocol, and the oldest one it still speaks.
    pub bridge: u32,
    pub min: u32,
    /// The hook protocol ([`crate::VERSION`]) of the hook installed with it.
    pub hook: u32,
    /// Its build, e.g. `0.1.9`. For people; nothing is decided on it.
    #[serde(default)]
    pub build: String,
    #[serde(default)]
    pub uid: u32,
    #[serde(default)]
    pub user: String,
    #[serde(default)]
    pub home: String,
    /// `WSL_DISTRO_NAME` as the bridge saw it; missing under some setups. Shown, never trusted.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub distro: Option<String>,
    #[serde(default)]
    pub kernel: String,
    #[serde(default)]
    pub arch: String,
    /// The socket paths it listens on ([`socket_candidates`]).
    #[serde(default)]
    pub sockets: Vec<String>,
    /// Candidates another server already answers on: left alone.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub busy: Vec<String>,
    /// The socket a process of the distro connects to for a relayed connection
    /// ([`Frame::RelayOpen`]); none from a bridge that has none (before protocol 5).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub relay: Option<String>,
}

/// The app's answer to a hello it can work with.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Welcome {
    /// [`MAGIC`].
    pub magic: String,
    /// The bridge protocol both sides speak from here on.
    pub speak: u32,
    /// The app's build. For the bridge's log.
    #[serde(default)]
    pub app: String,
}

impl Hello {
    /// Whether this is a bridge at all.
    pub fn is_bridge(&self) -> bool {
        self.magic == MAGIC
    }

    /// Whether the hook beside it speaks the app's hook protocol. One that does not is answered
    /// [`crate::Reply::Unsupported`] event by event, so nothing breaks; the app says it is old.
    pub fn hook_matches(&self) -> bool {
        self.hook == crate::VERSION
    }
}

/// Which side is behind when the two bridge protocols differ.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Behind {
    /// The bridge is older than the app (the app was updated).
    Bridge,
    /// The app is older than the bridge (the app was rolled back).
    App,
}

/// What an app does with the bridge whose hello it read.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Agreement {
    /// The same protocol: everything runs.
    Full { speak: u32 },
    /// They differ but both still speak `speak` (the lower of the two): the app answers with it
    /// and only the hook relay runs, no request, until the app has replaced the bridge and
    /// started it again.
    HookOnly { speak: u32, behind: Behind },
    /// No protocol in common: the app sends nothing and closes the stream, which stops the
    /// bridge; it replaces the bridge and starts it again.
    None { behind: Behind },
}

impl Agreement {
    /// The protocol to answer the hello with, when there is one.
    pub fn speak(self) -> Option<u32> {
        match self {
            Self::Full { speak } | Self::HookOnly { speak, .. } => Some(speak),
            Self::None { .. } => None,
        }
    }
}

/// App side: what to do with a bridge that says it speaks `bridge` down to `min`.
pub fn negotiate(bridge: u32, min: u32) -> Agreement {
    agree(VERSION, MIN_VERSION, bridge, min)
}

fn agree(ours: u32, our_min: u32, theirs: u32, their_min: u32) -> Agreement {
    if ours == theirs {
        return Agreement::Full { speak: ours };
    }
    let behind = if theirs < ours {
        Behind::Bridge
    } else {
        Behind::App
    };
    let speak = ours.min(theirs);
    if speak >= our_min && speak >= their_min {
        Agreement::HookOnly { speak, behind }
    } else {
        Agreement::None { behind }
    }
}

/// Bridge side: whether it can go on after that welcome. When not, it writes nothing and exits.
pub fn accepts(welcome: &Welcome) -> bool {
    welcome.magic == MAGIC && (MIN_VERSION..=VERSION).contains(&welcome.speak)
}

/// One frame as a line, newline included; none for a frame over [`MAX_LINE`]. ASCII alone: what
/// is not is written as a JSON `\u` escape, so no byte above 127 crosses the stream.
pub fn encode(frame: &Frame) -> Option<Vec<u8>> {
    let json = serde_json::to_string(frame).ok()?;
    let mut line = if json.is_ascii() {
        // Most frames: base64 and plain names. Nothing to escape.
        json
    } else {
        let mut line = String::with_capacity(json.len() + 16);
        for c in json.chars() {
            if c.is_ascii() {
                line.push(c);
            } else {
                // Outside a string JSON holds ASCII alone, so this is always inside one.
                for unit in c.encode_utf16(&mut [0; 2]) {
                    line.push_str(&format!("\\u{unit:04x}"));
                }
            }
        }
        line
    };
    line.push('\n');
    (line.len() <= MAX_LINE).then(|| line.into_bytes())
}

/// A line (without its newline) as a frame; none for anything else. A type this version does not
/// know is [`Frame::Unknown`].
pub fn decode(line: &[u8]) -> Option<Frame> {
    // A byte-order mark is the one thing a text pipe may put in front of the first line.
    let line = line.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(line);
    serde_json::from_slice(line).ok()
}

/// What [`Lines::next`] found.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Line {
    /// A whole line, without its newline or a carriage return before it.
    Text(Vec<u8>),
    /// A line over the limit: dropped whole, up to its newline.
    TooLong,
}

/// Cuts a stream of bytes into lines of at most `max` bytes, holding no more than that: push what
/// was read, then take lines until there is none.
#[derive(Debug)]
pub struct Lines {
    buf: Vec<u8>,
    /// How much of `buf` holds no newline: looked at once only.
    scanned: usize,
    /// Inside a line that was already reported as too long.
    skipping: bool,
    max: usize,
}

impl Lines {
    pub fn new(max: usize) -> Self {
        Self {
            buf: Vec::new(),
            scanned: 0,
            skipping: false,
            max,
        }
    }

    pub fn push(&mut self, bytes: &[u8]) {
        self.buf.extend_from_slice(bytes);
    }

    /// The next whole line, if one is in.
    #[allow(clippy::should_implement_trait)]
    pub fn next(&mut self) -> Option<Line> {
        loop {
            let Some(at) = self.buf[self.scanned..].iter().position(|b| *b == b'\n') else {
                self.scanned = self.buf.len();
                if self.skipping {
                    self.clear();
                } else if self.buf.len() >= self.max {
                    self.clear();
                    self.skipping = true;
                    return Some(Line::TooLong);
                }
                return None;
            };
            let end = self.scanned + at;
            let mut line: Vec<u8> = self.buf.drain(..=end).collect();
            self.scanned = 0;
            if std::mem::take(&mut self.skipping) {
                continue;
            }
            if line.len() > self.max {
                return Some(Line::TooLong);
            }
            line.pop();
            if line.last() == Some(&b'\r') {
                line.pop();
            }
            return Some(Line::Text(line));
        }
    }

    fn clear(&mut self) {
        self.buf.clear();
        self.scanned = 0;
    }
}

/// Every path the Linux hook may look for its socket at, for a bridge that cannot know which
/// environment an agent's shell has (wsl.md, Q1): the hook reads `XDG_RUNTIME_DIR` and its
/// temporary folder from its own environment ([`crate::socket_path`]). `runtime_dirs` are the
/// runtime folders to cover (the bridge's own, and the ones a login gives), `tmp_dirs` the
/// temporary folders. In that order, without repeats.
pub fn socket_candidates(runtime_dirs: &[PathBuf], tmp_dirs: &[PathBuf], uid: u32) -> Vec<PathBuf> {
    let mut paths: Vec<PathBuf> = Vec::new();
    let with_runtime = runtime_dirs
        .iter()
        .map(|dir| crate::socket_path(Some(dir), Path::new(""), uid));
    let without = tmp_dirs.iter().map(|tmp| crate::socket_path(None, tmp, uid));
    for path in with_runtime.chain(without) {
        if !paths.contains(&path) {
            paths.push(path);
        }
    }
    paths
}

/// Bytes as standard base64 with padding, the one form bytes take in a frame.
pub mod base64 {
    use serde::{Deserialize, Deserializer, Serializer, de::Error};

    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    pub fn to_text(bytes: &[u8]) -> String {
        let mut out = String::with_capacity(super::base64_len(bytes.len()));
        for chunk in bytes.chunks(3) {
            let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
            let n = u32::from(b[0]) << 16 | u32::from(b[1]) << 8 | u32::from(b[2]);
            let digit = |shift: u32| ALPHABET[(n >> shift & 63) as usize] as char;
            out.push(digit(18));
            out.push(digit(12));
            out.push(if chunk.len() > 1 { digit(6) } else { '=' });
            out.push(if chunk.len() > 2 { digit(0) } else { '=' });
        }
        out
    }

    /// No digit of the alphabet.
    const NONE: u8 = 0xff;
    /// Each byte's value as a base64 digit, or [`NONE`].
    const VALUES: [u8; 256] = {
        let mut values = [NONE; 256];
        let mut i = 0;
        while i < 64 {
            values[ALPHABET[i] as usize] = i as u8;
            i += 1;
        }
        values
    };

    /// Strict: the padded form [`to_text`] writes and nothing else.
    pub fn from_text(text: &str) -> Option<Vec<u8>> {
        let text = text.as_bytes();
        if !text.len().is_multiple_of(4) {
            return None;
        }
        // By a table: megabytes cross as base64 (a process's output, a file's pieces), and a
        // search of the alphabet per character was most of the time they took.
        let value = |c: u8| match VALUES[c as usize] {
            NONE => None,
            v => Some(u32::from(v)),
        };
        let mut out = Vec::with_capacity(text.len() / 4 * 3);
        let last = text.len() / 4;
        for (i, quad) in text.chunks(4).enumerate() {
            let pad = quad.iter().rev().take_while(|c| **c == b'=').count();
            if pad > 2 || (pad > 0 && i + 1 != last) {
                return None;
            }
            let mut n = 0u32;
            for c in &quad[..4 - pad] {
                n = n << 6 | value(*c)?;
            }
            n <<= 6 * pad as u32;
            // Bits past the data must be zero, or two texts would name the same bytes.
            if pad > 0 && n & ((1 << (8 * pad)) - 1) != 0 {
                return None;
            }
            out.push((n >> 16) as u8);
            if pad < 2 {
                out.push((n >> 8) as u8);
            }
            if pad < 1 {
                out.push(n as u8);
            }
        }
        Some(out)
    }

    pub fn serialize<S: Serializer>(bytes: &[u8], serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&to_text(bytes))
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec<u8>, D::Error> {
        let text = String::deserialize(deserializer)?;
        from_text(&text).ok_or_else(|| D::Error::custom("not base64"))
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde_json::json;

    fn hello() -> Hello {
        Hello {
            magic: MAGIC.into(),
            bridge: VERSION,
            min: MIN_VERSION,
            hook: crate::VERSION,
            build: "0.1.9".into(),
            uid: 1000,
            user: "ana".into(),
            home: "/home/ana".into(),
            distro: Some("Ubuntu".into()),
            kernel: "6.6.87.2-microsoft-standard-WSL2".into(),
            arch: "x86_64".into(),
            sockets: vec!["/run/user/1000/vults.sock".into()],
            busy: Vec::new(),
            relay: Some("/run/user/1000/vults-relay.sock".into()),
        }
    }

    fn every_frame() -> Vec<Frame> {
        vec![
            Frame::Hello(Box::new(hello())),
            Frame::Welcome(Welcome {
                magic: MAGIC.into(),
                speak: 1,
                app: "0.1.9".into(),
            }),
            Frame::Ping { n: 7 },
            Frame::Pong { n: 7 },
            Frame::HookOpen { conn: 1 },
            Frame::HookLine {
                conn: 1,
                data: br#"{"kind":"event"}"#.to_vec(),
            },
            Frame::HookReply {
                conn: 1,
                data: vec![0, 255, 10, 13],
            },
            Frame::HookClose { conn: u64::MAX },
            Frame::Req {
                id: 3,
                op: "git".into(),
                v: 1,
                args: json!({ "cwd": "/w" }),
            },
            Frame::Res {
                id: 3,
                ok: Some(json!({ "branch": "main" })),
                err: None,
            },
            Frame::Res {
                id: 4,
                ok: None,
                err: Some(ERR_UNSUPPORTED.into()),
            },
            Frame::ProcStart(ProcStart {
                ch: 1,
                argv: vec!["claude".into(), "-p".into(), "two words\nand a line".into()],
                env: vec![("VULTS_ZECA".into(), "1".into())],
                unset: vec!["DISPLAY".into()],
                cwd: "/home/ana/site".into(),
                stdin: true,
                stderr: true,
                clean: false,
            }),
            Frame::ProcStart(ProcStart {
                ch: 2,
                argv: vec!["codex".into(), "app-server".into()],
                env: vec![(
                    "CODEX_HOME".into(),
                    "/home/ana/.vults/codex/s1/accounts/a1".into(),
                )],
                cwd: "/home/ana/site".into(),
                stdin: true,
                clean: true,
                ..ProcStart::default()
            }),
            Frame::ProcStarted { ch: 1, pid: 4242 },
            Frame::ProcIn {
                ch: 1,
                data: b"{}\n".to_vec(),
            },
            Frame::ProcEof { ch: 1 },
            Frame::ProcOut {
                ch: 1,
                fd: 2,
                data: vec![0, 255, 10],
            },
            Frame::ProcAck { ch: 1, n: 3 },
            Frame::ProcStop { ch: 1 },
            Frame::ProcExit {
                ch: 1,
                code: Some(0),
                signal: None,
                err: None,
            },
            Frame::ProcExit {
                ch: 2,
                code: None,
                signal: None,
                err: Some(EXIT_NOT_FOUND.into()),
            },
            Frame::RelayOpen {
                ch: 9,
                token: "abc".into(),
            },
            Frame::RelayData {
                ch: 9,
                data: b"{\"jsonrpc\":\"2.0\"}\n".to_vec(),
            },
            Frame::RelayClose { ch: 9 },
        ]
    }

    #[test]
    fn every_frame_round_trips_as_one_ascii_line() {
        for frame in every_frame() {
            let line = encode(&frame).unwrap();
            assert!(line.is_ascii(), "{frame:?}");
            assert_eq!(line.iter().filter(|b| **b == b'\n').count(), 1);
            assert_eq!(line.last(), Some(&b'\n'));
            assert_eq!(decode(&line[..line.len() - 1]), Some(frame));
        }
    }

    #[test]
    fn the_wire_names() {
        let wire = |frame: &Frame| -> Value { serde_json::from_slice(&encode(frame).unwrap()).unwrap() };
        assert_eq!(wire(&Frame::Ping { n: 1 }), json!({ "t": "ping", "n": 1 }));
        assert_eq!(wire(&Frame::Pong { n: 1 }), json!({ "t": "pong", "n": 1 }));
        assert_eq!(
            wire(&Frame::HookOpen { conn: 2 }),
            json!({ "t": "hook.open", "conn": 2 })
        );
        assert_eq!(
            wire(&Frame::HookLine {
                conn: 2,
                data: b"hi".to_vec()
            }),
            json!({ "t": "hook.line", "conn": 2, "data": "aGk=" })
        );
        assert_eq!(
            wire(&Frame::HookReply {
                conn: 2,
                data: b"hi!".to_vec()
            }),
            json!({ "t": "hook.reply", "conn": 2, "data": "aGkh" })
        );
        assert_eq!(
            wire(&Frame::HookClose { conn: 2 }),
            json!({ "t": "hook.close", "conn": 2 })
        );
        assert_eq!(
            wire(&Frame::Res {
                id: 1,
                ok: None,
                err: Some("unsupported".into())
            }),
            json!({ "t": "res", "id": 1, "err": "unsupported" })
        );
        let hello = wire(&Frame::Hello(Box::new(hello())));
        assert_eq!(hello["t"], "hello");
        assert_eq!(hello["magic"], "vults-bridge");
        assert_eq!(hello["bridge"], VERSION);
        assert_eq!(hello["hook"], crate::VERSION);
        assert!(hello.get("busy").is_none());
        assert_eq!(
            wire(&Frame::ProcStart(ProcStart {
                ch: 3,
                argv: vec!["cat".into()],
                cwd: "/tmp".into(),
                ..ProcStart::default()
            })),
            json!({ "t": "proc.start", "ch": 3, "argv": ["cat"], "cwd": "/tmp", "stdin": false, "stderr": false })
        );
        assert_eq!(
            wire(&Frame::ProcOut {
                ch: 3,
                fd: 1,
                data: b"hi".to_vec()
            }),
            json!({ "t": "proc.out", "ch": 3, "fd": 1, "data": "aGk=" })
        );
        assert_eq!(
            wire(&Frame::ProcExit {
                ch: 3,
                code: None,
                signal: Some(15),
                err: None
            }),
            json!({ "t": "proc.exit", "ch": 3, "signal": 15 })
        );
        assert_eq!(
            wire(&Frame::ProcAck { ch: 3, n: 2 }),
            json!({ "t": "proc.ack", "ch": 3, "n": 2 })
        );
        assert_eq!(
            wire(&Frame::RelayOpen {
                ch: 4,
                token: "t".into()
            }),
            json!({ "t": "relay.open", "ch": 4, "token": "t" })
        );
        let ask = Frame::RelayAsk {
            ch: 5,
            asker: Asker {
                relay: Process {
                    pid: 900,
                    started: 41,
                },
                client: Process {
                    pid: 812,
                    started: 40,
                },
            },
        };
        assert_eq!(
            wire(&ask),
            json!({ "t": "relay.ask", "ch": 5, "asker": {
                "relay": { "pid": 900, "started": 41 }, "client": { "pid": 812, "started": 40 } } })
        );
        assert_eq!(decode(&encode(&ask).unwrap()[..]).unwrap(), ask);
        let chat = Frame::RelayChat {
            ch: 6,
            token: "t".into(),
            asker: Asker {
                relay: Process {
                    pid: 901,
                    started: 42,
                },
                client: Process {
                    pid: 813,
                    started: 40,
                },
            },
        };
        assert_eq!(
            wire(&chat),
            json!({ "t": "relay.chat", "ch": 6, "token": "t", "asker": {
                "relay": { "pid": 901, "started": 42 }, "client": { "pid": 813, "started": 40 } } })
        );
        assert_eq!(decode(&encode(&chat).unwrap()[..]).unwrap(), chat);
        assert!(ops::is_token(QUESTIONS_WORD));
        assert_ne!(QUESTIONS_WORD.len(), 32, "never a word the app gives out");
        let welcome = wire(&Frame::Welcome(Welcome {
            magic: MAGIC.into(),
            speak: 1,
            app: "x".into(),
        }));
        assert_eq!(
            welcome,
            json!({ "t": "welcome", "magic": "vults-bridge", "speak": 1, "app": "x" })
        );
    }

    #[test]
    fn text_that_is_not_ascii_crosses_as_escapes() {
        let frame = Frame::Hello(Box::new(Hello {
            user: "jo\u{e3}o".into(),
            home: "/home/\u{1f985}".into(),
            ..hello()
        }));
        let line = encode(&frame).unwrap();
        assert!(line.is_ascii());
        let text = String::from_utf8(line.clone()).unwrap();
        assert!(text.contains(concat!("jo", '\\', "u00e3o")), "{text}");
        assert!(text.contains(concat!('\\', "ud83e", '\\', "udd85")), "{text}");
        assert_eq!(decode(&line[..line.len() - 1]), Some(frame));
    }

    #[test]
    fn a_later_version_is_read_as_far_as_it_is_known() {
        // A type this version does not have.
        assert_eq!(
            decode(br#"{"t":"watch.event","ch":1,"data":"aGk="}"#),
            Some(Frame::Unknown)
        );
        // A hello with fields this version does not have, and without the optional ones.
        let later = br#"{"t":"hello","magic":"vults-bridge","bridge":4,"min":2,"hook":12,"gpu":true}"#;
        let Some(Frame::Hello(hello)) = decode(later) else {
            panic!("a hello")
        };
        assert!(hello.is_bridge());
        assert_eq!((hello.bridge, hello.min, hello.hook), (4, 2, 12));
        assert!(!hello.hook_matches());
        assert!(hello.sockets.is_empty());
        // A request without arguments.
        assert_eq!(
            decode(br#"{"t":"req","id":1,"op":"env.login","v":2}"#),
            Some(Frame::Req {
                id: 1,
                op: "env.login".into(),
                v: 2,
                args: Value::Null
            })
        );
    }

    #[test]
    fn what_is_not_a_frame_is_nothing() {
        for noise in [
            &b""[..],
            b"Welcome to Ubuntu 24.04",
            b"wsl: Failed to translate a path",
            b"{}",
            b"[1,2]",
            br#"{"t":"hook.line","conn":1,"data":"not base64!"}"#,
            br#"{"t":"hook.line","conn":-1,"data":""}"#,
            br#"{"t":"hook.open"}"#,
            br#"{"t":"hello","magic":"vults-bridge"}"#,
            b"\xff\xfeW\0S\0L\0",
        ] {
            assert_eq!(decode(noise), None, "{}", String::from_utf8_lossy(noise));
        }
        // A byte-order mark before a frame is not noise.
        assert_eq!(
            decode(b"\xEF\xBB\xBF{\"t\":\"ping\",\"n\":1}"),
            Some(Frame::Ping { n: 1 })
        );
        // A hello without the magic decodes, and is not a bridge.
        let Some(Frame::Hello(other)) = decode(br#"{"t":"hello","magic":"x","bridge":1,"min":1,"hook":9}"#)
        else {
            panic!("a hello")
        };
        assert!(!other.is_bridge());
    }

    #[test]
    fn a_whole_hook_line_fits_and_nothing_larger_does() {
        // The hook's largest line, newline excluded, of the bytes base64 grows the most.
        let largest = Frame::HookLine {
            conn: u64::MAX,
            data: vec![0xff; crate::MAX_MESSAGE],
        };
        let line = encode(&largest).unwrap();
        assert!(line.len() <= MAX_LINE);
        assert_eq!(decode(&line[..line.len() - 1]), Some(largest));
        let over = Frame::HookLine {
            conn: 1,
            data: vec![0; crate::MAX_MESSAGE + 512],
        };
        assert_eq!(encode(&over), None);
    }

    #[test]
    fn base64_is_the_standard_padded_form_and_strict() {
        for (bytes, text) in [
            (&b""[..], ""),
            (b"f", "Zg=="),
            (b"fo", "Zm8="),
            (b"foo", "Zm9v"),
            (b"foob", "Zm9vYg=="),
            (b"fooba", "Zm9vYmE="),
            (b"foobar", "Zm9vYmFy"),
            (&[0xfb, 0xff][..], "+/8="),
        ] {
            assert_eq!(base64::to_text(bytes), text);
            assert_eq!(base64::from_text(text).as_deref(), Some(bytes));
        }
        let all: Vec<u8> = (0..=255).collect();
        assert_eq!(base64::from_text(&base64::to_text(&all)), Some(all));
        for bad in [
            "Zg", "Zg=", "Z===", "====", "Zm9v=", "Zg==Zg==", "Zm 9", "Zm9\n", "Zh==", "Zm9=",
        ] {
            assert_eq!(base64::from_text(bad), None, "{bad}");
        }
    }

    #[test]
    fn versions() {
        // The same number: everything.
        assert_eq!(agree(3, 2, 3, 1), Agreement::Full { speak: 3 });
        // An updated app meets the bridge it left in the distro, which it still speaks.
        assert_eq!(
            agree(3, 2, 2, 1),
            Agreement::HookOnly {
                speak: 2,
                behind: Behind::Bridge
            }
        );
        // The same, too old for the app.
        assert_eq!(
            agree(3, 2, 1, 1),
            Agreement::None {
                behind: Behind::Bridge
            }
        );
        // A rolled back app meets a newer bridge that still speaks the app's.
        assert_eq!(
            agree(2, 1, 4, 2),
            Agreement::HookOnly {
                speak: 2,
                behind: Behind::App
            }
        );
        // The same, and the bridge dropped the app's.
        assert_eq!(agree(2, 1, 4, 3), Agreement::None { behind: Behind::App });
        assert_eq!(Agreement::None { behind: Behind::App }.speak(), None);
        assert_eq!(Agreement::Full { speak: 3 }.speak(), Some(3));

        // Today's numbers.
        assert_eq!(
            negotiate(VERSION, MIN_VERSION),
            Agreement::Full { speak: VERSION }
        );
        assert_eq!(
            negotiate(VERSION + 1, VERSION + 1),
            Agreement::None { behind: Behind::App }
        );
        assert_eq!(
            negotiate(VERSION + 1, MIN_VERSION),
            Agreement::HookOnly {
                speak: VERSION,
                behind: Behind::App
            }
        );
        let welcome = |speak| Welcome {
            magic: MAGIC.into(),
            speak,
            app: String::new(),
        };
        assert!(accepts(&welcome(VERSION)));
        assert!(!accepts(&welcome(VERSION + 1)));
        assert!(!accepts(&welcome(MIN_VERSION - 1)));
        assert!(!accepts(&Welcome {
            magic: "other".into(),
            ..welcome(VERSION)
        }));
    }

    #[test]
    fn a_start_names_a_program_and_a_folder_of_the_distro() {
        let start = |argv: &[&str], cwd: &str| ProcStart {
            ch: 1,
            argv: argv.iter().map(|a| a.to_string()).collect(),
            cwd: cwd.into(),
            ..ProcStart::default()
        };
        assert!(start(&["claude", "-p", ""], "/home/ana").is_valid());
        assert!(!start(&[], "/home/ana").is_valid());
        assert!(!start(&[""], "/home/ana").is_valid());
        assert!(!start(&["claude"], "site").is_valid());
        assert!(!start(&["claude"], r"C:\site").is_valid());
        assert!(!start(&["a\0b"], "/w").is_valid());
        let env = |k: &str, v: &str| ProcStart {
            env: vec![(k.into(), v.into())],
            ..start(&["x"], "/w")
        };
        assert!(env("A", "b=c").is_valid());
        assert!(!env("", "b").is_valid());
        assert!(!env("A=B", "c").is_valid());
        assert!(!env("A", "b\0").is_valid());
        let big = ProcStart {
            argv: vec!["x".into(), "y".repeat(MAX_START)],
            ..start(&["x"], "/w")
        };
        assert!(!big.is_valid());
        // The largest start still fits a frame, and so does the largest chunk of output.
        let largest = ProcStart {
            argv: vec!["x".into(), "\u{1f985}".repeat(MAX_START / 4 - 8)],
            ..start(&["x"], "/w")
        };
        assert!(largest.is_valid());
        assert!(encode(&Frame::ProcStart(largest)).is_some());
        // And the one that grows the most on the wire: control characters.
        let worst = ProcStart {
            argv: vec!["x".into(), "\u{1}".repeat(MAX_START - 8)],
            ..start(&["x"], "/w")
        };
        assert!(worst.is_valid());
        assert!(encode(&Frame::ProcStart(worst)).is_some());
        let chunk = encode(&Frame::ProcOut {
            ch: u64::MAX,
            fd: 2,
            data: vec![0xff; PROC_CHUNK],
        })
        .unwrap();
        assert!(chunk.len() <= 44 * 1024);
    }

    #[test]
    fn silence_is_three_heartbeats() {
        assert_eq!(silence(), Duration::from_secs(15));
        assert!(silence() > HEARTBEAT * 2);
    }

    fn all(lines: &mut Lines) -> Vec<Line> {
        std::iter::from_fn(|| lines.next()).collect()
    }

    #[test]
    fn lines_are_cut_whatever_the_reads_were() {
        let text = |s: &str| Line::Text(s.as_bytes().to_vec());
        let mut lines = Lines::new(16);
        lines.push(b"one\ntwo\r\nthr");
        assert_eq!(all(&mut lines), [text("one"), text("two")]);
        lines.push(b"ee\n\n");
        assert_eq!(all(&mut lines), [text("three"), text("")]);
        // Byte by byte.
        for b in b"four\n" {
            lines.push(&[*b]);
        }
        assert_eq!(all(&mut lines), [text("four")]);
        // No newline yet: nothing, and nothing lost.
        lines.push(b"fi");
        assert_eq!(all(&mut lines), []);
        lines.push(b"ve\n");
        assert_eq!(all(&mut lines), [text("five")]);
    }

    #[test]
    fn a_line_over_the_limit_is_dropped_whole_and_the_next_one_is_read() {
        let text = |s: &str| Line::Text(s.as_bytes().to_vec());
        let mut lines = Lines::new(8);
        // Longer than the limit in one read, newline included.
        lines.push(b"123456789\nok\n");
        assert_eq!(all(&mut lines), [Line::TooLong, text("ok")]);
        // Exactly the limit, newline included, passes.
        lines.push(b"1234567\n");
        assert_eq!(all(&mut lines), [text("1234567")]);
        // Over it across many reads: reported once, never held, and its tail is not a line.
        for _ in 0..100 {
            lines.push(b"xxxxxxx");
            let got = all(&mut lines);
            assert!(got.is_empty() || got == [Line::TooLong]);
            assert!(lines.buf.len() <= 8);
        }
        lines.push(b"tail\nnext\n");
        assert_eq!(all(&mut lines), [text("next")]);
    }

    #[test]
    fn the_bridge_covers_every_path_the_hook_may_try() {
        let uid = 1000;
        let runtime = [
            PathBuf::from("/run/user/1000"),
            PathBuf::from("/mnt/wslg/runtime-dir"),
        ];
        let tmp = [PathBuf::from("/tmp"), PathBuf::from("/var/tmp")];
        let paths = socket_candidates(&runtime, &tmp, uid);
        // What the hook computes with a runtime folder, and without one, in each temporary folder.
        for dir in &runtime {
            assert!(paths.contains(&crate::socket_path(Some(dir), Path::new("/tmp"), uid)));
        }
        for dir in &tmp {
            assert!(paths.contains(&crate::socket_path(None, dir, uid)));
        }
        assert_eq!(paths.len(), 4);
        assert_eq!(paths[0], PathBuf::from("/run/user/1000/vults.sock"));
        assert_eq!(paths[3], PathBuf::from("/var/tmp/vults-1000/vults.sock"));
        // The same folder named twice is one socket.
        let twice = [PathBuf::from("/run/user/1000"), PathBuf::from("/run/user/1000")];
        assert_eq!(socket_candidates(&twice, &[], uid).len(), 1);
        assert!(socket_candidates(&[], &[], uid).is_empty());
    }
}
