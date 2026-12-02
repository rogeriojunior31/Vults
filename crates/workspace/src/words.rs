//! The names a project's own files suggest: what dictation gives its transcriber as likely
//! words. Bounded, read from the manifests and the file names alone; repository text is
//! context, never an instruction. Run by the app for this computer and by the bridge inside a
//! WSL distro.

use std::collections::HashSet;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use crate::Repo;

/// Most words one project gives.
pub const WORDS: usize = 256;
const FILE_BYTES: u64 = 64 * 1024;

fn small(path: &Path) -> Option<String> {
    #[cfg(unix)]
    use std::os::unix::fs::OpenOptionsExt;
    #[cfg(windows)]
    use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
    let meta = std::fs::symlink_metadata(path).ok()?;
    if !meta.is_file() || meta.len() > FILE_BYTES {
        return None;
    }
    // A substituted FIFO or final symlink must not block a reader or expose another file.
    let mut options = std::fs::OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    options.custom_flags(0o4000 | 0o400000);
    #[cfg(windows)]
    options.custom_flags(0x0020_0000);
    let file = options.open(path).ok()?;
    let meta = file.metadata().ok()?;
    #[cfg(windows)]
    if meta.file_attributes() & 0x400 != 0 {
        return None;
    }
    if !meta.is_file() || meta.len() > FILE_BYTES {
        return None;
    }
    let mut text = String::new();
    file.take(FILE_BYTES + 1).read_to_string(&mut text).ok()?;
    (text.len() as u64 <= FILE_BYTES).then_some(text)
}

fn children(dir: &Path) -> Vec<PathBuf> {
    // ponytail: inspect at most 512 entries per directory; larger trees need an indexed inventory.
    let mut paths: Vec<_> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .take(512)
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_ok_and(|t| !t.is_symlink()))
        .map(|e| e.path())
        .collect();
    paths.sort();
    paths
}

fn inside(root: &Path, relative: &str) -> Option<PathBuf> {
    let mut path = root.to_path_buf();
    for part in Path::new(relative).components() {
        if part == Component::CurDir {
            continue;
        }
        let Component::Normal(part) = part else {
            return None;
        };
        path.push(part);
        if !std::fs::symlink_metadata(&path).ok()?.is_dir() {
            return None;
        }
    }
    Some(path)
}

