//! `/continue` in the chat: words for a watched session that has
//! stopped, resumed here (`continuation::continue_session`). Typed by the user, sent to no model of Zeca's.
//! `@Specialist` at the start of a message in Zeca's chat: the user's own words go to that
//! specialist, in a new conversation of its own, and its answer back to the window, never to Zeca.

use std::path::PathBuf;

use serde::Serialize;
use tauri::AppHandle;

/// What `/continue` says back, as `/remember` does: an English sentence the window translates, and
/// its detail.
#[derive(Serialize, Debug, PartialEq)]
pub struct Said {
    pub said: &'static str,
    pub detail: Option<String>,
}

fn said((said, detail): crate::continuation::Said) -> Said {
    Said { said, detail }
}

/// A `/continue` typed in the chat; none for any other text.
#[tauri::command]
pub async fn continue_command(
    app: AppHandle,
    window: tauri::Webview,
    text: String,
    folder: Option<String>,
    generation: u32,
) -> Result<Option<Said>, String> {
    if ![crate::ISLAND, crate::NEST].contains(&window.label()) {
        return Err("only the chat can do this".into());
    }
    let trimmed = text.trim();
    let Some(rest) = trimmed
        .strip_prefix("/continue")
        .filter(|r| r.is_empty() || r.starts_with(char::is_whitespace))
    else {
        return Ok(None);
    };
    let state = crate::chat::front(&app);
    let _recipient = state.companion_command(generation, folder.as_deref())?;
    let words = rest.trim().to_string();
    if words == "stop" {
        return Ok(Some(said(
            crate::continuation::stop_continuation(app.clone()).await,
        )));
    }
    if words.is_empty() {
        return Ok(Some(said((
            "Say what to tell it: /continue followed by your words.",
            None,
        ))));
    }
    let Some(cwd) = folder.map(PathBuf::from).filter(|d| d.is_absolute()) else {
        return Ok(Some(said((
            "This conversation has no folder: pick one first.",
            None,
        ))));
    };
    Ok(Some(said(
        crate::continuation::continue_session(app.clone(), cwd.to_string_lossy().into_owned(), words).await,
    )))
}

/// A specialist a message in Zeca's chat can start with: every one not archived.
#[derive(Serialize)]
pub struct Addressee {
    id: String,
    title: String,
    about: String,
    /// One that ships with Vults: the window shows its title and line in the user's language.
    #[serde(rename = "builtIn")]
    built_in: bool,
}

#[tauri::command]
pub async fn specialist_addressees(window: tauri::Webview) -> Result<Vec<Addressee>, String> {
    if !crate::runtime::card_host(&window) {
        return Err("only the chat can do this".into());
    }
    let all = crate::chat::delegates().await;
    Ok(all
        .into_iter()
        .map(|(id, title, about)| Addressee {
            built_in: !id.starts_with("custom-"),
            id,
            title,
            about,
        })
        .collect())
}

/// How a message the user addressed to a specialist ended, and the conversation that keeps it.
#[derive(Serialize, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Addressed {
    Answered {
        text: String,
        conversation: Option<i64>,
    },
    Stopped {
        conversation: Option<i64>,
    },
    Failed {
        message: String,
        conversation: Option<i64>,
    },
}

impl Addressed {
    fn of(run: crate::delegate::Delegated, conversation: Option<i64>) -> Self {
        use crate::delegate::Delegated;
        match run {
            Delegated::Answered(text) => Self::Answered { text, conversation },
            Delegated::Stopped => Self::Stopped { conversation },
            Delegated::Failed(message) => Self::Failed {
                message,
                conversation,
            },
        }
    }
}

/// The user's own words, so no card: sending them is the click, as in the specialist's own chat.
/// The run is a hand-off as Zeca's `specialist_ask` (its profile, engine, access and cards).
#[tauri::command]
pub async fn specialist_address(
    app: AppHandle,
    window: tauri::Webview,
    profile: String,
    text: String,
) -> Result<Addressed, String> {
    if !crate::runtime::card_host(&window) {
        return Err("only the chat can do this".into());
    }
    let task = text.trim();
    if task.is_empty() || task.chars().count() > crate::delegate::TASK {
        return Err("A message for a specialist holds 1 to 8000 characters.".into());
    }
    let (run, conversation) = crate::chat::address(&app, &profile, task.to_owned()).await?;
    Ok(Addressed::of(run, conversation))
}

/// A message addressed to a specialist and how it ended, as the window keeps it in Zeca's
/// conversation once the answer came while that conversation was still the one shown.
#[derive(Serialize, serde::Deserialize, Debug, PartialEq)]
pub struct AddressedLine {
    name: String,
    asked: String,
    state: String,
    text: String,
}

impl AddressedLine {
    /// Only an ended run, bounded: the name and words the user sent, an answer at most 256 KB.
    fn checked(self) -> Result<Self, String> {
        let ended = ["answered", "stopped", "failed"].contains(&self.state.as_str());
        if !ended || self.name.trim().is_empty() || self.name.len() > 200 {
            return Err("Not a message addressed to a specialist.".into());
        }
        if self.asked.chars().count() > crate::delegate::TASK + 210 || self.text.len() > 256 * 1024 {
            return Err("Too long to keep.".into());
        }
        Ok(self)
    }
}

#[tauri::command]
pub async fn addressed_keep(
    app: AppHandle,
    window: tauri::Webview,
    line: AddressedLine,
) -> Result<(), String> {
    if !crate::runtime::card_host(&window) {
        return Err("only the chat can do this".into());
    }
    let line = line.checked()?;
    let text = serde_json::to_string(&line).map_err(|e| e.to_string())?;
    crate::chat::keep_addressed(&app, &line.asked, text).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::delegate::Delegated;

    #[test]
    fn only_an_ended_bounded_addressed_line_is_kept() {
        let line = |state: &str, text: usize| AddressedLine {
            name: "Reviewer".into(),
            asked: "@Reviewer look".into(),
            state: state.into(),
            text: "x".repeat(text),
        };
        assert!(line("answered", 10).checked().is_ok());
        assert!(line("failed", 10).checked().is_ok());
        assert!(
            line("working", 10).checked().is_err(),
            "a run still going is not kept"
        );
        assert!(line("answered", 300 * 1024).checked().is_err());
        assert!(
            AddressedLine {
                name: " ".into(),
                ..line("answered", 1)
            }
            .checked()
            .is_err()
        );
    }

    #[test]
    fn an_addressed_run_says_how_it_ended_and_where_it_is_kept() {
        let answered = Addressed::of(Delegated::Answered("Looks good.".into()), Some(7));
        assert_eq!(
            serde_json::to_value(answered).unwrap(),
            serde_json::json!({ "kind": "answered", "text": "Looks good.", "conversation": 7 })
        );
        let stopped = Addressed::of(Delegated::Stopped, None);
        assert_eq!(
            serde_json::to_value(stopped).unwrap(),
            serde_json::json!({ "kind": "stopped", "conversation": null })
        );
        let failed = Addressed::of(Delegated::Failed("No engine.".into()), Some(3));
        assert_eq!(
            serde_json::to_value(failed).unwrap(),
            serde_json::json!({ "kind": "failed", "message": "No engine.", "conversation": 3 })
        );
    }
}
