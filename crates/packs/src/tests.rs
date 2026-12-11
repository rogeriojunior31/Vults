use super::*;

fn manifest(files: &[(&str, &[u8])]) -> String {
    let files: BTreeMap<_, _> = files.iter().map(|(p, b)| (p.to_string(), sha256(b))).collect();
    serde_json::json!({
        "schema": 1, "id": "warriors", "kind": "character", "version": "1.4.0",
        "title": "Vults Warriors", "author": "Vults", "license": "MIT", "files": files,
    })
    .to_string()
}

fn with(field: &str, value: serde_json::Value) -> String {
    let mut m: serde_json::Value = serde_json::from_str(&manifest(&[("cast.json", b"{}")])).expect("json");
    m[field] = value;
    m.to_string()
}

#[test]
fn a_good_manifest_reads_and_its_files_verify() {
    let files: &[(&str, &[u8])] = &[("cast.json", b"{}"), ("knight.json", b"[1]")];
    let m = parse(&manifest(files)).expect("valid");
    assert_eq!((m.id.as_str(), m.kind), ("warriors", Kind::Character));
    let read = |p: &str, _max: u64| files.iter().find(|(q, _)| *q == p).map(|(_, b)| b.to_vec());
    assert_eq!(verify(&m, read).map(|f| f.len()), Ok(m.files.len()));
}

#[test]
fn a_changed_or_missing_file_is_refused() {
    let m = parse(&manifest(&[("cast.json", b"{}"), ("knight.json", b"[1]")])).expect("valid");
    let changed = |p: &str, _max: u64| {
        Some(if p == "knight.json" {
            b"[2]".to_vec()
        } else {
            b"{}".to_vec()
        })
    };
    assert_eq!(verify(&m, changed), Err(Error::Changed("knight.json".into())));
    let missing = |p: &str, _max: u64| (p == "cast.json").then(|| b"{}".to_vec());
    assert_eq!(verify(&m, missing), Err(Error::Missing("knight.json".into())));
}

#[test]
fn a_file_over_the_cap_is_refused() {
    let big = vec![b' '; MAX_FILE as usize + 1];
    let m = parse(&manifest(&[("cast.json", b"{}"), ("big.json", &big)])).expect("valid");
    let read = |p: &str, _max: u64| {
        Some(if p == "big.json" {
            big.clone()
        } else {
            b"{}".to_vec()
        })
    };
    assert_eq!(verify(&m, read), Err(Error::TooBig("big.json".into())));
}

#[test]
fn an_unknown_field_or_kind_is_refused() {
    // A field this build does not know could be a rule it would silently skip.
    assert!(matches!(
        parse(&with("hooks", serde_json::json!(["x"]))),
        Err(Error::Parse(_))
    ));
    assert!(matches!(
        parse(&with("kind", serde_json::json!("script"))),
        Err(Error::Parse(_))
    ));
    assert_eq!(
        parse(&with("schema", serde_json::json!(2))),
        Err(Error::Schema(2))
    );
}

#[test]
fn paths_stay_inside_the_pack() {
    for bad in [
        "../x.json",
        "/etc/passwd",
        "a//b",
        "a/./b",
        ".hidden",
        "a\\b",
        "C:x",
        "a b",
        "",
    ] {
        let text = manifest(&[("cast.json", b"{}"), (bad, b"1")]);
        assert_eq!(parse(&text), Err(Error::Path(bad.into())), "{bad:?}");
    }
    assert!(parse(&manifest(&[("cast.json", b"{}"), ("sheets/knight_2.json", b"1")])).is_ok());
}

#[test]
fn ids_versions_licenses_and_permissions_are_checked() {
    for id in ["Warriors", "a", "-x", "x-", "war riors", "w\u{e4}r"] {
        assert_eq!(
            parse(&with("id", serde_json::json!(id))),
            Err(Error::Id(id.into())),
            "{id}"
        );
    }
    for v in ["1.4", "1.4.0.1", "01.4.0", "1.x.0", "v1.4.0"] {
        assert_eq!(
            parse(&with("version", serde_json::json!(v))),
            Err(Error::Version(v.into())),
            "{v}"
        );
    }
    assert_eq!(
        parse(&with("license", serde_json::json!("GPL-3.0"))),
        Err(Error::License("GPL-3.0".into()))
    );
    assert_eq!(
        parse(&with("permissions", serde_json::json!(["net:example.com"]))),
        Err(Error::Permission("net:example.com".into()))
    );
    assert_eq!(
        parse(&with("title", serde_json::json!(" "))),
        Err(Error::Empty("title"))
    );
}

