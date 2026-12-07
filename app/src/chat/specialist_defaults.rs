//! Specialist snapshot loading, execution defaults, project binding, and brief assembly.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use vults_chat::{Chat, Provider};
use vults_store::conversations;
use vults_store::profiles::Snapshot;

use crate::paths;

use super::actor::{ChatState, SpecialistChatState};
use super::engine_ops::engine_name;
use super::models_ops::{CLAUDE_MODELS, CODEX_MODELS, Engines, effort_fits, filled, folder_key};

/// The model a specialist runs when its profile names none: the most capable of each engine.
const BEST_CLAUDE: &str = "opus";
/// The effort a specialist runs at when its profile names none.
const BEST_EFFORT: vults_chat::Effort = vults_chat::Effort::High;

pub(crate) async fn specialist_snapshot(profile: &str) -> Result<Snapshot, String> {
    if let Some(preset) = vults_zeca::profiles::PRESETS.iter().find(|p| p.id == profile) {
        return Ok(Snapshot {
            source: vults_store::profiles::Source::Preset {
                id: preset.id.into(),
                revision: preset.revision,
            },
            title: preset.title.into(),
            about: preset.about.into(),
            instructions: preset.instructions.into(),
            species: preset.species.into(),
            look: preset.look.into(),
            skills: crate::profiles::preset_skills(preset),
        });
    }
    let id = profile
        .strip_prefix("custom-")
        .and_then(|id| id.parse::<i64>().ok())
        .filter(|id| *id > 0 && format!("custom-{id}") == profile)
        .ok_or("That profile is unavailable.")?;
    super::store(move |s| s.agent_profiles())
        .await?
        .into_iter()
        .find(|p| p.id == id)
        .map(Snapshot::from)
        .ok_or_else(|| "That profile is unavailable.".into())
}

/// Quick and the Nest talk to a specialist through the same runtime (UX8-QS): one owner of its
/// conversation, draft and cards, whichever window shows it.
pub(crate) fn specialist_route(window: &tauri::Webview) -> Result<(), String> {
    if crate::runtime::card_host(window) {
        Ok(())
    } else {
        Err("Specialist Chat is available in the island and the Nest only.".into())
    }
}

pub(crate) async fn specialist_runtime(app: &AppHandle, profile: &str) -> Result<ChatState, String> {
    let snapshot = specialist_snapshot(profile).await?;
    app.state::<SpecialistChatState>().runtime(profile, &snapshot)
}

pub(crate) fn profile_access_key(profile: &Snapshot) -> String {
    match &profile.source {
        vults_store::profiles::Source::Preset { id, .. } => id.clone(),
        vults_store::profiles::Source::Custom { id, .. } => format!("custom-{id}"),
    }
}

pub(crate) fn snapshot_revision(profile: &Snapshot) -> u32 {
    match &profile.source {
        vults_store::profiles::Source::Preset { revision, .. }
        | vults_store::profiles::Source::Custom { revision, .. } => *revision,
    }
}

pub(crate) fn api_companion_tools_enabled(companion: bool, provider: Provider, supports_tools: bool) -> bool {
    companion && provider == Provider::ClaudeApi && supports_tools
}

pub(crate) fn zeca_switch_blocks_turn(zeca_on: bool, specialist: bool) -> bool {
    !zeca_on && !specialist
}

/// The brief a specialist runs with: its instructions and pinned skills in full for every engine,
/// and for one that loads skills on demand (SPEC-7b) an index of them, by when to use each.
pub(crate) fn specialist_brief(profile: &Snapshot) -> vults_chat::skills::Brief {
    let mut text = profile.instructions.clone();
    if profile.skills.is_empty() {
        return text.into();
    }
    text.push_str("\n\nPinned skills:\n");
    let mut index = profile.instructions.clone();
    index.push_str(
        "\n\nPinned skills: load one with the Skill tool whenever its use applies, then follow it.\n",
    );
    let mut skills = Vec::with_capacity(profile.skills.len());
    for kept in &profile.skills {
        // A library skill follows the library: its current text, linked from its folder. One that
        // left the library runs on the copy the profile saved.
        let live = crate::profiles::skill_library::live::current(&kept.id);
        let current = live.as_ref().map(|(l, _)| vults_store::profiles::SkillSnapshot {
            id: kept.id.clone(),
            revision: l.revision,
            title: l.title.clone(),
            about: l.about.clone(),
            content: l.content.clone(),
            files: l.files.clone(),
        });
        let skill = current.as_ref().unwrap_or(kept);
        text.push_str(&format!(
            "\n## {} (revision {})\n{}\n",
            skill.title, skill.revision, skill.content
        ));
        // A reference file is read only where skills load on demand: in full the brief would
        // outgrow what a command line carries.
        if !skill.files.is_empty() {
            let names: Vec<&str> = skill.files.iter().map(|f| f.name.as_str()).collect();
            text.push_str(&format!(
                "(Its reference files, not included here: {}.)\n",
                names.join(", ")
            ));
        }
        let description = skill_about(skill);
        index.push_str(&format!(
            "\n- {}:{} ({}): {}",
            vults_chat::skills::SKILL_PLUGIN,
            skill.id,
            skill.title,
            description
        ));
        skills.push(vults_chat::SkillDoc {
            name: skill.id.clone(),
            description,
            content: skill.content.clone(),
            files: skill
                .files
                .iter()
                .map(|f| (f.name.clone(), f.content.clone()))
                .collect(),
            linked: live.map(|(_, folder)| folder),
        });
    }
    vults_chat::skills::Brief {
        text,
        on_demand: Some(index),
        skills,
    }
}

