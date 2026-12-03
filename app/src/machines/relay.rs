//! Zeca's MCP server for a chat's CLI that runs inside a WSL distro (docs/dev/wsl.md, E12).
//!
//! On this computer the CLI starts the app's own executable as that server (`crate::mcp`). A
//! distro cannot start it, so there the CLI's MCP config names the bridge's relay
//! (`vults-wsl --mcp-relay`), a process that only carries the CLI's lines to the bridge, which
//! hands them to the app as a relayed connection. The app answers each line here with the same
//! code the server runs (`crate::mcp::relayed`), reading what it keeps on this computer.
//!
//! Which conversation a connection serves is decided on this side: before a turn the app makes
//! up a word, keeps it with the conversation and its folder, and has the bridge write it in the
//! config that conversation's CLI reads. A connection that names a word the app did not give
//! out for that distro is dropped. Nothing a relay says is believed about who it serves.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::mpsc;
use vults_ipc::bridge::Relayed;
use vults_protocol::MachineId;
use vults_protocol::bridge::{Line, Lines};

/// The longest message read: a line past it is skipped, never held in memory.
const MAX_LINE: usize = 1024 * 1024;

/// Whom a relayed connection serves.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Served {
    pub machine: MachineId,
    /// The saved conversation, when it is one: what `conversation_read` reads.
    pub conversation: Option<i64>,
    /// The conversation's folder as this computer names it: its project, for the memory tools.
    pub folder: PathBuf,
}

/// The words given out, each for one conversation in one distro, or for one specialist turn's
/// tools there.
#[derive(Clone, Debug, Default)]
pub struct Words(
    Arc<Mutex<HashMap<String, Served>>>,
    Arc<Mutex<HashMap<String, Tools>>>,
    /// The word each conversation's config in a distro was written with, by machine and path:
    /// what a turn's tools name beside the host's for Zeca's CLI (X11c).
    Arc<Mutex<HashMap<(MachineId, PathBuf), String>>>,
);

/// A specialist turn's tools in a distro (docs/dev/wsl.md, E13): its service on this computer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tools {
    pub machine: MachineId,
    /// The turn's socket, or on Windows its pipe.
    pub service: PathBuf,
}

impl Words {
    /// A new word for one specialist turn's tools in `machine`, until [`Self::take`].
    pub fn give_tools(&self, tools: Tools) -> Option<String> {
        let word = word()?;
        self.1.lock().ok()?.insert(word.clone(), tools);
        Some(word)
    }

    /// The tools `word` was given for, when it was given out for `machine`.
    pub fn tools(&self, machine: &MachineId, word: &str) -> Option<Tools> {
        let words = self.1.lock().ok()?;
        words.get(word).filter(|tools| tools.machine == *machine).cloned()
    }

    /// A specialist turn is over: its word serves nothing any more.
    pub fn take(&self, word: &str) {
        if let Ok(mut words) = self.1.lock() {
            words.remove(word);
        }
    }

    /// A new word for `served`; the one its conversation had in that distro is forgotten, so a
    /// conversation never has two. None when the system gave no random bytes.
    pub fn give(&self, served: Served) -> Option<String> {
        let word = word()?;
        let mut words = self.0.lock().ok()?;
        if served.conversation.is_some() {
            words.retain(|_, known| {
                (known.machine != served.machine) || (known.conversation != served.conversation)
            });
        }
        words.insert(word.clone(), served);
        Some(word)
    }

    /// Whom `word` serves, when it was given out for `machine`.
    pub fn served(&self, machine: &MachineId, word: &str) -> Option<Served> {
        let words = self.0.lock().ok()?;
        words
            .get(word)
            .filter(|served| served.machine == *machine)
            .cloned()
    }

    /// `word` was written in the config at `path` of `machine`.
    pub fn wrote(&self, machine: &MachineId, path: &std::path::Path, word: &str) {
        if let Ok(mut written) = self.2.lock() {
            written.insert((machine.clone(), path.to_path_buf()), word.to_owned());
        }
    }

    /// The word written at `path` of `machine`, while it still serves its conversation: a word
    /// given again since, or forgotten, is none.
    pub fn written(&self, machine: &MachineId, path: &std::path::Path) -> Option<String> {
        let word = self
            .2
            .lock()
            .ok()?
            .get(&(machine.clone(), path.to_path_buf()))
            .cloned()?;
        self.served(machine, &word).map(|_| word)
    }