#[test]
fn a_character_pack_brings_its_cast() {
    assert_eq!(parse(&manifest(&[("knight.json", b"1")])), Err(Error::NoCast));
}

#[test]
fn the_built_in_warriors_fit_a_pack() {
    // The cast the app ships today, described as a pack: proof the caps and rules fit real data.
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../ui/src/character/casts/warriors");
    let mut files: Vec<(String, Vec<u8>)> = std::fs::read_dir(&dir)
        .expect("warriors folder")
        .filter_map(Result::ok)
        .map(|e| {
            (
                e.file_name().to_string_lossy().into_owned(),
                std::fs::read(e.path()).expect("read"),
            )
        })
        .collect();
    files.sort();
    let refs: Vec<(&str, &[u8])> = files.iter().map(|(p, b)| (p.as_str(), b.as_slice())).collect();
    let m = parse(&manifest(&refs)).expect("the warriors as a pack");
    let read = |p: &str, _max: u64| files.iter().find(|(q, _)| q == p).map(|(_, b)| b.clone());
    assert_eq!(verify(&m, read).map(|f| f.len()), Ok(m.files.len()));
}

#[test]
fn a_file_listed_twice_is_refused() {
    let h = sha256(b"{}");
    let text = format!(
        r#"{{"schema":1,"id":"warriors","kind":"character","version":"1.0.0","title":"t","author":"a","license":"MIT","files":{{"cast.json":"{h}","cast.json":"{h}"}}}}"#
    );
    assert!(matches!(parse(&text), Err(Error::Parse(e)) if e.contains("listed twice")));
}

#[test]
fn device_names_trailing_dots_and_clashes_are_refused() {
    for bad in [
        "nul.json",
        "CON",
        "aux.json",
        "com1.json",
        "LPT9.png",
        "knight.",
        "a/b./c.json",
    ] {
        let text = manifest(&[("cast.json", b"{}"), (bad, b"1")]);
        assert_eq!(parse(&text), Err(Error::Path(bad.into())), "{bad:?}");
    }
    assert!(
        parse(&manifest(&[
            ("cast.json", b"{}"),
            ("console.json", b"1"),
            ("com10.json", b"1")
        ]))
        .is_ok()
    );
    assert!(matches!(
        parse(&manifest(&[
            ("cast.json", b"{}"),
            ("Knight.json", b"1"),
            ("knight.json", b"2")
        ])),
        Err(Error::Clash(..))
    ));
    assert!(matches!(
        parse(&manifest(&[
            ("cast.json", b"{}"),
            ("a.json", b"1"),
            ("a.json/b.json", b"2")
        ])),
        Err(Error::Clash(..))
    ));
}

#[test]
fn a_kind_takes_only_its_own_file_types() {
    for bad in [
        "run.sh",
        "x.exe",
        "pack.json",
        "lib.wasm",
        "page.html",
        "notes.md",
    ] {
        let text = manifest(&[("cast.json", b"{}"), (bad, b"1")]);
        assert_eq!(parse(&text), Err(Error::FileType(bad.into())), "{bad:?}");
    }
    assert!(
        parse(&manifest(&[
            ("cast.json", b"{}"),
            ("LICENSE", b"1"),
            ("art/knight.png", b"2")
        ]))
        .is_ok()
    );
}

#[test]
fn names_are_short_and_plain_and_the_manifest_is_capped() {
    assert_eq!(
        parse(&with("title", serde_json::json!("Warriors\u{202e}srorriaW"))),
        Err(Error::Name("title"))
    );
    assert_eq!(
        parse(&with("author", serde_json::json!("a\nb"))),
        Err(Error::Name("author"))
    );
    assert_eq!(
        parse(&with("title", serde_json::json!("x".repeat(81)))),
        Err(Error::Name("title"))
    );
    assert_eq!(parse(&" ".repeat(MAX_MANIFEST + 1)), Err(Error::Manifest));
    assert!(parse(&format!("\u{feff}{}", manifest(&[("cast.json", b"{}")]))).is_ok());
}

#[test]
fn the_reader_is_asked_for_no_more_than_the_caps() {
    let m = parse(&manifest(&[("cast.json", b"{}"), ("knight.json", b"[1]")])).expect("valid");
    let mut asked = Vec::new();
    let read = |p: &str, max: u64| {
        asked.push(max);
        Some(if p == "cast.json" {
            b"{}".to_vec()
        } else {
            b"[1]".to_vec()
        })
    };
    assert!(verify(&m, read).is_ok());
    assert!(asked.iter().all(|&max| max == MAX_FILE));
}
