//! Zeca's looks: the seasonal ones (a witch hat in October, a Santa hat until Christmas, a party
//! hat at New Year, bunny ears at Easter) and the outfits with no season (sunglasses, the drips).
//! The user picks Auto (the calendar), None, or one look for good. The date comes in from the app
//! as an [`crate::Input::Today`]: the core reads no clock. Ids name the renderer's looks
//! (`design/mascots/zeca/zeca.py`); they are saved in the settings, so they never change.

use std::borrow::Cow;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de::Error as _};

/// A day in the user's own calendar (their time zone, not UTC).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Date {
    pub year: i32,
    pub month: u8,
    pub day: u8,
}

impl Date {
    pub const fn new(year: i32, month: u8, day: u8) -> Self {
        Self { year, month, day }
    }

    /// Days since 1970-01-01 (proleptic Gregorian), to count days across a month's end.
    pub fn days(self) -> i64 {
        let (m, d) = (i64::from(self.month), i64::from(self.day));
        let y = i64::from(self.year) - i64::from(m <= 2);
        let era = y.div_euclid(400);
        let yoe = y - era * 400;
        let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
        era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
    }
}

/// Headwear slot accessories that can be worn alone or paired with one [`Face`] accessory.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Hat {
    WitchHat,
    SantaHat,
    PartyHat,
    BunnyEars,
    WestCoast,
    FittedCap,
    MountainHat,
    Headband,
    Dreads,
    FrontKnot,
    Durag,
    Crown,
    BucketHat,
    Headphones,
}

impl Hat {
    pub const ALL: [Hat; 14] = [
        Hat::WitchHat,
        Hat::SantaHat,
        Hat::PartyHat,
        Hat::BunnyEars,
        Hat::WestCoast,
        Hat::FittedCap,
        Hat::MountainHat,
        Hat::Headband,
        Hat::Dreads,
        Hat::FrontKnot,
        Hat::Durag,
        Hat::Crown,
        Hat::BucketHat,
        Hat::Headphones,
    ];

    pub const fn id(self) -> &'static str {
        match self {
            Hat::WitchHat => "witch-hat",
            Hat::SantaHat => "santa-hat",
            Hat::PartyHat => "party-hat",
            Hat::BunnyEars => "bunny-ears",
            Hat::WestCoast => "west-coast",
            Hat::FittedCap => "fitted-cap",
            Hat::MountainHat => "mountain-hat",
            Hat::Headband => "headband",
            Hat::Dreads => "dreads",
            Hat::FrontKnot => "front-knot",
            Hat::Durag => "durag",
            Hat::Crown => "crown",
            Hat::BucketHat => "bucket-hat",
            Hat::Headphones => "headphones",
        }
    }

    pub fn parse(id: &str) -> Option<Hat> {
        match id {
            "witch-hat" => Some(Hat::WitchHat),
            "santa-hat" => Some(Hat::SantaHat),
            "party-hat" => Some(Hat::PartyHat),
            "bunny-ears" => Some(Hat::BunnyEars),
            "west-coast" => Some(Hat::WestCoast),
            "fitted-cap" => Some(Hat::FittedCap),
            "mountain-hat" => Some(Hat::MountainHat),
            "headband" => Some(Hat::Headband),
            "dreads" => Some(Hat::Dreads),
            "front-knot" => Some(Hat::FrontKnot),
            "durag" => Some(Hat::Durag),
            "crown" => Some(Hat::Crown),
            "bucket-hat" => Some(Hat::BucketHat),
            "headphones" => Some(Hat::Headphones),
            _ => None,
        }
    }

    pub const fn into_outfit(self) -> Outfit {
        Outfit::from_hat(self)
    }
}

/// Face and neck slot accessories that can be worn alone or paired with one [`Hat`] accessory.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Face {
    Sunglasses,
    ClockChain,
    ShutterShades,
    ChromeChain,
    EyePatch,
}

impl Face {
    pub const ALL: [Face; 5] = [
        Face::Sunglasses,
        Face::ClockChain,
        Face::ShutterShades,
        Face::ChromeChain,
        Face::EyePatch,
    ];

