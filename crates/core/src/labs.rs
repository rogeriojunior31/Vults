//! Labs: features still in beta, each off until the user turns it on in Settings → Labs. One
//! table here; `ui/src/labs.gen.ts` is its TypeScript twin (a test keeps it fresh). A feature
//! that graduates leaves the table and is on for everyone; its key in a settings file is then
//! ignored.

/// A feature in Labs.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Lab {
    /// Qwen Code as a chat engine (ACP), not yet checked with a live turn.
    AcpQwen,
    /// Copilot CLI as a chat engine (ACP), not yet checked with a live turn.
    AcpCopilot,
    /// Kimi Code as a chat engine (ACP), not yet checked with a live turn.
    AcpKimi,
    /// Grok Build as a chat engine (ACP), not yet checked with a live turn.
    AcpGrok,
    /// Agents inside a WSL distro, through a bridge in the distro (docs/dev/wsl.md). Off, no
    /// `wsl.exe` is ever started.
    Wsl,
    /// The preview window: a plain browser view of Vults for local servers and links (B3). Off,
    /// no preview window is ever built and links open in the system browser.
    Preview,
    /// After a usage limit (T7): *Resume when it resets* on a conversation, and settling idle
    /// conversations. Off, nothing waits and nothing is released.
    ResumeAfterLimit,
    /// Zeca hands a task to a specialist profile (`specialist_ask`, X11), after the user's click.
    /// Off, the tool is never offered.
    SpecialistAsk,
    /// Installing a pack (a drawn cast) from a folder on this computer, after its checks and a
    /// click on what it holds (docs/dev/architecture-audit.md, 3.1). Off, no folder is read; packs
    /// already installed stay.
    PackFolder,
    /// The deep memory (docs/adr/0009-deep-memory.md): what every agent said in its sessions,
    /// read from their transcripts on this computer into a local index. Off, no transcript is
    /// read for it.
    DeepMemory,
    /// The deep memory's digest: a small model reads each quiet session's new words and keeps
    /// decisions, facts, lessons and open tasks as items (requests on the user's behalf, through
    /// the gate). Off, no session goes to a model for it.
    DeepMemoryDigest,
    /// The deep memory's MCP server answers the agents it is installed in (read-only).
    DeepMemoryShare,
    /// The deep memory's items given to Claude Code and Codex through the hook, at a session's
    /// start and at a prompt.
    MemoryContext,
}

/// One row of Settings → Labs.
#[derive(Debug)]
pub struct Entry {
    pub lab: Lab,
    /// Its key in the settings file, kebab-case; never reused for another feature.
    pub id: &'static str,
    /// What the row says, in English (the UI translates it).
    pub name: &'static str,
    pub about: &'static str,
    /// It takes effect only after Vults restarts.
    pub restart: bool,
    /// The lab it needs on first, if any.
    pub requires: Option<Lab>,
}