    /// A conversation is gone: so is its word.
    pub fn forget(&self, conversation: i64) {
        if let Ok(mut words) = self.0.lock() {
            words.retain(|_, served| served.conversation != Some(conversation));
        }
    }
}

/// A word no one can guess: 32 hexadecimal digits.
fn word() -> Option<String> {
    Some(random()?.iter().map(|b| format!("{b:02x}")).collect())
}

/// Sixteen bytes from the system's own generator; none when it gave none. Only where a bridge
/// can exist at all: elsewhere no word is ever given out.
fn random() -> Option<[u8; 16]> {
    #[cfg(any(target_os = "linux", windows))]
    {
        let mut bytes = [0u8; 16];
        crate::questions::os_random(&mut bytes).then_some(bytes)
    }
    #[cfg(not(any(target_os = "linux", windows)))]
    None
}

/// Answers the connections relayed from `machine`'s bridge until its stream ends.
pub async fn serve(machine: MachineId, words: Words, mut relayed: mpsc::Receiver<Relayed>) {
    while let Some(Relayed { token, stream, asker }) = relayed.recv().await {
        // An agent's question-only server: no word of the app's, but who asks as the distro's
        // bridge read it (docs/dev/wsl.md, C14). Served by the app's own question code.
        let questions_only = token == vults_protocol::bridge::QUESTIONS_WORD;
        if let Some(asker) = asker.filter(|_| questions_only) {
            #[cfg(any(target_os = "linux", windows))]
            crate::questions::transport::serve_distro(machine.clone(), asker, stream);
            #[cfg(not(any(target_os = "linux", windows)))]
            drop((asker, stream));
            continue;
        }
        // A specialist turn's tools: its own service answers, by the code its MCP child runs on
        // this computer, and never Zeca's server or a question tool, whoever the client is.
        #[cfg(any(target_os = "linux", windows))]
        if let Some(tools) = words.tools(&machine, &token) {
            tokio::spawn(specialist(stream, tools.service));
            continue;
        }
        // Dropping the stream closes the connection in the distro.
        let Some(served) = words.served(&machine, &token) else {
            tracing::warn!(%machine, "a relayed connection named no word of this app's: dropped");
            continue;
        };
        // The chat's own CLI, read by the bridge as its child (`relay.chat`): Zeca's server with
        // the chat's question tools, as this computer's CLI has them.
        #[cfg(any(target_os = "linux", windows))]
        if let Some(asker) = asker {
            crate::questions::transport::serve_chat_distro(served, asker, stream);
            continue;
        }
        tokio::spawn(session(stream, served, crate::mcp::relayed));
    }
}

/// One connection: a JSON-RPC message per line, each answered in order by `answer`.
async fn session<S>(
    stream: S,
    served: Served,
    answer: fn(&Value, &std::path::Path, Option<i64>) -> Option<Value>,
) where
    S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin,
{
    lines(stream, move |line: Vec<u8>| {
        match serde_json::from_slice::<Value>(&line) {
            Ok(message) => answer(&message, &served.folder, served.conversation),
            Err(_) => Some(json!({
                "jsonrpc": "2.0", "id": null,
                "error": { "code": -32700, "message": "parse error" }
            })),
        }
    })
    .await;
}

/// A specialist turn's MCP client in a distro: each line answered by its turn's service, as
/// the CLI's MCP child does on this computer. A line that is no request gets no answer.
#[cfg(any(target_os = "linux", windows))]
async fn specialist<S>(stream: S, service: PathBuf)
where
    S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin,
{
    lines(stream, move |line: Vec<u8>| {
        vults_chat::specialist_mcp_answer(&service, &line)
    })
    .await;
}