/// When to use a pinned skill: its own line, the built-in catalog's for a revision saved before
/// the line was kept, or its title.
fn skill_about(skill: &vults_store::profiles::SkillSnapshot) -> String {
    if !skill.about.trim().is_empty() {
        return skill.about.replace(['\n', '\r'], " ");
    }
    vults_zeca::profiles::skill(&skill.id).map_or_else(|| skill.title.clone(), |s| s.about.to_owned())
}

/// A specialist turn must still belong to the exact retained recipient, source and executor.
pub(crate) fn turn_profile(
    chat: &Chat,
    record: Option<&conversations::Conversation>,
    expected: Option<&Snapshot>,
) -> Result<Option<Snapshot>, String> {
    if !chat.is_specialist() {
        if expected.is_some() || record.is_some_and(|c| c.profile.is_some()) {
            return Err("The conversation recipient does not match its runtime.".into());
        }
        return Ok(None);
    }
    let Some(c) = record else {
        return if !chat.started()
            && expected
                .is_some_and(|profile| chat.specialist_brief() == Some(specialist_brief(profile).as_str()))
        {
            expected
                .cloned()
                .ok_or_else(|| "The conversation recipient does not match its runtime.".into())
                .map(Some)
        } else {
            Err("The profile conversation is gone.".into())
        };
    };
    let profile = c
        .profile
        .as_ref()
        .ok_or("The profile conversation has no recipient.")?;
    if expected != Some(profile)
        || c.engine != engine_name(chat)
        || c.frozen.is_some()
        || (chat.provider() != Provider::ClaudeApi && c.history.is_some())
        || (chat.provider() == Provider::ClaudeApi && c.session.is_some())
        || c.settings != "isolated"
        || chat.specialist_brief() != Some(specialist_brief(profile).as_str())
        || folder_key(Some(chat.folder())) != c.folder
        || c.model.as_deref()
            != if chat.provider() == Provider::ClaudeApi {
                Some(chat.api().1)
            } else {
                chat.pick().0
            }
        || c.effort.as_deref().and_then(vults_chat::Effort::parse) != chat.pick().1
        || c.session
            .as_ref()
            .is_some_and(|id| Some(id.as_str()) != chat.session().as_deref())
    {
        return Err("The profile conversation does not match its pinned runtime.".into());
    }
    Ok(Some(profile.clone()))
}

pub(crate) fn check_specialist_state(state: &vults_store::profiles::ProfileState) -> Result<(), String> {
    if state.archived {
        return Err("This agent is archived. Restore it before sending a new message.".into());
    }
    Ok(())
}

pub(crate) fn specialist_project(
    folder: Option<&str>,
    defaults: &vults_store::profiles::ExecutionDefaults,
    bound: bool,
    current: &Path,
) -> Result<PathBuf, String> {
    if matches!(defaults, vults_store::profiles::ExecutionDefaults::Api { .. }) && !bound && folder.is_some()
    {
        return Err(
            "API specialists cannot access projects. Start a new conversation to clear the project.".into(),
        );
    }
    let selected = match folder {
        Some(folder) if Path::new(folder).is_absolute() && Path::new(folder).is_dir() => {
            paths::simplified(std::fs::canonicalize(folder).map_err(|_| "That project is unavailable.")?)
        }
        Some(_) => return Err("That project is unavailable.".into()),
        None => paths::chat_dir(),
    };
    if bound && selected != paths::simplified(current.to_path_buf()) {
        return Err(
            "The conversation project changed. Start a new conversation to choose another project.".into(),
        );
    }
    Ok(selected)
}

