//! The Vults Warriors: a specialist drawn as an armed figure of its species instead of a bird
//! (`ui/src/character/warriors/`). One is a whole look, never paired with a hat or a face, and
//! only a specialist wears one. Its id is saved in the profile, so it never changes.

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Warrior {
    Knight,
    Pyromancer,
    Hunter,
    Cleric,
    Barbarian,
    Sorcerer,
    Assassin,
    Vanguard,
}

impl Warrior {
    pub const ALL: [Warrior; 8] = [
        Warrior::Knight,
        Warrior::Pyromancer,
        Warrior::Hunter,
        Warrior::Cleric,
        Warrior::Barbarian,
        Warrior::Sorcerer,
        Warrior::Assassin,
        Warrior::Vanguard,
    ];

    pub const fn id(self) -> &'static str {
        match self {
            Warrior::Knight => "warrior-knight",
            Warrior::Pyromancer => "warrior-pyromancer",
            Warrior::Hunter => "warrior-hunter",
            Warrior::Cleric => "warrior-cleric",
            Warrior::Barbarian => "warrior-barbarian",
            Warrior::Sorcerer => "warrior-sorcerer",
            Warrior::Assassin => "warrior-assassin",
            Warrior::Vanguard => "warrior-vanguard",
        }
    }

    pub fn parse(id: &str) -> Option<Warrior> {
        Warrior::ALL.into_iter().find(|w| w.id() == id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::looks::Outfit;

    #[test]
    fn a_warrior_is_a_whole_look_that_round_trips() {
        for w in Warrior::ALL {
            let look = Outfit::Warrior(w);
            assert_eq!(serde_json::to_value(look).ok(), Some(serde_json::json!(w.id())));
            assert_eq!(
                serde_json::from_value::<Outfit>(serde_json::json!(w.id())).ok(),
                Some(look)
            );
            assert_eq!((look.hat(), look.face()), (None, None));
            assert_eq!(Outfit::combine(look, Outfit::Sunglasses), None);
        }
        assert!(serde_json::from_value::<Outfit>(serde_json::json!("warrior-")).is_err());
        assert!(serde_json::from_value::<Outfit>(serde_json::json!("warrior-knight+sunglasses")).is_err());
    }

    #[test]
    fn every_warrior_has_a_sheet() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../ui/src/character/warriors/index.ts"
        );
        let ts = std::fs::read_to_string(path).expect("warriors/index.ts");
        for w in Warrior::ALL {
            let id = w.id().trim_start_matches("warrior-");
            assert!(ts.contains(&format!("{{ id: \"{id}\"")), "{id} in WARRIORS");
        }
    }
}
