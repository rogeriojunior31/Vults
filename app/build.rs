fn main() {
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