/// Each line of `stream` answered in order by `answer`, which may read files and wait for a
/// person: off the async threads.
async fn lines<S, F>(stream: S, answer: F)
where
    S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin,
    F: Fn(Vec<u8>) -> Option<Value> + Clone + Send + 'static,
{
    let (mut from, mut to) = tokio::io::split(stream);
    let mut lines = Lines::new(MAX_LINE);
    let mut chunk = vec![0u8; 16 * 1024];
    loop {
        let line = match lines.next() {
            Some(Line::Text(line)) => line,
            // Too long: skipped whole, answered nothing.
            Some(Line::TooLong) => continue,
            None => match from.read(&mut chunk).await {
                Ok(0) | Err(_) => return,
                Ok(n) => {
                    lines.push(&chunk[..n]);
                    continue;
                }
            },
        };
        if line.iter().all(u8::is_ascii_whitespace) {
            continue;
        }
        let answer = answer.clone();
        let reply = tokio::task::spawn_blocking(move || answer(line))
            .await
            .ok()
            .flatten();
        if let Some(reply) = reply {
            let mut text = reply.to_string();
            text.push('\n');
            if to.write_all(text.as_bytes()).await.is_err() || to.flush().await.is_err() {
                return;
            }
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::time::Duration;
    use tokio::io::AsyncBufReadExt;

    fn served(machine: &str, conversation: Option<i64>) -> Served {
        Served {
            machine: MachineId::wsl(machine).unwrap(),
            conversation,
            folder: PathBuf::from(r"\\wsl.localhost\Ubuntu\home\ana\site"),
        }
    }

    #[test]
    fn a_word_serves_the_conversation_it_was_given_for_in_its_own_distro_only() {
        let words = Words::default();
        let ubuntu = MachineId::wsl("Ubuntu").unwrap();
        let first = words.give(served("Ubuntu", Some(7))).unwrap();
        assert_eq!(first.len(), 32);
        assert!(vults_protocol::bridge::ops::is_token(&first));
        assert_eq!(words.served(&ubuntu, &first), Some(served("Ubuntu", Some(7))));
        // Another distro saying the same word is nobody.
        assert_eq!(words.served(&MachineId::wsl("Debian").unwrap(), &first), None);
        assert_eq!(words.served(&ubuntu, &"ab".repeat(16)), None);
        // A new word for the same conversation replaces the old one; other conversations keep theirs.
        let other = words.give(served("Ubuntu", Some(8))).unwrap();
        let second = words.give(served("Ubuntu", Some(7))).unwrap();
        assert_ne!(first, second);
        assert_eq!(words.served(&ubuntu, &first), None);
        assert!(words.served(&ubuntu, &second).is_some());
        assert!(words.served(&ubuntu, &other).is_some());
        // Unsaved conversations each keep their own.
        let a = words.give(served("Ubuntu", None)).unwrap();
        let b = words.give(served("Ubuntu", None)).unwrap();
        assert!(words.served(&ubuntu, &a).is_some() && words.served(&ubuntu, &b).is_some());
        words.forget(7);
        assert_eq!(words.served(&ubuntu, &second), None);
        assert!(words.served(&ubuntu, &other).is_some());
    }

    #[test]
    fn a_specialist_turns_word_serves_its_tools_in_its_own_distro_until_the_turn_ends() {
        let words = Words::default();
        let ubuntu = MachineId::wsl("Ubuntu").unwrap();
        let tools = Tools {
            machine: ubuntu.clone(),
            service: PathBuf::from("/run/vults-tools-1000/1-0.sock"),
        };
        let word = words.give_tools(tools.clone()).unwrap();
        assert!(vults_protocol::bridge::ops::is_token(&word) && word.len() == 32);
        assert_eq!(words.tools(&ubuntu, &word), Some(tools));
        assert_eq!(words.tools(&MachineId::wsl("Debian").unwrap(), &word), None);
        // It is no conversation's word: Zeca's server never answers it.
        assert_eq!(words.served(&ubuntu, &word), None);
        words.take(&word);
        assert_eq!(words.tools(&ubuntu, &word), None);
    }

    #[test]
    fn the_word_written_in_a_conversations_config_is_found_by_its_path_while_it_serves() {
        let words = Words::default();
        let ubuntu = MachineId::wsl("Ubuntu").unwrap();
        let path = PathBuf::from("/home/ana/.vults/chat/c7/mcp.json");
        let first = words.give(served("Ubuntu", Some(7))).unwrap();
        words.wrote(&ubuntu, &path, &first);
        assert_eq!(words.written(&ubuntu, &path), Some(first.clone()));
        // The same path of another distro is not this one's.
        assert_eq!(words.written(&MachineId::wsl("Debian").unwrap(), &path), None);
        assert_eq!(words.written(&ubuntu, &PathBuf::from("/tmp/mcp.json")), None);
        // A new word for the conversation, not yet written: the old one serves nobody.
        let second = words.give(served("Ubuntu", Some(7))).unwrap();
        assert_eq!(words.written(&ubuntu, &path), None);
        words.wrote(&ubuntu, &path, &second);
        assert_eq!(words.written(&ubuntu, &path), Some(second));
        words.forget(7);
        assert_eq!(words.written(&ubuntu, &path), None);
    }

    /// A relayed specialist connection whose turn has ended (its service is gone) still answers:
    /// `initialize` by the specialist's own server, and an empty list of tools.
    #[cfg(any(target_os = "linux", windows))]
    #[tokio::test]
    async fn a_specialists_lines_are_answered_by_its_own_server() {
        let (mut cli, app) = tokio::io::duplex(64 * 1024);
        let gone = std::env::temp_dir().join(format!("vults-no-tools-{}", std::process::id()));
        tokio::spawn(specialist(app, gone));
        cli.write_all(
            b"{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\"}\n{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}\n{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}\n",
        )
        .await
        .unwrap();
        let mut replies = tokio::io::BufReader::new(cli).lines();
        let mut next = async || -> Value {
            let line = tokio::time::timeout(Duration::from_secs(10), replies.next_line())
                .await
                .unwrap()
                .unwrap()
                .unwrap();
            serde_json::from_str(&line).unwrap()
        };
        let first = next().await;
        assert_eq!(first["id"], 1);
        assert_eq!(first["result"]["serverInfo"]["name"], "vults-specialist");
        let list = next().await;
        assert_eq!(list["id"], 2);
        assert_eq!(list["result"]["tools"], json!([]));
    }

    /// What the server's own code would answer, told apart by what it was asked with.
    fn echo(message: &Value, folder: &std::path::Path, conversation: Option<i64>) -> Option<Value> {
        let id = message.get("id")?.clone();
        Some(json!({ "jsonrpc": "2.0", "id": id, "result": {
            "method": message["method"], "folder": folder, "conversation": conversation } }))
    }

    #[tokio::test]
    async fn each_line_is_answered_in_order_for_the_conversation_the_word_was_given_for() {
        let (mut cli, app) = tokio::io::duplex(64 * 1024);
        tokio::spawn(session(app, served("Ubuntu", Some(7)), echo));
        // Two messages in one write, a notification, an empty line and one that is no JSON.
        cli.write_all(
            b"{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\"}\n{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}\n\n{not json\n{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}\n",
        )
        .await
        .unwrap();
        let mut replies = tokio::io::BufReader::new(cli).lines();
        let mut next = async || -> Value {
            let line = tokio::time::timeout(Duration::from_secs(5), replies.next_line())
                .await
                .unwrap()
                .unwrap()
                .unwrap();
            serde_json::from_str(&line).unwrap()
        };
        let first = next().await;
        assert_eq!(first["id"], 1);
        assert_eq!(first["result"]["method"], "initialize");
        // What it serves is what the app kept with the word, not anything the line said.
        assert_eq!(first["result"]["conversation"], 7);
        assert_eq!(first["result"]["folder"], r"\\wsl.localhost\Ubuntu\home\ana\site");
        assert_eq!(next().await["error"]["code"], -32700);
        let last = next().await;
        assert_eq!(
            (last["id"].as_i64(), last["result"]["method"].as_str()),
            (Some(2), Some("tools/list"))
        );
    }

    #[tokio::test]
    async fn a_connection_whose_word_is_unknown_is_closed_and_the_next_one_is_still_served() {
        let words = Words::default();
        let machine = MachineId::wsl("Ubuntu").unwrap();
        let (connections, relayed) = mpsc::channel(4);
        tokio::spawn(serve(machine.clone(), words.clone(), relayed));
        let (mut stranger, app) = tokio::io::duplex(1024);
        connections
            .send(Relayed {
                token: "ab".repeat(16),
                stream: app,
                asker: None,
            })
            .await
            .unwrap();
        let mut rest = Vec::new();
        tokio::time::timeout(Duration::from_secs(5), stranger.read_to_end(&mut rest))
            .await
            .unwrap()
            .unwrap();
        assert!(rest.is_empty());
        // The real server's code answers a known one: `ping` needs nothing of this computer.
        let word = words.give(served("Ubuntu", None)).unwrap();
        let (cli, app) = tokio::io::duplex(64 * 1024);
        connections
            .send(Relayed {
                token: word,
                stream: app,
                asker: None,
            })
            .await
            .unwrap();
        let (from, mut to) = tokio::io::split(cli);
        to.write_all(b"{\"jsonrpc\":\"2.0\",\"id\":5,\"method\":\"ping\"}\n")
            .await
            .unwrap();
        let mut replies = tokio::io::BufReader::new(from).lines();
        let line = tokio::time::timeout(Duration::from_secs(5), replies.next_line())
            .await
            .unwrap()
            .unwrap()
            .unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&line).unwrap(),
            json!({ "jsonrpc": "2.0", "id": 5, "result": {} })
        );
    }
}
