//! Engine detection, model catalogs, per-folder model/effort picks, and CLI sign-in.

use std::collections::HashMap;
use std::path::Path;

use tauri::{AppHandle, Manager};
use vults_chat::Provider;

use crate::paths;
use crate::settings::{self, SettingsState};

/// What the user's Codex lists, asked once per run: each ask starts an app-server.
pub(crate) static CODEX_MODELS: std::sync::Mutex<Option<Vec<vults_chat::ModelChoice>>> =
    std::sync::Mutex::new(None);
/// What the user's Claude Code lists, once a session asks; kept until the app quits.
pub(crate) static CLAUDE_MODELS: std::sync::Mutex<Option<Vec<vults_chat::ModelChoice>>> =
    std::sync::Mutex::new(None);
/// What each ACP agent lists, by its key; kept until the app quits.
static ACP_MODELS: std::sync::LazyLock<std::sync::Mutex<HashMap<String, Vec<vults_chat::ModelChoice>>>> =
    std::sync::LazyLock::new(Default::default);
/// Model lists by distro and engine.
type DistroModels = HashMap<(String, String), Vec<vults_chat::ModelChoice>>;
/// What a distro's CLIs list, by distro and engine; kept until the app quits.
static DISTRO_MODELS: std::sync::LazyLock<std::sync::Mutex<DistroModels>> =
    std::sync::LazyLock::new(Default::default);

/// Where a pick is kept: the folder, or `""` for the chat's own empty one.
pub(crate) fn folder_key(dir: Option<&Path>) -> String {
    match dir {
        Some(d) if d != paths::chat_dir() => d.to_string_lossy().into_owned(),
        _ => String::new(),
    }
}

pub(crate) fn engine_key(provider: Provider) -> Option<&'static str> {
    match provider {
        Provider::Claude => Some("claude"),
        Provider::Codex => Some("codex"),
        Provider::ClaudeApi | Provider::Acp(_) => None,
    }
}

/// The engine chosen in Settings for new conversations.
pub(crate) fn new_engine(app: &AppHandle) -> Option<Provider> {
    let state = app.state::<SettingsState>();
    let engine = state.0.lock().ok()?.chat_engine.clone()?;
    match engine.as_str() {
        "claude" => Some(Provider::Claude),
        "codex" => Some(Provider::Codex),
        "api" => Some(Provider::ClaudeApi),
        _ => None,
    }
}

/// The model and effort a new conversation in `dir` starts with: the one picked for this folder,
/// else its project's default when that is for this engine.
pub(crate) async fn pick_for(app: &AppHandle, dir: &Path, provider: Provider) -> settings::Pick {
    let Some(engine) = engine_key(provider) else {
        return settings::Pick::default();
    };
    folder_picks(app, folder_key(Some(dir)))
        .await
        .remove(engine)
        .unwrap_or_default()
}

/// The picks for a folder by engine, each engine its project's default lacks a pick of its own.
async fn folder_picks(app: &AppHandle, key: String) -> std::collections::BTreeMap<String, settings::Pick> {
    let mut picks = crate::projects::picks(crate::projects::record_of(key.clone()).await.as_ref());
    // The chat's own folder belongs to no project.
    if !key.is_empty() {
        let root = settings::project_key_of(app, key).await;
        let defaults = crate::projects::Defaults::of(crate::projects::record_of(root).await.as_ref());
        if let Some(engine) = defaults.engine.clone()
            && let Some(pick) = defaults.pick_for(&engine)
        {
            picks.entry(engine).or_insert(pick);
        }
    }
    picks
}

/// Whether the model takes the effort, as far as its list says (a hand-edited or stale pick would
/// fail every turn); a model not listed, or a list not read yet, is let through to the CLI.
pub(crate) fn effort_fits(provider: Provider, model: Option<&str>, effort: vults_chat::Effort) -> bool {
    let Some(model) = model else { return true };
    let known = match provider {
        Provider::Claude => Some(vults_chat::claude_models()),
        Provider::Codex => CODEX_MODELS.lock().ok().and_then(|m| m.clone()),
        Provider::ClaudeApi | Provider::Acp(_) => None,
    };
    known
        .and_then(|list| list.into_iter().find(|m| m.id == model))
        .is_none_or(|m| m.efforts.contains(&effort.name()))
}

/// A pick the settings may keep: an absolute folder, a model name the CLI can only read as one,
/// and a known effort.
pub(crate) fn check_pick(
    folder: Option<&str>,
    model: Option<&str>,
    effort: Option<&str>,
) -> Result<(), String> {
    if folder.is_some_and(|f| !Path::new(f).is_absolute()) {
        return Err("Unknown folder.".into());
    }
    if model.is_some_and(|m| !vults_chat::valid_model(m)) {
        return Err("Unknown model.".into());
    }
    if effort.is_some_and(|e| vults_chat::Effort::parse(e).is_none()) {
        return Err("Unknown effort.".into());
    }
    Ok(())
}

