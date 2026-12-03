//! The app's own files in this distro (docs/dev/wsl.md, E9 and E12): what the user attached to a
//! conversation, copied here so the conversation's CLI can read it, and the MCP config that CLI
//! is given. All under one folder of the app's (`~/.vults/`), a folder per conversation, private
//! to the user. Nothing of an agent's is ever written from here.

use std::io::Write;
use std::path::{Path, PathBuf};

use serde_json::json;
use vults_protocol::bridge::{self, ops};

use crate::relay;

/// Where the app's own files are kept in the distro.
#[derive(Debug, Clone)]
pub struct OwnFiles {
    root: PathBuf,
}

impl OwnFiles {
    /// `root` is `~/.vults`.
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    /// A conversation's folder in an area; none for a key that may not name one.
    fn folder(&self, area: ops::Area, key: &str) -> Option<PathBuf> {
        ops::is_own_key(key).then(|| self.root.join(area.folder()).join(key))
    }

    /// That folder, made private when it is not there yet.
    fn made(&self, area: ops::Area, key: &str) -> Result<PathBuf, &'static str> {
        let folder = self.folder(area, key).ok_or(bridge::ERR_ARGS)?;
        let mut builder = std::fs::DirBuilder::new();
        builder.recursive(true);
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
        builder.create(&folder).map_err(|_| bridge::ERR_FAILED)?;
        Ok(folder)
    }

    /// One piece of a file: the first replaces a file of that name, each next one must start
    /// where the file ends.
    pub fn put(&self, put: &ops::Put) -> Result<ops::PutDone, &'static str> {
        if !ops::is_file_name(&put.name) {
            return Err(bridge::ERR_ARGS);
        }
        let data = bridge::base64::from_text(&put.data).ok_or(bridge::ERR_ARGS)?;
        if data.len() > ops::MAX_PUT || put.at.saturating_add(data.len() as u64) > ops::MAX_OWN_FILE {
            return Err(bridge::ERR_ARGS);
        }
        let path = self.made(put.area, &put.key)?.join(&put.name);
        let mut file = if put.at == 0 {
            // Never through a link somebody left under that name.
            let _ = std::fs::remove_file(&path);
            private().create_new(true).open(&path)
        } else {
            match std::fs::symlink_metadata(&path) {
                Ok(meta) if meta.is_file() && meta.len() == put.at => {}
                _ => return Err(bridge::ERR_ARGS),
            }
            std::fs::OpenOptions::new().append(true).open(&path)
        }
        .map_err(|_| bridge::ERR_FAILED)?;
        file.write_all(&data).map_err(|_| bridge::ERR_FAILED)?;
        Ok(ops::PutDone {
            path: path.display().to_string(),
            size: put.at + data.len() as u64,
        })
    }

    /// A conversation's folder, gone with all it held. One that was never made is no error.
    pub fn clear(&self, own: &ops::Own) -> Result<(), &'static str> {
        let folder = self.folder(own.area, &own.key).ok_or(bridge::ERR_ARGS)?;
        match std::fs::symlink_metadata(&folder) {
            Err(_) => Ok(()),
            // A link under that name is removed, never followed.
            Ok(meta) if !meta.is_dir() => std::fs::remove_file(&folder).map_err(|_| bridge::ERR_FAILED),
            Ok(_) => std::fs::remove_dir_all(&folder).map_err(|_| bridge::ERR_FAILED),
        }
    }

    /// The MCP config of one conversation: each server is `bridge_exe` run as the relay, told
    /// where the relay socket is and which word to say. Written whole, private, in one move.
    pub fn mcp(
        &self,
        config: &ops::McpConfig,
        bridge_exe: &Path,
        socket: &Path,
    ) -> Result<ops::PutDone, &'static str> {
        if config.servers.is_empty()
            || !config
                .servers
                .iter()
                .all(|s| ops::is_own_key(&s.name) && ops::is_token(&s.token))
        {
            return Err(bridge::ERR_ARGS);
        }
        let servers: serde_json::Map<String, serde_json::Value> = config
            .servers
            .iter()
            .map(|server| {
                let entry = json!({
                    "command": bridge_exe,
                    "args": [relay::ARG],
                    "env": { relay::SOCKET_ENV: socket, relay::TOKEN_ENV: server.token },
                });
                (server.name.clone(), entry)
            })
            .collect();
        let text = json!({ "mcpServers": servers }).to_string();
        let folder = self.made(ops::Area::Chat, &config.key)?;
        let path = folder.join("mcp.json");
        let tmp = folder.join(format!("mcp.json.{}.tmp", std::process::id()));
        let _ = std::fs::remove_file(&tmp);
        let written = private()
            .create_new(true)
            .open(&tmp)
            .and_then(|mut file| file.write_all(text.as_bytes()))
            .and_then(|()| std::fs::rename(&tmp, &path));
        if written.is_err() {
            let _ = std::fs::remove_file(&tmp);
            return Err(bridge::ERR_FAILED);
        }
        Ok(ops::PutDone {
            path: path.display().to_string(),
            size: text.len() as u64,
        })
    }

    /// [`Self::mcp`], for a CLI that is told its servers one by one: the same file, and each
    /// server as the command that runs its relay from that file ([`relay::named`]). So the word
    /// stays in a file only the user reads, and is on no command line.
    pub fn servers(
        &self,
        config: &ops::McpConfig,
        bridge_exe: &Path,
        socket: &Path,
    ) -> Result<ops::McpServers, &'static str> {
        let written = self.mcp(config, bridge_exe, socket)?;
        let servers = config
            .servers
            .iter()
            .map(|server| ops::McpCommand {
                name: server.name.clone(),
                command: bridge_exe.display().to_string(),
                args: vec![relay::ARG.into(), written.path.clone(), server.name.clone()],
            })
            .collect();
        Ok(ops::McpServers {
            path: written.path,
            servers,
        })
    }
}

