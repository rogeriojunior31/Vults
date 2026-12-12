//! Which vulture each session's bird is. A project's sessions are one flock, and one breed: the
//! species its folder draws from the pool the user chose (Brazil's vultures by default), the same
//! at every start. The projects on the wire take different species while the pool has some left,
//! and a project keeps its species while any of its sessions lives. A session with no folder yet
//! draws by its own id and the season, a number the app picks at start-up. The king vulture comes
//! by role (the oldest of a flock of three or more), so it stays rare. The user may choose a
//! project's species from every one but the king's (`ProjectPrefs::species`): it wins over the
//! draw, and the drawn flocks keep clear of it. Ids name the renderer's species
//! (`ui/src/character/flock/species.ts`).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::{ProjectKey, ProjectPrefs, Session, SessionKey};

/// Brazil's vultures, the king aside.
pub const POOL: [&str; 4] = ["atratus", "aura", "burrovianus", "melambrotus"];
/// The vultures of the Americas: Brazil's, and the two condors.
const AMERICAS: [&str; 6] = [
    "atratus",
    "aura",
    "burrovianus",
    "melambrotus",
    "vultur",
    "gymnogyps",
];
/// Every vulture in the world, the king aside.
const WORLD: [&str; 22] = [
    "atratus",
    "aura",
    "burrovianus",
    "melambrotus",
    "vultur",
    "gymnogyps",
    "neophron",
    "gypaetus",
    "gypohierax",
    "necrosyrtes",
    "gyps-fulvus",
    "gyps-rueppelli",
    "gyps-coprotheres",
    "gyps-himalayensis",
    "gyps-africanus",
    "gyps-indicus",
    "gyps-tenuirostris",
    "gyps-bengalensis",
    "aegypius",
    "torgos",
    "sarcogyps",
    "trigonoceps",
];

/// Where the flock draws from: the user's choice in the settings.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Flock {
    #[default]
    Brazil,
    Americas,
    World,
}

impl Flock {
    pub fn pool(self) -> &'static [&'static str] {
        match self {
            Flock::Brazil => &POOL,
            Flock::Americas => &AMERICAS,
            Flock::World => &WORLD,
        }
    }
}
#[path = "cast.rs"]
mod cast;
pub use cast::{
    Cast, UserCast, built_in_figures, check as check_cast, figure, figures, register as register_cast,
    retired,
};

/// Another pool, or another cast in place of vultures, is a new flock: every project draws again.
pub fn redraw<T: PartialEq>(
    now: &mut T,
    next: T,
    breeds: &mut BTreeMap<ProjectKey, &'static str>,
) -> Vec<crate::Effect> {
    if *now != next {
        breeds.clear();
    }
    *now = next;
    Vec::new()
}

/// The king vulture: the oldest session of a project with at least `KING_FLOCK` sessions. The
/// crown stays with it however the sessions take turns at the front.
pub const KING: &str = "papa";
pub const KING_FLOCK: usize = 3;

/// FNV-1a over the season and the session id: stable for a session, new with each season.
fn hash(season: u64, id: &str) -> u64 {
    season
        .to_le_bytes()
        .iter()
        .chain(id.as_bytes())
        .fold(0xcbf2_9ce4_8422_2325, |h, b| {
            (h ^ u64::from(*b)).wrapping_mul(0x100_0000_01b3)
        })
}