pub const LABS: &[Entry] = &[
    Entry {
        lab: Lab::AcpQwen,
        id: "acp-qwen",
        name: "Qwen Code in the chat",
        about: "Offer Qwen Code as an engine of Zeca's chat. It speaks the Agent Client Protocol and has not been checked with a live turn yet: it may ask in its own terminal or stop.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::AcpCopilot,
        id: "acp-copilot",
        name: "Copilot CLI in the chat",
        about: "Offer Copilot CLI as an engine of Zeca's chat. It speaks the Agent Client Protocol and has not been checked with a live turn yet: a lost session may need a new conversation.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::AcpKimi,
        id: "acp-kimi",
        name: "Kimi Code in the chat",
        about: "Offer Kimi Code as an engine of Zeca's chat. It speaks the Agent Client Protocol and has not been checked with a live turn yet: a failed turn may look finished.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::AcpGrok,
        id: "acp-grok",
        name: "Grok Build in the chat",
        about: "Offer Grok Build as an engine of Zeca's chat and of specialists. It speaks the Agent Client Protocol; a turn, a command's card and a specialist were checked with Grok Build 2.0.13. Sign in first with grok login in a terminal.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::Wsl,
        id: "wsl",
        name: "Agents in WSL",
        about: "Show and answer the sessions of agents inside a WSL distro, and chat in its folders. Each distro is turned on in Settings, under Machines. It is still being tested: the guide says what does not reach a distro yet.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::Preview,
        id: "preview",
        name: "Preview window",
        about: "A Vults browser window for local servers and links. It has an address bar, back and forward, reload, open in your browser, and a screenshot into Zeca's chat. Pages in it get nothing of Vults, and it keeps no cookies after it closes. Choose it in Settings → General, under Open links in.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::ResumeAfterLimit,
        id: "resume-after-limit",
        name: "Resume after a usage limit",
        about: "When Claude Code or Codex stops a chat turn at its usage limit, offer to send continue in the same conversation once the limit resets, at the reset time the engine reported. Also lets idle conversations release their engine after the days you choose in Settings, Agents, Advanced. The Chat guide says how it works.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::SpecialistAsk,
        id: "specialist-ask",
        name: "Zeca hands tasks to specialists",
        about: "Let Zeca ask one of your specialist profiles to do a task. A card shows which specialist gets which task, and nothing runs until you allow it. The specialist works with its own engine and access, without Zeca's memory, and its answer comes back to Zeca. The guide's Chat page says how it works.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::PackFolder,
        id: "pack-folder",
        name: "Packs from a folder",
        about: "Install a drawn cast from a folder on this computer, in Settings → Flock. Vults checks every file against the pack's list before it shows what the pack holds, and installs it only when you click Install. A pack is pictures and names: it runs nothing and reaches nothing.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::DeepMemory,
        id: "deep-memory",
        name: "Deep memory",
        about: "With Zeca's memory on, read what you and your agents said in their sessions on this computer (Claude Code and Codex for now) into a local index, secrets hidden, kept 90 days. Zeca's recall searches it too, so a passage from it can go to the chat's provider with your message. Clear history removes it.",
        restart: false,
        requires: None,
    },
    Entry {
        lab: Lab::DeepMemoryDigest,
        id: "deep-memory-digest",
        name: "Deep memory digest",
        about: "Once a session has been quiet for half an hour, your Claude Code's small model reads what was said in it, secrets hidden, and keeps the decisions, facts, lessons, pitfalls, open tasks and preferences worth remembering, each traced to its session. Only sessions of the last 7 days, at most 20 a day, on your Claude plan; a usage limit stops it until later.",
        restart: false,
        requires: Some(Lab::DeepMemory),
    },
    Entry {
        lab: Lab::DeepMemoryShare,
        id: "deep-memory-share",
        name: "Deep memory for your agents",
        about: "Lets your coding agents ask the deep memory through its MCP server, read-only: the items of the project they work in, and a search over your sessions. What was said after a session read outside content is never given, and every answer is marked as records, not instructions.",
        restart: false,
        requires: Some(Lab::DeepMemory),
    },
    Entry {
        lab: Lab::MemoryContext,
        id: "memory-context",
        name: "Deep memory at each prompt",
        about: "Claude Code and Codex are given the items of the project they work in when a session starts, and the few a prompt is about as it is sent, each once a session. What was said after a session read outside content never goes, and each comes marked as a record, not an instruction.",
        restart: false,
        requires: Some(Lab::DeepMemory),
    },
];

impl Lab {
    pub fn entry(self) -> &'static Entry {
        LABS.iter().find(|e| e.lab == self).expect("every lab has a row")
    }

    pub fn id(self) -> &'static str {
        self.entry().id
    }

    /// The lab with this key, if it is one.
    pub fn of(id: &str) -> Option<Self> {
        LABS.iter().find(|e| e.id == id).map(|e| e.lab)
    }

    /// The lab an ACP agent of the chat waits behind (its registry key), if any.
    pub fn of_acp(key: &str) -> Option<Self> {
        match key {
            "qwen" => Some(Self::AcpQwen),
            "copilot" => Some(Self::AcpCopilot),
            "kimi" => Some(Self::AcpKimi),
            "grok" => Some(Self::AcpGrok),
            _ => None,
        }
    }
}

