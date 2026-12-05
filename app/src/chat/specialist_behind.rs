//! A specialist's conversations replying behind the one shown (R7, as Zeca's): opening or
//! starting another moves a replying one behind, where its turn goes on; opening it again brings
//! it back as it is. Locks are always taken fronts first, then behind.

use std::sync::Arc;

use vults_store::conversations::ConversationId;

use super::actor::{ChatState, SpecialistChatState};
use super::history_ops::{LineView, Opened, opened_specialist};
use super::routing::replying;
use super::specialist_defaults::{profile_access_key, snapshot_revision};
use super::specialist_ops::ScheduleOriginView;

impl SpecialistChatState {
    /// Every live specialist state: each profile's front, then those replying behind.
    pub(crate) fn all(&self) -> Vec<ChatState> {
        let mut all: Vec<ChatState> = self
            .0
            .lock()
            .map(|fronts| fronts.values().cloned().collect())
            .unwrap_or_default();
        if let Ok(behind) = self.1.lock() {
            all.extend(behind.iter().map(|(_, state)| state.clone()));
        }
        all
    }

    pub(crate) fn is_front(&self, profile: &str, state: &ChatState) -> bool {
        self.0
            .lock()
            .is_ok_and(|fronts| fronts.get(profile).is_some_and(|f| Arc::ptr_eq(&f.0, &state.0)))
    }

    /// `profile`'s front, ready for another conversation: one replying goes on behind it and a
    /// fresh state takes the front. A first message not saved yet has nothing to come back to.
    pub(crate) fn ready(&self, profile: &str, generation: u32) -> Result<ChatState, String> {
        let mut fronts = self.0.lock().map_err(|_| "Specialist Chat is busy.")?;
        let front = fronts
            .get(profile)
            .cloned()
            .ok_or("The conversation recipient is unavailable.")?;
        front.check_generation(generation)?;
        if !replying(&front) || front.current().is_none() {
            return Ok(front);
        }
        let snapshot = front
            .profile()?
            .ok_or("The conversation recipient is unavailable.")?;
        let fresh = ChatState::specialist(&snapshot)?;
        fronts.insert(profile.to_owned(), fresh.clone());
        self.1
            .lock()
            .map_err(|_| "Specialist Chat is busy.")?
            .push((profile.to_owned(), front));
        Ok(fresh)
    }

    /// `profile`'s conversation `id`, replying behind, comes back to the front; the front goes
    /// behind if it is replying too.
    pub(crate) fn bring(&self, profile: &str, id: ConversationId) -> Option<ChatState> {
        let mut fronts = self.0.lock().ok()?;
        let mut behind = self.1.lock().ok()?;
        let i = behind
            .iter()
            .position(|(p, s)| p == profile && s.current() == Some(id))?;
        let (_, back) = behind.remove(i);
        if let Some(old) = fronts.insert(profile.to_owned(), back.clone())
            && replying(&old)
        {
            behind.push((profile.to_owned(), old));
        }
        Some(back)
    }

    /// A turn behind the front ended: its state goes.
    pub(crate) fn settle(&self, state: &ChatState) {
        if let Ok(mut behind) = self.1.lock() {
            behind.retain(|(_, s)| !Arc::ptr_eq(&s.0, &state.0));
        }
    }

    /// `profile`'s conversations replying behind, each with whether a card waits on it.
    pub(crate) fn behind(&self, profile: &str) -> Vec<(ConversationId, bool)> {
        self.1
            .lock()
            .map(|behind| {
                behind
                    .iter()
                    .filter(|(p, s)| p == profile && replying(s))
                    .filter_map(|(_, s)| Some((s.current()?, s.waiting.pending_count() > 0)))
                    .collect()
            })
            .unwrap_or_default()
    }
}

