//! Ephemeral `/btw <question>` side-question commands (`CHAT-5`).

use std::path::{Path, PathBuf};

use tauri::AppHandle;
use vults_chat::Provider;
use vults_store::conversations::{self, ConversationId};

use crate::paths;

use super::actor::{ActorId, ChatState};
use super::api_ops::api_choice;
use super::checkpoint_ops::resolve_actor;
use super::conversation_ops::conversation_open;
use super::engine_ops::{engine_label, engine_name, engine_provider, settings_name};
use super::history_ops::Opened;
use super::models_ops::{engine_allowed, new_engine};
use super::specialist_defaults::{
    best_defaults, check_specialist_state, new_specialist, profile_access_key, specialist_project,
    specialist_snapshot,
};
use super::specialist_ops::specialist_load;

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BtwAnswer {
    pub question: String,
    pub answer: String,
    pub engine_label: String,
    pub generation: u32,
}

#[derive(Clone)]
enum TargetEngine {
    Claude,
    Codex,
    Api {
        provider: &'static vults_chat::providers::Provider,
        model: String,
    },
}

impl TargetEngine {
    fn label(&self) -> String {
        match self {
            Self::Claude => "Claude Code".into(),
            Self::Codex => "Codex".into(),
            Self::Api { provider, .. } => provider.label.to_string(),
        }
    }
}

async fn api_if_configured(app: &AppHandle) -> Result<Option<TargetEngine>, String> {
    let (provider, model) = api_choice(app);
    if model.trim().is_empty() {
        return Ok(None);
    }
    if provider.local {
        return Ok(Some(TargetEngine::Api { provider, model }));
    }
    let has_key = tauri::async_runtime::spawn_blocking(move || vults_secrets::has(provider.secret()))
        .await
        .map_err(|_| "Can't read the API key.".to_string())?;
    Ok(has_key.then_some(TargetEngine::Api { provider, model }))
}

async fn resolve_target_engine(
    app: &AppHandle,
    provider: Provider,
    record: Option<&conversations::Conversation>,
) -> Result<TargetEngine, String> {
    if let Some(c) = record
        && let Some(api_id) = c.engine.strip_prefix("api:")
    {
        let api_provider = super::api_ops::provider(api_id)?;
        let model = c
            .model
            .clone()
            .filter(|m| !m.trim().is_empty())
            .unwrap_or_else(|| api_provider.default_model.to_string());
        if model.trim().is_empty() {
            return Err("This conversation has no API model selected.".into());
        }
        return Ok(TargetEngine::Api {
            provider: api_provider,
            model,
        });
    }
    match provider {
        Provider::ClaudeApi => {
            let (api_provider, model) = api_choice(app);
            if model.trim().is_empty() {
                return Err("Choose a model for this API provider first.".into());
            }
            Ok(TargetEngine::Api {
                provider: api_provider,
                model,
            })
        }
        Provider::Claude => Ok(TargetEngine::Claude),
        Provider::Codex => Ok(TargetEngine::Codex),
        Provider::Acp(_) => {
            if let Some(api) = api_if_configured(app).await? {
                return Ok(api);
            }
            if vults_chat::summary::installed() {
                return Ok(TargetEngine::Claude);
            }
            if vults_chat::summary::on_path("codex") {
                return Ok(TargetEngine::Codex);
            }
            Err("Side questions require Claude Code, Codex, or a configured API provider.".into())
        }
    }
}

fn collect_context_lines(
    saved: &[conversations::Message],
    live_busy: bool,
    live_sent: Option<&(String, Vec<String>)>,
    live_partial: &str,
) -> Vec<(String, String)> {
    let mut lines: Vec<(String, String)> = saved.iter().map(|m| (m.who.clone(), m.text.clone())).collect();
    if live_busy {
        if let Some((text, _)) = live_sent
            && !lines
                .last()
                .is_some_and(|(who, prev)| who == "you" && prev == text)
        {
            lines.push(("you".into(), text.clone()));
        }
        if !live_partial.trim().is_empty() {
            lines.push(("zeca".into(), live_partial.to_string()));
        }
    }
    lines
}