/// The models already read for `provider` where `dir` runs; never asks a CLI.
pub(crate) async fn known_models(
    app: &AppHandle,
    provider: Provider,
    dir: &Path,
) -> Option<Vec<vults_chat::ModelChoice>> {
    let place = folder_machine(app, Some(&dir.to_string_lossy())).await.ok()?;
    if let Some((machine, _)) = place {
        return DISTRO_MODELS
            .lock()
            .ok()?
            .get(&(machine.to_string(), provider.name()))
            .cloned();
    }
    match provider {
        Provider::Claude => CLAUDE_MODELS.lock().ok()?.clone(),
        Provider::Codex => CODEX_MODELS.lock().ok()?.clone(),
        Provider::Acp(key) => ACP_MODELS.lock().ok()?.get(key).cloned(),
        Provider::ClaudeApi => None,
    }
}

/// `pick` with what it leaves out taken from the CLI's defaults in `models`: its default model,
/// and that model's effort. A list not read yet leaves the pick as it is.
pub(crate) fn filled(mut pick: settings::Pick, models: Option<&[vults_chat::ModelChoice]>) -> settings::Pick {
    let Some(models) = models else { return pick };
    let model = match &pick.model {
        Some(id) => models.iter().find(|m| &m.id == id),
        None => models.iter().find(|m| m.default),
    };
    if let Some(model) = model {
        pick.model.get_or_insert_with(|| model.id.clone());
        if pick.effort.is_none() {
            pick.effort = model.default_effort.map(str::to_string);
        }
    }
    pick
}

/// The models the chat's CLI offers: Claude Code's aliases, or the user's Codex's own list (asked
/// when the picker first opens with Codex; the codex they logged into fetches it).
#[tauri::command]
pub async fn chat_models(
    app: AppHandle,
    provider: Provider,
    folder: Option<String>,
) -> Result<Vec<vults_chat::ModelChoice>, String> {
    // A conversation in a WSL distro's folder runs the distro's CLI: its models are that CLI's.
    if let Some((machine, dir)) = folder_machine(&app, folder.as_deref()).await? {
        return distro_models(&app, machine, dir, provider).await;
    }
    match provider {
        // The user's Claude Code lists its own, once a session asks; kept until the app quits.
        Provider::Claude => {
            if let Some(known) = CLAUDE_MODELS.lock().ok().and_then(|m| m.clone()) {
                return Ok(known);
            }
            let models =
                vults_chat::claude_models_listed_on(&vults_chat::launch::Local, &paths::chat_dir()).await;
            // A read that failed shows the aliases now and is asked again next time.
            if models.is_empty() {
                return Ok(vults_chat::claude_models());
            }
            if let Ok(mut m) = CLAUDE_MODELS.lock() {
                *m = Some(models.clone());
            }
            Ok(models)
        }
        Provider::Codex => {
            if let Some(known) = CODEX_MODELS.lock().ok().and_then(|m| m.clone()) {
                return Ok(known);
            }
            let models = vults_chat::codex_models(&paths::chat_dir()).await?;
            if let Ok(mut m) = CODEX_MODELS.lock() {
                *m = Some(models.clone());
            }
            Ok(models)
        }
        // An ACP agent lists its own, from a session it opens in a folder of Vults' own; kept
        // until the app quits.
        Provider::Acp(key) => {
            if let Some(known) = ACP_MODELS.lock().ok().and_then(|m| m.get(key).cloned()) {
                return Ok(known);
            }
            let dir = paths::chat_dir().join("acp-models");
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let models = vults_chat::acp_models(key, &dir).await?;
            if let Ok(mut m) = ACP_MODELS.lock() {
                m.insert(key.to_string(), models.clone());
            }
            Ok(models)
        }
        Provider::ClaudeApi => Ok(Vec::new()),
    }
}

/// Where the CLI of a conversation in `folder` runs, when that is a WSL distro: the distro and
/// the folder as it names it. None for this computer; an error is the sentence for a distro
/// that cannot be asked now.
pub(crate) async fn folder_machine(
    app: &AppHandle,
    folder: Option<&str>,
) -> Result<Option<(vults_core::MachineId, String)>, String> {
    match folder.filter(|f| !f.trim().is_empty()) {
        Some(folder) => crate::machines::chat::machine_of(app, Path::new(folder)).await,
        None => Ok(None),
    }
}

