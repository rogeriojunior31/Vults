use super::*;

fn skill(name: &str) -> LibrarySkill {
    LibrarySkill {
        id: 0,
        name: name.into(),
        revision: 0,
        title: "Write release notes".into(),
        about: "When preparing a release.".into(),
        content: "# Release notes\n\n1. Read the merged changes.\n".into(),
        source: OWN.into(),
        files: Vec::new(),
    }
}

fn pack(id: &str) -> SkillPack {
    SkillPack {
        id: id.into(),
        commit: "a".repeat(40),
        license: "MIT License".into(),
        notice: String::new(),
        installed_at: 1,
    }
}

fn of(pack: &str, name: &str) -> LibrarySkill {
    LibrarySkill {
        source: pack.into(),
        files: vec![SkillFile {
            name: "mocking.md".into(),
            content: "# Mocking\n".into(),
        }],
        ..skill(name)
    }
}

#[test]
fn a_skill_is_created_updated_by_revision_and_deleted() {
    let mut s = Store::open(&crate::temp("library-skills")).unwrap();
    let a = s.library_skill_save(&skill("release-notes")).unwrap();
    assert_eq!((a.revision, a.id > 0), (1, true));
    assert!(
        s.library_skill_save(&skill("release-notes")).is_err(),
        "name taken"
    );
    let mut edit = a.clone();
    edit.content = "# Release notes\n\nShorter.\n".into();
    let b = s.library_skill_save(&edit).unwrap();
    assert_eq!(b.revision, 2);
    assert!(s.library_skill_save(&edit).is_err(), "stale revision");
    let mut renamed = b.clone();
    renamed.name = "other".into();
    assert!(s.library_skill_save(&renamed).is_err(), "the name stays");
    assert_eq!(s.library_skills().unwrap(), vec![b.clone()]);
    s.library_skill_delete(b.id).unwrap();
    assert!(s.library_skills().unwrap().is_empty());
    assert!(s.library_skill_delete(b.id).is_err());
}

#[test]
fn names_and_texts_are_checked_before_writing() {
    let mut s = Store::open(&crate::temp("library-skills-invalid")).unwrap();
    for name in [
        "",
        "Up",
        "a b",
        "../x",
        "-a",
        "a-",
        "a--b",
        "a/b",
        &"x".repeat(65),
    ] {
        assert!(!valid_name(name), "{name}");
        assert!(s.library_skill_save(&skill(name)).is_err());
    }
    for name in [
        "SKILL.md",
        "skill.md",
        "../x.md",
        "a/b.md",
        ".hidden.md",
        "run.sh",
        "x.md.sh",
        ".md",
    ] {
        assert!(!valid_file_name(name), "{name}");
    }
    assert!(valid_file_name("ADR-FORMAT.md") && valid_file_name("root_cause.md"));
    let mut bad = skill("ok");
    bad.content = "x".repeat(MAX_TEXT + 1);
    assert!(s.library_skill_save(&bad).is_err());
    bad = skill("ok");
    bad.about = "with \u{7} bell".into();
    assert!(s.library_skill_save(&bad).is_err());
    bad = skill("ok");
    bad.title = "two\nlines".into();
    assert!(s.library_skill_save(&bad).is_err());
    bad = skill("ok");
    bad.source = "ponytail".into();
    assert!(
        s.library_skill_save(&bad).is_err(),
        "a user save is never a pack's"
    );
    assert!(s.library_skills().unwrap().is_empty());
}

#[test]
fn a_pack_installs_whole_replaces_itself_and_is_removed_with_its_skills() {
    let mut s = Store::open(&crate::temp("library-packs")).unwrap();
    let mine = s.library_skill_save(&skill("matt-tdd")).unwrap();
    // A name the user's own skill has refuses the whole pack: nothing of it comes in.
    assert!(
        s.skill_pack_install(
            &pack("matt"),
            &[of("matt", "matt-to-spec"), of("matt", "matt-tdd")]
        )
        .is_err()
    );
    assert!(s.skill_packs().unwrap().is_empty());
    assert_eq!(s.library_skills().unwrap(), vec![mine.clone()]);
    assert!(
        s.skill_pack_install(&pack("matt"), &[of("matt", "to-spec")])
            .is_err(),
        "a pack's skill carries its pack's id first"
    );
    s.skill_pack_install(
        &pack("matt"),
        &[of("matt", "matt-to-spec"), of("matt", "matt-triage")],
    )
    .unwrap();
    let names = |s: &Store| {
        s.library_skills()
            .unwrap()
            .into_iter()
            .map(|k| (k.name, k.revision))
            .collect::<Vec<_>>()
    };
    assert_eq!(
        names(&s),
        [
            ("matt-tdd".into(), 1),
            ("matt-to-spec".into(), 1),
            ("matt-triage".into(), 1)
        ]
    );
    assert_eq!(s.library_skills().unwrap()[1].files[0].name, "mocking.md");
    // A pack's skill is not the user's to edit or delete one by one.
    let theirs = s.library_skills().unwrap()[1].clone();
    assert!(
        s.library_skill_save(&LibrarySkill {
            source: OWN.into(),
            ..theirs.clone()
        })
        .is_err()
    );
    assert!(s.library_skill_delete(theirs.id).is_err());
    // An update replaces it: a skill kept moves to its next revision, one dropped goes.
    let mut newer = pack("matt");
    newer.commit = "b".repeat(40);
    s.skill_pack_install(&newer, &[of("matt", "matt-to-spec")])
        .unwrap();
    assert_eq!(names(&s), [("matt-tdd".into(), 1), ("matt-to-spec".into(), 2)]);
    assert_eq!(s.skill_packs().unwrap()[0].commit, "b".repeat(40));
    s.skill_pack_remove("matt").unwrap();
    assert_eq!(s.library_skills().unwrap(), vec![mine]);
    assert!(s.skill_pack_remove("matt").is_err());
    assert!(
        s.skill_pack_install(&pack(OWN), &[]).is_err(),
        "never the user's own source"
    );
}

#[test]
fn migration_47_names_a_pack_skill_with_its_pack_first() {
    let s = Store::open(&crate::temp("library-qualified")).unwrap();
    for (name, source) in [
        ("tdd", "matt"),
        ("matt-review", "matt"),
        ("matt", "matt"),
        ("tdd", OWN),
    ] {
        s.conn
            .execute(
                "INSERT INTO library_skills(name,revision,title,about,content,source) VALUES(?1,1,'T','A','C',?2)",
                params![if source == OWN { "mine" } else { name }, source],
            )
            .unwrap();
    }
    s.conn.execute_batch(super::QUALIFIED).unwrap();
    let names: Vec<String> = s.library_skills().unwrap().into_iter().map(|k| k.name).collect();
    assert_eq!(names, ["matt", "matt-review", "matt-tdd", "mine"]);
}