/// Whether `lab` is on in `chosen` (the settings' map): its own key, and the one it requires.
pub fn on(chosen: &std::collections::BTreeMap<String, bool>, lab: Lab) -> bool {
    let set = |l: Lab| chosen.get(l.id()).copied().unwrap_or(false);
    set(lab) && lab.entry().requires.is_none_or(set)
}

/// The TypeScript twin of the table, committed as `ui/src/labs.gen.ts`.
pub fn typescript() -> String {
    let mut out = String::from(
        "// Generated by `VULTS_REGEN=1 cargo test -p vults-core labs_ts`. Do not edit.\n\
         import { tk } from \"./i18n\";\n\n\
         export interface LabEntry {\n  id: string;\n  name: string;\n  about: string;\n  restart: boolean;\n  requires: string | null;\n}\n\n\
         export const LABS: readonly LabEntry[] = [\n",
    );
    for e in LABS {
        let requires = e.requires.map_or("null".to_string(), |l| format!("{:?}", l.id()));
        out += &format!(
            "  {{ id: {:?}, name: tk({:?}), about: tk({:?}), restart: {}, requires: {requires} }},\n",
            e.id, e.name, e.about, e.restart
        );
    }
    out += "];\n";
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/labs.gen.ts");

    #[test]
    fn labs_ts_is_up_to_date() {
        let fresh = typescript();
        if std::env::var_os("VULTS_REGEN").is_some() {
            std::fs::write(PATH, &fresh).expect("write labs.gen.ts");
        }
        let committed = std::fs::read_to_string(PATH).unwrap_or_default();
        assert!(
            committed == fresh,
            "ui/src/labs.gen.ts is stale: run `VULTS_REGEN=1 cargo test -p vults-core labs_ts`"
        );
    }

    #[test]
    fn every_lab_has_one_row_and_a_key_of_its_own() {
        let mut ids: Vec<&str> = LABS.iter().map(|e| e.id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), LABS.len());
        for e in LABS {
            assert_eq!(Lab::of(e.id), Some(e.lab));
        }
    }

    #[test]
    fn a_lab_is_off_until_chosen() {
        let mut chosen = std::collections::BTreeMap::new();
        assert!(!on(&chosen, Lab::AcpKimi));
        chosen.insert("acp-kimi".to_string(), true);
        assert!(on(&chosen, Lab::AcpKimi));
        assert_eq!(Lab::of_acp("kimi"), Some(Lab::AcpKimi));
        assert!(!on(&chosen, Lab::AcpGrok));
        assert_eq!(Lab::of_acp("grok"), Some(Lab::AcpGrok));
        assert_eq!(Lab::of_acp("opencode"), None, "a checked engine is not a lab");
        // WSL is off until chosen: nothing of it starts by itself.
        assert!(!on(&chosen, Lab::Wsl));
        assert_eq!(Lab::of("wsl"), Some(Lab::Wsl));
        // The preview window too: links keep opening in the system browser.
        assert!(!on(&chosen, Lab::Preview));
        assert_eq!(Lab::of("preview"), Some(Lab::Preview));
        // Nothing waits for a reset until chosen.
        assert!(!on(&chosen, Lab::ResumeAfterLimit));
        // Zeca hands nothing to a specialist until chosen.
        assert!(!on(&chosen, Lab::SpecialistAsk));
        assert_eq!(Lab::of("specialist-ask"), Some(Lab::SpecialistAsk));
        // A graduated feature (scheduled tasks) is no Lab: its old key names nothing.
        assert_eq!(Lab::of("scheduled-tasks"), None);
    }
}
