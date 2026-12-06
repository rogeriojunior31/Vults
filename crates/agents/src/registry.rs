//! Every agent Vults knows, in one table: its id (the
//! installer's id, a CLI engine, an ACP key), its name, how it travels on the wire, how Settings
//! sets it up, how Vults runs it, and what it can do. The installer, the doctor, the chat's ACP
//! engines and the UI (`ui/src/agents.gen.ts`, generated from here) all read
//! it, so a new agent is a row and its parser. Two places stay apart on purpose: the hook's reply
//! table (`vults-hook` is std and serde_json only) and the protocol's kinds (a wire change).

use vults_protocol::AgentKind;

pub use crate::caps::{ALL_SURFACES, ChatCaps, SurfaceCaps, SurfaceEntry, chat_caps, surface_caps};
use crate::caps::{Caps, Diffs, Permissions, Questions, Sandbox, Stop};
use crate::{Agent, PluginAgent};

/// How an agent's events name it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wire {
    /// Its own kind: its *Always* rules and policies are keyed by it.
    Kind(AgentKind),
    /// `other`, with its id as `agent_name`: watched, never answered by a hook.
    Named,
}

/// What Settings → Agents does with it.
#[derive(Clone, Copy)]
pub enum Setup {
    /// Entries in its config, written by the installer.
    Hooks(&'static dyn Agent),
    /// A whole file of ours that it loads by itself.
    Plugin(&'static PluginAgent),
    /// Tables in its TOML config, written by the installer.
    Toml(&'static crate::TomlAgent),
    /// No longer supported: the installer only takes out what an earlier Vults wrote.
    RemoveOnly(&'static dyn Agent),
    /// Nothing: Vults only runs it.
    None,
}

impl std::fmt::Debug for Setup {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Setup::Hooks(_) => "Hooks",
            Setup::Plugin(_) => "Plugin",
            Setup::Toml(_) => "Toml",
            Setup::RemoveOnly(_) => "RemoveOnly",
            Setup::None => "None",
        })
    }
}

/// How Vults starts its CLI.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Run {
    /// Its own driver in `vults-chat` (Claude Code's stream-json, Codex's app-server).
    Native,
    /// The Agent Client Protocol, started this way.
    Acp(Acp),
    No,
}

/// An ACP agent's command line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Acp {
    pub program: &'static str,
    pub args: &'static [&'static str],
    pub env: &'static [(&'static str, &'static str)],
    /// The session mode it is put in once its session starts (`session/set_mode`), when its own
    /// config could start it in one that asks nothing.
    pub mode: Option<&'static str>,
}

/// One agent.
#[derive(Debug, Clone, Copy)]
pub struct Entry {
    pub id: &'static str,
    pub name: &'static str,
    /// The command its CLI is run by.
    pub command: &'static str,
    pub wire: Wire,
    pub setup: Setup,
    pub run: Run,
    /// What it can do with Vults; none for an agent Settings does not list.
    pub caps: Option<Caps>,
}

/// OpenCode runs every tool unasked by default. Its inline config (`OPENCODE_CONFIG_CONTENT`)
/// outranks the user's and the project's, for this process alone: each write, command and fetch
/// asks, in its own agent (never one the project names as the default) and its subagents. Checked
/// with OpenCode 1.18.35.
const OPENCODE_ASK: &str = r#"{"default_agent":"build","permission":{"edit":"ask","bash":"ask","webfetch":"ask","external_directory":"ask","doom_loop":"ask"},"agent":{"build":{"permission":{"edit":"ask","bash":"ask","webfetch":"ask","external_directory":"ask","doom_loop":"ask"}},"plan":{"permission":{"edit":"ask","bash":"ask","webfetch":"ask","external_directory":"ask","doom_loop":"ask"}},"general":{"permission":{"edit":"ask","bash":"ask","webfetch":"ask","external_directory":"ask","doom_loop":"ask"}},"explore":{"permission":{"edit":"ask","bash":"ask","webfetch":"ask","external_directory":"ask","doom_loop":"ask"}}}}"#;

/// The command that updates an agent's CLI, for Settings to show and copy (never run): only the
/// ones its own docs give. None for an agent that updates itself or has no single command.
pub fn update_command(id: &str) -> Option<&'static str> {
    Some(match id {
        "claude" => "claude update",
        "codex" => "npm install -g @openai/codex@latest",
        "opencode" => "opencode upgrade",
        "qwen" => "npm install -g @qwen-code/qwen-code@latest",
        "copilot" => "npm install -g @github/copilot@latest",
        "cursor" => "cursor-agent update",
        "gemini" => "npm install -g @google/gemini-cli@latest",
        _ => return None,
    })
}

