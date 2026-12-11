use super::*;
use crate::looks::{Face, Hat, Outfit};

const CASTS: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/character/casts");

/// Each drawn cast's manifest, as the UI reads it.
fn manifests() -> Vec<serde_json::Value> {
    DRAWN
        .iter()
        .map(|d| {
            let text = std::fs::read_to_string(format!("{CASTS}/{}/cast.json", d.id)).expect("cast.json");
            serde_json::from_str(&text).expect("cast.json parses")
        })
        .collect()
}

/// The clips every drawn figure must have: the island's, then the take-off and the landing.
fn required_clips() -> Vec<String> {
    let lists: serde_json::Value =
        serde_json::from_str(include_str!("../../../ui/src/character/drawn/clips.json"))
            .expect("clips.json parses");
    ["required", "fly"]
        .iter()
        .flat_map(|k| lists[*k].as_array().expect("a list of clips").iter())
        .map(|c| c.as_str().expect("a clip name").to_owned())
        .collect()
}

#[test]
fn every_member_is_a_species_of_the_flock_with_a_sheet_of_every_clip() {
    assert!(!DRAWN.is_empty(), "build.rs found no cast");
    for cast in manifests() {
        let id = cast["id"].as_str().expect("id");
        for m in cast["members"].as_array().expect("members") {
            let (member, species) = (
                m["id"].as_str().expect("id"),
                m["species"].as_str().expect("species"),
            );
            assert!(
                crate::flock::chosen(species).is_some() || species == crate::flock::KING,
                "{id}/{member}: {species}"
            );
            assert!(m["label"].is_string() && m["look"].is_string(), "{id}/{member}");
            let sheet = format!("{CASTS}/{id}/{member}.json");
            let json: serde_json::Value =
                serde_json::from_str(&std::fs::read_to_string(&sheet).unwrap_or_else(|_| panic!("{sheet}")))
                    .expect("sheet json");
            // Every clip the island asks a bird for (ui/src/island/behavior.ts and the scene's
            // reactions), so a step never leaves a figure standing still; doze, wake, court and fed
            // borrow a drawn one (ui/src/character/drawn/sheet.ts). The list is the one the
            // warriors' exporter and checks read (ui/src/character/drawn/clips.json).
            for clip in required_clips() {
                for frames in [&json["clips"], &json["small"]["clips"]] {
                    assert!(
                        frames[clip.as_str()]["frames"]
                            .as_array()
                            .is_some_and(|f| !f.is_empty()),
                        "{id}/{member}: {clip}"
                    );
                }
            }
        }
    }
}

#[test]
fn a_drawn_cast_draws_only_its_members_species_and_redraws_the_flock() {
    use crate::flock::{Flock, redraw};
    for d in DRAWN {
        let cast = Cast::parse(d.id);
        assert_eq!(cast.id(), d.id);
        for id in cast.pool(Flock::Brazil) {
            assert!(d.looks.iter().any(|(_, s)| s == id), "{id} has no figure");
        }
        // Another cast is a new flock: every project draws its bird again.
        let mut breeds = std::collections::BTreeMap::new();
        breeds.insert(crate::ProjectKey::local("/p"), "aura");
        let mut now = Cast::VULTS;
        redraw(&mut now, Cast::VULTS, &mut breeds);
        assert_eq!(breeds.len(), 1);
        redraw(&mut now, cast, &mut breeds);
        assert!(breeds.is_empty() && now == cast);
    }
    assert_eq!(Cast::VULTS.pool(Flock::World), Flock::World.pool());
    // An unknown cast (removed, or saved by a newer copy) is the vultures.
    assert_eq!(
        serde_json::from_value::<Cast>(serde_json::json!("dragons")).ok(),
        Some(Cast::VULTS)
    );
    assert_eq!(
        serde_json::to_value(Cast::VULTS).ok(),
        Some(serde_json::json!("vults"))
    );
}

#[test]
fn an_uncrowned_cast_keeps_each_sessions_figure() {
    use crate::tests::{in_project, visible};
    for d in DRAWN.iter().filter(|d| !d.crowns) {
        let mut s = crate::State::default();
        let t0 = std::time::Instant::now();
        visible(&mut s, crate::Input::SetCast(Cast::parse(d.id)), t0);
        for (i, id) in ["a", "b", "c"].into_iter().enumerate() {
            visible(
                &mut s,
                in_project(id, "api"),
                t0 + std::time::Duration::from_secs(i as u64),
            );
        }
        let view = s.view();
        let bird = view.sessions[0].species;
        // Three sessions of one project: with vultures the oldest would be the king.
        assert!(view.sessions.iter().all(|v| v.species == bird), "{bird}");
        assert!(d.looks.iter().any(|(_, s)| *s == bird));
    }
}

#[test]
fn a_member_is_a_whole_look_that_round_trips() {
    for id in figures() {
        let look = Outfit::Figure(figure(id).expect("figure"));
        assert_eq!(serde_json::to_value(look).ok(), Some(serde_json::json!(id)));
        assert_eq!(
            serde_json::from_value::<Outfit>(serde_json::json!(id)).ok(),
            Some(look)
        );
        assert_eq!((look.hat(), look.face()), (None, None));
        assert_eq!(Outfit::combine(look, Outfit::Sunglasses), None);
        assert!(serde_json::from_value::<Outfit>(serde_json::json!(format!("{id}+sunglasses"))).is_err());
    }
    assert!(serde_json::from_value::<Outfit>(serde_json::json!("warrior-")).is_err());
}

#[test]
fn a_retired_warrior_keeps_its_bird_bare() {
    // The first Warriors had four the second set dropped: a profile saved with one still loads.
    for old in [
        "warrior-barbarian",
        "warrior-sorcerer",
        "warrior-assassin",
        "warrior-vanguard",
    ] {
        assert_eq!(
            serde_json::from_value::<Outfit>(serde_json::json!(old)).ok(),
            Some(Outfit::None)
        );
    }
}

#[test]
fn a_retired_look_is_never_a_hat_or_face() {
    // parse tries retired looks before hats and faces: one sharing an id would hide the hat.
    for d in DRAWN {
        for (old, _) in d.retired {
            assert_eq!((Hat::parse(old), Face::parse(old)), (None, None), "{old}");
        }
    }
}

#[test]
fn a_replaced_warrior_becomes_the_one_in_his_place() {
    // A profile saved with the Brass Mercenary or the Neon Hacker wears the one who took his place.
    for (old, new) in [
        ("warrior-mercenary", "warrior-cardsharp"),
        ("warrior-hacker", "warrior-wing"),
    ] {
        assert!(Outfit::parse(new).is_some());
        assert_eq!(
            serde_json::from_value::<Outfit>(serde_json::json!(old)).ok(),
            Outfit::parse(new)
        );
    }
}