    pub const fn id(self) -> &'static str {
        match self {
            Face::Sunglasses => "sunglasses",
            Face::ClockChain => "clock-chain",
            Face::ShutterShades => "shutter-shades",
            Face::ChromeChain => "chrome-chain",
            Face::EyePatch => "eye-patch",
        }
    }

    pub fn parse(id: &str) -> Option<Face> {
        match id {
            "sunglasses" => Some(Face::Sunglasses),
            "clock-chain" => Some(Face::ClockChain),
            "shutter-shades" => Some(Face::ShutterShades),
            "chrome-chain" => Some(Face::ChromeChain),
            "eye-patch" => Some(Face::EyePatch),
            _ => None,
        }
    }

    pub const fn into_outfit(self) -> Outfit {
        Outfit::from_face(self)
    }
}

/// What Zeca wears: the setting's choice. `Auto` follows the calendar; `None` is no look;
/// `Combo(hat, face)` pairs one [`Hat`] accessory with one [`Face`] accessory as `"hat+face"`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Outfit {
    #[default]
    Auto,
    None,
    WitchHat,
    SantaHat,
    PartyHat,
    BunnyEars,
    Sunglasses,
    // The drips, composed of pieces in zeca.py: no calendar window, worn only when picked.
    WestCoast,
    FittedCap,
    MountainHat,
    Headband,
    Dreads,
    FrontKnot,
    Durag,
    Crown,
    BucketHat,
    ClockChain,
    Headphones,
    ShutterShades,
    ChromeChain,
    EyePatch,
    Combo(Hat, Face),
    /// A drawn cast's member (`flock::figure`): the whole figure, nothing to pair it with.
    Figure(&'static str),
}

impl Outfit {
    pub const fn from_hat(hat: Hat) -> Self {
        match hat {
            Hat::WitchHat => Outfit::WitchHat,
            Hat::SantaHat => Outfit::SantaHat,
            Hat::PartyHat => Outfit::PartyHat,
            Hat::BunnyEars => Outfit::BunnyEars,
            Hat::WestCoast => Outfit::WestCoast,
            Hat::FittedCap => Outfit::FittedCap,
            Hat::MountainHat => Outfit::MountainHat,
            Hat::Headband => Outfit::Headband,
            Hat::Dreads => Outfit::Dreads,
            Hat::FrontKnot => Outfit::FrontKnot,
            Hat::Durag => Outfit::Durag,
            Hat::Crown => Outfit::Crown,
            Hat::BucketHat => Outfit::BucketHat,
            Hat::Headphones => Outfit::Headphones,
        }
    }

    pub const fn from_face(face: Face) -> Self {
        match face {
            Face::Sunglasses => Outfit::Sunglasses,
            Face::ClockChain => Outfit::ClockChain,
            Face::ShutterShades => Outfit::ShutterShades,
            Face::ChromeChain => Outfit::ChromeChain,
            Face::EyePatch => Outfit::EyePatch,
        }
    }

    pub const fn combo(hat: Hat, face: Face) -> Self {
        Outfit::Combo(hat, face)
    }

    pub const fn hat(self) -> Option<Hat> {
        match self {
            Outfit::WitchHat => Some(Hat::WitchHat),
            Outfit::SantaHat => Some(Hat::SantaHat),
            Outfit::PartyHat => Some(Hat::PartyHat),
            Outfit::BunnyEars => Some(Hat::BunnyEars),
            Outfit::WestCoast => Some(Hat::WestCoast),
            Outfit::FittedCap => Some(Hat::FittedCap),
            Outfit::MountainHat => Some(Hat::MountainHat),
            Outfit::Headband => Some(Hat::Headband),
            Outfit::Dreads => Some(Hat::Dreads),
            Outfit::FrontKnot => Some(Hat::FrontKnot),
            Outfit::Durag => Some(Hat::Durag),
            Outfit::Crown => Some(Hat::Crown),
            Outfit::BucketHat => Some(Hat::BucketHat),
            Outfit::Headphones => Some(Hat::Headphones),
            Outfit::Combo(hat, _) => Some(hat),
            _ => None,
        }
    }

    pub const fn face(self) -> Option<Face> {
        match self {
            Outfit::Sunglasses => Some(Face::Sunglasses),
            Outfit::ClockChain => Some(Face::ClockChain),
            Outfit::ShutterShades => Some(Face::ShutterShades),
            Outfit::ChromeChain => Some(Face::ChromeChain),
            Outfit::EyePatch => Some(Face::EyePatch),
            Outfit::Combo(_, face) => Some(face),
            _ => None,
        }
    }

