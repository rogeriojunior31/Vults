//! What the audit log keeps (ADR 0002): who answered a card, how, and
//! on what. `reduce` says it with [`crate::Effect::Audit`] beside every answer; the app writes it to
//! the local database, where rows are never changed and leave only after 90 days.

use serde::Serialize;

/// Longer targets are cut: a whole heredoc is not needed to know what was allowed.
pub const MAX_TARGET: usize = 4096;

/// Who gave the answer.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Actor {
    /// A click (or a key) by the user.
    Human,
    /// The user on a paired phone, by a signed answer (ADR 0002).
    Phone,
    /// One of the user's *Always* rules.
    Rule,
    /// A policy the user wrote and accepted (ADR 0002); the line names its consent.
    Policy,
    /// The full access the user chose for Zeca's chat (ADR 0002).
    #[serde(rename = "full-access")]
    FullAccess,
    /// Accept-edits tier chose for Chat: non-destructive file edits inside the project folder.
    #[serde(rename = "accept-edits")]
    AcceptEdits,
    /// The app itself: the card's time ran out.
    System,
}

/// What the answer did.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Act {
    Allow,
    Deny,
    /// Allowed, and saved as a rule.
    AlwaysAllow,
    /// A plan allowed, and its Claude Code session accepts edits without asking (ADR 0002).
    AllowAcceptingEdits,
    /// A plan's card: no, with what to change (the words are not kept).
    RevisePlan,
    /// Allowed, and the same whole command again until the chat's conversation ends (Z2).
    AllowInConversation,
    /// A question card answered (the answers themselves are not kept).
    Answer,
    /// Sent to the terminal from the card.
    Release,
    /// Nobody answered in time: the terminal asks.
    Expire,
    /// An agent's config or plugin written by the installer.
    ConfigInstall,
    ConfigRemove,
    /// A Zeca chat write to an external connector, including its outcome.
    ExternalWrite,
    /// Full access for a scheduled task changed on a diff click.
    RoutineAccess,
    /// The user cleared the log: the first line after the gap, so the gap shows.
    AuditCleared,
    /// A pack installed from a folder, on the user's click.
    PackInstall,
}

impl Actor {
    pub fn name(self) -> &'static str {
        match self {
            Self::Human => "human",
            Self::Phone => "phone",
            Self::Rule => "rule",
            Self::Policy => "policy",
            Self::FullAccess => "full-access",
            Self::AcceptEdits => "accept-edits",
            Self::System => "system",
        }
    }
}

impl Act {
    pub fn name(self) -> &'static str {
        match self {
            Self::Allow => "allow",
            Self::Deny => "deny",
            Self::AlwaysAllow => "always-allow",
            Self::AllowAcceptingEdits => "allow-accepting-edits",
            Self::RevisePlan => "revise-plan",
            Self::AllowInConversation => "allow-in-conversation",
            Self::Answer => "answer",
            Self::Release => "release",
            Self::Expire => "expire",
            Self::ConfigInstall => "config-install",
            Self::ConfigRemove => "config-remove",
            Self::ExternalWrite => "external-write",
            Self::RoutineAccess => "routine-access",
            Self::AuditCleared => "audit-cleared",
            Self::PackInstall => "pack-install",
        }
    }
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Audit {
    pub actor: Actor,
    pub act: Act,
    /// The agent's name (`claude`, `codex`…).
    pub agent: String,
    /// The project's folder name; empty when the session has none.
    pub project: String,
    pub tool: String,
    /// The exact command or path, secrets redacted, cut at [`MAX_TARGET`].
    pub target: String,
    /// The consent of the policy that answered (`vults_store::ConsentId`); none for anyone else.
    pub consent: Option<i64>,
    /// Where the answered call runs, or the config was written.
    pub machine: crate::MachineId,
}

impl Audit {
    pub fn new(actor: Actor, act: Act, agent: &str, project: &str, tool: &str, target: &str) -> Self {
        let mut target = crate::redact::secrets(target);
        if target.len() > MAX_TARGET {
            let mut cut = MAX_TARGET;
            while !target.is_char_boundary(cut) {
                cut -= 1;
            }
            target.truncate(cut);
            target.push('…');
        }
        Self {
            actor,
            act,
            agent: agent.to_owned(),
            project: project.to_owned(),
            tool: tool.to_owned(),
            target,
            consent: None,
            machine: crate::MachineId::local(),
        }
    }

    /// On that machine; without it, this computer.
    pub fn on(mut self, machine: &crate::MachineId) -> Self {
        self.machine = machine.clone();
        self
    }

    /// Answered by the policy that rests on this consent.
    pub fn by_consent(mut self, consent: i64) -> Self {
        self.consent = Some(consent);
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_acts_name_is_its_wire_name() {
        for act in [
            Act::AlwaysAllow,
            Act::AllowInConversation,
            Act::AuditCleared,
            Act::ExternalWrite,
        ] {
            assert_eq!(serde_json::to_value(act).unwrap(), act.name());
        }
    }

    #[test]
    fn the_target_is_redacted_and_cut() {
        let a = Audit::new(Actor::Human, Act::Allow, "claude", "site", "Bash", "TOKEN=abc ls");
        assert_eq!(a.target, "TOKEN=[redacted] ls");
        let long = "x".repeat(MAX_TARGET + 10);
        let a = Audit::new(Actor::Human, Act::Allow, "claude", "site", "Bash", &long);
        assert_eq!(a.target.chars().count(), MAX_TARGET + 1);
    }
}
