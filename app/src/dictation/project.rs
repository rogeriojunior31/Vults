//! Bounded, local project names for Whisper. Repository text is context, never an instruction.

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Manager};

use vults_workspace::words::extract;
const PROJECTS: usize = 128;

struct Entry {
    roost: String,
    root: PathBuf,
    words: Vec<String>,
}

#[derive(Default)]
pub(super) struct Cache(Mutex<VecDeque<Entry>>);

impl Cache {
    fn insert(&self, entry: Entry) {
        let mut entries = self.0.lock().unwrap_or_else(|e| e.into_inner());
        entries.retain(|e| e.root != entry.root);
        if entries.len() == PROJECTS {
            entries.pop_front();
        }
        entries.push_back(entry);
    }

    pub(super) fn words(&self, window: &vults_platform::focus::Window, cwd: Option<&str>) -> Vec<String> {
        let entries = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(cwd) = cwd {
            return entries
                .iter()
                .filter(|e| Path::new(cwd).starts_with(&e.root))
                .max_by_key(|e| e.root.components().count())
                .map(|e| e.words.clone())
                .unwrap_or_default();
        }
        if !window.is_terminal() && !editor(&window.class) {
            return Vec::new();
        }
        let title = window.title.to_lowercase();
        let exact: Vec<_> = entries
            .iter()
            .filter(|e| named(&title, &e.root.to_string_lossy().to_lowercase()))
            .collect();
        let matches = if exact.is_empty() {
            entries
                .iter()
                .filter(|e| {
                    e.root
                        .file_name()
                        .and_then(|n| n.to_str())
                        .is_some_and(|n| named(&title, &n.to_lowercase()))
                        || named(&title, &e.roost.to_lowercase())
                })
                .collect()
        } else {
            exact
        };
        if matches.len() == 1 {
            matches[0].words.clone()
        } else {
            Vec::new()
        }
    }
}

fn editor(class: &str) -> bool {
    let class = class.to_ascii_lowercase();
    let name = class
        .strip_suffix(".desktop")
        .unwrap_or(&class)
        .rsplit('.')
        .next()
        .unwrap_or(&class);
    matches!(
        name,
        "code"
            | "code-oss"
            | "code-insiders"
            | "cursor"
            | "zed"
            | "kate"
            | "emacs"
            | "vim"
            | "nvim"
            | "sublime_text"
            | "geany"
    ) || name.starts_with("jetbrains-")
}

fn named(title: &str, name: &str) -> bool {
    let word = |c: char| c.is_alphanumeric() || matches!(c, '_' | '-' | '.');
    !name.is_empty()
        && title.match_indices(name).any(|(at, _)| {
            title[..at].chars().next_back().is_none_or(|c| !word(c))
                && title[at + name.len()..].chars().next().is_none_or(|c| !word(c))
        })
}

pub(crate) fn refresh(app: &AppHandle, repo: &crate::roosts::Repo) {
    let enabled = app
        .try_state::<crate::settings::SettingsState>()
        .is_some_and(|s| s.0.lock().is_ok_and(|s| s.dictation_project_vocabulary));
    if enabled && let Some(cache) = app.try_state::<Cache>() {
        cache.insert(Entry {
            roost: repo.name(),
            root: repo.root.clone(),
            words: extract(repo),
        });
    }
}

/// [`refresh`], for the repository of a WSL distro session's folder (docs/dev/wsl.md, I2): the
/// words are read in the distro by its bridge, by the same code, and only the names come back.
/// A distro that cannot be asked leaves what was kept.
pub(crate) async fn refresh_distro(app: &AppHandle, machine: &vults_core::MachineId, cwd: &str) {
    use vults_protocol::bridge::ops;
    let enabled = app
        .try_state::<crate::settings::SettingsState>()
        .is_some_and(|s| s.0.lock().is_ok_and(|s| s.dictation_project_vocabulary));
    if !enabled {
        return;
    }
    let Ok(requests) = crate::machines::agents::reach(app, machine) else {
        return;
    };
    let asked = ops::Folder { cwd: cwd.to_owned() };
    let read: Result<ops::Words, _> = crate::machines::agents::call(
        &requests,
        ops::FILES_WORDS,
        &asked,
        crate::machines::agents::CALL_TIMEOUT,
    )
    .await;
    if let (Ok(read), Some(cache)) = (read, app.try_state::<Cache>())
        && let Some(entry) = distro_entry(read)
    {
        cache.insert(entry);
    }
}

/// What a distro said of a repository, as the cache keeps it: by the root the distro names, so a
/// terminal or an editor whose title names the folder gets its words. None outside a repository.
fn distro_entry(read: vults_protocol::bridge::ops::Words) -> Option<Entry> {
    let root = read.root.filter(|root| root.starts_with('/'))?;
    Some(Entry {
        roost: read.name,
        root: PathBuf::from(root),
        // The bridge bounds them too: a bridge is not trusted to.
        words: read
            .words
            .into_iter()
            .filter(|word| word.len() <= 128 && !word.chars().any(char::is_control))
            .take(vults_workspace::words::WORDS)
            .collect(),
    })
}

#[cfg(test)]
#[path = "project/tests.rs"]
mod tests;
