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
fn the_built_in_warriors_pack_reads_and_verifies() {
    // The cast the app ships, by its own pack.json: proof the caps and rules fit real data, and that
    // the manifest the exporter wrote pins the files as they are.
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../ui/src/character/casts/warriors");
    let text = std::fs::read_to_string(dir.join("pack.json")).expect("pack.json");
    let m = parse(&text).expect("the warriors' pack.json");
    let read = |p: &str, _max: u64| std::fs::read(dir.join(p)).ok();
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

fn connector_pack(spec: serde_json::Value, permissions: serde_json::Value) -> String {
    serde_json::json!({
        "schema": 1, "id": "forge-notes", "kind": "connector", "version": "1.0.0", "title": "Forge notes",
        "author": "Example", "license": "MIT", "files": {}, "permissions": permissions, "connector": spec,
    })
    .to_string()
}

fn spec() -> serde_json::Value {
    serde_json::json!({
        "base": "https://forge.example/api/v1/", "auth": {"header": "Authorization", "prefix": "token "},
        "interval": 300,
        "lists": [{"id": "notes", "path": "notifications?all=false", "key": "/id", "title": "/subject/title", "label": "Notifications"}]
    })
}

fn perms() -> serde_json::Value {
    serde_json::json!(["net:forge.example", "secret:forge-notes"])
}

#[test]
fn a_connector_pack_reads() {
    let m = parse(&connector_pack(spec(), perms())).expect("valid");
    assert_eq!(m.kind, Kind::Connector);
    assert_eq!(m.connector.expect("spec").lists[0].pages, 1);
}

#[test]
fn a_connector_reaches_only_its_one_https_host() {
    // Each base asks for its own host, so only the base's own rule can refuse it.
    for (base, host) in [
        ("http://forge.example/api/", "forge.example"),
        ("https://localhost/api/", "localhost"),
        ("https://127.0.0.1/api/", "127.0.0.1"),
        ("https://0x7f.1/api/", "0x7f.1"),
        ("https://1.0x7f/api/", "1.0x7f"),
        ("https://[::1]/api/", "[::1]"),
        ("https://app.localhost/api/", "app.localhost"),
        ("https://forge.example:443/api/", "forge.example:443"),
        ("https://Forge.example/api/", "Forge.example"),
        ("https://forge.example/api", "forge.example"),
        ("https://forge.example/../api/", "forge.example"),
        ("https://user@forge.example/api/", "forge.example"),
        ("https://forge/api/", "forge"),
        ("https://localhost./api/", "localhost."),
        ("https://forge.example./api/", "forge.example."),
        ("https://forge.example/?a=/", "forge.example"),
        ("https://forge.example/#/", "forge.example"),
        ("https://forge.example:0/api/", "forge.example:0"),
    ] {
        let mut s = spec();
        s["base"] = serde_json::json!(base);
        let p = serde_json::json!([format!("net:{host}"), "secret:forge-notes"]);
        assert!(
            matches!(parse(&connector_pack(s, p)), Err(Error::Connector(_))),
            "{base}"
        );
    }
    let mut s = spec();
    s["base"] = serde_json::json!("https://forge.example:8443/api/");
    let p = serde_json::json!(["net:forge.example:8443", "secret:forge-notes"]);
    assert!(parse(&connector_pack(s, p)).is_ok());
    for p in [
        serde_json::json!(["net:other.example", "secret:forge-notes"]),
        serde_json::json!(["net:forge.example", "net:other.example", "secret:forge-notes"]),
        serde_json::json!(["net:forge.example"]),
        serde_json::json!(["net:forge.example", "secret:other-pack"]),
        serde_json::json!(["net:forge.example", "secret:forge-notes", "exec:sh"]),
    ] {
        assert!(
            matches!(
                parse(&connector_pack(spec(), p.clone())),
                Err(Error::Connector(_))
            ),
            "{p}"
        );
    }
    let mut open = spec();
    open["auth"] = serde_json::Value::Null;
    assert!(parse(&connector_pack(open, serde_json::json!(["net:forge.example"]))).is_ok());
}

#[test]
fn a_connector_spec_holds_no_way_out() {
    let cases: &[(&str, serde_json::Value)] = &[
        ("path", serde_json::json!("/etc/passwd")),
        ("path", serde_json::json!("../admin")),
        ("path", serde_json::json!("https://evil.example/x")),
        ("path", serde_json::json!("notes#frag")),
        ("key", serde_json::json!("id")),
        ("title", serde_json::json!("")),
        ("pages", serde_json::json!(6)),
        ("label", serde_json::json!("a\nb")),
    ];
    for (field, value) in cases {
        let mut s = spec();
        s["lists"][0][*field] = value.clone();
        assert!(
            matches!(parse(&connector_pack(s, perms())), Err(Error::Connector(_))),
            "{field}: {value}"
        );
    }
    let mut s = spec();
    s["lists"][0]["path"] = serde_json::json!("notes?page=1");
    s["lists"][0]["pages"] = serde_json::json!(2);
    assert!(matches!(
        parse(&connector_pack(s, perms())),
        Err(Error::Connector(_))
    ));
    // 5 pages a minute would be 7 200 requests a day, over the gate's budget.
    let mut s = spec();
    s["interval"] = serde_json::json!(60);
    s["lists"][0]["pages"] = serde_json::json!(5);
    assert!(matches!(
        parse(&connector_pack(s, perms())),
        Err(Error::Connector(_))
    ));
    let mut s = spec();
    s["lists"][0]["label"] = serde_json::json!("Notifications\u{202e}");
    assert!(matches!(
        parse(&connector_pack(s, perms())),
        Err(Error::Connector(_))
    ));
    for (field, value) in [
        ("interval", serde_json::json!(5)),
        ("lists", serde_json::json!([])),
    ] {
        let mut s = spec();
        s[field] = value.clone();
        assert!(
            matches!(parse(&connector_pack(s, perms())), Err(Error::Connector(_))),
            "{field}"
        );
    }
    let mut s = spec();
    s["auth"]["header"] = serde_json::json!("Cookie");
    assert!(matches!(
        parse(&connector_pack(s, perms())),
        Err(Error::Connector(_))
    ));
    let mut s = spec();
    s["lists"][0]["script"] = serde_json::json!("x");
    assert!(matches!(parse(&connector_pack(s, perms())), Err(Error::Parse(_))));
}

#[test]
fn only_a_connector_pack_has_a_spec_and_permissions() {
    let mut text: serde_json::Value = serde_json::from_str(&manifest(&[("cast.json", b"{}")])).expect("json");
    text["connector"] = spec();
    assert!(matches!(parse(&text.to_string()), Err(Error::Connector(_))));
    let mut bare: serde_json::Value = serde_json::from_str(&connector_pack(spec(), perms())).expect("json");
    bare.as_object_mut().expect("object").remove("connector");
    assert!(matches!(parse(&bare.to_string()), Err(Error::Connector(_))));
}

#[test]
fn the_christmas_pack_from_outside_reads_verifies_and_its_cast_checks() {
    // The test pack installed from a folder (design/mascots/natal/export.mjs writes it, outside the app).
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../design/mascots/natal/pack");
    let m = parse(&std::fs::read_to_string(dir.join("pack.json")).expect("pack.json"))
        .expect("natal's pack.json");
    let files =
        verify(&m, |p: &str, _max: u64| std::fs::read(dir.join(p)).ok()).expect("every file as pinned");
    let cast = character::cast(&m, &files["cast.json"]).expect("its cast");
    assert_eq!((cast.id.as_str(), cast.members.len()), ("natal", 3));
    assert!(cast.members.iter().all(|c| c.look == format!("natal-{}", c.id)));
}

#[test]
fn a_cast_that_breaks_the_naming_is_refused() {
    let files: &[(&str, &[u8])] = &[("cast.json", b"{}"), ("snow.json", b"{}")];
    let mut v: serde_json::Value = serde_json::from_str(&manifest(files)).expect("json");
    v["id"] = "frost".into();
    let m = parse(&v.to_string()).expect("valid");
    let good = serde_json::json!({ "id": "frost", "label": "Frost", "icon": "snow", "groups": [{ "id": "a", "label": "A" }],
        "members": [{ "id": "snow", "look": "frost-snow", "species": "papa", "group": "a", "label": "Snow" }] });
    assert!(character::cast(&m, good.to_string().as_bytes()).is_ok());
    let spoiled = |path: &str, value: serde_json::Value| {
        let mut c = good.clone();
        let mut at = &mut c;
        for key in path.split('/') {
            at = match key.parse::<usize>() {
                Ok(i) => &mut at[i],
                Err(_) => &mut at[key],
            };
        }
        *at = value;
        character::cast(&m, c.to_string().as_bytes())
    };
    assert!(
        spoiled("id", "other".into())
            .unwrap_err()
            .contains("not the pack's")
    );
    assert!(
        spoiled("members/0/look", "warrior-knight".into())
            .unwrap_err()
            .contains("its look is")
    );
    assert!(
        spoiled("members/0/id", "ice".into()).is_err(),
        "no sheet ice.json, and its look no longer matches"
    );
    assert!(
        spoiled("members/0/group", "b".into())
            .unwrap_err()
            .contains("group")
    );
    assert!(
        spoiled("members/0/label", "Snow\u{202e}".into())
            .unwrap_err()
            .contains("plain")
    );
    assert!(spoiled("icon", "ice".into()).unwrap_err().contains("icon"));
    assert!(
        spoiled("members/0/extra", true.into())
            .unwrap_err()
            .contains("unknown field")
    );
    assert!(
        spoiled("members", serde_json::json!([]))
            .unwrap_err()
            .contains("members")
    );
}