    /// Combines two outfits when they fill distinct slots (one hat + one face), or keeps the
    /// remaining accessory when paired with `None`.
    pub fn combine(a: Outfit, b: Outfit) -> Option<Outfit> {
        match (a, b) {
            (Outfit::Auto, _) | (_, Outfit::Auto) => None,
            (Outfit::None, other) | (other, Outfit::None) => Some(other),
            _ => match (a.hat().or_else(|| b.hat()), a.face().or_else(|| b.face())) {
                (Some(hat), Some(face)) if a.hat() != b.hat() && a.face() != b.face() => {
                    Some(Outfit::Combo(hat, face))
                }
                _ => None,
            },
        }
    }

    pub fn id(self) -> Cow<'static, str> {
        match self {
            Outfit::Auto => Cow::Borrowed("auto"),
            Outfit::None => Cow::Borrowed("none"),
            Outfit::Combo(hat, face) => Cow::Owned(format!("{}+{}", hat.id(), face.id())),
            Outfit::Figure(look) => Cow::Borrowed(look),
            other => Cow::Borrowed(
                other
                    .hat()
                    .map(Hat::id)
                    .or_else(|| other.face().map(Face::id))
                    .expect("single look maps to a hat or face id"),
            ),
        }
    }

    pub fn parse(id: &str) -> Option<Outfit> {
        match id {
            "auto" => Some(Outfit::Auto),
            "none" => Some(Outfit::None),
            _ if crate::flock::figure(id).is_some() => crate::flock::figure(id).map(Outfit::Figure),
            // A warrior of the first set, since retired: a profile saved with one keeps its bird, bare.
            "warrior-barbarian" | "warrior-sorcerer" | "warrior-assassin" | "warrior-vanguard" => {
                Some(Outfit::None)
            }
            _ => {
                if let Some((left, right)) = id.split_once('+') {
                    if right.contains('+') {
                        return None;
                    }
                    if let (Some(h), Some(f)) = (Hat::parse(left), Face::parse(right)) {
                        return Some(Outfit::Combo(h, f));
                    }
                    if let (Some(f), Some(h)) = (Face::parse(left), Hat::parse(right)) {
                        return Some(Outfit::Combo(h, f));
                    }
                    None
                } else if let Some(h) = Hat::parse(id) {
                    Some(Outfit::from_hat(h))
                } else {
                    Face::parse(id).map(Outfit::from_face)
                }
            }
        }
    }

    /// The look the calendar gives `date`, if any. The windows do not overlap.
    pub fn seasonal(date: Date) -> Option<Outfit> {
        let Date { month, day, .. } = date;
        match (month, day) {
            (12, 31) | (1, 1..=2) => return Some(Outfit::PartyHat),
            (12, 1..=26) => return Some(Outfit::SantaHat),
            (10, _) | (11, 1) => return Some(Outfit::WitchHat),
            _ => {}
        }
        // Good Friday to Easter Monday.
        let from_easter = date.days() - easter(date.year).days();
        (-2..=1).contains(&from_easter).then_some(Outfit::BunnyEars)
    }

    /// What Zeca wears today: the calendar's look for `Auto` (none until the app says the date),
    /// nothing for `None`, the chosen look otherwise.
    pub fn worn(self, today: Option<Date>) -> Option<Outfit> {
        match self {
            Outfit::Auto => today.and_then(Outfit::seasonal),
            Outfit::None => None,
            look => Some(look),
        }
    }

    /// What the view says he wears. Under a drawn Type, `Auto` stays `Auto` (he is that cast's
    /// figure of his species; a figure wears no seasonal hat) and `None` stays `None` (he keeps his
    /// feathers), so the island can tell the two apart.
    pub fn shown(self, today: Option<Date>, drawn_cast: bool) -> Option<Outfit> {
        if drawn_cast { Some(self) } else { self.worn(today) }
    }
}

impl Serialize for Outfit {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.id())
    }
}

impl<'de> Deserialize<'de> for Outfit {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let raw = String::deserialize(deserializer)?;
        Outfit::parse(&raw).ok_or_else(|| D::Error::custom(format!("unknown outfit: {raw}")))
    }
}

