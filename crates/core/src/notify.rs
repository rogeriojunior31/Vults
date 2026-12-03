//! Desktop notifications: what to tell the user when the island is out of sight. Only by the panel
//! (*Panel*): at the top of the screen (*Island*, *Quiet*) the island already shows it all, a card
//! opens it with its sound, and a notification would only say it twice. Pure:
//! [`Notifier::update`] compares what the state calls for with what is already shown, and the app
//! only sends the changes.
//!
//! A notification can only bring the island up ([`open`]); it never answers a card (ADR 0002).

use std::collections::BTreeMap;
use std::time::Duration;

use crate::{AgentKind, Intent, Pending, Presence, SessionKey, State, Status, i18n};

/// The attention ladder (C4): a card still waiting this long sounds again on the island…
pub const REMIND_FROM: Duration = Duration::from_secs(45);
/// …and again this often, until the hook gives up (`protocol::limits::SERVER_DECISION_TIMEOUT`).
pub const REMIND_EVERY: Duration = Duration::from_secs(30);

/// The reminders a card has earned after waiting this long: none before [`REMIND_FROM`].
pub fn reminders(waited: Duration) -> u32 {
    match waited.checked_sub(REMIND_FROM) {
        None => 0,
        Some(past) => 1 + (past.as_secs() / REMIND_EVERY.as_secs()) as u32,
    }
}

/// When, after a card is acknowledged, its ladder climbs: each reminder, within the card's life.
/// The app wakes the core at each, so the steps come on time.
pub fn ladder() -> Vec<Duration> {
    let life = vults_protocol::limits::SERVER_DECISION_TIMEOUT;
    let mut steps = Vec::new();
    let mut at = REMIND_FROM;
    while at < life {
        steps.push(at);
        at += REMIND_EVERY;
    }
    steps
}

/// Longest body, in characters: a notification is a glance, the island holds the rest.
const MAX_BODY: usize = 160;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// A permission or a question card waits for the user.
    NeedsYou,
    Finished,
    Failed,
    /// Working with no news for `silence::LOUD_AFTER`.
    Silent,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Notice {
    pub kind: Kind,
    /// Plain text.
    pub title: String,
    /// Plain text, maybe empty.
    pub body: String,
}

/// One notification per session at most: a newer one replaces it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Change {
    Show { session: SessionKey, notice: Notice },
    Withdraw { session: SessionKey },
}

/// What the user chose. The preset is the state's: only *Panel* shows any.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Prefs {
    /// Settings → General → Notifications.
    pub on: bool,
}

/// What is on the desktop now, per session.
#[derive(Debug, Default)]
pub struct Notifier {
    shown: BTreeMap<SessionKey, Notice>,
    /// News (finished, failed) that came while notifications were off or the app was paused:
    /// old by the time they are back on, so it is not raised then.
    missed: BTreeMap<SessionKey, Notice>,
}

impl Notifier {
    /// The sessions whose news was held back (paused, off, do not disturb), for the digest.
    pub fn missed(&self) -> Vec<SessionKey> {
        self.missed.keys().cloned().collect()
    }

    /// The changes that bring the desktop in line with `state`. A card answered, a session back
    /// at work or gone, notifications switched off, or the island back at the top withdraw what
    /// was shown.
    pub fn update(&mut self, state: &State, prefs: Prefs) -> Vec<Change> {
        let all = wanted(state);
        let wanted = if matches!(state.presence, Presence::Island | Presence::Quiet) {
            // On screen already. What is going on now is not held back for later either.
            self.missed.retain(|k, n| all.get(k) == Some(n));
            BTreeMap::new()
        } else if prefs.on && state.presence != Presence::Paused {
            self.missed.retain(|k, n| all.get(k) == Some(n));
            // Do not disturb holds back the news for a while (old by the time it ends); a card
            // still notifies, as it still opens the island with its sound (ADR 0006).
            if state.dnd_until.is_some() {
                self.missed.extend(
                    all.iter()
                        .filter(|(_, n)| n.kind != Kind::NeedsYou)
                        .map(|(k, n)| (k.clone(), n.clone())),
                );
            }
            let missed = &self.missed;
            all.into_iter()
                .filter(|(k, n)| missed.get(k) != Some(n))
                .collect()
        } else {
            self.missed = all
                .into_iter()
                .filter(|(_, n)| n.kind != Kind::NeedsYou)
                .collect();
            BTreeMap::new()
        };
        let mut changes: Vec<Change> = self
            .shown
            .keys()
            .filter(|k| !wanted.contains_key(*k))
            .map(|k| Change::Withdraw { session: k.clone() })
            .collect();
        changes.extend(
            wanted
                .iter()
                .filter(|(k, n)| self.shown.get(*k) != Some(*n))
                .map(|(k, n)| Change::Show {
                    session: k.clone(),
                    notice: n.clone(),
                }),
        );
        self.shown = wanted;
        changes
    }
}

