//! Conversation titles by a small model (T3). After a conversation's first reply, or on *Name
//! again*, a model reads its first message and reply and names it. A conversation is named only by
//! the engine it already talks to, so its words go nowhere new: Claude Code's smallest model, the
//! user's own Codex, or the API provider and model it runs on (a WSL distro's CLI for a folder
//! there). Each call is a request on the user's behalf, through the gate's `chat-titles` switch,
//! budget and trace.

use std::time::Duration;

use tauri::{AppHandle, Emitter};
use vults_chat::providers::{self, Provider as ApiProvider};
use vults_store::conversations::ConversationId;

const SYSTEM: &str = "You name a chat conversation from its first message and reply. Answer with the title only: at most six words, in the language the user wrote in, no quotes, no final period.";

/// Characters of each side sent to the model: enough to tell what it is about.
const SIDE: usize = 1500;
/// The longest title kept.
const TITLE: usize = 60;
/// A title is a few words: past this, the provider is stuck.
const API_TIMEOUT: Duration = Duration::from_secs(30);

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

/// Who names a conversation: the engine it already talks to.
#[derive(Debug, PartialEq)]
enum Namer {
    Claude,
    Codex,
    Api {
        provider: &'static ApiProvider,
        model: String,
    },
}

/// The namer of a conversation on `engine` (`claude`, `codex`, `api:<provider>`, `acp:<key>`) with
/// its saved `model`; why none otherwise. A specialist's conversation keeps the title it was given.
fn namer(engine: &str, model: Option<&str>, specialist: bool) -> Result<Namer, &'static str> {
    if specialist {
        return Err("A specialist's conversation is not named by a model.");
    }
    match engine {
        "claude" => Ok(Namer::Claude),
        "codex" => Ok(Namer::Codex),
        e => {
            let provider = e
                .strip_prefix("api:")
                .and_then(providers::find)
                .ok_or("This engine does not name conversations.")?;
            let model = model
                .filter(|m| !m.trim().is_empty())
                .unwrap_or(provider.default_model);
            if model.is_empty() {
                return Err("This conversation has no model to name it.");
            }
            Ok(Namer::Api {
                provider,
                model: model.to_string(),
            })
        }
    }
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
    let namer = namer(&c.engine, c.model.as_deref(), c.profile.is_some())?;
    // A conversation in a WSL distro's folder talks to the distro's CLI: its title is asked of
    // that one, in the folder as the distro names it (docs/dev/wsl.md, E11).
    let distro = match namer {
        Namer::Api { .. } => None,
        _ => crate::machines::chat::machine_of(app, std::path::Path::new(&c.folder)).await?,
    };
    // Checked before the gate: a call that can't start sends nothing and must not spend the budget.
    let key = match &namer {
        Namer::Claude if distro.is_none() && !vults_chat::summary::installed() => {
            return Err("Claude Code is not installed.".into());
        }
        Namer::Codex if distro.is_none() && !vults_chat::summary::on_path("codex") => {
            return Err("Codex is not installed.".into());
        }
        Namer::Api { provider, .. } if !provider.local => {
            let p: &'static ApiProvider = provider;
            let key = tauri::async_runtime::spawn_blocking(move || vults_secrets::get(p.secret()))
                .await
                .map_err(|_| "Can't read the key.".to_string())??;
            Some(key.ok_or("The provider has no saved key.")?)
        }
        _ => None,
    };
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
    let (_stop, mut cancel) = tokio::sync::watch::channel(false);
    let answer = match (&namer, distro) {
        (Namer::Api { provider, model }, _) => {
            use vults_dictation::cleanup::{Message, Role};
            let messages = [
                Message {
                    role: Role::System,
                    text: SYSTEM.into(),
                },
                Message {
                    role: Role::User,
                    text,
                },
            ];
            vults_chat::filter::complete(provider, key.as_deref(), model, &messages, API_TIMEOUT)
                .await
                .map(|reply| reply.text)
                .map_err(|e| format!("{} gave no title: {e:?}", provider.label))
        }
        (_, Some((machine, dir))) => {
            let launcher = crate::machines::chat::DistroLauncher::new(app, machine);
            let dir = std::path::PathBuf::from(dir);
            match namer {
                Namer::Codex => {
                    vults_chat::summary::codex_question_on(&launcher, SYSTEM, &text, &dir, &mut cancel).await
                }
                _ => vults_chat::summary::question_on(&launcher, SYSTEM, &text, &dir, &mut cancel).await,
            }
        }
        (_, None) => {
            let dir = crate::paths::chat_dir();
            let _ = std::fs::create_dir_all(&dir);
            match namer {
                Namer::Codex => {
                    let local = vults_chat::launch::Local;
                    vults_chat::summary::codex_question_on(&local, SYSTEM, &text, &dir, &mut cancel).await
                }
                _ => vults_chat::summary::summarize(SYSTEM, &text, &dir).await,
            }
        }
    };
    gate.done(crate::gate::TITLES, answer.is_ok(), started.elapsed());
    let title = clean(&answer?).ok_or("The model gave no title.")?;
    let saved = title.clone();
    crate::chat::store(move |s| s.conversation_rename(id, &saved)).await?;
    let _ = app.emit("chat-titled", serde_json::json!({ "id": id.0, "title": title }));
    Ok(title)
}

/// After a reply: the first one names the conversation, when the switch is on.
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
        assert_eq!(clean("`Codex title`").as_deref(), Some("Codex title"));
        assert_eq!(clean(&"x".repeat(200)).map(|t| t.chars().count()), Some(TITLE));
        assert_eq!(clean("   \n  "), None);
        assert_eq!(clean("\"\""), None);
    }

    #[test]
    fn a_conversation_is_named_by_the_engine_it_talks_to() {
        assert_eq!(namer("claude", None, false), Ok(Namer::Claude));
        assert_eq!(namer("codex", Some("gpt-5"), false), Ok(Namer::Codex));
        let anthropic = providers::find("anthropic").unwrap();
        assert_eq!(
            namer("api:anthropic", Some("claude-haiku-4-5"), false),
            Ok(Namer::Api {
                provider: anthropic,
                model: "claude-haiku-4-5".into()
            })
        );
        // No saved model: the provider's default, when it has one.
        assert_eq!(
            namer("api:anthropic", None, false),
            Ok(Namer::Api {
                provider: anthropic,
                model: anthropic.default_model.into()
            })
        );
        // A local server has no default model: without one saved, there is nothing to ask.
        assert!(namer("api:ollama", None, false).is_err());
        assert!(namer("api:ollama", Some("local-model"), false).is_ok());
        for engine in ["acp:opencode", "api:nowhere", "", "gemini"] {
            assert!(namer(engine, Some("m"), false).is_err(), "{engine}");
        }
        // A specialist keeps the title it was given, whatever it runs on.
        assert!(namer("claude", None, true).is_err());
    }
}
