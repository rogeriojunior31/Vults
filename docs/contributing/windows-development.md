# Windows development

Build and run Vults from a checkout on Windows. Linux keeps its own setup in
[Getting started](../getting-started.md#install).

Install these prerequisites together: Node.js 22 or a newer supported LTS, Rust for
`x86_64-pc-windows-msvc`, Visual Studio **Desktop development with C++** (MSVC x64/x86,
Windows SDK and CMake/Ninja tools), LLVM with `libclang.dll`, and Microsoft Edge WebView2 Runtime.
Set `LIBCLANG_PATH` to LLVM's `bin` directory if it is installed elsewhere. Visual Studio Insiders
is supported by the launcher; Ninja avoids its CMake instance-discovery issues.

From the repository root:

```bat
scripts\dev-windows.cmd --check
npm ci
scripts\dev-windows.cmd
```

The check reports missing tools before compiling. The launcher changes only its own environment.
If a previous build cached a different CMake generator, run `cargo clean -p whisper-rs-sys` once.

The launcher enables the `voice-vulkan` build feature when Vulkan SDK headers, `glslc` and
`vulkan-1.lib` are available through `VULKAN_SDK`, `C:\VulkanSDK`, or `target/local-tools/vulkan`.
When none of them has it, the launcher first prepares the installer's pinned, SHA-256-checked SDK
tools in `target/windows-vulkan` (a one-time download of about 300 MB), so dictation runs on the GPU
as it does on Linux: on the CPU, Large v3 Turbo takes about twice the length of the recording.
Use `scripts\dev-windows.cmd --gpu` to require that build, or `--cpu` for the CPU fallback.
The SDK is a build dependency; execution uses the GPU vendor's Vulkan driver. The launcher reports
the chosen build before starting. GPU builds temporarily map an unused drive from V through Z to
their checkout-local build cache to avoid MSVC shader-generator path limits, then remove that mapping
on normal launcher exit. An explicit `CARGO_TARGET_DIR` keeps its existing owner and path.
The first GPU compilation can take several minutes; this is separate from transcription latency.

Build the Windows installer with `npm run bundle:windows -- --bundles nsis`. This command always
enables Vulkan; a missing SDK never silently produces a CPU-only installer. It prepares pinned,
SHA-256-checked SDK tools and an x64 Vulkan loader locally, without running their installers or
changing system drivers. The loader and its license ship with Vults, so end users do not need the SDK.
The app uses CPU transcription when no compatible Vulkan device is available.

The installer also carries the two Linux programs a WSL distro gets (the bridge and the hook, for
x86_64 and for ARM), so packaging stops when one is missing. They are built on Linux: set
`VULTS_LINUX_BINARIES` to a folder holding `linux-bridge-x86_64-unknown-linux-musl/` and
`linux-bridge-aarch64-unknown-linux-musl/` (the artifacts of CI's `linux-bridge` job), each with
`vults-wsl` and `vults-hook`. The release workflow builds its own from the same commit.

Packaging extracts the NSIS payload, checks its app/hook/loader/license against the build, and probes
the packaged executable both normally and with driver discovery disabled. The probe
(`vults.exe --voice-backend-check`) exits before profiles, windows or microphones start.
The verified installer is copied to `target/release/bundle/nsis`, including when the build cache is
on another drive. Release CI uses the same command and records the verification report.

The installer's pages are Vults' own. After Tauri writes its NSIS script, `scripts/brand-installer.mjs`
swaps the stock welcome, folder, finish and uninstall pages for those in `app/installer/`: a frameless
window whose art `scripts/installer-art.mjs` draws from Zeca's sprite, with live text in English,
Brazilian Portuguese, Spanish or Simplified Chinese. It then compiles the script again with Tauri's
NSIS. A Tauri update that moves a page it swaps fails the build. Vults installs for the current user,
without asking for administrator rights; `/S` and `/P` still install silently and passively.
