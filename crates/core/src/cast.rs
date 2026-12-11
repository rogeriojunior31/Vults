//! What the birds are drawn as (Settings → Flock → Type): the flock's own vultures, or a drawn cast
//! such as the Vults Warriors. A drawn cast is a folder, `ui/src/character/casts/<id>/`: its
//! `cast.json` (read at build time by `build.rs`) and one sheet per member. The core keeps only what
//! it decides with: which species the flock draws from, whether a project's oldest session is
//! crowned, and the members' look ids (Zeca or a specialist may wear one, a whole figure). Ids are
//! saved in settings and profiles, so they never change.

use serde::{Deserialize, Deserializer, Serialize};

pub(crate) struct Drawn {
    id: &'static str,
    crowns: bool,
    pool: &'static [&'static str],
    /// Each member's look id and species.
    looks: &'static [(&'static str, &'static str)],
    /// Looks it no longer has, and the one in each one's place (none: the bird, bare).
    retired: &'static [(&'static str, Option<&'static str>)],
}

include!(concat!(env!("OUT_DIR"), "/casts.rs"));

/// The cast's id: "vults" for the flock's own birds, else a drawn cast's.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Cast(&'static str);

impl Default for Cast {
    fn default() -> Self {
        Cast::VULTS
    }
}

impl<'de> Deserialize<'de> for Cast {
    /// A cast this build does not have (removed, or from a newer copy) is the vultures.
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        Ok(Cast::parse(&String::deserialize(d)?))
    }
}

impl Cast {
    pub const VULTS: Cast = Cast("vults");

    pub fn parse(id: &str) -> Cast {
        DRAWN
            .iter()
            .find(|d| d.id == id)
            .map_or(Cast::VULTS, |d| Cast(d.id))
    }

    pub fn id(self) -> &'static str {
        self.0
    }

    /// Every cast this build has: the vultures first.
    pub fn all() -> impl Iterator<Item = Cast> {
        std::iter::once(Cast::VULTS).chain(DRAWN.iter().map(|d| Cast(d.id)))
    }

    fn drawn(self) -> Option<&'static Drawn> {
        DRAWN.iter().find(|d| d.id == self.0)
    }

    /// The species the flock draws from: the user's pool for the vultures, a drawn cast's own
    /// members' whatever the pool (a bird with no figure would have nothing to be drawn as).
    pub fn pool(self, flock: super::Flock) -> &'static [&'static str] {
        self.drawn().map_or(flock.pool(), |d| d.pool)
    }

    /// Whether a project's oldest session turns into the king vulture: a bird changing its colours
    /// reads as the same bird; a figure turning into another one does not, unless its cast says so.
    pub fn crowns(self) -> bool {
        self.drawn().is_none_or(|d| d.crowns)
    }

    /// Whether its figures are drawn ones rather than the birds.
    pub fn is_drawn(self) -> bool {
        self.drawn().is_some()
    }
}

/// The look id of a drawn member, if `id` is one (any cast's: a look is worn whatever the Type).
pub fn figure(id: &str) -> Option<&'static str> {
    figures().find(|look| *look == id)
}

/// A look a cast retired (cast.json, "retired"): `Some(Some(look))` for the one in its place,
/// `Some(None)` for its bird bare, `None` if no cast retired it.
pub fn retired(id: &str) -> Option<Option<&'static str>> {
    DRAWN
        .iter()
        .flat_map(|d| d.retired.iter())
        .find(|(old, _)| *old == id)
        .map(|(_, now)| *now)
}

/// Every drawn member's look id.
pub fn figures() -> impl Iterator<Item = &'static str> {
    DRAWN.iter().flat_map(|d| d.looks.iter().map(|(look, _)| *look))
}

#[cfg(test)]
#[path = "cast_tests.rs"]
mod tests;