impl OwnFiles {
    /// A clean Codex's own home (docs/dev/wsl.md, E3): `codex/<scope>/accounts/<account>` under
    /// the app's folder, made private, refused when it holds another config, and with the thread
    /// asked about checked, or recorded first, as its own. The refusal is one of the protocol's
    /// words. Nothing of a sign-in is ever written here: the CLI takes it on its input.
    pub fn codex_home(&self, asked: &ops::CodexHome) -> Result<ops::CodexHomeAt, String> {
        use vults_agents::codex_runtime::{self as runtime, Unfit};
        let word = |why: Unfit| {
            match why {
                Unfit::External => ops::HOME_EXTERNAL,
                Unfit::Lost => ops::HOME_LOST,
                Unfit::Failed => ops::HOME_FAILED,
            }
            .to_string()
        };
        if !asked.is_valid() {
            return Err(ops::HOME_FAILED.into());
        }
        // The levels above the home are the app's own too: private as they are made.
        let codex = self.root.join("codex");
        let mut builder = std::fs::DirBuilder::new();
        builder.recursive(true);
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
        builder.create(&codex).map_err(|_| ops::HOME_FAILED.to_string())?;
        let root = codex.join(&asked.scope).join("accounts").join(&asked.account);
        let home = runtime::prepare(&root).map_err(word)?;
        if let Some(thread) = &asked.thread {
            runtime::own_thread(&root, thread, asked.own).map_err(word)?;
        }
        Ok(ops::CodexHomeAt {
            root: root.display().to_string(),
            home: home.display().to_string(),
        })
    }
}

