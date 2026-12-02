//! Installing the hooks into an agent's config: the status, the preview (a diff), then exactly
//! what the user saw, after a dated backup. Agents go by the name their hooks run with:
//! `claude`, `codex`, `antigravity`, `qwen`, `kimi`, whose hooks are tables in its TOML config,
//! and `opencode`, which loads a plugin file of ours instead of hooks; `gemini` only takes out
//! the hooks Gemini CLI kept from before its support ended.
//!
//! One implementation for every machine: a [`Place`] says where the agents keep their files and
//! which hook their entries run. The app gives this computer's; the bridge in a WSL distro gives
//! the distro's, and runs this code there, where the file is (docs/dev/wsl.md, C0).
//!
//! Nothing here asks: the caller holds the click (CLAUDE.md, rule 3) and writes the audit line.

use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde::{Deserialize, Serialize};
use vults_agent_config::{self as config, plugin, status_line};

use crate::{Agent, Dirs, MARKER, PluginAgent, TomlAgent, installable, plugin_marker};

/// Where one machine's agents keep their files, and the hook their entries run.
#[derive(Debug, Clone)]
pub struct Place {
    /// Each agent's folder, as that machine's agents see them.
    pub dirs: Dirs,
    /// The user's config folder there (`$XDG_CONFIG_HOME`, else `~/.config`).
    pub config_home: PathBuf,
    /// The hook relay the entries name: a stable, absolute path on that machine.
    pub hook_exe: PathBuf,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub agent: String,
    pub config_path: String,
    pub hook_path: String,
    pub hook_ready: bool,
    pub installed: bool,
    /// Installed, but not what this version would write (an older timeout, a missing entry):
    /// reinstalling brings what is new, such as answering Claude Code's questions on the island.
    pub outdated: bool,
    /// Outdated only because the hooks run another copy of the hook (another data folder,
    /// another build): the path they run. Updating points them to this app's.
    pub other_hook_path: Option<String>,
    /// Set when the config cannot be read: the UI shows it and offers nothing to write.
    pub error: Option<String>,
    /// Why installing (or updating) would be refused right now, so the UI does not offer it: the
    /// user's status line is saved beside another data folder's hook.
    pub install_blocked: Option<String>,
    /// Codex only: whether it will actually run our hooks.
    pub codex: Option<CodexTrust>,
    /// Claude Code only: whose statusLine the config has. Ours brings the plan's usage to the
    /// island; theirs is saved beside the hook and kept running.
    pub status_line: Option<StatusLine>,
}

/// Whose `statusLine` a config has.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum StatusLine {
    None,
    Ours,
    Theirs,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CodexTrust {
    pub hooks_disabled: bool,
    pub untrusted: usize,
    pub total: usize,
    /// Codex's config.toml could not be read or parsed: the counts above say nothing.
    pub error: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub diff: String,
    pub fingerprint: String,
}

/// What an apply wrote.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Applied {
    /// The file the audit line names: the agent's config, or the first file of its plugin.
    pub path: PathBuf,
    /// The dated backup beside it, if there was a file to back up.
    pub backup: Option<PathBuf>,
}

struct Target<'a> {
    agent: &'static dyn Agent,
    path: PathBuf,
    status_line: Option<String>,
    hook_exe: &'a Path,
}

fn target<'a>(place: &'a Place, name: &str) -> Result<Target<'a>, String> {
    let agent = installable(name).ok_or_else(|| format!("{name} is not supported yet"))?;
    Ok(Target {
        agent,
        path: agent.config_file(&place.dirs),
        status_line: agent.status_line(&place.hook_exe),
        hook_exe: &place.hook_exe,
    })
}

/// The hooks and, where the agent has one, the statusLine: one diff, one backup, one click.
/// The second half is the sidecar beside the hook that keeps the user's own status line.
fn change<'a>(
    install: bool,
    t: &'a Target<'_>,
) -> impl Fn(&serde_json::Value, Option<&serde_json::Value>) -> (serde_json::Value, Option<serde_json::Value>) + 'a
{
    move |current, saved| {
        if install {
            let next = t.agent.install(current, t.hook_exe);
            match &t.status_line {
                Some(command) => status_line::install(&next, saved, command, MARKER),
                None => (next, saved.cloned()),
            }
        } else {
            status_line::uninstall(&t.agent.uninstall(current), saved, MARKER)
        }
    }
}