fn seed_title(question: &str) -> String {
    let flat: String = question.split_whitespace().collect::<Vec<_>>().join(" ");
    format!("\u{21b3} {}", flat.chars().take(60).collect::<String>())
}

async fn run_target_completion(
    app: &AppHandle,
    target: &TargetEngine,
    prompt: &str,
    effective_folder: Option<&str>,
) -> Result<String, String> {
    match target {
        TargetEngine::Api { provider, model } => {
            let key = if provider.local {
                None
            } else {
                let p = *provider;
                let key = tauri::async_runtime::spawn_blocking(move || vults_secrets::get(p.secret()))
                    .await
                    .map_err(|_| "Can't read the API key.".to_string())??;
                Some(key.ok_or_else(|| format!("Save a {} API key first.", provider.label))?)
            };
            vults_chat::btw::ask_api(
                provider,
                key.as_deref(),
                model,
                vults_chat::btw::SYSTEM_PROMPT,
                prompt,
            )
            .await
        }
        TargetEngine::Claude | TargetEngine::Codex => {
            let folder_path = effective_folder
                .map(PathBuf::from)
                .unwrap_or_else(paths::chat_dir);
            let distro = crate::machines::chat::machine_of(app, &folder_path).await?;
            let (_stop, mut cancel) = tokio::sync::watch::channel(false);
            let sys = vults_chat::btw::SYSTEM_PROMPT;
            if let Some((machine, dir)) = distro {
                let launcher = crate::machines::chat::DistroLauncher::new(app, machine);
                return match target {
                    TargetEngine::Codex => {
                        vults_chat::btw::ask_codex_on(&launcher, sys, prompt, Path::new(&dir), &mut cancel)
                            .await
                    }
                    _ => {
                        vults_chat::btw::ask_claude_on(&launcher, sys, prompt, Path::new(&dir), &mut cancel)
                            .await
                    }
                };
            }
            let dir = paths::chat_dir();
            let _ = std::fs::create_dir_all(&dir);
            let local = vults_chat::launch::Local;
            match target {
                TargetEngine::Codex => {
                    if !vults_chat::summary::on_path("codex") {
                        return Err("Codex is not installed.".into());
                    }
                    vults_chat::btw::ask_codex_on(&local, sys, prompt, &dir, &mut cancel).await
                }
                _ => {
                    if !vults_chat::summary::installed() {
                        return Err("Claude Code is not installed.".into());
                    }
                    vults_chat::btw::ask_claude_on(&local, sys, prompt, &dir, &mut cancel).await
                }
            }
        }
    }
}

/// Runs a single tool-free side question (`/btw`) using bounded recent conversation context,
/// without mutating session state or persisted conversation messages.
#[tauri::command]
pub async fn chat_btw(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    question: String,
    folder: Option<String>,
    generation: u32,
) -> Result<BtwAnswer, String> {
    let state = resolve_actor(&app, &window, &actor).await?;
    state.check_generation(generation)?;
    let clean_question = vults_chat::btw::extract_question(&question)?;
    let (current_id, live_busy, live_sent, live_partial, draft_provider, draft_folder) =
        state.read_slot(|s| {
            (
                s.current,
                s.live.busy,
                s.live.sent.clone(),
                s.live.text.clone(),
                s.draft.provider,
                s.draft.folder.clone(),
            )
        })?;
    let (record, saved_messages) = if let Some(id) = current_id {
        super::store(move |s| Ok((s.conversation(id)?, s.conversation_messages(id)?))).await?
    } else {
        (None, Vec::new())
    };
    let chat_info = state
        .chat
        .try_lock()
        .ok()
        .map(|chat| (chat.provider(), chat.folder().to_string_lossy().into_owned()));
    let provider = record
        .as_ref()
        .and_then(|c| engine_provider(&c.engine))
        .or_else(|| chat_info.as_ref().map(|(p, _)| *p))
        .or(draft_provider)
        .or_else(|| new_engine(&app))
        .unwrap_or(Provider::Claude);
    let effective_folder = record
        .as_ref()
        .map(|c| c.folder.as_str())
        .filter(|f| !f.is_empty())
        .map(str::to_owned)
        .or_else(|| folder.filter(|f| !f.trim().is_empty()))
        .or_else(|| draft_folder.filter(|f| !f.trim().is_empty()))
        .or_else(|| chat_info.map(|(_, f)| f));
    let context_lines = collect_context_lines(&saved_messages, live_busy, live_sent.as_ref(), &live_partial);
    let prompt = vults_chat::btw::build_prompt(&context_lines, &clean_question)?;
    let target = resolve_target_engine(&app, provider, record.as_ref()).await?;
    let engine_label = target.label();
    let answer = run_target_completion(&app, &target, &prompt, effective_folder.as_deref()).await?;
    state.check_generation(generation)?;
    Ok(BtwAnswer {
        question: clean_question,
        answer,
        engine_label,
        generation,
    })
}

