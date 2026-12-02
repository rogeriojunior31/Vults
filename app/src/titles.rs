//! Conversation titles by a small model (T3). After a conversation's first reply, or on *Name
//! again*, Claude Code's smallest model reads its first message and reply and names it. Only a
//! conversation that already talks to Claude Code is named, by the Claude Code it talks to (a WSL
//! distro's for a folder there): its words go nowhere new. Each call is
//! a request on the user's behalf, through the gate's `chat-titles` switch, budget and trace.

use tauri::{AppHandle, Emitter};
use vults_store::conversations::ConversationId;

const SYSTEM: &str = "You name a chat conversation from its first message and reply. Answer with the title only: at most six words, in the language the user wrote in, no quotes, no final period.";

/// Characters of each side sent to the model: enough to tell what it is about.
const SIDE: usize = 1500;
/// The longest title kept.
const TITLE: usize = 60;

/// The model's answer as a title: its first line, without quotes, marks or a final period, cut to
/// [`TITLE`] characters; none when nothing is left.
pub fn clean(raw: &str) -> Option<String> {
    let line = raw.lines().map(str::trim).find(|l| !l.is_empty())?;
    let line = line.trim_start_matches(['#', '*', '-', ' ']);
    let line = line.strip_prefix("Title:").unwrap_or(line);
    let line = line
        .trim()
        .trim_matches(|c: char| matches!(c, '"' | '\'' | '`' | '*' | '\u{201c}' | '\u{201d}'))
        .trim_end_matches('.')
        .trim();
    let title: String = line.split_whitespace().collect::<Vec<_>>().join(" ");
    let title: String = title.chars().take(TITLE).collect();
    (!title.is_empty()).then_some(title)
}

fn side(text: &str) -> String {
    text.chars().take(SIDE).collect()
}

/// Names conversation `id`: reads it, asks the model through the gate, saves and announces the
/// title. Errors are sentences for the logs; the UI says its own.
pub async fn name(app: &AppHandle, id: ConversationId) -> Result<String, String> {
    if !crate::settings::chat_titles(app) {
        return Err("Titles by a model are off.".into());
    }
    let (c, lines) =
        crate::chat::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?;
    let c = c.ok_or("That conversation is gone.")?;
    if c.profile.is_some() || c.engine != "claude" {
        return Err("Only Claude Code conversations are named by a model.".into());
    }
    // A conversation in a WSL distro's folder talks to the distro's Claude Code: its title is
    // asked of that one, in the folder as the distro names it (docs/dev/wsl.md, E11).
    let distro = crate::machines::chat::machine_of(app, std::path::Path::new(&c.folder)).await?;
    if distro.is_none() && !vults_chat::summary::installed() {
        return Err("Claude Code is not installed.".into());
    }
    let first = |who: &str| {
        lines
            .iter()
            .find(|l| l.who == who && !l.text.trim().is_empty())
            .map(|l| side(&l.text))
    };
    let you = first("you").ok_or("Nothing was said yet.")?;
    let text = match first("zeca") {
        Some(reply) => format!("User: {you}\n\nAssistant: {reply}"),
        None => format!("User: {you}"),
    };
    use vults_connectors::Gate as _;
    let gate = crate::gate::shared(app);
    if !gate.allow(crate::gate::TITLES) {
        return Err("Titles by a model are off, or today's limit is spent.".into());
    }
    let started = std::time::Instant::now();
    let answer = match distro {
        Some((machine, dir)) => {
            let launcher = crate::machines::chat::DistroLauncher::new(app, machine);
            let (_stop, mut cancel) = tokio::sync::watch::channel(false);
            let dir = std::path::PathBuf::from(dir);
            vults_chat::summary::question_on(&launcher, SYSTEM, &text, &dir, &mut cancel).await
        }
        None => {
            let dir = crate::paths::chat_dir();
            let _ = std::fs::create_dir_all(&dir);
            vults_chat::summary::summarize(SYSTEM, &text, &dir).await
        }
    };
    gate.done(crate::gate::TITLES, answer.is_ok(), started.elapsed());
    let title = clean(&answer?).ok_or("The model gave no title.")?;
    let saved = title.clone();
    crate::chat::store(move |s| s.conversation_rename(id, &saved)).await?;
    let _ = app.emit("chat-titled", serde_json::json!({ "id": id.0, "title": title }));
    Ok(title)
}

/// After a reply in a Claude Code conversation: the first one names it, when the switch is on.
pub fn after_reply(app: &AppHandle, id: ConversationId) {
    if !crate::settings::chat_titles(app) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // The reply is written by the writer: read it once it is saved.
        crate::writer::flush().await;
        let replies = crate::chat::store(move |s| s.conversation_messages(id))
            .await
            .map(|lines| lines.iter().filter(|l| l.who == "zeca").count())
            .unwrap_or(0);
        if replies == 1
            && let Err(error) = name(&app, id).await
        {
            tracing::info!(%error, "conversation not named");
        }
    });
}

/// *Name again* in a conversation's menu (T3).
#[tauri::command]
pub async fn chat_retitle(app: AppHandle, window: tauri::Webview, id: i64) -> Result<String, String> {
    if !crate::runtime::card_host(&window) {
        return Err("Chat history belongs to the island or Nest.".into());
    }
    name(&app, ConversationId(id)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_title_is_one_plain_bounded_line() {
        assert_eq!(
            clean("\"Fix the updater channel.\"\n").as_deref(),
            Some("Fix the updater channel")
        );
        assert_eq!(
            clean("\n\n## **Repos da semana**\nmore").as_deref(),
            Some("Repos da semana")
        );
        assert_eq!(clean("Title: Plan  the   trip").as_deref(), Some("Plan the trip"));
        assert_eq!(clean(&"x".repeat(200)).map(|t| t.chars().count()), Some(TITLE));
        assert_eq!(clean("   \n  "), None);
        assert_eq!(clean("\"\""), None);
    }
}
