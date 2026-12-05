//! A specialist's conversations replying behind the one shown (R7, as Zeca's): opening or
//! starting another moves a replying one behind, where its turn goes on; opening it again brings
//! it back as it is. Locks are always taken fronts first, then behind.

use vults_store::conversations::ConversationId;

use super::actor::{ActorId, ChatState, SpecialistChatState};
use super::history_ops::{LineView, Opened, opened_specialist};
use super::specialist_defaults::{profile_access_key, snapshot_revision};
use super::specialist_ops::ScheduleOriginView;

fn key(profile: &str) -> ActorId {
    ActorId::Specialist(profile.to_owned())
}

impl SpecialistChatState {
    /// Every live specialist state: each profile's front, then those replying behind.
    pub(crate) fn all(&self) -> Vec<ChatState> {
        self.0.all(|a| matches!(a, ActorId::Specialist(_)))
    }

    pub(crate) fn is_front(&self, profile: &str, state: &ChatState) -> bool {
        self.0.is_front(&key(profile), state)
    }

    /// `profile`'s front, ready for another conversation: a fresh one keeps the pinned profile.
    pub(crate) fn ready(&self, profile: &str, generation: u32) -> Result<ChatState, String> {
        self.0.ready(&key(profile), generation, |front| {
            let snapshot = front
                .profile()?
                .ok_or("The conversation recipient is unavailable.")?;
            ChatState::specialist(&snapshot)
        })
    }

    pub(crate) fn bring(&self, profile: &str, id: ConversationId) -> Option<ChatState> {
        self.0.bring(&key(profile), id)
    }

    pub(crate) fn settle(&self, state: &ChatState) {
        self.0.settle(state);
    }

    /// `profile`'s conversations replying behind, each with whether a card waits on it.
    pub(crate) fn behind(&self, profile: &str) -> Vec<(ConversationId, bool)> {
        self.0.behind(&key(profile))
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
    use std::sync::Arc;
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
        specialists
            .0
            .push_behind(&key("developer"), first.clone())
            .unwrap();
        assert_eq!(specialists.behind("developer"), vec![(ConversationId(7), false)]);
        specialists.settle(&first);
        assert!(specialists.behind("developer").is_empty());
    }
}
