//! The deep memory's floor (docs/adr/0009-deep-memory.md, MEM-11): the prompt an agent with no
//! transcript to read relays through its hook goes into the raw index as the user's message, so
//! recall and the Nest's search find what was asked of Qwen Code, Copilot CLI and Kimi Code too.

use tauri::AppHandle;
use vults_agents::prompt_said::{Prompt, prompt_said};
use vults_protocol::{Event, MachineId};
use vults_store::transcripts::{Role, Said, Session, Source};

/// Each hook event as it reaches the runtime: logged, and a prompt to keep written off the loop.
pub fn seen(app: &AppHandle, machine: &MachineId, event: &Event) {
    tracing::debug!(agent = ?event.agent, event = %event.event, "hook");
    let Some(prompt) = prompt_said(event) else {
        return;
    };
    if !(crate::settings::memory(app) && crate::settings::lab(app, vults_core::labs::Lab::DeepMemory)) {
        return;
    }
    let machine = machine.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(e) = keep(&crate::history::dir(), machine, prompt, crate::traces::now_ms()) {
            tracing::warn!(error = %e, "memory: a prompt not kept");
        }
    });
}

fn keep(dir: &std::path::Path, machine: MachineId, p: Prompt, now: i64) -> Result<(), vults_store::Error> {
    let session = Session {
        machine,
        agent: p.agent,
        session: p.session,
        root: p.cwd,
        path: String::new(),
        source: Source::Events,
    };
    let said = Said {
        role: Role::User,
        text: p.text,
        ms: now,
        outside: false,
    };
    // No file to read on from: the cursor stays at 0.
    vults_store::Store::open(dir)?.transcript_append(&session, &[said], 0, false, now)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_kept_prompt_is_found_as_the_user_s_with_its_agent_and_folder() {
        let dir = std::env::temp_dir().join(format!("vults-memory-events-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let prompt = |text: &str| Prompt {
            agent: "kimi".into(),
            session: "kimi/session_1".into(),
            cwd: "/home/me/notes".into(),
            text: text.into(),
        };
        keep(
            &dir,
            MachineId::local(),
            prompt("Rename the notes folder to journal"),
            10,
        )
        .unwrap();
        keep(&dir, MachineId::local(), prompt("Then commit the rename"), 20).unwrap();
        let store = vults_store::Store::open(&dir).unwrap();
        let hits = store.transcript_find("rename notes folder", 5).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(
            (hits[0].agent.as_str(), hits[0].root.as_str(), hits[0].role),
            ("kimi", "/home/me/notes", Role::User)
        );
        let around = store.transcript_around(hits[0].message, 3).unwrap().unwrap();
        assert_eq!(around.lines.len(), 2, "one session, in order");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