/// `state`'s conversation as the chat shows it, its reply so far included while one runs.
pub(crate) async fn specialist_opened(state: &ChatState, profile: &str) -> Result<Option<Opened>, String> {
    let (generation, id, live) = state.read_slot(|slot| {
        (
            slot.generation,
            slot.current,
            (
                slot.live.busy,
                slot.live.tools,
                slot.live.started,
                slot.live.sent.clone(),
                slot.live.text.clone(),
                slot.live.outside.clone(),
                slot.live.activity.clone(),
                slot.live.permissions.clone(),
            ),
        )
    })?;
    let Some(id) = id else {
        return Ok(None);
    };
    let (busy, tools, started, sent, text, outside, activity, permissions) = live;
    let (c, lines, schedule_origin) = super::store(move |s| {
        Ok((
            s.conversation(id)?,
            s.conversation_messages(id)?,
            s.conversation_schedule_origin(id.0)?,
        ))
    })
    .await?;
    let Some(c) = c.filter(|c| {
        c.profile
            .as_ref()
            .is_some_and(|p| profile_access_key(p) == profile)
    }) else {
        return Ok(None);
    };
    let pinned = c.profile.as_ref().expect("filtered specialist conversation");
    let profile_title = pinned.title.clone();
    let profile_revision = snapshot_revision(pinned);
    let mut opened = opened_specialist(c, lines, started).ok_or("That conversation's engine is unknown.")?;
    opened.profile_title = Some(profile_title);
    opened.profile_revision = Some(profile_revision);
    opened.schedule_origin = schedule_origin.map(ScheduleOriginView::from);
    if busy {
        if let Some((text, files)) = sent
            && !opened
                .lines
                .last()
                .is_some_and(|l| l.who == "you" && l.text == text)
        {
            opened.lines.push(LineView {
                who: "you".into(),
                text,
                files,
                ms: None,
                provider: None,
            });
        }
        opened.busy = true;
        opened.tools = tools;
        opened.partial = text;
        opened.activity = activity;
        opened.waiting = state.waiting.shown();
        for waiting in &mut opened.waiting {
            if let Some(detail) = permissions.get(&waiting.id) {
                waiting.detail = detail.clone();
            }
            waiting.detail.outside.clone_from(&outside);
        }
    }
    state.check_generation(generation)?;
    opened.generation = generation;
    Ok(Some(opened))
}

#[cfg(test)]
mod tests {
    use super::*;
    use vults_store::profiles::{Snapshot, Source};

    fn profile() -> Snapshot {
        Snapshot {
            source: Source::Preset {
                id: "developer".into(),
                revision: 1,
            },
            title: "Developer".into(),
            about: "About".into(),
            instructions: "PINNED".into(),
            species: "atratus".into(),
            look: "none".into(),
            skills: Vec::new(),
        }
    }

    fn replying_in(state: &ChatState, id: i64) {
        state
            .mutate_slot(|slot| {
                slot.set_current(Some(ConversationId(id)));
                slot.live.busy = true;
            })
            .unwrap();
    }

    #[test]
    fn a_replying_specialist_goes_behind_and_comes_back() {
        let specialists = SpecialistChatState::default();
        let first = specialists.runtime("developer", &profile()).unwrap();
        // Idle, the front stays the front.
        assert!(Arc::ptr_eq(
            &specialists.ready("developer", first.generation()).unwrap().0,
            &first.0
        ));
        replying_in(&first, 7);
        let fresh = specialists.ready("developer", first.generation()).unwrap();
        assert!(!Arc::ptr_eq(&fresh.0, &first.0));
        assert!(specialists.is_front("developer", &fresh));
        assert!(!specialists.is_front("developer", &first));
        assert_eq!(specialists.behind("developer"), vec![(ConversationId(7), false)]);
        assert!(specialists.behind("reviewer").is_empty());
        assert_eq!(specialists.all().len(), 2);
        // Opened again, it is the front; the idle fresh one goes.
        let back = specialists.bring("developer", ConversationId(7)).unwrap();
        assert!(Arc::ptr_eq(&back.0, &first.0));
        assert!(specialists.behind("developer").is_empty());
        // Behind again, its turn ends there: it goes.
        replying_in(&fresh, 8);
        specialists
            .0
            .lock()
            .unwrap()
            .insert("developer".into(), fresh.clone());
        specialists
            .1
            .lock()
            .unwrap()
            .push(("developer".into(), first.clone()));
        specialists.settle(&first);
        assert!(specialists.behind("developer").is_empty());
    }
}