/// Where the user's old statusLine is kept: beside the hook, which runs it from there. That is
/// the hook the config's statusLine runs now, which may be another data folder's: removing the
/// hooks must put back what that one saved.
fn sidecar(t: &Target<'_>, install: bool) -> Result<PathBuf, String> {
    let ours = t.hook_exe.with_file_name(status_line::PREVIOUS_FILE);
    // Unreadable is unknown: which hook's saved status line to put back can't be told.
    let current = config::read_json(&t.path).map_err(|e| e.to_string())?;
    let running = current["statusLine"]["command"]
        .as_str()
        .filter(|c| config::runs_ours(c, MARKER))
        .and_then(crate::hook_exe_of)
        .map(|exe| exe.with_file_name(status_line::PREVIOUS_FILE));
    match running {
        Some(other) if other != ours && install && other.exists() => Err(format!(
            "Your own status line is saved beside the other hook, in {}. Remove the hooks first, which puts it back, then install them again.",
            other.display()
        )),
        Some(other) if !install => Ok(other),
        _ => Ok(ours),
    }
}

/// Installing must not overwrite a hook of the user's that has our hook's name.
fn refuse_overwrite(t: &Target<'_>, install: bool) -> Result<(), String> {
    match config::read_json(&t.path) {
        Ok(current) if install => t.agent.install_blocked(&current).map_or(Ok(()), Err),
        _ => Ok(()),
    }
}

/// A plugin agent's file, and what this version writes there.
fn plugin_target(place: &Place, p: &PluginAgent) -> Vec<(PathBuf, String)> {
    (p.files)(&place.dirs, &place.config_home, &place.hook_exe)
}

fn plugin_status(place: &Place, p: &PluginAgent, agent: String) -> Status {
    let files = plugin_target(place, p);
    let path = files.first().map(|f| f.0.clone()).unwrap_or_default();
    let marker = plugin_marker();
    let installed = files.iter().all(|(path, _)| plugin::installed(path, &marker));
    Status {
        config_path: path.display().to_string(),
        hook_path: place.hook_exe.display().to_string(),
        hook_ready: place.hook_exe.exists(),
        installed,
        outdated: files.iter().any(|(path, _)| plugin::installed(path, &marker))
            && files.iter().any(|(path, text)| !plugin::up_to_date(path, text)),
        other_hook_path: None,
        error: None,
        install_blocked: files.iter().find_map(|(path, _)| plugin::blocked(path, &marker)),
        codex: None,
        status_line: None,
        agent,
    }
}

/// A TOML agent's hooks: ours set, or taken out, among the other tools'.
fn toml_change<'a>(
    place: &'a Place,
    t: &'a TomlAgent,
    install: bool,
) -> impl Fn(&mut config::toml::toml_edit::DocumentMut) + 'a {
    move |doc| {
        if install {
            config::toml::with_ours(doc, t.key, &(t.tables)(&place.hook_exe), MARKER);
        } else {
            config::toml::remove_ours(doc, t.key, MARKER);
        }
    }
}

fn toml_status(place: &Place, t: &TomlAgent, agent: String) -> Status {
    let path = (t.file)(&place.dirs);
    let (installed, outdated, error, blocked) = match config::toml::read(&path) {
        Ok(doc) => {
            let installed = config::toml::our_command(&doc, t.key, MARKER).is_some();
            let current = config::toml::ours_match(&doc, t.key, &(t.tables)(&place.hook_exe), MARKER);
            let blocked = config::toml::taken(&doc, t.key).then(|| {
                format!(
                    "The \"{}\" key in this file is not a list of hooks. Fix or remove it, then install.",
                    t.key
                )
            });
            (installed, installed && !current, None, blocked)
        }
        Err(e) => (false, false, Some(e.to_string()), None),
    };
    Status {
        config_path: path.display().to_string(),
        hook_path: place.hook_exe.display().to_string(),
        hook_ready: place.hook_exe.exists(),
        installed,
        outdated,
        other_hook_path: None,
        error,
        install_blocked: blocked,
        codex: None,
        status_line: None,
        agent,
    }
}

