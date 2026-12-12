//! A character pack's `cast.json`: the cast's name, its groups and its members, read strictly. What
//! only the core can say (a species it knows, a look no other cast wears) is the core's
//! (`vults_core::cast::register`); this is the shape and the naming every pack follows.
use serde::Deserialize;

use crate::{Manifest, is_hidden_mark};

/// Members in a cast, at most: each is a sheet the app reads and keeps.
pub const MAX_MEMBERS: usize = 32;
const MAX_GROUPS: usize = 8;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Cast {
    /// The pack's id: one cast a pack, named by it.
    pub id: String,
    /// Its name in the Type list, as the pack writes it (no catalog translates it).
    pub label: String,
    /// The member whose face stands for the cast.
    #[serde(default)]
    pub icon: Option<String>,
    /// Whether a project's oldest session is crowned (turns into the king vulture).
    #[serde(default)]
    pub crowns: bool,
    #[serde(default)]
    pub groups: Vec<Group>,
    pub members: Vec<Member>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Group {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Member {
    /// Its sheet is `<id>.json`.
    pub id: String,
    /// `<pack id>-<member id>`: saved in settings and profiles, so two packs never share one.
    pub look: String,
    /// The flock species it stands for.
    pub species: String,
    #[serde(default)]
    pub group: Option<String>,
    pub label: String,
}

/// Reads a character pack's `cast.json` (as `verify` returned it) and checks it against its
/// manifest: the cast is the pack's, each member's look is `<pack>-<member>` and its sheet is a
/// file of the pack. A built-in cast's `retired` list is not a field here: a pack from outside
/// never decides what another cast's saved looks become.
pub fn cast(m: &Manifest, bytes: &[u8]) -> Result<Cast, String> {
    let text = std::str::from_utf8(bytes).map_err(|_| "cast.json is not UTF-8".to_string())?;
    let c: Cast =
        serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| format!("cast.json: {e}"))?;
    if c.id != m.id {
        return Err(format!("cast.json is {:?}, not the pack's {:?}", c.id, m.id));
    }
    if !plain(&c.label, 40) {
        return Err("cast.json: its label is a short plain name".into());
    }
    if c.members.is_empty() || c.members.len() > MAX_MEMBERS {
        return Err(format!("cast.json: 1 to {MAX_MEMBERS} members"));
    }
    if c.groups.len() > MAX_GROUPS {
        return Err(format!("cast.json: at most {MAX_GROUPS} groups"));
    }
    for (i, g) in c.groups.iter().enumerate() {
        if !is_name(&g.id) || !plain(&g.label, 40) || c.groups[..i].iter().any(|o| o.id == g.id) {
            return Err(format!("cast.json: group {:?}", g.id));
        }
    }
    for (i, member) in c.members.iter().enumerate() {
        let bad = |why: &str| Err(format!("cast.json: member {:?}: {why}", member.id));
        if !is_name(&member.id) || c.members[..i].iter().any(|o| o.id == member.id) {
            return bad("its id is lower-case letters, digits and dashes, once");
        }
        if member.look != format!("{}-{}", m.id, member.id) {
            return bad(&format!("its look is {:?}", format!("{}-{}", m.id, member.id)));
        }
        if !m.files.contains_key(&format!("{}.json", member.id)) {
            return bad("its sheet is not a file of the pack");
        }
        if !plain(&member.label, 80) {
            return bad("its label is a short plain name");
        }
        if member
            .group
            .as_ref()
            .is_some_and(|g| !c.groups.iter().any(|o| &o.id == g))
        {
            return bad("its group is not one of the cast's");
        }
        if !is_name(&member.species) {
            return bad("its species is not a species id");
        }
    }
    if c.icon
        .as_ref()
        .is_some_and(|i| !c.members.iter().any(|o| &o.id == i))
    {
        return Err("cast.json: its icon is not a member".into());
    }
    Ok(c)
}

/// An id inside a cast: lower-case letters, digits and dashes, 1 to 24.
fn is_name(s: &str) -> bool {
    (1..=24).contains(&s.len())
        && s.bytes().all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'))
        && !s.starts_with('-')
        && !s.ends_with('-')
}

fn plain(s: &str, max: usize) -> bool {
    !s.trim().is_empty() && s.chars().count() <= max && !s.chars().any(is_hidden_mark)
}
