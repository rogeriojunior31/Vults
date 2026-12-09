// Every drawn cast (ui/src/character/casts/<id>/cast.json) as a static table, so a new cast needs
// no Rust: its folder is enough. The core only keeps what it decides with: the cast's id, whether
// its oldest session is crowned, and each member's look id and species.
use std::path::Path;

fn main() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../ui/src/character/casts");
    println!("cargo:rerun-if-changed={}", root.display());
    let mut dirs: Vec<_> = std::fs::read_dir(&root)
        .map(|r| {
            r.filter_map(Result::ok)
                .map(|e| e.path())
                .filter(|p| p.join("cast.json").is_file())
                .collect()
        })
        .unwrap_or_default();
    dirs.sort();
    let mut out = String::from("pub(crate) static DRAWN: &[Drawn] = &[\n");
    for dir in dirs {
        let file = dir.join("cast.json");
        println!("cargo:rerun-if-changed={}", file.display());
        let text = std::fs::read_to_string(&file).expect("cast.json");
        let cast: serde_json::Value =
            serde_json::from_str(&text).unwrap_or_else(|e| panic!("{}: {e}", file.display()));
        let s = |v: &serde_json::Value, k: &str| {
            v[k].as_str()
                .unwrap_or_else(|| panic!("{}: no {k}", file.display()))
                .to_owned()
        };
        let members = cast["members"]
            .as_array()
            .unwrap_or_else(|| panic!("{}: no members", file.display()));
        let mut pool: Vec<String> = Vec::new();
        let mut looks = String::new();
        for m in members {
            let species = s(m, "species");
            if !pool.contains(&species) {
                pool.push(species.clone());
            }
            looks.push_str(&format!("({:?}, {species:?}), ", s(m, "look")));
        }
        out.push_str(&format!(
            "    Drawn {{ id: {:?}, crowns: {}, pool: &{pool:?}, looks: &[{looks}] }},\n",
            s(&cast, "id"),
            cast["crowns"].as_bool().unwrap_or(false),
        ));
    }
    out.push_str("];\n");
    let dest = Path::new(&std::env::var("OUT_DIR").expect("OUT_DIR")).join("casts.rs");
    std::fs::write(dest, out).expect("casts.rs");
}
