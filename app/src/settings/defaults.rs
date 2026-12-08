//! Defaults of settings fields read by serde (`#[serde(default = "...")]`) and `Settings::default`.

pub(super) fn zeca_species() -> String {
    "atratus".into()
}

pub(super) fn api_provider() -> String {
    "anthropic".into()
}

pub(super) fn volume() -> u8 {
    50
}

pub(super) fn fold_after() -> u32 {
    15
}