/// The agents whose CLI has no Linux build, by id: in a WSL distro each is listed as *not
/// available on Linux*, with nothing to install (docs/dev/wsl.md, Q12). Empty today: every
/// agent below ships for Linux. Add an id here only with its vendor's page noted beside it.
pub const NO_LINUX_BUILD: [&str; 0] = [];

/// Whether the agent's CLI exists for Linux.
pub fn on_linux(id: &str) -> bool {
    !NO_LINUX_BUILD.contains(&id)
}

/// Every agent, in the order Settings lists them.
pub static ALL: [Entry; 11] = [
    Entry {
        id: "claude",
        name: "Claude Code",
        command: "claude",
        wire: Wire::Kind(AgentKind::Claude),
        setup: Setup::Hooks(&crate::Claude),
        run: Run::Native,
        caps: Some(Caps {
            permissions: Permissions::Card,
            questions: Questions::Card,
            diffs: Diffs::Numbered,
            stop: Stop::Interrupt,
            sandbox: Sandbox::Bubblewrap,
            starts: true,
        }),
    },
    Entry {
        id: "codex",
        name: "Codex",
        command: "codex",
        wire: Wire::Kind(AgentKind::Codex),
        setup: Setup::Hooks(&crate::Codex),
        run: Run::Native,
        caps: Some(Caps {
            permissions: Permissions::Card,
            // Codex sends no question event: what it asks stays in its terminal.
            questions: Questions::Terminal,
            diffs: Diffs::Lines,
            stop: Stop::Interrupt,
            sandbox: Sandbox::Codex,
            starts: true,
        }),
    },
    Entry {
        id: crate::antigravity::NAME,
        name: "Antigravity",
        command: "agy",
        wire: Wire::Named,
        setup: Setup::Hooks(&crate::Antigravity),
        // Its ACP server, its own telemetry off; the default mode asks before edits and
        // commands, whatever the user's settings start it in.
        run: Run::Acp(Acp {
            program: "agy",
            args: &["acp", "--disable-telemetry"],
            env: &[],
            mode: Some("default"),
        }),
        caps: Some(Caps {
            permissions: Permissions::Terminal,
            questions: Questions::Terminal,
            diffs: Diffs::Lines,
            stop: Stop::No,
            sandbox: Sandbox::No,
            starts: false,
        }),
    },
    Entry {
        id: crate::opencode::NAME,
        name: "OpenCode",
        command: "opencode",
        wire: Wire::Kind(AgentKind::OpenCode),
        setup: Setup::Plugin(&crate::OPENCODE),
        run: Run::Acp(Acp {
            program: "opencode",
            args: &["acp"],
            env: &[("OPENCODE_CONFIG_CONTENT", OPENCODE_ASK)],
            mode: None,
        }),
        caps: Some(Caps {
            permissions: Permissions::Card,
            // Current OpenCode 2 cannot answer questions through its plugin.
            // Settings may advertise the older v1 card only after checking that CLI version.
            questions: Questions::Terminal,
            // Its edits, rebuilt from their old and new text by the plugin.
            diffs: Diffs::Lines,
            stop: Stop::No,
            sandbox: Sandbox::No,
            starts: false,
        }),
    },
    Entry {
        id: crate::hermes::NAME,
        name: "Hermes Agent",
        command: "hermes",
        wire: Wire::Named,
        setup: Setup::Plugin(&crate::HERMES),
        run: Run::No,
        caps: Some(Caps {
            permissions: Permissions::Terminal,
            questions: Questions::Terminal,
            diffs: Diffs::Lines,
            stop: Stop::No,
            sandbox: Sandbox::No,
            starts: false,
        }),
    },
    Entry {
        id: "qwen",
        name: "Qwen Code",
        command: "qwen",
        wire: Wire::Kind(AgentKind::Qwen),
        setup: Setup::Hooks(&crate::Qwen),
        // Its prompts, whatever the user's settings say (a flag outranks them): never yolo or
        // auto-edit in a session Vults runs.
        run: Run::Acp(Acp {
            program: "qwen",
            args: &["--acp", "--approval-mode", "default"],
            env: &[],
            mode: None,
        }),
        caps: Some(Caps {
            permissions: Permissions::Card,
            // It asks as a permission it won't honor: the island shows it, its terminal answers.
            questions: Questions::Terminal,
            diffs: Diffs::Lines,
            stop: Stop::No,
            sandbox: Sandbox::Container,
            starts: false,
        }),
    },
    Entry {
        id: crate::copilot::NAME,
        name: "Copilot CLI",
        command: "copilot",
        wire: Wire::Kind(AgentKind::Copilot),
        setup: Setup::Hooks(&crate::Copilot),
        run: Run::Acp(Acp {
            program: "copilot",
            args: &["--acp", "--stdio"],
            env: &[],
            mode: None,
        }),
        caps: Some(Caps {
            permissions: Permissions::Card,
            // It has no question tool.
            questions: Questions::Terminal,
            diffs: Diffs::Lines,
            stop: Stop::No,
            sandbox: Sandbox::No,
            starts: false,
        }),
    },
    Entry {
        id: crate::cursor::NAME,
        name: "Cursor",
        command: "cursor-agent",
        wire: Wire::Named,
        setup: Setup::Hooks(&crate::Cursor),
        run: Run::No,
        caps: Some(Caps {
            // Its hooks that could answer read silence as a decision: it asks in its own prompt.
            permissions: Permissions::Terminal,
            questions: Questions::Terminal,
            diffs: Diffs::Lines,
            stop: Stop::No,
            sandbox: Sandbox::No,
            starts: false,
        }),
    },
    Entry {
        id: crate::droid::NAME,
        name: "Factory Droid",
        command: "droid",
        wire: Wire::Named,
        setup: Setup::Hooks(&crate::Droid),
        run: Run::No,
        caps: Some(Caps {
            // Its PreToolUse runs before every tool, asked or not: it asks in its own prompt.
            permissions: Permissions::Terminal,
            questions: Questions::Terminal,
            diffs: Diffs::Lines,
            stop: Stop::No,
            sandbox: Sandbox::No,
            starts: false,
        }),
    },
    Entry {
        id: crate::kimi::NAME,
        name: "Kimi Code",
        command: "kimi",
        wire: Wire::Named,
        setup: Setup::Toml(&crate::KIMI),
        // A session over ACP says "default" while the user's `default_permission_mode` runs
        // every tool unasked: its mode is set, so each write and command asks (checked with Kimi
        // Code 2.1.1).
        run: Run::Acp(Acp {
            program: "kimi",
            args: &["acp"],
            env: &[],
            mode: Some("default"),
        }),
        caps: Some(Caps {
            // Its PermissionRequest hook is told, never asked: it asks in its own prompt.
            permissions: Permissions::Terminal,
            questions: Questions::Terminal,
            diffs: Diffs::Lines,
            stop: Stop::No,
            sandbox: Sandbox::No,
            starts: false,
        }),
    },
    Entry {
        id: crate::gemini::NAME,
        name: "Gemini CLI",
        command: "gemini",
        wire: Wire::Named,
        setup: Setup::RemoveOnly(&crate::Gemini),
        run: Run::No,
        caps: None,
    },
];

