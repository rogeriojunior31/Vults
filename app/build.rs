fn main() {
    built_in_packs();
    let mut attributes = tauri_build::Attributes::new();
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc")
    {
        // Library test executables need Common Controls v6 too; Tauri embeds its manifest in bins
        // only. Copy into OUT_DIR so a shared CARGO_TARGET_DIR across worktrees never links a
        // deleted worktree's path.
        println!("cargo:rerun-if-env-changed=CARGO_MANIFEST_DIR");
        let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR");
        let out_dir = std::env::var("OUT_DIR").expect("OUT_DIR");
        let src = std::path::Path::new(&manifest_dir).join("windows-app-manifest.xml");
        let dst = std::path::Path::new(&out_dir).join("windows-app-manifest.xml");
        println!("cargo:rerun-if-changed={}", src.display());
        std::fs::copy(&src, &dst).expect("copy windows-app-manifest.xml to OUT_DIR");
        println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
        println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", dst.display());
        attributes =
            attributes.windows_attributes(tauri_build::WindowsAttributes::new_without_app_manifest());
    }
    tauri_build::try_build(attributes).expect("Could not build desktop resources");
}

/// Every cast folder with a `pack.json` (ui/src/character/casts/<id>/) goes into the binary, each
/// file it lists brotli-compressed as the UI's own assets are, so it costs what the sheets cost when
/// Vite bundled them. The manifest must pass `vults_packs::parse` here (a broken one stops the
/// build, with its error); `packs.rs` checks it again, and every file's hash, before serving it.
fn built_in_packs() {
    use std::io::Write;
    use std::path::Path;
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui/src/character/casts");
    // The folder list, for a cast added or removed; each pack's own files are watched below.
    println!("cargo:rerun-if-changed={}", root.display());
    let out = std::path::PathBuf::from(std::env::var("OUT_DIR").expect("OUT_DIR"));
    let mut dirs: Vec<_> = std::fs::read_dir(&root)
        .map(|r| {
            r.filter_map(Result::ok)
                .map(|e| e.path())
                .filter(|p| p.join("pack.json").is_file())
                .collect()
        })
        .unwrap_or_default();
    dirs.sort();
    let mut code = String::from("pub(crate) static BUILT_IN: &[BuiltIn] = &[\n");
    for dir in dirs {
        let manifest = dir.join("pack.json");
        println!("cargo:rerun-if-changed={}", manifest.display());
        let text = std::fs::read_to_string(&manifest).expect("pack.json");
        // Its id and paths are checked (plain, inside the pack) before any is joined to a path.
        let pack = vults_packs::parse(&text).unwrap_or_else(|e| panic!("{}: {e}", manifest.display()));
        let packed = out.join("packs").join(&pack.id);
        let mut list = String::new();
        for name in pack.files.keys() {
            let file = dir.join(name);
            println!("cargo:rerun-if-changed={}", file.display());
            let bytes = std::fs::read(&file).unwrap_or_else(|e| panic!("{}: {e}", file.display()));
            let dest = packed.join(format!("{name}.br"));
            std::fs::create_dir_all(dest.parent().expect("parent")).expect("packs dir");
            let mut w =
                brotli::CompressorWriter::new(std::fs::File::create(&dest).expect("create"), 4096, 9, 22);
            w.write_all(&bytes).expect("compress");
            drop(w);
            list.push_str(&format!(
                "({name:?}, include_bytes!({:?})), ",
                dest.display().to_string()
            ));
        }
        code.push_str(&format!(
            "    BuiltIn {{ manifest: include_str!({:?}), files: &[{list}] }},\n",
            manifest.display().to_string()
        ));
    }
    code.push_str("];\n");
    std::fs::write(out.join("packs.rs"), code).expect("packs.rs");
}
