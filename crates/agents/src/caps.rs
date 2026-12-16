//! What each agent can do with Vults: whether its permissions get a
//! card, where its questions go, what a diff shows, how it could be stopped, its own sandbox, and
//! whether Vults can start it. Each agent's row is in [`crate::registry`], read by the Nest's
//! doctor, the router (W8), which only sends work an agent can take, and the policy (W2), which
//! only answers where a card does. Each row is what the code does today (the parsers beside this
//! file) and the stop research; a capability nobody has tried is `No`, never a
//! guess.

use serde::Serialize;

/// Where an agent's permission request goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Permissions {
    /// A card on the island answers it.
    Card,
    /// Its own terminal asks; the island only shows it.
    Terminal,
}

/// Where an agent's questions (choices it asks the user) go.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Questions {
    Card,
    Terminal,
}

/// What the island shows of an edit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Diffs {
    /// The lines changed, with their line numbers.
    Numbered,
    /// The lines changed, rebuilt from the edit, without numbers.
    Lines,
    /// Nothing of the edit.
    None,
}

/// Whether Vults can stop a turn of the agent and keep its session (a signal ends the whole
/// session). A session Vults only watches can't be stopped from here yet: a hook reply with
/// `continue: false` is documented by Claude Code (C7) but neither built nor tried.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Stop {
    /// At once, as Esc in its terminal, but only a turn Vults started: Claude Code's control
    /// `interrupt`, the Codex app-server's `turn/interrupt` (not its `codex exec` fallback).
    Interrupt,
    No,
}

/// The agent's own sandbox for the commands it runs. None was tried with Vults; Claude Code's and
/// the containers are off until the user turns them on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Sandbox {
    /// Claude Code's sandbox (bubblewrap on Linux).
    Bubblewrap,
    /// Codex's sandbox mode (bubblewrap on Linux): `workspace-write` writes only in its folder,
    /// the temp folders and the roots it is given; `danger-full-access` has none.
    Codex,
    /// A container, with `--sandbox` (Docker or Podman).
    Container,
    No,
}

/// What one agent can do.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Caps {
    pub permissions: Permissions,
    pub questions: Questions,
    pub diffs: Diffs,
    pub stop: Stop,
    pub sandbox: Sandbox,
    /// Vults can run it itself (Chat and continued sessions).
    pub starts: bool,
}

/// What Vults' own Chat driver can do with an engine.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatCaps {
    /// Can run a dedicated read-only/plan mode in Chat.
    pub plan_mode: bool,
    /// Can switch a session to auto-accept file edits.
    pub accept_edits: bool,
    /// Can inject a user message mid-turn.
    pub steer: bool,
    /// Can deny or answer a waiting card with user feedback text.
    pub reply_with_text: bool,
    /// Supports Vults' MCP tool servers.
    pub mcp_tools: bool,
    /// Can resume an existing session (`claude`, `codex`, ACP `session/resume` or `session/load`).
    pub session_resume: bool,
    /// Supports nested subagents visible in Chat.
    pub subagents: bool,
    /// Supports model-generated conversation titles (`app/src/titles.rs`).
    pub titles: bool,
}

impl ChatCaps {
    pub const NONE: Self = Self {
        plan_mode: false,
        accept_edits: false,
        steer: false,
        reply_with_text: false,
        mcp_tools: false,
        session_resume: false,
        subagents: false,
        titles: false,
    };

    const ACP_BASE: Self = Self {
        plan_mode: false,
        accept_edits: false,
        steer: false,
        reply_with_text: false,
        mcp_tools: true,
        session_resume: true,
        subagents: false,
        titles: false,
    };
}

const fn bytes_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut i = 0;
    while i < a.len() {
        if a[i] != b[i] {
            return false;
        }
        i += 1;
    }
    true
}

const fn starts_with(haystack: &[u8], prefix: &[u8]) -> bool {
    if haystack.len() < prefix.len() {
        return false;
    }
    let mut i = 0;
    while i < prefix.len() {
        if haystack[i] != prefix[i] {
            return false;
        }
        i += 1;
    }
    true
}