/// The models a distro's CLI offers, asked of it there and kept by distro and engine until the
/// app quits.
async fn distro_models(
    app: &AppHandle,
    machine: vults_core::MachineId,
    dir: String,
    provider: Provider,
) -> Result<Vec<vults_chat::ModelChoice>, String> {
    let key = (machine.to_string(), provider.name());
    if let Some(known) = DISTRO_MODELS.lock().ok().and_then(|m| m.get(&key).cloned()) {
        return Ok(known);
    }
    let launcher = crate::machines::chat::DistroLauncher::new(app, machine);
    let dir = Path::new(&dir);
    let models = match provider {
        Provider::Claude => {
            let listed = vults_chat::claude_models_listed_on(&launcher, dir).await;
            if listed.is_empty() {
                return Ok(vults_chat::claude_models());
            }
            listed
        }
        Provider::Codex => vults_chat::codex_models_on(&launcher, dir).await?,
        Provider::Acp(key) => vults_chat::acp_models_on(&launcher, key, dir).await?,
        Provider::ClaudeApi => Vec::new(),
    };
    if let Ok(mut m) = DISTRO_MODELS.lock() {
        m.insert(key, models.clone());
    }
    Ok(models)
}

/// The picks for a folder (none: the chat's own), by engine, its project's default among them.
#[tauri::command]
pub async fn chat_pick(
    app: AppHandle,
    folder: Option<String>,
) -> Result<std::collections::BTreeMap<String, settings::Pick>, String> {
    let key = folder_key(folder.as_deref().map(Path::new));
    Ok(folder_picks(&app, key).await)
}

/// Remembers the model and effort for new conversations in `folder` with `provider`.
#[tauri::command]
pub async fn set_chat_pick(
    folder: Option<String>,
    provider: Provider,
    model: Option<String>,
    effort: Option<String>,
) -> Result<(), String> {
    let engine = engine_key(provider).ok_or("The API chat's model is chosen in Settings → Chat & voice.")?;
    check_pick(folder.as_deref(), model.as_deref(), effort.as_deref())?;
    let key = folder_key(folder.as_deref().map(Path::new));
    super::store(move |s| {
        let mut picks = crate::projects::picks(s.project(&key)?.as_ref());
        if model.is_none() && effort.is_none() {
            picks.remove(engine);
        } else {
            picks.insert(engine.to_string(), settings::Pick { model, effort });
        }
        let json = crate::projects::picks_json(&picks);
        s.project_set(
            &key,
            &[(vults_store::projects::Field::Picks, json.as_deref())],
            crate::traces::now_ms(),
        )
    })
    .await
}

/// How each CLI engine of the chat stands, for its menu: `missing` off the PATH the chat starts
/// it with, `signed-in` with its login file there (only looked for, never read), else
/// `installed`.
#[derive(serde::Serialize, Debug, Default, PartialEq, Eq)]
pub struct Engines {
    pub(crate) claude: &'static str,
    pub(crate) codex: &'static str,
    /// The ACP agents installed here (OpenCode, Qwen Code…), by key and title.
    pub(crate) acp: Vec<AcpEngine>,
    /// The WSL distro these are the engines of; none for this computer's.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) distro: Option<String>,
}

#[derive(serde::Serialize, Debug, PartialEq, Eq)]
pub struct AcpEngine {
    pub(crate) id: String,
    pub(crate) title: &'static str,
}

/// An engine still in Labs is offered and run only once the user turned it on there.
pub(crate) fn engine_allowed(app: &AppHandle, provider: Provider) -> Result<(), String> {
    match provider {
        Provider::Acp(key) => match vults_core::labs::Lab::of_acp(key) {
            Some(lab) if !crate::settings::lab(app, lab) => Err(format!(
                "{} is in Labs: turn it on in Settings → Labs to use it in the chat.",
                vults_chat::acp_title(key).unwrap_or(key)
            )),
            _ => Ok(()),
        },
        _ => Ok(()),
    }
}

#[tauri::command]
pub async fn chat_engines(app: AppHandle, folder: Option<String>) -> Result<Engines, String> {
    // A conversation in a WSL distro's folder runs the distro's CLIs: the menu offers those.
    let mut engines = match folder_machine(&app, folder.as_deref()).await? {
        Some((machine, dir)) => distro_engines(&app, &machine, Some(&dir)).await?,
        None => local_engines(&app).await,
    };
    // One still in Labs only once it is turned on there.
    engines.acp.retain(|e| {
        e.id.strip_prefix("acp:")
            .and_then(vults_core::labs::Lab::of_acp)
            .is_none_or(|lab| crate::settings::lab(&app, lab))
    });
    Ok(engines)
}