#[cfg(test)]
impl ts_rs::TS for Outfit {
    type WithoutGenerics = Self;
    type OptionInnerType = Self;

    fn name(_: &ts_rs::Config) -> String {
        "Outfit".to_owned()
    }

    fn inline(cfg: &ts_rs::Config) -> String {
        Self::decl_concrete(cfg)
            .strip_prefix("type Outfit = ")
            .and_then(|s| s.strip_suffix(';'))
            .unwrap_or("string")
            .to_owned()
    }

    fn decl(cfg: &ts_rs::Config) -> String {
        Self::decl_concrete(cfg)
    }

    fn decl_concrete(_: &ts_rs::Config) -> String {
        let singles = [
            "auto",
            "none",
            "witch-hat",
            "santa-hat",
            "party-hat",
            "bunny-ears",
            "sunglasses",
            "west-coast",
            "fitted-cap",
            "mountain-hat",
            "headband",
            "dreads",
            "front-knot",
            "durag",
            "crown",
            "bucket-hat",
            "clock-chain",
            "headphones",
            "shutter-shades",
            "chrome-chain",
            "eye-patch",
        ]
        .into_iter()
        .chain(crate::flock::figures())
        .map(|s| format!("{s:?}"))
        .collect::<Vec<_>>()
        .join(" | ");
        let hats = Hat::ALL
            .iter()
            .map(|h| format!("{:?}", h.id()))
            .collect::<Vec<_>>()
            .join(" | ");
        let faces = Face::ALL
            .iter()
            .map(|f| format!("{:?}", f.id()))
            .collect::<Vec<_>>()
            .join(" | ");
        format!("type Outfit = {singles} | `${{{hats}}}+${{{faces}}}`;")
    }
}