/// Capabilities of Vults' Chat driver for `provider` (`"claude"`, `"codex"`, `"api"`, `"api:<id>"`,
/// an ACP engine id, or `"acp:<id>"`). Unknown providers fail closed with all `false`.
pub const fn chat_caps(provider: &str) -> ChatCaps {
    let raw = provider.as_bytes();
    if bytes_eq(raw, b"claude") {
        return ChatCaps {
            plan_mode: true,
            accept_edits: true,
            steer: true,
            reply_with_text: true,
            mcp_tools: true,
            session_resume: true,
            subagents: true,
            titles: true,
        };
    }
    if bytes_eq(raw, b"codex") {
        return ChatCaps {
            plan_mode: false,
            accept_edits: false,
            steer: true,
            reply_with_text: false,
            mcp_tools: true,
            session_resume: true,
            subagents: true,
            titles: true,
        };
    }
    if bytes_eq(raw, b"api") || starts_with(raw, b"api:") {
        return ChatCaps {
            titles: true,
            ..ChatCaps::NONE
        };
    }
    let acp = if starts_with(raw, b"acp:") {
        let (_, rest) = raw.split_at(4);
        Some(rest)
    } else {
        None
    };
    let key = match acp {
        Some(rest) => rest,
        None => raw,
    };
    if bytes_eq(key, b"opencode") {
        return ChatCaps {
            subagents: true,
            ..ChatCaps::ACP_BASE
        };
    }
    if bytes_eq(key, b"antigravity") {
        return ChatCaps {
            plan_mode: true,
            accept_edits: true,
            steer: true,
            subagents: true,
            titles: true,
            ..ChatCaps::ACP_BASE
        };
    }
    if bytes_eq(key, b"qwen")
        || bytes_eq(key, b"copilot")
        || bytes_eq(key, b"kimi")
        || bytes_eq(key, b"grok")
        || acp.is_some()
    {
        return ChatCaps::ACP_BASE;
    }
    ChatCaps::NONE
}

/// What one Vults surface can render or do today.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceCaps {
    /// Displays and decides permission approval cards.
    pub approvals: bool,
    /// Displays and answers agent question cards.
    pub questions: bool,
    /// Allows typing a free-text reply onto a waiting card.
    pub text_reply: bool,
    /// Supports `1-9` keyboard hotkeys for question options.
    pub option_hotkeys: bool,
    /// Supports *Change plan...* feedback revision on plan cards.
    pub plan_revision: bool,
    /// Accepts drag-and-drop file attachments.
    pub file_drop: bool,
    /// Hosts an interactive Chat composer and thread.
    pub chat: bool,
}

/// One surface in [`ALL_SURFACES`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceEntry {
    pub id: &'static str,
    pub name: &'static str,
    pub caps: SurfaceCaps,
}

/// Every Vults surface and its implemented capabilities on `main`, so cross-surface asymmetries
/// stay visible.
pub static ALL_SURFACES: [SurfaceEntry; 8] = [
    SurfaceEntry {
        id: "mini",
        name: "Mini Island",
        caps: SurfaceCaps {
            approvals: false,
            questions: false,
            text_reply: false,
            option_hotkeys: false,
            plan_revision: false,
            file_drop: false,
            chat: false,
        },
    },
    SurfaceEntry {
        id: "quick",
        name: "Quick Island",
        caps: SurfaceCaps {
            approvals: true,
            questions: true,
            text_reply: true,
            option_hotkeys: true,
            plan_revision: true,
            file_drop: true,
            chat: true,
        },
    },
    SurfaceEntry {
        id: "nest",
        name: "Nest",
        caps: SurfaceCaps {
            approvals: true,
            questions: true,
            text_reply: true,
            option_hotkeys: true,
            plan_revision: true,
            file_drop: true,
            chat: true,
        },
    },
    SurfaceEntry {
        id: "settings",
        name: "Settings",
        caps: SurfaceCaps {
            approvals: false,
            questions: false,
            text_reply: false,
            option_hotkeys: false,
            plan_revision: false,
            file_drop: false,
            chat: false,
        },
    },
    SurfaceEntry {
        id: "widget",
        name: "Widget",
        caps: SurfaceCaps {
            approvals: false,
            questions: false,
            text_reply: false,
            option_hotkeys: false,
            plan_revision: false,
            file_drop: false,
            chat: false,
        },
    },
    SurfaceEntry {
        id: "preview",
        name: "Preview",
        caps: SurfaceCaps {
            approvals: false,
            questions: false,
            text_reply: false,
            option_hotkeys: false,
            plan_revision: false,
            file_drop: false,
            chat: false,
        },
    },
    SurfaceEntry {
        id: "wsl",
        name: "WSL Bridge",
        caps: SurfaceCaps {
            approvals: true,
            questions: true,
            text_reply: false,
            option_hotkeys: false,
            plan_revision: false,
            file_drop: true,
            chat: true,
        },
    },
    SurfaceEntry {
        id: "phone",
        name: "Paired Phone",
        caps: SurfaceCaps {
            approvals: true,
            questions: true,
            text_reply: false,
            option_hotkeys: false,
            plan_revision: false,
            file_drop: false,
            chat: false,
        },
    },
];