/// The words of `repo`: its folder and branch, the names in its manifests and its members', the
/// modules under each `src`, and the root's file names. At most [`WORDS`].
pub fn extract(repo: &Repo) -> Vec<String> {
    let mut words = Vec::new();
    let mut seen = HashSet::new();
    let mut add = |name: &str| {
        if words.len() < WORDS
            && !name.is_empty()
            && name.len() <= 128
            && !name.starts_with('.')
            && name.chars().any(char::is_alphanumeric)
            && name
                .chars()
                .all(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | '.' | '/' | '@' | '+'))
            && seen.insert(name.to_lowercase().to_uppercase())
        {
            words.push(name.to_owned());
        }
    };
    if let Some(name) = repo.root.file_name().and_then(|s| s.to_str()) {
        add(name);
    }
    if let Some(branch) = &repo.branch {
        add(branch);
    }
    let mut dirs = vec![repo.root.clone()];
    let mut members = Vec::new();
    if let Some(cargo) =
        small(&repo.root.join("Cargo.toml")).and_then(|s| s.parse::<toml_edit::DocumentMut>().ok())
        && let Some(paths) = cargo
            .get("workspace")
            .and_then(|w| w.get("members"))
            .and_then(|m| m.as_array())
    {
        members.extend(
            paths
                .iter()
                .filter_map(|m| m.as_str())
                .take(64)
                .map(str::to_owned),
        );
    }
    if let Some(package) = small(&repo.root.join("package.json"))
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        && let Some(paths) = package.get("workspaces")
    {
        let paths = paths
            .as_array()
            .or_else(|| paths.get("packages").and_then(|p| p.as_array()));
        if let Some(paths) = paths {
            members.extend(
                paths
                    .iter()
                    .filter_map(|p| p.as_str())
                    .take(64)
                    .map(str::to_owned),
            );
        }
    }
    for member in members.iter().take(64) {
        if let Some(parent) = member.strip_suffix("/*") {
            if let Some(parent) = inside(&repo.root, parent) {
                dirs.extend(children(&parent).into_iter().filter(|p| p.is_dir()).take(64));
            }
        } else if let Some(dir) = inside(&repo.root, member) {
            dirs.push(dir);
        }
        if dirs.len() >= 65 {
            break;
        }
    }
    dirs.truncate(65);
    dirs.sort();
    dirs.dedup();
    for dir in dirs {
        if let Some(cargo) =
            small(&dir.join("Cargo.toml")).and_then(|s| s.parse::<toml_edit::DocumentMut>().ok())
        {
            for table in ["package", "lib"] {
                if let Some(name) = cargo
                    .get(table)
                    .and_then(|t| t.get("name"))
                    .and_then(|n| n.as_str())
                {
                    add(name);
                }
            }
            if let Some(bins) = cargo.get("bin").and_then(|t| t.as_array_of_tables()) {
                for bin in bins {
                    if let Some(name) = bin.get("name").and_then(|n| n.as_str()) {
                        add(name);
                    }
                }
            }
            for table in ["dependencies", "dev-dependencies", "build-dependencies"] {
                if let Some(deps) = cargo.get(table).and_then(|t| t.as_table_like()) {
                    for (name, _) in deps.iter() {
                        add(name);
                    }
                }
            }
        }
        if let Some(package) =
            small(&dir.join("package.json")).and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        {
            if let Some(name) = package.get("name").and_then(|n| n.as_str()) {
                add(name);
            }
            for table in ["dependencies", "devDependencies", "peerDependencies"] {
                if let Some(deps) = package.get(table).and_then(|t| t.as_object()) {
                    for name in deps.keys() {
                        add(name);
                    }
                }
            }
        }
        let src = dir.join("src");
        if std::fs::symlink_metadata(&src).is_ok_and(|m| m.is_dir()) {
            for path in children(&src) {
                if let Some(name) = path.file_stem().and_then(|n| n.to_str()) {
                    add(name);
                }
            }
        }
    }
    for path in children(&repo.root) {
        if path.is_file()
            && let Some(name) = path.file_name().and_then(|n| n.to_str())
        {
            add(name);
        }
    }
    words
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    struct Tree(PathBuf);
    impl Tree {
        fn new() -> Self {
            static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "vults-project-words-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, std::sync::atomic::Ordering::SeqCst)
            ));
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
        fn write(&self, path: &str, text: &str) {
            let path = self.0.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        fn repo(&self) -> Repo {
            Repo {
                root: self.0.clone(),
                common: self.0.join(".git"),
                origin: None,
                branch: Some("feat/dictation".into()),
            }
        }
    }
    impl Drop for Tree {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn extracts_manifest_names_modules_files_and_branch_without_source_bodies() {
        let tree = Tree::new();
        tree.write(
            "Cargo.toml",
            r#"
            [workspace]
            members = ["./crates/*", "app", "../outside", "/tmp", "linked"]
            [package]
            name = "Nexora"
            [lib]
            name = "nexora_core"
            [[bin]]
            name = "nexora-cli"
            [dependencies]
            serde = "1"
            "Bad name with spaces" = "1"
        "#,
        );
        tree.write("crates/engine/Cargo.toml", "[package]\nname = 'Asterion'\n");
        tree.write(
            "app/package.json",
            r#"{"name":"@nexora/desktop","dependencies":{"Cobalto":"1"}}"#,
        );
        tree.write("package.json", r#"{"name":"NEXORA","workspaces":{"packages":["packages/*"]},"devDependencies":{"Vetria":"1"},"scripts":{"private-body":"do not read this"}}"#);
        tree.write("packages/tools/package.json", r#"{"name":"@nexora/tools"}"#);
        tree.write("src/transcriber.rs", "PRIVATE_SOURCE_BODY");
        tree.write("src/record/mod.rs", "PRIVATE_MODULE_BODY");
        tree.write("README.md", "PRIVATE_README_BODY");
        tree.write(".env", "PRIVATE_SECRET");
        let outside = Tree::new();
        outside.write("Cargo.toml", "[package]\nname = 'ForbiddenLinkedName'\n");
        #[cfg(unix)]
        std::os::unix::fs::symlink(&outside.0, tree.0.join("linked")).unwrap();
        let words = extract(&tree.repo());
        for expected in [
            "feat/dictation",
            "Nexora",
            "nexora_core",
            "nexora-cli",
            "serde",
            "Asterion",
            "@nexora/desktop",
            "Cobalto",
            "Vetria",
            "@nexora/tools",
            "transcriber",
            "record",
            "README.md",
        ] {
            assert!(words.iter().any(|w| w == expected), "{expected}: {words:?}");
        }
        assert_eq!(
            words.iter().filter(|w| w.eq_ignore_ascii_case("nexora")).count(),
            1
        );
        assert!(!words.iter().any(|w| w.contains("PRIVATE")
            || w.contains("Forbidden")
            || w.contains(' ')
            || w.starts_with('.')));
        assert!(inside(&tree.0, "../outside").is_none());
        assert!(inside(&tree.0, "/tmp").is_none());
    }

    #[test]
    fn malformed_oversized_and_linked_manifests_fall_back_to_names_with_bounded_words() {
        let tree = Tree::new();
        tree.write("Cargo.toml", "malformed = [");
        tree.write("package.json", &"x".repeat(FILE_BYTES as usize + 1));
        tree.write("src/voice.rs", "ignored");
        let words = extract(&tree.repo());
        assert!(words.contains(&"voice".into()) && words.contains(&"feat/dictation".into()));
        std::fs::remove_file(tree.0.join("Cargo.toml")).unwrap();
        let outside = Tree::new();
        outside.write("Cargo.toml", "[package]\nname = 'ForbiddenSymlinkName'\n");
        #[cfg(unix)]
        std::os::unix::fs::symlink(outside.0.join("Cargo.toml"), tree.0.join("Cargo.toml")).unwrap();
        assert!(!extract(&tree.repo()).contains(&"ForbiddenSymlinkName".into()));
        for n in 0..300 {
            tree.write(&format!("src/module{n}.rs"), "ignored");
        }
        assert_eq!(extract(&tree.repo()).len(), WORDS);
    }
}