/// The splitmix64 finalizer. FNV's low bits depend only on the inputs' low bits, so `% 4` on the
/// raw hash would give every set of sessions just four flocks, whatever the season.
fn mix(mut z: u64) -> u64 {
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

/// The species a session draws from a pool, before any role.
pub fn drawn(pool: &[&'static str], season: u64, id: &str) -> &'static str {
    pool[(mix(hash(season, id)) % pool.len() as u64) as usize]
}

/// The flock a session belongs to: its project, a folder on its machine. None before a folder is
/// seen.
pub fn flock_of(s: &Session) -> Option<ProjectKey> {
    s.project_key().filter(|project| !project.folder.is_empty())
}

/// A species the user may choose for a project: any but the king's, which stays a role.
pub fn chosen(id: &str) -> Option<&'static str> {
    WORLD.iter().copied().find(|s| *s == id)
}

/// The species chosen for a project, when it is one ([`chosen`]).
fn chosen_for(projects: &BTreeMap<ProjectKey, ProjectPrefs>, project: &ProjectKey) -> Option<&'static str> {
    projects.get(project)?.species.as_deref().and_then(chosen)
}

/// The breed a folder draws from a pool: the same at every start.
pub fn breed(pool: &[&'static str], folder: &str) -> &'static str {
    drawn(pool, 0, folder)
}

/// Brings each drawn flock's species up to date with the sessions on the wire: a flock that left
/// forgets its own, one whose species left the pool draws again, and a new one takes its breed,
/// or the next species of the pool no flock has while there is one. Flocks that arrived first
/// choose first; a flock never changes species while it lives. A flock whose species the user
/// chose draws nothing, and the others keep clear of it.
pub fn keep<'a>(
    breeds: &mut BTreeMap<ProjectKey, &'static str>,
    pool: &[&'static str],
    projects: &BTreeMap<ProjectKey, ProjectPrefs>,
    sessions: impl IntoIterator<Item = &'a Session>,
) {
    let mut arrived: BTreeMap<ProjectKey, std::time::Instant> = BTreeMap::new();
    for s in sessions {
        if let Some(project) = flock_of(s) {
            let first = arrived.entry(project).or_insert(s.started);
            *first = (*first).min(s.started);
        }
    }
    let picked: Vec<&'static str> = arrived
        .keys()
        .filter_map(|project| chosen_for(projects, project))
        .collect();
    arrived.retain(|project, _| chosen_for(projects, project).is_none());
    breeds.retain(|project, species| arrived.contains_key(project) && pool.contains(species));
    let mut new: Vec<(ProjectKey, std::time::Instant)> = arrived
        .into_iter()
        .filter(|(project, _)| !breeds.contains_key(project))
        .collect();
    new.sort_by(|(a, a_first), (b, b_first)| (a_first, a).cmp(&(b_first, b)));
    for (project, _) in new {
        let drawn = breed(pool, &project.folder);
        let start = pool.iter().position(|s| *s == drawn).unwrap_or(0);
        let free = (0..pool.len())
            .map(|i| pool[(start + i) % pool.len()])
            .find(|s| !breeds.values().chain(&picked).any(|taken| taken == s));
        breeds.insert(project, free.unwrap_or(drawn));
    }
}

/// Every session's species: the one chosen for its project, else its flock's breed (`breeds`,
/// from [`keep`]), or, with no folder yet, its own draw.
pub fn species<'a>(
    pool: &[&'static str],
    season: u64,
    breeds: &BTreeMap<ProjectKey, &'static str>,
    projects: &BTreeMap<ProjectKey, ProjectPrefs>,
    sessions: impl IntoIterator<Item = &'a Session>,
    crowns: bool,
) -> BTreeMap<&'a SessionKey, &'static str> {
    let mut out = BTreeMap::new();
    let mut flocks: BTreeMap<ProjectKey, Vec<&Session>> = BTreeMap::new();
    for s in sessions {
        let project = flock_of(s);
        let own = || drawn(pool, season, &s.key.session_id);
        out.insert(
            &s.key,
            project
                .as_ref()
                .and_then(|p| chosen_for(projects, p).or_else(|| breeds.get(p).copied()))
                .unwrap_or_else(own),
        );
        if let Some(project) = project {
            flocks.entry(project).or_default().push(s);
        }
    }
    for group in flocks.values().filter(|g| crowns && g.len() >= KING_FLOCK) {
        if let Some(oldest) = group.iter().min_by_key(|s| (s.started, &s.key)) {
            out.insert(&oldest.key, KING);
        }
    }
    out
}