/// A click on a notification: that session in front, and the island up (the app's part). The
/// only thing a notification does; a card's own session is in front anyway.
pub fn open(session: &SessionKey) -> Intent {
    Intent::Focus {
        session: Some(session.clone()),
    }
}

fn wanted(state: &State) -> BTreeMap<SessionKey, Notice> {
    let mut all: BTreeMap<SessionKey, Notice> = state
        .sessions
        .values()
        .filter_map(|s| {
            // A muted or hidden project tells nothing at rest; its waiting card is still news
            // (ADR 0006: no preference leaves a card unseen).
            if !state.visible(s) {
                return None;
            }
            // A specialist's end is told by its news below once its bird leaves; one whose chat
            // the user was looking at is no news at all (S9).
            if let Some(p) = &s.specialist
                && (p.seen || crate::specialist::in_view(state, &p.profile) || s.status == Status::Finished)
            {
                return None;
            }
            let quiet = state.prefs(s).mute;
            let who = s
                .specialist
                .as_ref()
                .map_or_else(|| who(state.lang, &s.key, &s.project), |p| p.name.clone());
            let card = state.pending.iter().find(|p| p.session == s.key && !p.skipped);
            let (kind, body) = match (card, s.status) {
                (Some(p), _) => (Kind::NeedsYou, ask(p)),
                (None, Status::Finished) if !quiet => (Kind::Finished, s.note.clone().unwrap_or_default()),
                (None, Status::Failed) if !quiet => (Kind::Failed, s.note.clone().unwrap_or_default()),
                (None, Status::Working) if !quiet && s.watch.level == Some(crate::silence::Silence::Loud) => {
                    (Kind::Silent, i18n::silent_body(state.lang).to_string())
                }
                _ => return None,
            };
            let notice = Notice {
                kind,
                title: i18n::notice_title(state.lang, kind, &who),
                body: clip(&body),
            };
            Some((s.key.clone(), notice))
        })
        .collect();
    // A specialist's finished run, until its chat is seen or it runs again: its bird left after a
    // few seconds, the news did not.
    for news in state.specialist_news.values() {
        let kind = Kind::Finished;
        all.insert(
            news.key.clone(),
            Notice {
                kind,
                title: i18n::notice_title(state.lang, kind, &news.name),
                body: String::new(),
            },
        );
    }
    all
}

/// What the card asks: the question, or the agent's words for the action, or what it would run.
fn ask(p: &Pending) -> String {
    match p.questions.first() {
        Some(q) => q.question.clone(),
        None => p.ask.description.clone().unwrap_or_else(|| p.target.clone()),
    }
}

/// The project, or the agent when the session has no folder.
fn who(lang: i18n::Lang, key: &SessionKey, project: &str) -> String {
    if !project.is_empty() {
        return project.to_string();
    }
    match key.agent {
        AgentKind::Claude => "Claude Code".into(),
        AgentKind::Codex => "Codex".into(),
        AgentKind::OpenCode => "OpenCode".into(),
        AgentKind::Qwen => "Qwen Code".into(),
        AgentKind::Copilot => "Copilot CLI".into(),
        AgentKind::Other => match key.session_id.split_once('/') {
            Some((name, _)) if !name.is_empty() => name.into(),
            _ => i18n::some_agent(lang).into(),
        },
    }
}

/// One line, cut at [`MAX_BODY`] characters.
fn clip(text: &str) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.chars().count() <= MAX_BODY {
        return line;
    }
    let mut cut: String = line.chars().take(MAX_BODY - 1).collect();
    cut.push('…');
    cut
}