/// Capabilities of the named surface, if known.
pub fn surface_caps(id: &str) -> Option<SurfaceCaps> {
    ALL_SURFACES.iter().find(|s| s.id == id).map(|s| s.caps)
}

/// What the deep memory (docs/adr/0009-deep-memory.md) reads of an agent's sessions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum MemoryRead {
    /// Its transcript on disk: the user's words and the agent's.
    Transcript,
    No,
}

/// How the memory could reach a session of the agent without its asking.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum MemoryPush {
    /// Its hook takes context both at session start and at each prompt.
    StartAndPrompt,
    /// Only at session start.
    Start,
    /// Only at each prompt.
    Prompt,
    No,
}

/// What the deep memory does with one agent. Each value is what a recording proved, as for
/// [`Caps`]: `Transcript` only where a recorded session reads back, `pull` only where
/// a real session called the `vults-memory` server, and `push` only where a real session read
/// what the hook gave it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryCaps {
    pub read: MemoryRead,
    /// It can ask the memory itself, through an MCP entry in its config.
    pub pull: bool,
    pub push: MemoryPush,
}

/// The memory row of a registry agent, by id; None for an id the memory does not know. Every
/// agent Settings lists has one (a test holds it).
pub fn memory_caps(id: &str) -> Option<MemoryCaps> {
    let read = match id {
        // `app/src/session_transcript.rs` reads both today, for `@session`; OpenCode's database is
        // read by `transcript_opencode` (2.5.1's session tables), Hermes' `state.db` by
        // `transcript_hermes` (0.22.5); Qwen Code's chats and Copilot CLI's events by
        // `transcript_qwen` (0.30.3, 1.0.127); Kimi Code's and Factory Droid's by `transcript_kimi`
        // (2.10.1, 1.35.0).
        "claude" | "codex" | "grok" | "antigravity" | "opencode" | "hermes" | "qwen" | "copilot" | "kimi"
        | "droid" => MemoryRead::Transcript,
        // Not recorded here: neither runs with the spike's fake model.
        "cursor" | "gemini" => MemoryRead::No,
        _ => return None,
    };
    Some(MemoryCaps {
        read,
        // Each called `memory_project` from a real session (`claude -p --mcp-config`, `codex exec`
        // with the server in `-c mcp_servers`), 2026-12-14.
        pull: matches!(id, "claude" | "codex"),
        // Each quoted the items its hook gave at a session's start, and at a prompt (`claude -p`,
        // `codex exec` with the user's own trusted hooks), 2026-12-15.
        // Antigravity (`agy -p`) and OpenCode 2 (`opencode run`) quoted an item given at the
        // prompt, 2026-12-15; Hermes' hook is proved only through its plugin loader, not a turn.
        // Qwen Code, Copilot CLI, Kimi Code and Factory Droid sent what their hook gave, at a start
        // and at a prompt, to the spike's model (`SPIKE_CONTEXT`), 2026-12-16.
        push: match id {
            "claude" | "codex" | "qwen" | "copilot" | "kimi" | "droid" => MemoryPush::StartAndPrompt,
            "antigravity" | "opencode" => MemoryPush::Prompt,
            _ => MemoryPush::No,
        },
    })
}
