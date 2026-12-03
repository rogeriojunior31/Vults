//! When Zeca speaks unasked (K1), and what he keeps for the user's return (K2).
//!
//! An unasked line is news that would bring the island forward by itself: the away digest, last
//! week's recap and a connector's alert. The user picks *now* (at most [`PER_HOUR`] lines an hour,
//! none while a full-screen app is in front), *debrief* (kept for their return) or *never*. A line
//! that may not come forward still waits, quietly, where the island shows news: nothing is lost.
//!
//! Cards are never lines: a permission or a question opens the island whatever the budget says,
//! and nothing here answers one (rule 2). The start-up hello is not one either: the user just
//! started the app. Pure: time comes in as `now`, full screen as an input.

use std::collections::{BTreeSet, VecDeque};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::{State, away, i18n, recap};

/// Unasked lines that may come forward in any hour.
pub const PER_HOUR: usize = 4;
pub const WINDOW: Duration = Duration::from_secs(60 * 60);

/// What the user chose in Settings → Zeca.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Speak {
    /// As it happens, within the budget.
    #[default]
    Now,
    /// Kept, and told together when the user is back.
    Debrief,
    /// Never forward by itself; the news still waits in the island.
    Never,
}

/// What becomes of one unasked line.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Verdict {
    /// It comes forward now (the island opens).
    Say,
    /// It waits where the island shows news, without coming forward.
    Quiet,
    /// It is kept for the debrief on return.
    Hold,
}

/// The nightly debrief Zeca's sleep wrote: a model's reading, told once.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Night {
    /// The night's day (`2026-12-02`): saved once told, so it never comes back.
    pub day: String,
    pub text: String,
}

/// What is told on return, until dismissed.
#[derive(Clone, Debug, PartialEq)]
pub struct Debrief {
    /// New for each debrief: a surface shows each one once.
    pub seq: u64,
    pub digest: Option<away::Digest>,
    pub recap: Option<recap::Card>,
    pub night: Option<Night>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Speech {
    pub mode: Speak,
    /// A full-screen app is in front (a game, a video, a presentation): no line comes forward.
    pub full_screen: bool,
    /// When each line of the last [`WINDOW`] came forward, oldest first.
    said: VecDeque<Instant>,
    held_digest: Option<away::Digest>,
    held_recap: Option<recap::Card>,
    /// The last night's debrief, not told yet.
    night: Option<Night>,
    /// The night last told (or dismissed): the same one is not told again.
    told_night: Option<String>,
    /// Alerts that came while no line could come forward: they wait without opening the island.
    quiet_alerts: BTreeSet<u64>,
    pub debrief: Option<Debrief>,
    seq: u64,
}

impl Speech {
    /// Lines that may still come forward in the hour before `now`.
    pub fn left(&self, now: Instant) -> usize {
        let recent = self
            .said
            .iter()
            .filter(|at| now.saturating_duration_since(**at) < WINDOW)
            .count();
        PER_HOUR.saturating_sub(recent)
    }

    /// One unasked line wants to come forward: what becomes of it. A `Say` spends the budget.
    pub fn verdict(&mut self, now: Instant) -> Verdict {
        match self.mode {
            Speak::Never => Verdict::Quiet,
            Speak::Debrief => Verdict::Hold,
            Speak::Now => {
                while self
                    .said
                    .front()
                    .is_some_and(|at| now.saturating_duration_since(*at) >= WINDOW)
                {
                    self.said.pop_front();
                }
                if self.full_screen || self.said.len() >= PER_HOUR {
                    Verdict::Quiet
                } else {
                    self.said.push_back(now);
                    Verdict::Say
                }
            }
        }
    }