/// Easter Sunday of `year` (Gregorian), by the Meeus/Jones/Butcher algorithm.
pub fn easter(year: i32) -> Date {
    let a = year % 19;
    let b = year / 100;
    let c = year % 100;
    let d = b / 4;
    let e = b % 4;
    let f = (b + 8) / 25;
    let g = (b - f + 1) / 3;
    let h = (19 * a + b - d - g + 15) % 30;
    let i = c / 4;
    let k = c % 4;
    let l = (32 + 2 * e + 2 * i - h - k) % 7;
    let m = (a + 11 * h + 22 * l) / 451;
    let n = h + l - 7 * m + 114;
    // n / 31 is 3 or 4, n % 31 + 1 at most 31: both fit a u8.
    Date::new(year, (n / 31) as u8, (n % 31 + 1) as u8)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn on(year: i32, month: u8, day: u8) -> Option<Outfit> {
        Outfit::seasonal(Date::new(year, month, day))
    }

    #[test]
    fn halloween_runs_from_october_1_to_november_1() {
        assert_eq!(on(2026, 9, 30), None);
        assert_eq!(on(2026, 10, 1), Some(Outfit::WitchHat));
        assert_eq!(on(2026, 10, 31), Some(Outfit::WitchHat));
        assert_eq!(on(2026, 11, 1), Some(Outfit::WitchHat));
        assert_eq!(on(2026, 11, 2), None);
    }

    #[test]
    fn christmas_runs_from_december_1_to_26() {
        assert_eq!(on(2026, 11, 30), None);
        assert_eq!(on(2026, 12, 1), Some(Outfit::SantaHat));
        assert_eq!(on(2026, 12, 25), Some(Outfit::SantaHat));
        assert_eq!(on(2026, 12, 26), Some(Outfit::SantaHat));
        assert_eq!(on(2026, 12, 27), None);
    }

    #[test]
    fn new_year_runs_from_december_31_to_january_2() {
        assert_eq!(on(2026, 12, 30), None);
        assert_eq!(on(2026, 12, 31), Some(Outfit::PartyHat));
        assert_eq!(on(2027, 1, 1), Some(Outfit::PartyHat));
        assert_eq!(on(2027, 1, 2), Some(Outfit::PartyHat));
        assert_eq!(on(2027, 1, 3), None);
    }

    #[test]
    fn easter_by_the_computus() {
        let easters = [
            (2000, 4, 23),
            (2008, 3, 23), // early: before the spring equinox's month ends
            (2011, 4, 24),
            (2019, 4, 21),
            (2024, 3, 31),
            (2025, 4, 20),
            (2026, 4, 5),
            (2027, 3, 28),
            (2028, 4, 16),
            (2038, 4, 25), // the latest it can be
            (2285, 3, 22), // the earliest it can be
        ];
        for (y, m, d) in easters {
            assert_eq!(easter(y), Date::new(y, m, d), "{y}");
        }
    }

    #[test]
    fn bunny_ears_from_good_friday_to_easter_monday() {
        // Easter 2026 is April 5.
        assert_eq!(on(2026, 4, 2), None);
        for day in 3..=6 {
            assert_eq!(on(2026, 4, day), Some(Outfit::BunnyEars), "April {day}");
        }
        assert_eq!(on(2026, 4, 7), None);
        // Easter 2027 is March 28.
        assert_eq!(on(2027, 3, 25), None);
        assert_eq!(on(2027, 3, 26), Some(Outfit::BunnyEars));
        assert_eq!(on(2027, 3, 29), Some(Outfit::BunnyEars));
        assert_eq!(on(2027, 3, 30), None);
        // Across a month's end: Easter 2024 is March 31, its Monday April 1.
        assert_eq!(on(2024, 3, 29), Some(Outfit::BunnyEars));
        assert_eq!(on(2024, 4, 1), Some(Outfit::BunnyEars));
        assert_eq!(on(2024, 4, 2), None);
    }

    #[test]
    fn no_look_on_ordinary_days() {
        for (m, d) in [(1, 3), (2, 14), (6, 21), (7, 15), (9, 7)] {
            assert_eq!(on(2026, m, d), None, "{m}/{d}");
        }
    }

    #[test]
    fn days_count_across_years() {
        assert_eq!(Date::new(1970, 1, 1).days(), 0);
        assert_eq!(Date::new(2000, 3, 1).days() - Date::new(2000, 2, 28).days(), 2);
        assert_eq!(Date::new(2027, 1, 1).days() - Date::new(2026, 12, 31).days(), 1);
    }

    #[test]
    fn the_setting_picks_what_is_worn() {
        let halloween = Some(Date::new(2026, 10, 15));
        assert_eq!(Outfit::Auto.worn(halloween), Some(Outfit::WitchHat));
        assert_eq!(Outfit::Auto.worn(Some(Date::new(2026, 7, 15))), None);
        // No date yet: nothing, rather than a guess.
        assert_eq!(Outfit::Auto.worn(None), None);
        assert_eq!(Outfit::None.worn(halloween), None);
        assert_eq!(Outfit::Auto.shown(halloween, true), Some(Outfit::Auto));
        assert_eq!(Outfit::None.shown(halloween, true), Some(Outfit::None));
        assert_eq!(Outfit::Auto.shown(halloween, false), Some(Outfit::WitchHat));
        assert_eq!(Outfit::Sunglasses.worn(halloween), Some(Outfit::Sunglasses));
        assert_eq!(Outfit::Dreads.worn(halloween), Some(Outfit::Dreads));
        assert_eq!(Outfit::SantaHat.worn(None), Some(Outfit::SantaHat));
    }

    #[test]
    fn ids_are_stable() {
        let ids = [
            (Outfit::Auto, "auto"),
            (Outfit::None, "none"),
            (Outfit::WitchHat, "witch-hat"),
            (Outfit::SantaHat, "santa-hat"),
            (Outfit::PartyHat, "party-hat"),
            (Outfit::BunnyEars, "bunny-ears"),
            (Outfit::Sunglasses, "sunglasses"),
            (Outfit::WestCoast, "west-coast"),
            (Outfit::FittedCap, "fitted-cap"),
            (Outfit::MountainHat, "mountain-hat"),
            (Outfit::Headband, "headband"),
            (Outfit::Dreads, "dreads"),
            (Outfit::FrontKnot, "front-knot"),
            (Outfit::Durag, "durag"),
            (Outfit::Crown, "crown"),
            (Outfit::BucketHat, "bucket-hat"),
            (Outfit::ClockChain, "clock-chain"),
            (Outfit::Headphones, "headphones"),
            (Outfit::ShutterShades, "shutter-shades"),
            (Outfit::ChromeChain, "chrome-chain"),
            (Outfit::EyePatch, "eye-patch"),
        ];
        for (outfit, id) in ids {
            assert_eq!(serde_json::to_value(outfit).ok(), Some(serde_json::json!(id)));
            assert_eq!(
                serde_json::from_value::<Outfit>(serde_json::json!(id)).ok(),
                Some(outfit)
            );
        }
        assert!(serde_json::from_value::<Outfit>(serde_json::json!("top-hat")).is_err());
    }

    #[test]
    fn combinable_hat_and_face_round_trip() {
        let combo = Outfit::combo(Hat::Crown, Face::ShutterShades);
        assert_eq!(
            serde_json::to_value(combo).ok(),
            Some(serde_json::json!("crown+shutter-shades"))
        );
        assert_eq!(
            serde_json::from_value::<Outfit>(serde_json::json!("crown+shutter-shades")).ok(),
            Some(combo)
        );
        // Either slot order parses to the canonical (Hat, Face) combo.
        assert_eq!(
            serde_json::from_value::<Outfit>(serde_json::json!("shutter-shades+crown")).ok(),
            Some(combo)
        );
        assert_eq!(
            serde_json::to_value(Outfit::Combo(Hat::WitchHat, Face::Sunglasses)).ok(),
            Some(serde_json::json!("witch-hat+sunglasses"))
        );
        assert_eq!(combo.hat(), Some(Hat::Crown));
        assert_eq!(combo.face(), Some(Face::ShutterShades));
        assert_eq!(combo.worn(None), Some(combo));
        assert_eq!(Outfit::combine(Outfit::Crown, Outfit::ShutterShades), Some(combo));
        assert_eq!(
            Outfit::combine(Outfit::FittedCap, Outfit::None),
            Some(Outfit::FittedCap)
        );
        // Same-slot or invalid combinations are rejected.
        assert_eq!(Outfit::combine(Outfit::Crown, Outfit::WitchHat), None);
        assert_eq!(Outfit::combine(Outfit::Sunglasses, Outfit::EyePatch), None);
        assert_eq!(Outfit::combine(Outfit::Auto, Outfit::Sunglasses), None);
        assert!(serde_json::from_value::<Outfit>(serde_json::json!("crown+witch-hat")).is_err());
        assert!(serde_json::from_value::<Outfit>(serde_json::json!("sunglasses+eye-patch")).is_err());
        assert!(serde_json::from_value::<Outfit>(serde_json::json!("auto+sunglasses")).is_err());
        assert!(serde_json::from_value::<Outfit>(serde_json::json!("crown+")).is_err());
        assert!(serde_json::from_value::<Outfit>(serde_json::json!("crown+sunglasses+eye-patch")).is_err());
    }

    #[test]
    fn every_look_has_one_place_in_the_pickers_groups() {
        use Outfit::*;
        let named = |o: Outfit| match o {
            Auto
            | None
            | WitchHat
            | SantaHat
            | PartyHat
            | BunnyEars
            | Sunglasses
            | WestCoast
            | FittedCap
            | MountainHat
            | Headband
            | Dreads
            | FrontKnot
            | Durag
            | Crown
            | BucketHat
            | ClockChain
            | Headphones
            | ShutterShades
            | ChromeChain
            | EyePatch
            | Combo(_, _) => o,
            // Not Zeca's own: a drawn cast's, in its own picker (`cast.rs`).
            Figure(_) => o,
        };
        let all = [
            Auto,
            None,
            WitchHat,
            SantaHat,
            PartyHat,
            BunnyEars,
            Sunglasses,
            WestCoast,
            FittedCap,
            MountainHat,
            Headband,
            Dreads,
            FrontKnot,
            Durag,
            Crown,
            BucketHat,
            ClockChain,
            Headphones,
            ShutterShades,
            ChromeChain,
            EyePatch,
        ];
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/character/looks.ts");
        let ts = std::fs::read_to_string(path).expect("looks.ts");
        let groups = &ts[ts.find("LOOK_GROUPS").expect("the groups")..];
        for look in all.map(named) {
            let id = serde_json::to_value(look).expect("an id");
            let entry = format!("value: \"{}\"", id.as_str().expect("a string id"));
            assert_eq!(groups.matches(&entry).count(), 1, "{entry} in LOOK_GROUPS");
        }
    }
}