/// No config.toml is Codex with nothing trusted yet; one that can't be read or parsed is unknown.
/// Read only: trust lives in Codex's config.toml, which only Codex writes.
fn codex_trust(place: &Place, hooks: &serde_json::Value, hooks_path: &Path) -> CodexTrust {
    let file = crate::codex_home(&place.dirs).join("config.toml");
    let toml = match std::fs::read_to_string(&file) {
        Ok(text) => Ok(text),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(format!("{}: {e}", file.display())),
    };
    match toml.and_then(|t| {
        crate::codex_trust(hooks, hooks_path, &t, MARKER).map_err(|e| format!("{}: {e}", file.display()))
    }) {
        Ok(t) => CodexTrust {
            hooks_disabled: t.hooks_disabled,
            untrusted: t.untrusted,
            total: t.total,
            error: None,
        },
        Err(error) => CodexTrust {
            hooks_disabled: false,
            untrusted: 0,
            total: 0,
            error: Some(error),
        },
    }
}

/// How `agent`'s setup stands in `place`. Reads only.
pub fn status(place: &Place, agent: &str) -> Result<Status, String> {
    let hook_exe = &place.hook_exe;
    if let Some(p) = crate::plugin(agent) {
        return Ok(plugin_status(place, p, agent.to_string()));
    }
    if let Some(t) = crate::toml_agent(agent) {
        return Ok(toml_status(place, t, agent.to_string()));
    }
    let t = target(place, agent)?;
    let path = &t.path;
    let (installed, error, current) = match config::read_json(path) {
        Ok(v) => (t.agent.installed(&v), None, v),
        Err(e) => (false, Some(e.to_string()), serde_json::Value::Null),
    };
    let auxiliary_error = (agent == "antigravity")
        .then(|| {
            crate::antigravity_metrics_files(&place.dirs, hook_exe, true)
                .err()
                .map(|e| e.to_string())
        })
        .flatten();
    let error = error.or_else(|| auxiliary_error.clone());
    let install_blocked = auxiliary_error
        .or_else(|| sidecar(&t, true).err())
        .or_else(|| t.agent.install_blocked(&current));
    // A missing or someone else's statusLine has its own note. Ours may need the periodic
    // refresh added by newer versions, just as the hooks may need another event.
    let outdated = installed
        && ((agent == "antigravity"
            && crate::antigravity_metrics_files(&place.dirs, hook_exe, true)
                .is_ok_and(|files| files.iter().any(|(_, before, next)| before != next)))
            || !t.agent.up_to_date(&current, hook_exe)
            || t.status_line.as_ref().is_some_and(|command| {
                status_line::owner(&current, MARKER) == status_line::Owner::Ours
                    && status_line::with_ours(&current, command, MARKER) != current
            }));
    let codex = (agent == "codex").then(|| codex_trust(place, &current, path));
    Ok(Status {
        config_path: path.display().to_string(),
        hook_path: hook_exe.display().to_string(),
        hook_ready: hook_exe.exists(),
        installed,
        outdated,
        other_hook_path: crate::other_hook(t.agent, &current, hook_exe).map(|p| p.display().to_string()),
        error,
        install_blocked,
        codex,
        status_line: t
            .status_line
            .as_ref()
            .map(|_| match status_line::owner(&current, MARKER) {
                status_line::Owner::None => StatusLine::None,
                status_line::Owner::Ours => StatusLine::Ours,
                status_line::Owner::Theirs => StatusLine::Theirs,
            }),
        agent: agent.to_string(),
    })
}