fn build_btw_handoff(
    engine: &str,
    provider: Provider,
    model: Option<&str>,
    prior: &[conversations::Message],
    question: &str,
    answer: &str,
) -> Option<String> {
    let mut said: Vec<(String, String)> = prior.iter().map(|l| (l.who.clone(), l.text.clone())).collect();
    said.push(("you".into(), question.to_string()));
    said.push(("zeca".into(), answer.to_string()));
    vults_chat::handoff(
        &engine_label(engine),
        &said,
        vults_chat::handoff_budget(provider, model),
    )
}

async fn create_fork_conversation(
    new: conversations::New,
    prior: Vec<conversations::Message>,
    question: String,
    answer: String,
) -> Result<ConversationId, String> {
    super::store(move |s| {
        let now = crate::traces::now_ms();
        let fork = s.conversation_new(&new, now)?;
        for l in &prior {
            s.conversation_say(fork, &l.who, &l.text, &l.files, l.ms)?;
        }
        s.conversation_say(fork, "you", &question, &[], now)?;
        s.conversation_say(fork, "zeca", &answer, &[], now + 1)?;
        Ok(fork)
    })
    .await
}

async fn prepare_fork_seed(
    app: &AppHandle,
    state: &ChatState,
    actor: &ActorId,
    question: &str,
    folder: Option<String>,
    generation: u32,
) -> Result<(conversations::New, Vec<conversations::Message>, Provider), String> {
    if let Some(source_id) = state.current() {
        let (c, lines) =
            super::store(move |s| Ok((s.conversation(source_id)?, s.conversation_messages(source_id)?)))
                .await?;
        let c = c.ok_or("That conversation is gone.")?;
        match actor {
            ActorId::Zeca if c.profile.is_some() => {
                return Err("A specialist's conversation cannot be forked as Zeca.".into());
            }
            ActorId::Specialist(profile) => {
                let pinned = c
                    .profile
                    .as_ref()
                    .ok_or("That is not a specialist conversation.")?;
                if profile_access_key(pinned) != *profile {
                    return Err("That conversation belongs to another profile.".into());
                }
            }
            ActorId::Zeca => {}
        }
        let provider = engine_provider(&c.engine).ok_or("That conversation's engine is unknown.")?;
        if matches!(actor, ActorId::Zeca) {
            engine_allowed(app, provider)?;
        }
        let new = conversations::New {
            engine: c.engine,
            folder: c.folder,
            title: format!("\u{21b3} {}", c.title),
            model: c.model,
            effort: c.effort,
            settings: c.settings,
            frozen: c.frozen,
            profile: c.profile,
        };
        return Ok((new, lines, provider));
    }

    let title = seed_title(question);
    match actor {
        ActorId::Zeca => {
            let chat = state.navigation(generation)?;
            let provider = chat.provider();
            engine_allowed(app, provider)?;
            let engine = if provider == Provider::ClaudeApi {
                format!("api:{}", api_choice(app).0.id)
            } else {
                engine_name(&chat)
            };
            let folder_str = folder.filter(|f| !f.trim().is_empty()).unwrap_or_else(|| {
                let d = chat.folder();
                if d == paths::chat_dir() {
                    String::new()
                } else {
                    d.to_string_lossy().into_owned()
                }
            });
            let new = conversations::New {
                engine,
                folder: folder_str,
                title,
                model: chat.spec().model.clone(),
                effort: chat.spec().effort.map(|e| e.name().to_string()),
                settings: settings_name(chat.settings()).to_string(),
                frozen: None,
                profile: None,
            };
            Ok((new, Vec::new(), provider))
        }
        ActorId::Specialist(profile) => {
            let key = profile.clone();
            let mut preferences = super::store(move |s| s.agent_profile_state(&key)).await?;
            if let Some(choice) = state.read_slot(|slot| slot.specialist_choice.clone())? {
                preferences.defaults = choice;
            }
            check_specialist_state(&preferences)?;
            let snapshot = match state.read_slot(|slot| slot.profile.clone())? {
                Some(s) => s,
                None => specialist_snapshot(profile).await?,
            };
            let chat = state.navigation(generation)?;
            let selected =
                specialist_project(folder.as_deref(), &preferences.defaults, false, chat.folder())?;
            let defaults = best_defaults(&preferences.defaults, None);
            let fresh = new_specialist(app, &snapshot, &defaults, selected.clone())?;
            let provider = fresh.provider();
            let engine = if provider == Provider::ClaudeApi {
                format!("api:{}", api_choice(app).0.id)
            } else {
                engine_name(&fresh)
            };
            let folder_str = if selected == paths::chat_dir() {
                String::new()
            } else {
                selected.to_string_lossy().into_owned()
            };
            let new = conversations::New {
                engine,
                folder: folder_str,
                title,
                model: fresh.spec().model.clone(),
                effort: fresh.spec().effort.map(|e| e.name().to_string()),
                settings: settings_name(fresh.settings()).to_string(),
                frozen: None,
                profile: Some(snapshot),
            };
            Ok((new, Vec::new(), provider))
        }
    }
}

