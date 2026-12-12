#![allow(clippy::unwrap_used)]
use super::*;
use std::sync::atomic::{AtomicUsize, Ordering};

/// A folder of its own under the system's temp, gone when dropped.
struct Temp(PathBuf);
impl Temp {
    fn new() -> Self {
        static N: AtomicUsize = AtomicUsize::new(0);
        let p = std::env::temp_dir().join(format!(
            "vults-user-packs-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::SeqCst)
        ));
        std::fs::create_dir_all(&p).unwrap();
        Self(p)
    }
    fn path(&self) -> &Path {
        &self.0
    }
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// A small character pack, `id`, with two members, written into a fresh folder; `spoil` may change
/// a file or the manifest after the hashes are taken, as a broken copy would.
fn pack(id: &str, spoil: impl FnOnce(&Path, &mut serde_json::Value)) -> Temp {
    let dir = Temp::new();
    let sheet = |name: &str| serde_json::json!({ "id": name, "clips": {} }).to_string();
    let cast = serde_json::json!({
        "id": id, "label": "Test flock", "icon": "first",
        "members": [
            { "id": "first", "look": format!("{id}-first"), "species": "papa", "label": "First · King vulture" },
            { "id": "second", "look": format!("{id}-second"), "species": "neophron", "label": "Second · Egyptian vulture" },
        ],
    })
    .to_string();
    let files = [
        ("cast.json", cast),
        ("first.json", sheet("first")),
        ("second.json", sheet("second")),
    ];
    let mut pins = serde_json::Map::new();
    for (name, text) in &files {
        std::fs::write(dir.path().join(name), text).unwrap();
        pins.insert((*name).into(), vults_packs::sha256(text.as_bytes()).into());
    }
    let mut manifest = serde_json::json!({
        "schema": 1, "id": id, "kind": "character", "version": "1.0.0", "title": "Test flock",
        "author": "Tests", "license": "MIT", "files": pins,
    });
    spoil(dir.path(), &mut manifest);
    std::fs::write(dir.path().join("pack.json"), manifest.to_string()).unwrap();
    dir
}

#[test]
fn a_whole_pack_checks_and_its_cast_is_named_by_it() {
    let dir = pack("testflock-a", |_, _| {});
    let c = check(dir.path()).unwrap();
    assert_eq!(c.cast.id, "testflock-a");
    assert_eq!(c.cast.members.len(), 2);
    assert_eq!(c.files.len(), 3);
}

#[test]
fn broken_copies_are_refused_each_for_its_reason() {
    // A file changed after its pin was taken.
    let wrong_hash = pack("testflock-b", |d, _| {
        std::fs::write(d.join("first.json"), "{\"id\":\"other\"}").unwrap()
    });
    assert!(
        check(wrong_hash.path())
            .unwrap_err()
            .contains("not the one the manifest pinned")
    );
    // The id of a pack built into the app.
    let built_in = pack("warriors", |_, _| {});
    assert!(check(built_in.path()).unwrap_err().contains("built into Vults"));
    // A path that would leave the pack.
    let outside = pack("testflock-c", |_, m| {
        m["files"]["../escape.json"] = vults_packs::sha256(b"{}").into();
    });
    assert!(check(outside.path()).is_err());
    // A file over the cap: refused without being held whole.
    let big = pack("testflock-d", |d, m| {
        let huge = vec![b' '; (vults_packs::MAX_FILE + 10) as usize];
        std::fs::write(d.join("second.json"), &huge).unwrap();
        m["files"]["second.json"] = vults_packs::sha256(&huge).into();
    });
    assert!(check(big.path()).unwrap_err().contains("over"));
    // A member whose look is not `<pack>-<member>`.
    let look = pack("testflock-e", |d, m| {
        let cast = std::fs::read_to_string(d.join("cast.json"))
            .unwrap()
            .replace("testflock-e-first", "warrior-knight");
        std::fs::write(d.join("cast.json"), &cast).unwrap();
        m["files"]["cast.json"] = vults_packs::sha256(cast.as_bytes()).into();
    });
    assert!(check(look.path()).unwrap_err().contains("its look is"));
    // A file the manifest lists, missing.
    let missing = pack("testflock-f", |d, _| {
        std::fs::remove_file(d.join("second.json")).unwrap()
    });
    assert!(check(missing.path()).unwrap_err().contains("missing"));
    // Another kind: only a drawn cast installs from a folder.
    let skills = pack("testflock-g", |_, m| m["kind"] = "skills".into());
    assert!(check(skills.path()).is_err());
    // No pack at all.
    assert!(check(Temp::new().path()).unwrap_err().contains("no pack.json"));
}

#[test]
fn an_installed_pack_is_copied_whole_and_served_checked() {
    let dir = pack("testflock-h", |_, _| {});
    let c = check(dir.path()).unwrap();
    let home = Temp::new();
    let dest = home.path().join("testflock-h").join("1.0.0");
    write(&dest, &c.text, &c.files).unwrap();
    // Only the checked files and the manifest: never the folder as it is.
    let mut names: Vec<_> = std::fs::read_dir(&dest)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    assert_eq!(names, ["cast.json", "first.json", "pack.json", "second.json"]);
    take_in(check(&dest).unwrap(), dest.clone()).unwrap();
    assert!(vults_core::flock::figure("testflock-h-first").is_some());
    assert_eq!(vults_core::flock::Cast::parse("testflock-h").id(), "testflock-h");
    assert!(user_casts().iter().any(|v| v["id"] == "testflock-h"));
    assert!(file("testflock-h", "first.json").unwrap().is_ok());
    assert!(
        file("testflock-h", "pack.json").unwrap().is_err(),
        "only listed files"
    );
    // Changed on disk after the install: refused when served.
    std::fs::write(dest.join("second.json"), "{}").unwrap();
    assert!(file("testflock-h", "second.json").unwrap().is_err());
    assert!(file("nobody", "first.json").is_none());
}

/// A consent as the store would read it back, to `pack.json`'s bytes in `dir`.
fn consent_to(dir: &Path, subject: &str) -> vults_store::consents::Consent {
    let text = std::fs::read_to_string(dir.join("pack.json")).unwrap();
    vults_store::consents::Consent {
        id: vults_store::consents::ConsentId(1),
        at: 0,
        kind: KIND.into(),
        subject: subject.into(),
        diff_sha256: vults_packs::sha256(text.as_bytes()),
        text: CONSENT.into(),
        revoked_at: None,
    }
}

fn shown(dir: &Path) -> String {
    vults_packs::sha256(&std::fs::read(dir.join("pack.json")).unwrap())
}

#[test]
fn install_writes_the_checked_pack_once_and_only_as_shown() {
    let src = pack("testflock-i", |_, _| {});
    let root = Temp::new();
    // Not as shown: nothing is written, nothing asked.
    let never =
        |_: &str, _: &str| -> Result<(), String> { panic!("no consent is asked for a pack not as shown") };
    assert!(
        install(root.path(), src.path(), "0".repeat(64).as_str(), never)
            .unwrap_err()
            .contains("changed since")
    );
    assert!(!root.path().join("testflock-i").exists());
    // A leftover of the same id (a cut-short install) does not block it.
    std::fs::create_dir_all(root.path().join("testflock-i").join(".installing-1-0")).unwrap();
    let mut asked = Vec::new();
    let line = install(root.path(), src.path(), &shown(src.path()), |subject, text| {
        asked.push((subject.to_string(), text.len()));
        Ok(())
    })
    .unwrap();
    assert_eq!(line, "testflock-i@1.0.0 · Test flock");
    assert_eq!(asked.len(), 1);
    assert!(root.path().join("testflock-i/1.0.0/pack.json").exists());
    assert!(!root.path().join("testflock-i/.installing-1-0").exists());
    assert!(user_casts().iter().any(|v| v["id"] == "testflock-i"));
    // Taken in: the same id again is refused, its folder untouched.
    let again = install(root.path(), src.path(), &shown(src.path()), |_, _| Ok(()));
    assert!(again.unwrap_err().contains("already installed"));
    assert!(root.path().join("testflock-i/1.0.0/pack.json").exists());
}

#[test]
fn a_failed_consent_takes_the_copy_away_and_the_install_can_be_tried_again() {
    let src = pack("testflock-j", |_, _| {});
    let root = Temp::new();
    let err = install(root.path(), src.path(), &shown(src.path()), |_, _| {
        Err("store is locked".into())
    });
    assert_eq!(err.unwrap_err(), "store is locked");
    assert!(!root.path().join("testflock-j").exists());
    assert!(!installed("testflock-j"));
    assert!(install(root.path(), src.path(), &shown(src.path()), |_, _| Ok(())).is_ok());
}

#[test]
fn at_start_a_pack_joins_only_with_its_consent_in_its_own_folder() {
    let root = Temp::new();
    // With no consent, a consent to other bytes, or one revoked, it stays out.
    let dest = root.path().join("testflock-k/1.0.0");
    let src = pack("testflock-k", |_, _| {});
    let c = check(src.path()).unwrap();
    write(&dest, &c.text, &c.files).unwrap();
    let good = consent_to(&dest, "testflock-k@1.0.0");
    let revoked = vults_store::consents::Consent {
        revoked_at: Some(1),
        ..good.clone()
    };
    let other = vults_store::consents::Consent {
        diff_sha256: "0".repeat(64),
        ..good.clone()
    };
    for consents in [vec![], vec![revoked], vec![other]] {
        let got = load_from(root.path(), &consents);
        assert_eq!(got.len(), 1);
        assert!(got[0].1.as_ref().unwrap_err().contains("no consent"));
    }
    assert!(!installed("testflock-k"));
    // A folder not named for its pack's id and version stays out even with the consent.
    let moved = root.path().join("testflock-k/2.0.0");
    std::fs::rename(&dest, &moved).unwrap();
    let got = load_from(root.path(), std::slice::from_ref(&good));
    assert!(got[0].1.as_ref().unwrap_err().contains("own <id>/<version>"));
    std::fs::rename(&moved, &dest).unwrap();
    // An install cut short is cleared; the consented pack joins.
    std::fs::create_dir_all(root.path().join("testflock-k/.installing-9-9")).unwrap();
    let got = load_from(root.path(), &[good]);
    assert_eq!(got.len(), 1);
    assert!(got[0].1.is_ok());
    assert!(!root.path().join("testflock-k/.installing-9-9").exists());
    assert!(installed("testflock-k"));
}

#[cfg(unix)]
#[test]
fn a_file_reached_through_a_linked_folder_is_refused() {
    let src = pack("testflock-l", |_, _| {});
    let elsewhere = Temp::new();
    std::fs::write(elsewhere.path().join("x.json"), "{}").unwrap();
    std::os::unix::fs::symlink(elsewhere.path(), src.path().join("art")).unwrap();
    assert!(read_in(src.path(), "art/x.json", 10).is_none());
    assert!(read_in(elsewhere.path(), "x.json", 10).is_some());
}