/// The agent with this id.
pub fn of(id: &str) -> Option<&'static Entry> {
    ALL.iter().find(|e| e.id == id)
}

/// The agents Settings → Agents lists with what they can do: the doctor's rows.
pub fn listed() -> impl Iterator<Item = (&'static Entry, Caps)> {
    ALL.iter().filter_map(|e| e.caps.map(|c| (e, c)))
}

impl Entry {
    /// What a session of it carries as `agent`, and as `agent_name` when that is `other`.
    pub fn agent(&self) -> (AgentKind, Option<&'static str>) {
        match self.wire {
            Wire::Kind(kind) => (kind, None),
            Wire::Named => (AgentKind::Other, Some(self.id)),
        }
    }

    /// Whether it is still supported and may be offered as a CLI engine.
    pub fn current(&self) -> bool {
        !matches!(self.setup, Setup::RemoveOnly(_))
    }
}

/// The TypeScript twin of the table, committed as `ui/src/agents.gen.ts`.
pub fn typescript() -> String {
    let mut out = String::from(
        "// Generated by `VULTS_REGEN=1 cargo test -p vults-agents agents_ts`. Do not edit.\n\
         import type { AgentKind } from \"./view.gen\";\n\n\
         /** What Settings → Agents does with it: hooks or a plugin to install, hooks left to remove, or nothing. */\n\
         export type Setup = \"hooks\" | \"plugin\" | \"remove-only\" | \"none\";\n\
         /** How Vults starts it: its own driver, the Agent Client Protocol, or not at all. */\n\
         export type Run = \"native\" | \"acp\" | \"no\";\n\n\
         export interface AgentEntry {\n  id: string;\n  name: string;\n  kind: AgentKind;\n  setup: Setup;\n  run: Run;\n  watch: boolean;\n  answer: boolean;\n  drive: \"available\" | \"planned\" | \"none\";\n  /** The command that signs it in, run in a terminal; none when it signs in elsewhere. */\n  signIn?: string;\n}\n\n\
         export const AGENTS: readonly AgentEntry[] = [\n",
    );
    for e in &ALL {
        let setup = match e.setup {
            Setup::Hooks(_) | Setup::Toml(_) => "hooks",
            Setup::Plugin(_) => "plugin",
            Setup::RemoveOnly(_) => "remove-only",
            Setup::None => "none",
        };
        let run = match e.run {
            Run::Native => "native",
            Run::Acp(_) => "acp",
            Run::No => "no",
        };
        let watch =
            matches!(e.setup, Setup::Hooks(_) | Setup::Plugin(_) | Setup::Toml(_)) && e.caps.is_some();
        let answer = e.caps.is_some_and(|c| c.permissions == Permissions::Card);
        let drive = if e.caps.is_some_and(|c| c.starts) {
            "available"
        } else if e.run != Run::No {
            "planned"
        } else {
            "none"
        };
        let sign_in = crate::probe::probe(e.id)
            .and_then(|p| p.login)
            .map_or(String::new(), |login| format!(", signIn: {:?}", login.join(" ")));
        out += &format!(
            "  {{ id: {:?}, name: {:?}, kind: {:?}, setup: {setup:?}, run: {run:?}, watch: {watch}, answer: {answer}, drive: {drive:?}{sign_in} }},\n",
            e.id,
            e.name,
            e.agent().0.name()
        );
    }
    let union = |keep: &dyn Fn(&Entry) -> bool| {
        ALL.iter()
            .filter(|e| keep(e))
            .map(|e| format!("{:?}", e.id))
            .collect::<Vec<_>>()
            .join(" | ")
    };
    out += "];\n\n/** An agent the installer knows, by the name its hooks run with. */\n";
    out += &format!(
        "export type InstallAgent = {};\n",
        union(&|e| !matches!(e.setup, Setup::None))
    );
    out += "/** An agent with a supported CLI execution mode. */\n";
    out += &format!("export type Engine = {};\n", union(&|e| e.run != Run::No));
    out
}

