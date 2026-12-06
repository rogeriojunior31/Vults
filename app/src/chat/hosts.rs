//! Every live conversation state, by who speaks (ARCH-4): each actor's front, the one its window
//! shows, and those replying behind it (R7). Zeca's chat and every specialist's move between front
//! and behind by the same rules, here once. Locks are always taken fronts first, then behind.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use vults_store::conversations::ConversationId;

use super::actor::{ActorId, ChatState};
use super::routing::replying;

#[derive(Debug, Default)]
pub(crate) struct Hosts {
    fronts: Mutex<HashMap<ActorId, ChatState>>,
    behind: Mutex<Vec<(ActorId, ChatState)>>,
}

const BUSY: &str = "Chat is busy.";

impl Hosts {
    /// `actor`'s front, made by `make` the first time it is asked for.
    pub(crate) fn front_or(
        &self,
        actor: &ActorId,
        make: impl FnOnce() -> Result<ChatState, String>,
    ) -> Result<ChatState, String> {
        // A panic while holding the lock must not lose every conversation: the map stays usable.
        let mut fronts = self.fronts.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(state) = fronts.get(actor) {
            return Ok(state.clone());
        }
        let state = make()?;
        fronts.insert(actor.clone(), state.clone());
        Ok(state)
    }

    pub(crate) fn front(&self, actor: &ActorId) -> Option<ChatState> {
        self.fronts
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(actor)
            .cloned()
    }

    pub(crate) fn is_front(&self, actor: &ActorId, state: &ChatState) -> bool {
        self.front(actor).is_some_and(|f| Arc::ptr_eq(&f.0, &state.0))
    }

    /// Every live state of `actor` goes: a deleted specialist leaves nothing to come back to.
    pub(crate) fn forget(&self, actor: &ActorId) {
        self.fronts
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(actor);
        if let Ok(mut behind) = self.behind.lock() {
            behind.retain(|(a, _)| a != actor);
        }
    }

    /// Every live state of the actors `which` takes: their fronts, then those behind.
    pub(crate) fn all(&self, which: impl Fn(&ActorId) -> bool) -> Vec<ChatState> {
        let mut all: Vec<ChatState> = self
            .fronts
            .lock()
            .map(|fronts| {
                fronts
                    .iter()
                    .filter(|(a, _)| which(a))
                    .map(|(_, s)| s.clone())
                    .collect()
            })
            .unwrap_or_default();
        if let Ok(behind) = self.behind.lock() {
            all.extend(behind.iter().filter(|(a, _)| which(a)).map(|(_, s)| s.clone()));
        }
        all
    }

    /// `actor`'s front, ready for another conversation: one replying goes on behind and `fresh`
    /// takes the front. `generation` is the window's, checked against the front first. A first
    /// message not saved yet has no conversation to come back to: it waits.
    pub(crate) fn ready(
        &self,
        actor: &ActorId,
        generation: u32,
        fresh: impl FnOnce(&ChatState) -> Result<ChatState, String>,
    ) -> Result<ChatState, String> {
        let mut fronts = self.fronts.lock().map_err(|_| BUSY)?;
        let front = fronts
            .get(actor)
            .cloned()
            .ok_or("The conversation recipient is unavailable.")?;
        front.check_generation(generation)?;
        if !replying(&front) || front.current().is_none() {
            return Ok(front);
        }
        let fresh = fresh(&front)?;
        fronts.insert(actor.clone(), fresh.clone());
        self.behind.lock().map_err(|_| BUSY)?.push((actor.clone(), front));
        Ok(fresh)
    }

    /// `actor`'s conversation `id`, replying behind, comes back to the front; the front goes
    /// behind if it is replying too.
    pub(crate) fn bring(&self, actor: &ActorId, id: ConversationId) -> Option<ChatState> {
        let mut fronts = self.fronts.lock().ok()?;
        let mut behind = self.behind.lock().ok()?;
        let i = behind
            .iter()
            .position(|(a, s)| a == actor && s.current() == Some(id))?;
        let (_, back) = behind.remove(i);
        if let Some(old) = fronts.insert(actor.clone(), back.clone())
            && replying(&old)
        {
            behind.push((actor.clone(), old));
        }
        Some(back)
    }

    /// The fronts of the actors `which` takes, each with its actor.
    pub(crate) fn fronts(&self, which: impl Fn(&ActorId) -> bool) -> Vec<(ActorId, ChatState)> {
        let fronts = self.fronts.lock().unwrap_or_else(|e| e.into_inner());
        fronts
            .iter()
            .filter(|(a, _)| which(a))
            .map(|(a, s)| (a.clone(), s.clone()))
            .collect()
    }

    /// A state that replies behind `actor`'s front from the start (a resumed turn).
    pub(crate) fn push_behind(&self, actor: &ActorId, state: ChatState) -> Result<(), String> {
        self.behind.lock().map_err(|_| BUSY)?.push((actor.clone(), state));
        Ok(())
    }

    /// A turn behind the front ended: its state goes.
    pub(crate) fn settle(&self, state: &ChatState) {
        if let Ok(mut behind) = self.behind.lock() {
            behind.retain(|(_, s)| !Arc::ptr_eq(&s.0, &state.0));
        }
    }

    /// `actor`'s conversations replying behind, each with whether a card waits on it.
    pub(crate) fn behind(&self, actor: &ActorId) -> Vec<(ConversationId, bool)> {
        self.behind
            .lock()
            .map(|behind| {
                behind
                    .iter()
                    .filter(|(a, s)| a == actor && replying(s))
                    .filter_map(|(_, s)| Some((s.current()?, s.waiting.pending_count() > 0)))
                    .collect()
            })
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use crate::chat::{ChatHost, SpecialistChatState};

    #[test]
    fn zeca_and_a_specialist_share_the_table_but_never_see_each_others() {
        let host = ChatHost::new();
        let specialists = SpecialistChatState::sharing(&host);
        let developer = ActorId::Specialist("developer".into());
        let replying = ChatState::new_with_actor(developer.clone());
        replying
            .mutate_slot(|slot| {
                slot.set_current(Some(ConversationId(7)));
                slot.live.busy = true;
            })
            .unwrap();
        specialists.0.push_behind(&developer, replying.clone()).unwrap();
        assert_eq!(specialists.behind("developer"), vec![(ConversationId(7), false)]);
        assert!(host.running().is_empty());
        assert_eq!(host.all().len(), 1, "only Zeca's own front");
        assert!(specialists.all().iter().any(|s| Arc::ptr_eq(&s.0, &replying.0)));
        // Zeca's conversation 7 is not the specialist's: it cannot be brought to his front.
        assert!(host.bring(ConversationId(7)).is_none());
        host.settle(&replying);
        assert!(specialists.behind("developer").is_empty());
    }
}