/// The engines of a WSL distro: each CLI its login shell's `PATH` has. With `dir` (a folder
/// there), Claude Code and Codex are also asked whether they are signed in, by their own
/// `auth status`: no file of theirs is looked for or read from here. A CLI that does not say
/// is taken as signed in: its first turn says otherwise in its own words.
pub(crate) async fn distro_engines(
    app: &AppHandle,
    machine: &vults_core::MachineId,
    dir: Option<&str>,
) -> Result<Engines, String> {
    let found = crate::machines::chat::engines(app, machine).await?;
    let has = |program: &str| found.iter().any(|name| name == program);
    let launcher = crate::machines::chat::DistroLauncher::new(app, machine.clone());
    let state = async |provider: Provider, program: &str| -> &'static str {
        if !has(program) {
            return "missing";
        }
        let Some(dir) = dir else {
            return "installed";
        };
        match vults_chat::signed_in_on(&launcher, provider, Path::new(dir)).await {
            Some(false) => "installed",
            Some(true) | None => "signed-in",
        }
    };
    let (claude, codex) = tokio::join!(state(Provider::Claude, "claude"), state(Provider::Codex, "codex"));
    Ok(Engines {
        claude,
        codex,
        distro: machine.distro().map(str::to_owned),
        acp: vults_chat::acp::agents()
            .iter()
            .filter(|agent| has(agent.program))
            .map(|agent| AcpEngine {
                id: format!("acp:{}", agent.name),
                title: agent.title,
            })
            .collect(),
    })
}

/// This computer's engines, with each CLI's own word on its login from where it stands (its
/// provider status, asked again when over a minute old): that word beats the file check (a
/// keychain login or a key counts); where it could not say, the file check stands.
async fn local_engines(app: &AppHandle) -> Engines {
    use vults_chat::launch::probe::State;
    let mut engines = files_engines().await;
    let status = super::provider_status::here(app).await;
    for (state, id) in [(&mut engines.claude, "claude"), (&mut engines.codex, "codex")] {
        let Some(found) = status.iter().find(|s| s.id == id) else {
            continue;
        };
        *state = match (found.state, found.signed_in) {
            (State::Missing, _) => "missing",
            (_, Some(true)) => "signed-in",
            (_, Some(false)) => "installed",
            (_, None) if *state == "missing" => "installed",
            (_, None) => state,
        };
    }
    engines
}

pub(crate) async fn files_engines() -> Engines {
    // The folders may wait on the login shell (up to 2 s at start-up): never on the main thread.
    tokio::task::spawn_blocking(|| {
        let dirs = crate::paths::agent_dirs();
        // On Windows the CLI is `claude.exe` or an npm `claude.cmd`, never a bare `claude`.
        let on_path = vults_chat::summary::on_path;
        Engines {
            claude: engine(
                on_path("claude"),
                &dirs
                    .agent("CLAUDE_CONFIG_DIR", ".claude")
                    .join(".credentials.json"),
            ),
            codex: engine(
                on_path("codex"),
                &vults_agents::codex_home(&dirs).join("auth.json"),
            ),
            acp: vults_chat::acp_installed()
                .into_iter()
                .map(|(key, title)| AcpEngine {
                    id: format!("acp:{key}"),
                    title,
                })
                .collect(),
            distro: None,
        }
    })
    .await
    .unwrap_or(Engines {
        claude: "missing",
        codex: "missing",
        acp: Vec::new(),
        distro: None,
    })
}

pub(crate) fn engine(installed: bool, login: &Path) -> &'static str {
    match (installed, login.is_file()) {
        (false, _) => "missing",
        (true, true) => "signed-in",
        (true, false) => "installed",
    }
}

/// Opens a terminal running the engine's own sign-in (`claude auth login`, `codex login`): the
/// login happens there, between the user and the CLI; Vults never sees it.
#[tauri::command]
pub async fn chat_sign_in(app: AppHandle, provider: Provider, folder: Option<String>) -> Result<(), String> {
    // Each agent's own sign-in, as its registry probe names it: Google for Antigravity, a
    // provider for OpenCode.
    let id = match provider {
        Provider::Claude => "claude",
        Provider::Codex => "codex",
        Provider::Acp(name) => name,
        Provider::ClaudeApi => "",
    };
    let Some(command) = vults_agents::probe::probe(id).and_then(|p| p.login) else {
        return Err("This engine signs in elsewhere.".into());
    };
    // The engine of a conversation in a WSL distro's folder is the distro's: its sign-in runs
    // in a terminal of that distro, as the user's own shell there would run it.
    if let Some((machine, _)) = folder_machine(&app, folder.as_deref()).await? {
        return crate::machines::chat::run_in_terminal(&app, &machine, None, &command.join(" ")).await;
    }
    vults_platform::terminal::run(command)
}