/// All Chat driver entries (`(id, name)`): every runnable registry agent plus `"api"`.
fn chat_driver_rows() -> Vec<(&'static str, &'static str)> {
    let mut rows: Vec<(&'static str, &'static str)> = ALL
        .iter()
        .filter(|e| e.run != Run::No)
        .map(|e| (e.id, e.name))
        .collect();
    rows.push(("api", "API Provider"));
    rows
}

fn push_chat_caps_ts(out: &mut String, id: &str, c: ChatCaps) {
    out.push_str(&format!(
        "  {id:?}: {{ planMode: {}, acceptEdits: {}, steer: {}, replyWithText: {}, mcpTools: {}, sessionResume: {}, subagents: {}, titles: {} }},\n",
        c.plan_mode,
        c.accept_edits,
        c.steer,
        c.reply_with_text,
        c.mcp_tools,
        c.session_resume,
        c.subagents,
        c.titles
    ));
}

/// The TypeScript capability matrix, committed as `ui/src/capabilities.gen.ts`.
pub fn capabilities_typescript() -> String {
    let mut out = String::from(
        "// Generated by `VULTS_REGEN=1 cargo test -p vults-agents capabilities_gen`. Do not edit.\n\n\
         export interface ChatCaps {\n\
         \x20 planMode: boolean;\n\
         \x20 acceptEdits: boolean;\n\
         \x20 steer: boolean;\n\
         \x20 replyWithText: boolean;\n\
         \x20 mcpTools: boolean;\n\
         \x20 sessionResume: boolean;\n\
         \x20 subagents: boolean;\n\
         \x20 titles: boolean;\n\
         }\n\n\
         export const NONE_CHAT_CAPS: ChatCaps = {\n\
         \x20 planMode: false,\n\
         \x20 acceptEdits: false,\n\
         \x20 steer: false,\n\
         \x20 replyWithText: false,\n\
         \x20 mcpTools: false,\n\
         \x20 sessionResume: false,\n\
         \x20 subagents: false,\n\
         \x20 titles: false,\n\
         };\n\n\
         export const CHAT_CAPS: Readonly<Record<string, ChatCaps>> = {\n",
    );
    for (id, _) in chat_driver_rows() {
        push_chat_caps_ts(&mut out, id, chat_caps(id));
    }
    out.push_str("};\n\n");
    out.push_str(
        "/** Returns Chat driver capabilities for a provider (`\"claude\"`, `\"codex\"`, `\"api\"`, `\"acp:<id>\"`). */\n\
         export function chatCaps(provider: string): ChatCaps {\n\
         \x20 if (provider.startsWith(\"api:\")) return CHAT_CAPS.api ?? NONE_CHAT_CAPS;\n\
         \x20 if (provider.startsWith(\"acp:\")) {\n\
         \x20   const id = provider.slice(4);\n\
         \x20   return CHAT_CAPS[id] ?? { ...NONE_CHAT_CAPS, mcpTools: true, sessionResume: true };\n\
         \x20 }\n\
         \x20 return CHAT_CAPS[provider] ?? NONE_CHAT_CAPS;\n\
         }\n\n",
    );
    out.push_str(
        "export interface SurfaceCaps {\n\
         \x20 approvals: boolean;\n\
         \x20 questions: boolean;\n\
         \x20 textReply: boolean;\n\
         \x20 optionHotkeys: boolean;\n\
         \x20 planRevision: boolean;\n\
         \x20 fileDrop: boolean;\n\
         \x20 chat: boolean;\n\
         }\n\n",
    );
    let surface_ids = ALL_SURFACES
        .iter()
        .map(|s| format!("{:?}", s.id))
        .collect::<Vec<_>>()
        .join(" | ");
    out.push_str(&format!("export type SurfaceId = {surface_ids};\n\n"));
    out.push_str("export const SURFACE_CAPS: Readonly<Record<SurfaceId, SurfaceCaps>> = {\n");
    for s in &ALL_SURFACES {
        let c = s.caps;
        out.push_str(&format!(
            "  {:?}: {{ approvals: {}, questions: {}, textReply: {}, optionHotkeys: {}, planRevision: {}, fileDrop: {}, chat: {} }},\n",
            s.id,
            c.approvals,
            c.questions,
            c.text_reply,
            c.option_hotkeys,
            c.plan_revision,
            c.file_drop,
            c.chat
        ));
    }
    out.push_str("};\n");
    out
}