/// What installing (or removing) would change, as a diff, and the fingerprint of the files it
/// was computed from. Reads only.
pub fn preview(place: &Place, agent: &str, install: bool) -> Result<Preview, String> {
    if agent == "antigravity" {
        let files = crate::antigravity_metrics_files(&place.dirs, &place.hook_exe, install)
            .map_err(|e| e.to_string())?;
        let p = config::json_bundle::preview(&files).map_err(|e| e.to_string())?;
        return Ok(Preview {
            diff: p.diff,
            fingerprint: p.fingerprint,
        });
    }

    if let Some(p) = crate::plugin(agent) {
        let files = plugin_target(place, p);
        let p = plugin::preview_files(&files, install, &plugin_marker()).map_err(|e| e.to_string())?;
        return Ok(Preview {
            diff: p.diff,
            fingerprint: p.fingerprint,
        });
    }
    if let Some(t) = crate::toml_agent(agent) {
        let path = (t.file)(&place.dirs);
        if let Some(blocked) = toml_status(place, t, agent.to_string())
            .install_blocked
            .filter(|_| install)
        {
            return Err(blocked);
        }
        let p = config::toml::preview(&path, toml_change(place, t, install)).map_err(|e| e.to_string())?;
        return Ok(Preview {
            diff: p.diff,
            fingerprint: p.fingerprint,
        });
    }
    let t = target(place, agent)?;
    refuse_overwrite(&t, install)?;
    let p = if t.status_line.is_some() {
        status_line::preview(&t.path, &sidecar(&t, install)?, change(install, &t))
    } else {
        config::preview(&t.path, |v| change(install, &t)(v, None).0)
    }
    .map_err(|e| e.to_string())?;
    let mut diff = p.diff;
    // A JSON file can't say it, so the review does: their status line is not lost.
    let current = config::read_json(&t.path).unwrap_or_default();
    if install
        && t.status_line.is_some()
        && status_line::owner(&current, MARKER) == status_line::Owner::Theirs
    {
        let command = current["statusLine"]["command"].as_str().unwrap_or_default();
        diff = format!(
            "Your status line keeps running: it is saved beside the hook, which runs `{command}` and shows what it prints. Removing the hooks puts it back.\n\n{diff}"
        );
    }
    Ok(Preview {
        diff,
        fingerprint: p.fingerprint,
    })
}

