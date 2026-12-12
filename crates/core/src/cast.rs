//! What the birds are drawn as (Settings → Flock → Type): the flock's own vultures, or a drawn cast
//! such as the Vults Warriors. A drawn cast is a folder, `ui/src/character/casts/<id>/`: its
//! `cast.json` (read at build time by `build.rs`) and one sheet per member. The core keeps only what
//! it decides with: which species the flock draws from, whether a project's oldest session is
//! crowned, and the members' look ids (Zeca or a specialist may wear one, a whole figure). Ids are
//! saved in settings and profiles, so they never change.

use std::sync::RwLock;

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

/// Casts from packs the user installed (app/src/packs.rs), registered before the settings are read
/// so a saved Type or look finds its cast. A process-wide table, like DRAWN: `Cast` and
/// `Outfit::Figure` hold `&'static str`, so each one's ids are leaked once, when it is registered
/// (a cast is registered once a run; an install adds one).
static USER: RwLock<Vec<&'static Drawn>> = RwLock::new(Vec::new());

/// The drawn cast `id`: the built-in table first, the user's lock taken only on a miss (this runs
/// per session in `view` and `reduce`).
fn drawn_cast(id: &str) -> Option<&'static Drawn> {
    DRAWN.iter().find(|d| d.id == id).or_else(|| {
        let user = USER.read().unwrap_or_else(std::sync::PoisonError::into_inner);
        user.iter().copied().find(|d| d.id == id)
    })
}

/// Every drawn cast: the built-in ones, then the user's.
fn every() -> Vec<&'static Drawn> {
    let user = USER.read().unwrap_or_else(std::sync::PoisonError::into_inner);
    DRAWN.iter().chain(user.iter().copied()).collect()
}

/// A cast from a pack: its id, whether it crowns, and each member's look and species.
#[derive(Debug)]
pub struct UserCast<'a> {
    pub id: &'a str,
    pub crowns: bool,
    pub looks: &'a [(String, String)],
}

/// Whether a pack's cast can join: a species the flock has for each member, and no id or look
/// that is already the birds', a built-in cast's, a hat or face, or another pack's (ids are saved
/// in settings and profiles: one would answer for two). The same cast again (a reload) may.
pub fn check(c: &UserCast) -> Result<(), String> {
    let others: Vec<_> = every()
        .into_iter()
        .filter(|d| d.id != c.id || DRAWN.iter().any(|b| b.id == d.id))
        .collect();
    if c.id == Cast::VULTS.0 || others.iter().any(|d| d.id == c.id) {
        return Err(format!("the cast {:?} is already the app's", c.id));
    }
    for (look, species) in c.looks {
        if crate::flock::chosen(species).is_none() && species != crate::flock::KING {
            return Err(format!("{look}: {species:?} is not a species of the flock"));
        }
        let taken = others
            .iter()
            .any(|d| d.looks.iter().any(|(l, _)| l == look) || d.retired.iter().any(|(l, _)| l == look))
            || look == "auto"
            || look == "none"
            || crate::looks::Hat::parse(look).is_some()
            || crate::looks::Face::parse(look).is_some();
        if taken || c.looks.iter().filter(|(l, _)| l == look).count() > 1 {
            return Err(format!("the look {look:?} is already taken"));
        }
    }
    if c.looks.is_empty() {
        return Err("a cast has members".into());
    }
    Ok(())
}

/// Adds a pack's cast, once `check` holds; the same id again replaces it.
pub fn register(c: &UserCast) -> Result<Cast, String> {
    check(c)?;
    let leak = |s: &str| -> &'static str { Box::leak(s.to_owned().into_boxed_str()) };
    let mut pool: Vec<&'static str> = Vec::new();
    let looks: Vec<(&'static str, &'static str)> = c
        .looks
        .iter()
        .map(|(l, s)| {
            let s = crate::flock::chosen(s).unwrap_or(crate::flock::KING);
            if !pool.contains(&s) {
                pool.push(s);
            }
            (leak(l), s)
        })
        .collect();
    let drawn: &'static Drawn = Box::leak(Box::new(Drawn {
        id: leak(c.id),
        crowns: c.crowns,
        pool: Box::leak(pool.into_boxed_slice()),
        looks: Box::leak(looks.into_boxed_slice()),
        retired: &[],
    }));
    let mut user = USER.write().unwrap_or_else(std::sync::PoisonError::into_inner);
    user.retain(|d| d.id != c.id);
    user.push(drawn);
    Ok(Cast(drawn.id))
}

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
        drawn_cast(id).map_or(Cast::VULTS, |d| Cast(d.id))
    }

    pub fn id(self) -> &'static str {
        self.0
    }

    /// Every cast this build has: the vultures first.
    pub fn all() -> impl Iterator<Item = Cast> {
        std::iter::once(Cast::VULTS).chain(every().into_iter().map(|d| Cast(d.id)))
    }

    fn drawn(self) -> Option<&'static Drawn> {
        drawn_cast(self.0)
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
    built_in_figures()
        .find(|look| *look == id)
        .or_else(|| figures().find(|look| *look == id))
}

/// A look a cast retired (cast.json, "retired"): `Some(Some(look))` for the one in its place,
/// `Some(None)` for its bird bare, `None` if no cast retired it.
pub fn retired(id: &str) -> Option<Option<&'static str>> {
    every()
        .into_iter()
        .flat_map(|d| d.retired.iter())
        .find(|(old, _)| *old == id)
        .map(|(_, now)| *now)
}

/// The built-in casts' look ids: what this build knows by name (`ui/src/view.gen.ts`'s type).
pub fn built_in_figures() -> impl Iterator<Item = &'static str> {
    DRAWN.iter().flat_map(|d| d.looks.iter().map(|(look, _)| *look))
}

/// Every drawn member's look id, a pack's too.
pub fn figures() -> impl Iterator<Item = &'static str> {
    every()
        .into_iter()
        .flat_map(|d| d.looks.iter().map(|(look, _)| *look))
}

#[cfg(test)]
#[path = "cast_tests.rs"]
mod tests;