fn mark(on: bool) -> &'static str {
    if on { "yes" } else { "-" }
}

/// The Markdown capability matrix, committed as `docs/dev/capabilities.gen.md`.
pub fn capabilities_markdown() -> String {
    let mut out = String::from(
        "<!-- Generated by VULTS_REGEN=1 cargo test -p vults-agents capabilities_gen. Do not edit. -->\n\n\
         # Capabilities Matrix\n\n\
         Declarative capabilities generated from `crates/agents/src/caps.rs` and `crates/agents/src/registry.rs`.\n\n\
         ## Watched Hook Capabilities\n\n\
         | ID | Agent | Run | Permissions | Questions | Diffs | Stop | Sandbox | Starts |\n\
         |---|---|---|---|---|---|---|---|---|\n",
    );
    for (e, c) in listed() {
        let run = match e.run {
            Run::Native => "native",
            Run::Acp(_) => "acp",
            Run::No => "-",
        };
        let perms = match c.permissions {
            Permissions::Card => "card",
            Permissions::Terminal => "terminal",
        };
        let questions = match c.questions {
            Questions::Card => "card",
            Questions::Terminal => "terminal",
        };
        let diffs = match c.diffs {
            Diffs::Numbered => "numbered",
            Diffs::Lines => "lines",
            Diffs::None => "-",
        };
        let stop = match c.stop {
            Stop::Interrupt => "interrupt",
            Stop::No => "-",
        };
        let sandbox = match c.sandbox {
            Sandbox::Bubblewrap => "bubblewrap",
            Sandbox::Codex => "codex",
            Sandbox::Container => "container",
            Sandbox::No => "-",
        };
        out.push_str(&format!(
            "| `{}` | {} | {} | {} | {} | {} | {} | {} | {} |\n",
            e.id,
            e.name,
            run,
            perms,
            questions,
            diffs,
            stop,
            sandbox,
            mark(c.starts)
        ));
    }

    out.push_str(
        "\n## Chat Driver Capabilities\n\n\
         | ID | Driver | Plan mode | Accept edits | Steer | Reply with text | MCP tools | Session resume | Subagents | Titles |\n\
         |---|---|---|---|---|---|---|---|---|---|\n",
    );
    for (id, name) in chat_driver_rows() {
        let c = chat_caps(id);
        out.push_str(&format!(
            "| `{}` | {} | {} | {} | {} | {} | {} | {} | {} | {} |\n",
            id,
            name,
            mark(c.plan_mode),
            mark(c.accept_edits),
            mark(c.steer),
            mark(c.reply_with_text),
            mark(c.mcp_tools),
            mark(c.session_resume),
            mark(c.subagents),
            mark(c.titles),
        ));
    }

    out.push_str(
        "\n## Surface Capabilities\n\n\
         | ID | Surface | Approvals | Questions | Text reply | Option hotkeys | Plan revision | File drop | Chat |\n\
         |---|---|---|---|---|---|---|---|---|\n",
    );
    for s in &ALL_SURFACES {
        let c = s.caps;
        out.push_str(&format!(
            "| `{}` | {} | {} | {} | {} | {} | {} | {} | {} |\n",
            s.id,
            s.name,
            mark(c.approvals),
            mark(c.questions),
            mark(c.text_reply),
            mark(c.option_hotkeys),
            mark(c.plan_revision),
            mark(c.file_drop),
            mark(c.chat),
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/agents.gen.ts");
    const CAPS_TS_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/capabilities.gen.ts");
    const CAPS_MD_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../docs/dev/capabilities.gen.md");

    #[test]
    fn agents_ts_is_up_to_date() {
        let fresh = typescript();
        if std::env::var_os("VULTS_REGEN").is_some() {
            std::fs::write(PATH, &fresh).expect("write agents.gen.ts");
        }
        let committed = std::fs::read_to_string(PATH).unwrap_or_default();
        assert!(
            committed == fresh,
            "ui/src/agents.gen.ts is stale: run `VULTS_REGEN=1 cargo test -p vults-agents agents_ts`"
        );
    }

    #[test]
    fn capabilities_gen() {
        let fresh_ts = capabilities_typescript();
        let fresh_md = capabilities_markdown();
        if std::env::var_os("VULTS_REGEN").is_some() {
            std::fs::write(CAPS_TS_PATH, &fresh_ts).expect("write capabilities.gen.ts");
            std::fs::write(CAPS_MD_PATH, &fresh_md).expect("write capabilities.gen.md");
        }
        let committed_ts = std::fs::read_to_string(CAPS_TS_PATH).unwrap_or_default();
        assert!(
            committed_ts == fresh_ts,
            "ui/src/capabilities.gen.ts is stale: run `VULTS_REGEN=1 cargo test -p vults-agents capabilities_gen`"
        );
        let committed_md = std::fs::read_to_string(CAPS_MD_PATH).unwrap_or_default();
        assert!(
            committed_md == fresh_md,
            "docs/dev/capabilities.gen.md is stale: run `VULTS_REGEN=1 cargo test -p vults-agents capabilities_gen`"
        );
    }

    #[test]
    fn chat_and_surface_caps_match_main() {
        let claude = chat_caps("claude");
        assert!(claude.steer);
        assert!(claude.reply_with_text);
        assert!(claude.mcp_tools);
        assert!(claude.session_resume);
        assert!(claude.subagents);
        assert!(claude.titles);
        assert!(claude.plan_mode);
        assert!(claude.accept_edits);

        let codex = chat_caps("codex");
        assert!(codex.steer);
        assert!(!codex.reply_with_text);
        assert!(codex.mcp_tools);
        assert!(codex.session_resume);
        assert!(codex.subagents);
        assert!(codex.titles);

        let api = chat_caps("api");
        assert!(!api.mcp_tools);
        assert!(!api.session_resume);
        assert!(api.titles);
        assert_eq!(chat_caps("api:anthropic"), api);

        assert!(chat_caps("opencode").subagents);
        assert_eq!(chat_caps("acp:opencode"), chat_caps("opencode"));
        let agy = chat_caps("antigravity");
        assert!(agy.plan_mode && agy.accept_edits && agy.steer);
        assert!(!agy.reply_with_text);
        assert!(agy.mcp_tools && agy.session_resume && agy.subagents && agy.titles);
        assert_eq!(chat_caps("acp:antigravity"), agy);
        assert!(!chat_caps("qwen").subagents);
        assert!(chat_caps("acp:qwen").mcp_tools);
        assert!(chat_caps("acp:qwen").session_resume);
        assert!(!chat_caps("acp:qwen").titles);
        assert_eq!(chat_caps("unknown"), ChatCaps::NONE);

        let quick = surface_caps("quick").unwrap();
        let nest = surface_caps("nest").unwrap();
        assert!(quick.plan_revision && nest.plan_revision);
        assert!(quick.option_hotkeys && nest.option_hotkeys);
        assert!(surface_caps("phone").unwrap().approvals);
        assert!(!surface_caps("phone").unwrap().chat);
        assert!(!surface_caps("mini").unwrap().approvals);
        assert!(!surface_caps("widget").unwrap().approvals);
        assert!(!surface_caps("preview").unwrap().approvals);
        assert!(!surface_caps("settings").unwrap().approvals);
        assert!(surface_caps("wsl").unwrap().chat);
    }

    #[test]
    fn the_table_keeps_its_promises() {
        // The table's own claims, pinned so a change to one is a change on purpose: the parsers and
        // the chat's drivers sit in other crates, which this one can't see.
        let ids: Vec<&str> = ALL.iter().map(|e| e.id).collect();
        let unique: std::collections::HashSet<_> = ids.iter().collect();
        assert_eq!(unique.len(), ids.len(), "ids are unique");
        // Settings lists the agents it installs, with what each can do.
        let shown: Vec<&str> = listed().map(|(e, _)| e.id).collect();
        assert_eq!(
            shown,
            [
                "claude",
                "codex",
                "antigravity",
                "opencode",
                "hermes",
                "qwen",
                "copilot",
                "cursor",
                "droid",
                "kimi"
            ]
        );
        assert!(
            ALL.iter().all(|e| e.caps.is_some()
                == matches!(e.setup, Setup::Hooks(_) | Setup::Plugin(_) | Setup::Toml(_)))
        );
        // Only the engines the chat runs start from Vults today.
        let starts: Vec<&str> = listed().filter(|(_, c)| c.starts).map(|(e, _)| e.id).collect();
        assert_eq!(starts, ["claude", "codex"]);
        // Only a turn Vults started can be stopped, so only an agent it starts.
        assert!(listed().all(|(_, c)| c.starts || c.stop == Stop::No));
        // Antigravity, Cursor, Droid and Kimi are the agents whose permissions get no card.
        let terminal: Vec<&str> = listed()
            .filter(|(_, c)| c.permissions == Permissions::Terminal)
            .map(|(e, _)| e.id)
            .collect();
        assert_eq!(terminal, ["antigravity", "hermes", "cursor", "droid", "kimi"]);
        // Kimi Code's session is put in its asking mode: its config's own may ask nothing.
        assert!(matches!(
            of("kimi").map(|e| e.run),
            Some(Run::Acp(Acp {
                mode: Some("default"),
                ..
            }))
        ));
        // Only Claude Code's diffs carry line numbers (its structuredPatch).
        assert_eq!(
            of("claude").and_then(|e| e.caps).map(|c| c.diffs),
            Some(Diffs::Numbered)
        );
        assert!(of("nope").is_none());
    }

    #[test]
    fn each_agent_travels_by_its_own_name() {
        for e in &ALL {
            match e.wire {
                // Its kind is the protocol's, under the same name.
                Wire::Kind(kind) => assert_eq!(AgentKind::parse(e.id), Some(kind), "{}", e.id),
                // A named one goes by a name the protocol lets a tool use, but Gemini CLI's,
                // kept taken so its old hooks send nothing.
                Wire::Named => assert_eq!(vults_protocol::valid_agent_name(e.id), e.current(), "{}", e.id),
            }
            // The installer's agent is the one whose kind it is.
            if let Setup::Hooks(a) | Setup::RemoveOnly(a) = e.setup {
                assert_eq!(a.kind(), e.agent().0, "{}", e.id);
            }
        }
    }
}