/// A new file only the user reads.
fn private() -> std::fs::OpenOptions {
    let mut options = std::fs::OpenOptions::new();
    options.write(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vults-own-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn piece(name: &str, at: u64, bytes: &[u8]) -> ops::Put {
        ops::Put {
            area: ops::Area::Inbox,
            key: "c7".into(),
            name: name.into(),
            at,
            data: bridge::base64::to_text(bytes),
        }
    }

    #[test]
    fn a_file_arrives_whole_in_pieces_in_the_conversations_own_folder() {
        let root = root("put");
        let own = OwnFiles::new(root.clone());
        let first = own.put(&piece("notes.txt", 0, b"one ")).unwrap();
        assert_eq!(first.size, 4);
        let done = own.put(&piece("notes.txt", 4, b"two")).unwrap();
        assert_eq!(done.size, 7);
        let path = root.join("inbox").join("c7").join("notes.txt");
        assert_eq!(done.path, path.display().to_string());
        assert_eq!(std::fs::read(&path).unwrap(), b"one two");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode(&path), 0o600);
            assert_eq!(mode(path.parent().unwrap()), 0o700);
        }
        // A piece that does not start where the file ends is refused, and nothing changes.
        assert_eq!(own.put(&piece("notes.txt", 3, b"x")), Err(bridge::ERR_ARGS));
        assert_eq!(own.put(&piece("notes.txt", 9, b"x")), Err(bridge::ERR_ARGS));
        assert_eq!(own.put(&piece("other.txt", 1, b"x")), Err(bridge::ERR_ARGS));
        assert_eq!(std::fs::read(&path).unwrap(), b"one two");
        // A first piece replaces the file.
        assert_eq!(own.put(&piece("notes.txt", 0, b"new")).unwrap().size, 3);
        assert_eq!(std::fs::read(&path).unwrap(), b"new");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn nothing_is_written_outside_the_conversations_folder() {
        let root = root("names");
        let own = OwnFiles::new(root.clone());
        for name in ["", ".", "..", "a/b", "../x", r"a\b", "a\nb"] {
            assert_eq!(own.put(&piece(name, 0, b"x")), Err(bridge::ERR_ARGS), "{name:?}");
        }
        for key in ["", "..", "a/b", "a b", &"k".repeat(65)] {
            let put = ops::Put {
                key: key.to_string(),
                ..piece("f", 0, b"x")
            };
            assert_eq!(own.put(&put), Err(bridge::ERR_ARGS), "{key:?}");
            let gone = ops::Own {
                area: ops::Area::Inbox,
                key: key.to_string(),
            };
            assert_eq!(own.clear(&gone), Err(bridge::ERR_ARGS), "{key:?}");
        }
        assert_eq!(
            own.put(&ops::Put {
                data: "not base64!".into(),
                ..piece("f", 0, b"")
            }),
            Err(bridge::ERR_ARGS)
        );
        assert!(!root.exists());
    }

    #[test]
    fn a_conversations_folder_goes_whole_and_only_it() {
        let root = root("clear");
        let own = OwnFiles::new(root.clone());
        own.put(&piece("a.txt", 0, b"a")).unwrap();
        let other = ops::Put {
            key: "c8".into(),
            ..piece("b.txt", 0, b"b")
        };
        own.put(&other).unwrap();
        let c7 = ops::Own {
            area: ops::Area::Inbox,
            key: "c7".into(),
        };
        own.clear(&c7).unwrap();
        assert!(!root.join("inbox").join("c7").exists());
        assert!(root.join("inbox").join("c8").join("b.txt").is_file());
        // Twice is no error.
        own.clear(&c7).unwrap();
        std::fs::remove_dir_all(root).unwrap();
    }

    /// Zeca's turn with the host's tools (X11c): one file names both servers, each its own relay
    /// under its own word, and each comes back as the command that reads its word from it.
    #[test]
    fn a_turns_config_names_the_hosts_server_and_zecas_each_under_its_word() {
        let root = root("both");
        let own = OwnFiles::new(root.clone());
        let config = ops::McpConfig {
            key: "t0011aabbccddeeff".into(),
            servers: vec![
                ops::McpServer {
                    name: "vults-specialist".into(),
                    token: "aa11".into(),
                },
                ops::McpServer {
                    name: "vults-zeca".into(),
                    token: "bb22".into(),
                },
            ],
        };
        let exe = Path::new("/home/ana/.vults/bin/vults-wsl");
        let socket = Path::new("/run/user/1000/vults-relay.sock");
        let done = own.servers(&config, exe, socket).unwrap();
        let read: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&done.path).unwrap()).unwrap();
        let servers = read["mcpServers"].as_object().unwrap();
        assert_eq!(servers.len(), 2);
        assert_eq!(servers["vults-specialist"]["env"]["VULTS_RELAY_TOKEN"], "aa11");
        assert_eq!(servers["vults-zeca"]["env"]["VULTS_RELAY_TOKEN"], "bb22");
        let names: Vec<&str> = done.servers.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["vults-specialist", "vults-zeca"]);
        for server in &done.servers {
            assert_eq!(
                server.args,
                [relay::ARG, done.path.as_str(), server.name.as_str()]
            );
            assert!(
                !server
                    .args
                    .iter()
                    .any(|a| a.contains("aa11") || a.contains("bb22"))
            );
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_mcp_config_names_the_bridge_as_the_relay_with_its_socket_and_word() {
        let root = root("mcp");
        let own = OwnFiles::new(root.clone());
        let config = ops::McpConfig {
            key: "c7".into(),
            servers: vec![ops::McpServer {
                name: "vults-zeca".into(),
                token: "abc123".into(),
            }],
        };
        let exe = Path::new("/home/ana/.vults/bin/vults-wsl");
        let socket = Path::new("/run/user/1000/vults-relay.sock");
        let done = own.mcp(&config, exe, socket).unwrap();
        let text = std::fs::read_to_string(&done.path).unwrap();
        let read: serde_json::Value = serde_json::from_str(&text).unwrap();
        let server = &read["mcpServers"]["vults-zeca"];
        assert_eq!(server["command"], "/home/ana/.vults/bin/vults-wsl");
        assert_eq!(server["args"], json!(["--mcp-relay"]));
        assert_eq!(
            server["env"]["VULTS_RELAY_SOCKET"],
            "/run/user/1000/vults-relay.sock"
        );
        assert_eq!(server["env"]["VULTS_RELAY_TOKEN"], "abc123");
        // The word is in the file's environment block, never on a command line.
        assert!(!server["args"].to_string().contains("abc123"));
        // Written again, it is replaced whole.
        own.mcp(&config, exe, socket).unwrap();
        for bad in [
            ops::McpConfig {
                servers: Vec::new(),
                ..config.clone()
            },
            ops::McpConfig {
                servers: vec![ops::McpServer {
                    name: "a b".into(),
                    token: "t".into(),
                }],
                ..config.clone()
            },
            ops::McpConfig {
                servers: vec![ops::McpServer {
                    name: "a".into(),
                    token: "t t".into(),
                }],
                ..config.clone()
            },
        ] {
            assert_eq!(own.mcp(&bad, exe, socket), Err(bridge::ERR_ARGS));
        }
        std::fs::remove_dir_all(root).unwrap();
    }
}
