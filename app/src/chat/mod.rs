//! Chat from the island, and the files dropped on it.
//!
//! Consolidated under [`ActorId`] and [`SessionSlot`] with focused submodules.

mod actor;
mod api_ops;
mod btw_ops;
mod checkpoint_ops;
mod conversation_ops;
mod diff_ops;
mod drop_ops;
mod engine_ops;
mod handoff_ops;
mod history_ops;
mod hosts;
mod lineage_ops;
mod load_ops;
mod models_ops;
mod plan_ops;
pub(crate) mod provider_status;
mod routing;
mod scheduled_ops;
mod specialist_behind;
mod specialist_defaults;
mod specialist_delete;
mod specialist_ops;
mod specialist_pick;
mod turn;
mod turn_stream;
mod waiting;
mod workspace_ops;

#[cfg(test)]
mod tests_actor;
#[cfg(test)]
mod tests_specialist;
#[cfg(test)]
mod tests_turns;
#[cfg(test)]
mod tests_waiting;

pub use actor::{ActorId, ChatHost, SpecialistChatState};

/// Zeca's chat and the specialists', as two views of one table of live conversations.
pub fn manage_hosts(app: &tauri::AppHandle) {
    use tauri::Manager;
    let host = ChatHost::new();
    app.manage(SpecialistChatState::sharing(&host));
    app.manage(host);
}
#[cfg(test)]
pub use api_ops::ApiStatus;
pub(crate) use api_ops::api_choice;
pub(crate) use checkpoint_ops::{clear_store, delete_checkpoint_refs};
pub(crate) use drop_ops::set_island_recipient;
pub use drop_ops::{chat_paste, clean_inbox, on_drag, on_island_drop};
pub(crate) use engine_ops::{idle_conversations, resume_turn, settle_idle, valid_session};
pub(crate) use handoff_ops::{
    Scheduled, address, check_ready, delegate, delegates, keep_addressed, scheduled, specialist_busy,
};
#[cfg(any(target_os = "linux", windows))]
pub(crate) use routing::voice_command;
pub(crate) use scheduled_ops::{ZECA, scheduled_zeca};

/// Whether a recording for `profile`'s conversation (Zeca's when none), made at `generation`,
/// still belongs to it: its words never land in a conversation opened since.
pub(crate) fn voice_still(
    app: &tauri::AppHandle,
    profile: Option<&str>,
    generation: u32,
) -> Result<(), String> {
    use tauri::Manager;
    match profile {
        None => front(app).check_companion(generation),
        Some(profile) => app
            .state::<SpecialistChatState>()
            .existing(profile)?
            .ok_or("That specialist's conversation is closed.")?
            .check_generation(generation),
    }
}
pub(crate) use routing::{busy_in, cli_settings, front};
pub(crate) use specialist_defaults::specialist_brief;
pub use turn::{any_busy, busy, forget_current, keep_cut_turns};
pub(crate) use waiting::attention;
pub use workspace_ops::chat_recent_folders;

macro_rules! chat_commands {
    ($($mod_name:ident :: $fn_name:ident),* $(,)?) => {
        pub(crate) fn is_command(name: &str) -> bool {
            matches!(name, $(stringify!($fn_name))|*)
        }

        fn run_handler(
            handler: impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool,
            invoke: tauri::ipc::Invoke<tauri::Wry>,
        ) -> bool {
            handler(invoke)
        }

        pub(crate) fn handle_command(invoke: tauri::ipc::Invoke<tauri::Wry>) -> bool {
            run_handler(tauri::generate_handler![$($mod_name :: $fn_name),*], invoke)
        }
    };
}

// *Check before done* belongs to the chat's hand-offs; its command sits with them, off lib.rs.
use crate::profiles;
// The deep memory's items sit beside the chat's memory in the Nest; off lib.rs too.
use crate::journal::items as memory_items;
use crate::journal::sessions as memory_sessions;
use crate::journal::share as memory_share;

chat_commands![
    actor::chat_draft,
    actor::chat_prepare_zeca,
    actor::chat_running,
    actor::chat_take_queued,
    api_ops::api_key_clear,
    api_ops::api_key_set,
    api_ops::api_key_status,
    api_ops::api_model_set,
    api_ops::api_models,
    api_ops::api_provider_set,
    api_ops::api_providers,
    btw_ops::chat_btw,
    btw_ops::chat_btw_fork,
    checkpoint_ops::chat_checkpoints,
    checkpoint_ops::chat_rewind,
    checkpoint_ops::chat_rewind_preview,
    diff_ops::project_override_summary,
    diff_ops::workspace_commits,
    diff_ops::workspace_create_branch,
    diff_ops::workspace_default_branch,
    diff_ops::workspace_diff_v2,
    drop_ops::chat_paste,
    engine_ops::chat_switch_engine,
    lineage_ops::chat_continue,
    lineage_ops::chat_fork,
    history_ops::chat_mark,
    history_ops::chat_project_mark,
    history_ops::chat_projects,
    history_ops::chat_search,
    models_ops::chat_engines,
    models_ops::chat_models,
    models_ops::chat_pick,
    models_ops::chat_sign_in,
    models_ops::set_chat_pick,
    plan_ops::chat_save_plan,
    provider_status::provider_recheck,
    provider_status::provider_snapshots,
    specialist_ops::specialist_chat_choice_set,
    profiles::set_specialist_check,
    memory_items::memory_items,
    memory_items::memory_item_set,
    memory_items::memory_item_edit,
    memory_items::memory_item_pin,
    memory_items::memory_item_add,
    memory_items::memory_item_source,
    memory_sessions::memory_sessions_search,
    memory_sessions::memory_session_around,
    memory_share::memory_agents_status,
    memory_share::memory_agents_preview,
    memory_share::memory_agents_apply,
    memory_share::memory_context_set,
    specialist_pick::specialist_chat_pick,
    specialist_delete::agent_profile_delete,
    specialist_pick::specialist_chat_switch,
    conversation_ops::conversation_current,
    conversation_ops::conversation_delete,
    conversation_ops::conversation_list,
    conversation_ops::conversation_open,
    conversation_ops::conversation_reset,
    conversation_ops::conversation_send,
    conversation_ops::conversation_pick_files,
    conversation_ops::conversation_draft_set,
    waiting::conversation_decide,
    waiting::conversation_reply,
    waiting::conversation_rename,
    waiting::conversation_snapshot,
    waiting::conversation_stop,
    waiting::conversation_steer,
    workspace_ops::chat_branch_diff,
    workspace_ops::chat_check_folder,
    workspace_ops::chat_commit,
    workspace_ops::chat_folder_diff,
    workspace_ops::chat_paths,
    workspace_ops::chat_pick_folder,
    workspace_ops::chat_push,
    workspace_ops::chat_recent_folders,
    workspace_ops::chat_skills,
];

/// One thing done with the database, off the async runtime.
pub(crate) async fn store<T: Send + 'static>(
    work: impl FnOnce(&mut vults_store::Store) -> Result<T, vults_store::Error> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        vults_store::Store::open(&crate::history::dir()).and_then(|mut s| work(&mut s))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}