pub(crate) fn specialist_from_defaults(
    profile: &Snapshot,
    defaults: &vults_store::profiles::ExecutionDefaults,
    dir: PathBuf,
    api_model: Option<&str>,
) -> Result<Chat, String> {
    use vults_store::profiles::ExecutionDefaults;
    let mut spec = vults_agents::driver::Spec::in_dir(dir);
    spec.state_dir = Some(
        paths::data_dir()
            .join("specialists")
            .join(profile_access_key(profile))
            .join("codex"),
    );
    let (provider, api) = match defaults {
        ExecutionDefaults::Claude { model, effort } => {
            spec.model = model.clone();
            spec.effort = effort.as_deref().and_then(vults_chat::Effort::parse);
            if spec
                .effort
                .is_some_and(|e| !effort_fits(Provider::Claude, model.as_deref(), e))
            {
                return Err("The saved effort is not supported by this model.".into());
            }
            (Provider::Claude, None)
        }
        ExecutionDefaults::Api { provider, model } => {
            let provider = super::api_ops::provider(provider)?;
            let model = model.as_deref().or(api_model).unwrap_or(provider.default_model);
            if !vults_chat::valid_model(model) {
                return Err("Choose a model in this agent's conversation defaults.".into());
            }
            (Provider::ClaudeApi, Some((provider, model.to_owned())))
        }
        ExecutionDefaults::Codex { model, effort } => {
            spec.model = model.clone();
            spec.effort = effort.as_deref().and_then(vults_chat::Effort::parse);
            if spec
                .effort
                .is_some_and(|e| !effort_fits(Provider::Codex, model.as_deref(), e))
            {
                return Err("The saved effort is not supported by this model.".into());
            }
            (Provider::Codex, None)
        }
        ExecutionDefaults::Antigravity { model, effort } => {
            spec.model = model.clone();
            spec.effort = effort.as_deref().and_then(vults_chat::Effort::parse);
            let agy = vults_chat::acp::agent("antigravity")
                .ok_or("Antigravity is not available on this computer.")?;
            (Provider::Acp(agy.name), None)
        }
        ExecutionDefaults::Grok { model, effort } => {
            spec.model = model.clone();
            spec.effort = effort.as_deref().and_then(vults_chat::Effort::parse);
            let grok =
                vults_chat::acp::agent("grok").ok_or("Grok Build is not available on this computer.")?;
            (Provider::Acp(grok.name), None)
        }
    };
    Chat::specialist_for(provider, spec, None, None, api, specialist_brief(profile))
}

pub(crate) fn best_defaults(
    defaults: &vults_store::profiles::ExecutionDefaults,
    ready: Option<&Engines>,
) -> vults_store::profiles::ExecutionDefaults {
    use vults_store::profiles::ExecutionDefaults;
    let effort = |provider: Provider, model: Option<&str>, effort: &Option<String>| {
        effort
            .clone()
            .or_else(|| effort_fits(provider, model, BEST_EFFORT).then(|| BEST_EFFORT.name().to_string()))
    };
    match defaults {
        ExecutionDefaults::Claude {
            model: None,
            effort: e,
        } if ready.is_some_and(|r| r.claude != "signed-in" && r.codex == "signed-in") => {
            ExecutionDefaults::Codex {
                effort: effort(Provider::Codex, None, e),
                model: None,
            }
        }
        ExecutionDefaults::Claude { model, effort: e } => {
            let model = model.clone().or_else(|| Some(BEST_CLAUDE.to_string()));
            ExecutionDefaults::Claude {
                effort: effort(Provider::Claude, model.as_deref(), e),
                model,
            }
        }
        ExecutionDefaults::Codex { model, effort: e } => ExecutionDefaults::Codex {
            effort: effort(Provider::Codex, model.as_deref(), e),
            model: model.clone(),
        },
        same @ (ExecutionDefaults::Api { .. }
        | ExecutionDefaults::Antigravity { .. }
        | ExecutionDefaults::Grok { .. }) => same.clone(),
    }
}

pub(crate) fn new_specialist(
    app: &AppHandle,
    profile: &Snapshot,
    defaults: &vults_store::profiles::ExecutionDefaults,
    dir: PathBuf,
) -> Result<Chat, String> {
    // Grok Build runs an agent only while its Lab is on, as it joins Zeca's chat: a saved choice
    // outlives the Lab being turned off.
    if matches!(defaults, vults_store::profiles::ExecutionDefaults::Grok { .. })
        && !crate::settings::lab(app, vults_core::labs::Lab::AcpGrok)
    {
        return Err("Grok Build is in Labs: turn it on in Settings → Labs to use it for an agent.".into());
    }
    if dir == paths::chat_dir() {
        std::fs::create_dir_all(&dir).map_err(|_| "Could not prepare the agent conversation folder.")?;
    }
    let model = if let vults_store::profiles::ExecutionDefaults::Api { provider, .. } = defaults {
        app.state::<crate::settings::SettingsState>()
            .0
            .lock()
            .ok()
            .and_then(|s| s.api_models.get(provider).cloned())
    } else {
        None
    };
    let defaults = &filled_defaults(defaults);
    specialist_from_defaults(profile, defaults, dir, model.as_deref())
}

fn filled_defaults(
    defaults: &vults_store::profiles::ExecutionDefaults,
) -> vults_store::profiles::ExecutionDefaults {
    use vults_store::profiles::ExecutionDefaults as D;
    let (models, model, effort) = match defaults {
        D::Claude { model, effort } => (CLAUDE_MODELS.lock().ok().and_then(|m| m.clone()), model, effort),
        D::Codex { model, effort } => (CODEX_MODELS.lock().ok().and_then(|m| m.clone()), model, effort),
        D::Api { .. } | D::Antigravity { .. } | D::Grok { .. } => return defaults.clone(),
    };
    let pick = filled(
        crate::settings::Pick {
            model: model.clone(),
            effort: effort.clone(),
        },
        models.as_deref(),
    );
    match defaults {
        D::Claude { .. } => D::Claude {
            model: pick.model,
            effort: pick.effort,
        },
        _ => D::Codex {
            model: pick.model,
            effort: pick.effort,
        },
    }
}