    /// Whether an alert may bring the island forward.
    pub fn alert_speaks(&self, seq: u64) -> bool {
        !self.quiet_alerts.contains(&seq)
    }
}

/// The away digest is ready: it comes forward, waits, or joins the debrief.
pub(crate) fn digest(state: &mut State, mut d: away::Digest, now: Instant) {
    match state.speech.verdict(now) {
        Verdict::Say => d.speak = true,
        Verdict::Quiet => d.speak = false,
        Verdict::Hold => {
            state.speech.held_digest = Some(d);
            state.digest = None;
            return;
        }
    }
    state.digest = Some(d);
}

/// Last week's recap is due: as [`digest`].
pub(crate) fn recap(state: &mut State, mut card: recap::Card, now: Instant) {
    match state.speech.verdict(now) {
        Verdict::Say => card.speak = true,
        Verdict::Quiet => card.speak = false,
        Verdict::Hold => {
            state.speech.held_recap = Some(card);
            state.recap_card = None;
            return;
        }
    }
    state.recap_card = Some(card);
}

/// A connector's alert arrived. Held or quiet, it waits in the island without opening it: alerts
/// are live news, replaced by their topic, so the debrief does not copy them.
pub(crate) fn alert(state: &mut State, seq: u64, now: Instant) {
    if state.speech.verdict(now) != Verdict::Say {
        state.speech.quiet_alerts.insert(seq);
    }
    let live: BTreeSet<u64> = state.alerts.iter().map(|a| a.seq).collect();
    state.speech.quiet_alerts.retain(|s| live.contains(s));
}

/// The nightly debrief the app read from Zeca's sleep. An empty text, or a night already told, is
/// nothing to tell.
pub(crate) fn night(state: &mut State, day: String, text: String) {
    let s = &mut state.speech;
    if text.trim().is_empty() || s.told_night.as_deref() >= Some(day.as_str()) {
        return;
    }
    s.night = Some(Night {
        day,
        text: text.trim().to_owned(),
    });
}

/// The user is back (unlocked, or out of Paused): what was held, and last night's debrief, are
/// told together once. With *never*, the night stays in the Nest's memory only.
pub(crate) fn returned(state: &mut State) {
    let s = &mut state.speech;
    let night = if s.mode == Speak::Never {
        None
    } else {
        s.night.take()
    };
    let (digest, recap) = (s.held_digest.take(), s.held_recap.take());
    if digest.is_none() && recap.is_none() && night.is_none() {
        return;
    }
    // A debrief not read yet is folded in: the newer news wins, nothing older is lost.
    let old = s.debrief.take();
    s.seq += 1;
    s.debrief = Some(Debrief {
        seq: s.seq,
        digest: digest.or_else(|| old.as_ref().and_then(|o| o.digest.clone())),
        recap: recap.or_else(|| old.as_ref().and_then(|o| o.recap.clone())),
        night: night.or_else(|| old.and_then(|o| o.night)),
    });
}

/// The debrief read: it goes for good. The recap's Monday and the night's day come back to be
/// saved, so neither is told again after a restart.
pub(crate) fn dismiss(state: &mut State) -> (Option<String>, Option<String>) {
    let Some(d) = state.speech.debrief.take() else {
        return (None, None);
    };
    if let Some(n) = &d.night {
        state.speech.told_night = Some(n.day.clone());
    }
    (d.recap.map(|c| c.monday), d.night.map(|n| n.day))
}

/// The user changed their choice. Leaving *debrief*, what was held waits in the island quietly:
/// a change of mind loses no news.
pub(crate) fn set_mode(state: &mut State, mode: Speak) {
    state.speech.mode = mode;
    if mode == Speak::Debrief {
        return;
    }
    if let Some(mut d) = state.speech.held_digest.take() {
        d.speak = false;
        state.digest = Some(d);
    }
    if let Some(mut c) = state.speech.held_recap.take() {
        c.speak = false;
        state.recap_card = Some(c);
    }
}

/// The debrief as Quick shows it: whole sentences, and the night's text said as Zeca's reading.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DebriefView {
    pub seq: u64,
    /// The held news, each a whole sentence ("While you were away: 2 finished.").
    pub lines: Vec<String>,
    /// Last night's debrief: a model's reading of the days' summaries, in the user's language.
    #[cfg_attr(test, ts(optional = nullable))]
    pub night: Option<String>,
}

pub(crate) fn view(state: &State) -> Option<DebriefView> {
    let d = state.speech.debrief.as_ref()?;
    let mut lines = Vec::new();
    if let Some(g) = &d.digest {
        lines.push(i18n::digest(state.lang, g));
    }
    if let Some(c) = &d.recap {
        lines.push(i18n::recap_card(state.lang, &c.headline));
    }
    Some(DebriefView {
        seq: d.seq,
        lines,
        night: d.night.as_ref().map(|n| n.text.clone()),
    })
}
