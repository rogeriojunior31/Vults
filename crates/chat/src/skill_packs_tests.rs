use super::*;

#[test]
fn the_catalog_is_pinned_and_safe_to_write() {
    let mut names = std::collections::HashSet::new();
    for pack in PACKS {
        assert_eq!(pack.commit.len(), 40, "{}", pack.id);
        assert!(pack.commit.bytes().all(|b| b.is_ascii_hexdigit()));
        for file in pack.files() {
            assert_eq!(file.sha256.len(), 64, "{}", file.path);
            assert!(!file.path.contains("..") && !file.path.starts_with('/'));
            assert!(
                file.path.ends_with(".md") || matches!(file.path, "LICENSE" | "NOTICE"),
                "text only: {}",
                file.path
            );
        }
        for skill in pack.skills {
            assert!(names.insert(skill.name), "one name across packs: {}", skill.name);
            assert!(skill.text.path.ends_with(&format!("{}/SKILL.md", skill.name)));
            assert!(skill.files.len() <= 8);
        }
        assert_eq!(pack.license == "Apache-2.0", pack.notice.is_some(), "{}", pack.id);
    }
    assert!(pack("caveman").is_some() && pack("nope").is_none());
}

#[test]
fn a_file_must_have_its_hash() {
    let file = f(
        "x.md",
        "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
    assert_eq!(verify(file, b"hello".to_vec()).unwrap(), "hello");
    assert_eq!(verify(file, b"hello!".to_vec()), Err("mismatch".into()));
}

#[test]
fn a_skill_md_gives_its_title_about_and_text() {
    let p = parse(
        "ponytail",
        "---\r\nname: ponytail\r\ndescription: >\r\n  Lazy senior dev mode:\r\n  the smallest change.\r\nargument-hint: \"[lite|full]\"\r\nlicense: MIT\r\n---\r\n\r\n# Ponytail\r\n\r\nDo less.\r\n",
    );
    assert_eq!(
        p,
        Parsed {
            title: "Ponytail".into(),
            about: "Lazy senior dev mode: the smallest change.".into(),
            content: "# Ponytail\n\nDo less.".into(),
        }
    );
    let q = parse(
        "to-spec",
        "---\nname: to-spec\ndescription: \"Turn it: \\\"a spec\\\"\"\n---\nBody\n",
    );
    assert_eq!(
        (q.title.as_str(), q.about.as_str(), q.content.as_str()),
        ("to-spec", "Turn it: \"a spec\"", "Body")
    );
    let r = parse(
        "x",
        &format!("---\ndescription: {}\n---\nB", "\u{e9}".repeat(600)),
    );
    assert!(r.about.len() <= 1024 && r.about.ends_with("..."));
}

/// Every pinned file, fetched for real: its hash holds and each skill fits the library's limits.
/// Run by hand when the catalog changes: `cargo test -p vults-chat packs -- --ignored`.
#[tokio::test]
#[ignore = "network"]
async fn every_pinned_file_downloads_and_fits() {
    for pack in PACKS {
        for file in pack.files() {
            fetch(&pack, file)
                .await
                .unwrap_or_else(|e| panic!("{}: {e}", file.path));
        }
        for skill in pack.skills {
            let parsed = parse(skill.name, &fetch(&pack, skill.text).await.unwrap());
            assert!(
                !parsed.about.is_empty() && parsed.content.len() <= 16 * 1024,
                "{}",
                skill.name
            );
        }
    }
}