/// Writes what [`preview`] showed, after a dated backup. `fingerprint` is that preview's: the
/// files are read again, and nothing is written when they are no longer the ones the user saw.
pub fn apply(
    place: &Place,
    agent: &str,
    install: bool,
    fingerprint: &str,
    now: SystemTime,
) -> Result<Applied, String> {
    if agent == "antigravity" {
        let files = crate::antigravity_metrics_files(&place.dirs, &place.hook_exe, install)
            .map_err(|e| e.to_string())?;
        let backup = config::json_bundle::apply(&files, fingerprint, now).map_err(|e| e.to_string())?;
        return Ok(Applied {
            path: files[0].0.clone(),
            backup,
        });
    }
    if let Some(p) = crate::plugin(agent) {
        let files = plugin_target(place, p);
        let path = files.first().map(|f| f.0.clone()).unwrap_or_default();
        return plugin::apply_files(&files, fingerprint, install, &plugin_marker(), now)
            .map(|backup| Applied { path, backup })
            .map_err(|e| e.to_string());
    }
    if let Some(t) = crate::toml_agent(agent) {
        let path = (t.file)(&place.dirs);
        if let Some(blocked) = toml_status(place, t, agent.to_string())
            .install_blocked
            .filter(|_| install)
        {
            return Err(blocked);
        }
        return config::toml::apply(&path, fingerprint, toml_change(place, t, install), now)
            .map(|backup| Applied { path, backup })
            .map_err(|e| e.to_string());
    }
    let t = target(place, agent)?;
    refuse_overwrite(&t, install)?;
    let result = if t.status_line.is_some() {
        status_line::apply(
            &t.path,
            &sidecar(&t, install)?,
            fingerprint,
            change(install, &t),
            now,
        )
    } else {
        config::apply(&t.path, fingerprint, |v| change(install, &t)(v, None).0, now)
    };
    result
        .map(|backup| Applied {
            path: t.path.clone(),
            backup,
        })
        .map_err(|e| e.to_string())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde_json::Value;
    use std::time::Duration;

    /// A home of its own under the temporary folder, with the hook's file in it; removed at the
    /// end. Nothing of this computer's agents is read.
    struct Home(PathBuf);

    impl Home {
        fn new(name: &str) -> (Self, Place) {
            let home = std::env::temp_dir().join(format!("vults-install-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&home);
            let hook_exe = home.join(".vults").join("bin").join(vults_brand::HOOK_EXE);
            std::fs::create_dir_all(hook_exe.parent().unwrap()).unwrap();
            std::fs::write(&hook_exe, b"hook").unwrap();
            let place = Place {
                dirs: Dirs::home_only(&home),
                config_home: home.join(".config"),
                hook_exe,
            };
            (Self(home), place)
        }

        fn write(&self, file: &str, text: &str) -> PathBuf {
            let path = self.0.join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, text).unwrap();
            path
        }
    }

    impl Drop for Home {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn json_of(path: &Path) -> Value {
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    fn backups(config: &Path) -> Vec<PathBuf> {
        let name = format!("{}.bak-", config.file_name().unwrap().to_str().unwrap());
        let mut found: Vec<PathBuf> = std::fs::read_dir(config.parent().unwrap())
            .unwrap()
            .map(|e| e.unwrap().path())
            .filter(|p| p.file_name().unwrap().to_str().unwrap().starts_with(&name))
            .collect();
        found.sort();
        found
    }

    /// A Claude Code config with another tool's hook and the user's own status line.
    const THEIRS: &str = r#"{
  "model": "opus",
  "hooks": {
    "PreToolUse": [
      { "matcher": "Bash", "hooks": [{ "type": "command", "command": "/opt/other/guard --check" }] }
    ]
  },
  "statusLine": { "type": "command", "command": "~/bin/my-line.sh" }
}
"#;

    fn at(secs: u64) -> SystemTime {
        SystemTime::UNIX_EPOCH + Duration::from_secs(secs)
    }

    #[test]
    fn a_fresh_home_reads_as_not_installed_with_the_places_own_paths() {
        let (home, place) = Home::new("fresh");
        let config = home.write(".claude/settings.json", THEIRS);
        let s = status(&place, "claude").unwrap();
        assert_eq!(s.agent, "claude");
        assert_eq!(Path::new(&s.config_path), config);
        assert_eq!(s.hook_path, place.hook_exe.display().to_string());
        assert!(s.hook_ready && !s.installed && !s.outdated);
        assert_eq!((s.error, s.install_blocked), (None, None));
        assert_eq!(s.status_line, Some(StatusLine::Theirs));
        // No file at all is the same answer, never an error.
        assert!(!status(&place, "qwen").unwrap().installed);
        assert!(status(&place, "nobody").is_err());
        // A hook that is not there is said, not hidden.
        std::fs::remove_file(&place.hook_exe).unwrap();
        assert!(!status(&place, "claude").unwrap().hook_ready);
    }

    #[test]
    fn a_status_crosses_a_stream_as_the_json_the_ui_reads() {
        let (home, place) = Home::new("wire");
        home.write(".claude/settings.json", THEIRS);
        let s = status(&place, "claude").unwrap();
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(json["statusLine"], "theirs");
        assert_eq!(json["hookReady"], true);
        assert!(json["configPath"].is_string() && json["otherHookPath"].is_null());
        assert_eq!(serde_json::from_value::<Status>(json).unwrap(), s);
    }

    #[test]
    fn install_writes_what_the_preview_showed_and_keeps_what_is_not_ours() {
        let (home, place) = Home::new("install");
        let config = home.write(".claude/settings.json", THEIRS);
        let before = json_of(&config);

        let shown = preview(&place, "claude", true).unwrap();
        assert!(
            shown.diff.contains("--agent claude PermissionRequest"),
            "{}",
            shown.diff
        );
        assert!(
            shown.diff.starts_with("Your status line keeps running"),
            "{}",
            shown.diff
        );
        // A preview writes nothing.
        assert_eq!(json_of(&config), before);
        assert!(backups(&config).is_empty());

        let applied = apply(&place, "claude", true, &shown.fingerprint, at(1_800_000_000)).unwrap();
        assert_eq!(applied.path, config);
        let backup = applied.backup.unwrap();
        // Beside the config, whichever way the folder is spelled: the backup's path is the real
        // one, and a temporary folder may be given by a short name (`RUNNER~1` on CI's Windows).
        let real = |p: &Path| p.canonicalize().unwrap();
        assert_eq!(real(backup.parent().unwrap()), real(config.parent().unwrap()));
        assert!(
            backup
                .file_name()
                .unwrap()
                .to_str()
                .unwrap()
                .starts_with("settings.json.bak-20270115-"),
            "{}",
            backup.display()
        );
        // The backup is the file as it was, byte for byte.
        assert_eq!(std::fs::read_to_string(&backup).unwrap(), THEIRS);

        let after = json_of(&config);
        assert_eq!(after["model"], "opus");
        let pre = after["hooks"]["PreToolUse"].as_array().unwrap();
        assert!(
            pre.iter()
                .any(|g| g["hooks"][0]["command"] == "/opt/other/guard --check"),
            "the other tool's hook is still there: {pre:?}"
        );
        // Whatever form this OS writes the command in, it names this place's hook.
        let ours = crate::hook_exe_of(&crate::hook_command(&place.hook_exe, "claude", "Stop"));
        assert!(ours.is_some());
        assert!(
            pre.iter()
                .any(|g| g["hooks"][0]["command"].as_str().and_then(crate::hook_exe_of) == ours),
            "ours runs this place's hook: {pre:?}"
        );
        // Their status line is kept beside the hook, and ours runs in its place.
        assert!(config::runs_ours(
            after["statusLine"]["command"].as_str().unwrap(),
            MARKER
        ));
        let saved = json_of(&place.hook_exe.with_file_name(status_line::PREVIOUS_FILE));
        assert!(saved.to_string().contains("~/bin/my-line.sh"), "{saved}");

        let s = status(&place, "claude").unwrap();
        assert!(s.installed && !s.outdated, "{s:?}");
        assert_eq!(s.status_line, Some(StatusLine::Ours));
    }

    #[test]
    fn an_apply_is_refused_when_the_file_changed_after_its_preview() {
        let (home, place) = Home::new("stale");
        let config = home.write(".claude/settings.json", THEIRS);
        let shown = preview(&place, "claude", true).unwrap();
        // Behind the preview's back: the user, or the agent itself, saved the file.
        let changed = THEIRS.replace("opus", "sonnet");
        std::fs::write(&config, &changed).unwrap();
        let refused = apply(&place, "claude", true, &shown.fingerprint, at(1_800_000_000));
        assert!(refused.is_err(), "{refused:?}");
        assert_eq!(
            std::fs::read_to_string(&config).unwrap(),
            changed,
            "nothing was written"
        );
        assert!(backups(&config).is_empty(), "and nothing backed up");
        // A fresh preview of the file as it is now is accepted.
        let shown = preview(&place, "claude", true).unwrap();
        assert!(apply(&place, "claude", true, &shown.fingerprint, at(1_800_000_000)).is_ok());
        // And the same preview does not write twice.
        assert!(apply(&place, "claude", true, &shown.fingerprint, at(1_800_000_001)).is_err());
        assert_eq!(backups(&config).len(), 1);
    }

    #[test]
    fn remove_puts_the_file_back_as_it_was() {
        let (home, place) = Home::new("remove");
        let config = home.write(".claude/settings.json", THEIRS);
        let before = json_of(&config);
        let shown = preview(&place, "claude", true).unwrap();
        apply(&place, "claude", true, &shown.fingerprint, at(1_800_000_000)).unwrap();
        assert_ne!(json_of(&config), before);

        let shown = preview(&place, "claude", false).unwrap();
        assert!(shown.diff.contains("my-line.sh"), "{}", shown.diff);
        let applied = apply(&place, "claude", false, &shown.fingerprint, at(1_800_000_060)).unwrap();
        assert!(applied.backup.is_some());
        assert_eq!(
            json_of(&config),
            before,
            "their hook and their status line, and nothing of ours"
        );
        assert_eq!(backups(&config).len(), 2, "each write has its own backup");
        assert!(!status(&place, "claude").unwrap().installed);
    }

    #[test]
    fn codex_trust_is_read_and_its_config_is_never_written() {
        let (home, place) = Home::new("codex");
        let toml = "model = \"gpt-5\"\n\n[features]\nhooks = true\n";
        let config = home.write(".codex/config.toml", toml);
        let shown = preview(&place, "codex", true).unwrap();
        assert!(!shown.diff.contains("trusted_hash"), "{}", shown.diff);
        let applied = apply(&place, "codex", true, &shown.fingerprint, at(1_800_000_000)).unwrap();
        assert_eq!(applied.path, home.0.join(".codex").join("hooks.json"));
        assert_eq!(applied.backup, None, "there was no hooks file to back up");
        let s = status(&place, "codex").unwrap();
        assert!(s.installed);
        let trust = s.codex.unwrap();
        assert_eq!(trust.error, None);
        assert!(trust.total > 0 && trust.untrusted == trust.total, "{trust:?}");
        // Only Codex writes its trust: config.toml is the bytes it was.
        assert_eq!(std::fs::read_to_string(&config).unwrap(), toml);
        assert!(
            !std::fs::read_to_string(&applied.path)
                .unwrap()
                .contains("trusted_hash")
        );
    }

    #[test]
    fn a_toml_agent_and_a_plugin_agent_go_through_the_same_three_steps() {
        let (home, place) = Home::new("others");
        // Kimi Code: tables in its own TOML, the user's comments and settings kept.
        let kimi = (crate::KIMI.file)(&place.dirs);
        let theirs = "# my settings\ntheme = \"dark\"\n";
        std::fs::create_dir_all(kimi.parent().unwrap()).unwrap();
        std::fs::write(&kimi, theirs).unwrap();
        let shown = preview(&place, "kimi", true).unwrap();
        let applied = apply(&place, "kimi", true, &shown.fingerprint, at(1_800_000_000)).unwrap();
        assert_eq!(applied.path, kimi);
        assert!(applied.backup.is_some());
        let written = std::fs::read_to_string(&kimi).unwrap();
        assert!(
            written.contains("# my settings") && written.contains(MARKER),
            "{written}"
        );
        assert!(status(&place, "kimi").unwrap().installed);
        let shown = preview(&place, "kimi", false).unwrap();
        apply(&place, "kimi", false, &shown.fingerprint, at(1_800_000_060)).unwrap();
        assert!(!status(&place, "kimi").unwrap().installed);
        assert!(
            std::fs::read_to_string(&kimi)
                .unwrap()
                .starts_with("# my settings\ntheme = \"dark\"")
        );

        // OpenCode: a file of ours under the place's config folder.
        let shown = preview(&place, "opencode", true).unwrap();
        assert!(!shown.diff.is_empty());
        let applied = apply(&place, "opencode", true, &shown.fingerprint, at(1_800_000_000)).unwrap();
        assert!(applied.path.starts_with(&home.0), "{}", applied.path.display());
        assert!(
            std::fs::read_to_string(&applied.path)
                .unwrap()
                .contains(&plugin_marker())
        );
        assert!(status(&place, "opencode").unwrap().installed);
    }

    /// What a distro's agents get: the POSIX command line, the hook by its absolute path, and a
    /// private file kept private. On Windows the forms differ, so this runs where the bridge does.
    #[cfg(unix)]
    #[test]
    fn on_unix_the_entry_is_the_posix_command_and_the_file_keeps_its_mode() {
        use std::os::unix::fs::PermissionsExt;
        let (home, place) = Home::new("posix");
        let config = home.write(".claude/settings.json", THEIRS);
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
        let shown = preview(&place, "claude", true).unwrap();
        let hook = place.hook_exe.display().to_string();
        assert!(hook.starts_with('/'));
        assert!(
            shown
                .diff
                .contains(&format!("'{hook}' --agent claude PermissionRequest")),
            "{}",
            shown.diff
        );
        assert!(!shown.diff.contains("powershell"), "{}", shown.diff);
        let applied = apply(&place, "claude", true, &shown.fingerprint, at(1_800_000_000)).unwrap();
        let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&config), 0o600);
        assert_eq!(mode(&applied.backup.unwrap()), 0o600);
        // Written whole, under its own name: no temporary file is left beside it.
        let left: Vec<_> = std::fs::read_dir(config.parent().unwrap())
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(left.len(), 2, "the config and its backup: {left:?}");
    }
}