/// Promotes an ephemeral `/btw` side question and answer into a new forked conversation.
#[tauri::command]
pub async fn chat_btw_fork(
    app: AppHandle,
    window: tauri::Webview,
    actor: ActorId,
    question: String,
    answer: String,
    folder: Option<String>,
    generation: u32,
) -> Result<Opened, String> {
    let state = resolve_actor(&app, &window, &actor).await?;
    let clean_q = vults_chat::btw::extract_question(&question)?;
    let clean_a = answer.trim().to_string();
    if clean_a.is_empty() {
        return Err("Wait for the side-question answer before forking.".into());
    }
    let _guard = state.navigation(generation)?;
    drop(_guard);
    let (new, prior, provider) =
        prepare_fork_seed(&app, &state, &actor, &clean_q, folder, generation).await?;
    let handoff = build_btw_handoff(
        &new.engine,
        provider,
        new.model.as_deref(),
        &prior,
        &clean_q,
        &clean_a,
    );
    let fork_id = create_fork_conversation(new, prior, clean_q, clean_a).await?;
    match &actor {
        ActorId::Zeca => {
            let opened = conversation_open(app, window, ActorId::Zeca, fork_id.0, generation).await?;
            state
                .chat
                .try_lock()
                .map_err(|_| "Chat is busy.")?
                .set_handoff(handoff);
            Ok(opened)
        }
        ActorId::Specialist(profile) => {
            let mut chat = state.navigation(generation)?;
            let opened =
                specialist_load(&app, &state, &mut chat, profile, fork_id, window.label(), None).await?;
            chat.set_handoff(handoff);
            Ok(opened)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collect_context_lines_includes_live_turn_without_duplicating_user_message() {
        let saved = vec![conversations::Message {
            who: "you".into(),
            text: "hello".into(),
            files: vec![],
            ms: 1,
            engine: None,
        }];
        let lines = collect_context_lines(&saved, true, Some(&("hello".into(), vec![])), "partial reply");
        assert_eq!(
            lines,
            vec![
                ("you".into(), "hello".into()),
                ("zeca".into(), "partial reply".into())
            ]
        );
    }

    #[test]
    fn seed_title_clips_and_prefixes_fork_arrow() {
        assert_eq!(
            seed_title("  why   does   this   borrow   fail?  "),
            "\u{21b3} why does this borrow fail?"
        );
    }
}
