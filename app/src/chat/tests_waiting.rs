//! Unit tests for `Waiting::reply`, policies, unattended runs, and island drops.

use std::sync::Arc;
use std::time::Duration;

use vults_chat::Approver;
use vults_store::profiles::{Snapshot, Source};

use super::actor::{ActorId, ChatState};
use super::drop_ops::{
    Dropped, MAX_ATTACHMENTS, MAX_FILE, copy_file_into, for_recipient, inbox_files, island_takes_drops,
    pasted_name, set_island_recipient,
};
use super::waiting::{
    ChatAnswer, Unattended, Waiting, build_snapshot, settle, settle_in_route, unattended_access,
    unattended_settled,
};
use crate::paths;
use crate::settings;

#[test]
fn waiting_reply_works_identically_for_zeca_and_specialists() {
    let zeca = ChatState::new();
    let profile = Snapshot {
        source: Source::Preset {
            id: "reviewer".into(),
            revision: 1,
        },
        title: "Reviewer".into(),
        about: "Reviews.".into(),
        instructions: "Review.".into(),
        species: "atratus".into(),
        look: "none".into(),
        skills: Vec::new(),
    };
    let specialist = ChatState::specialist(&profile).unwrap();

    assert_eq!(zeca.actor(), ActorId::Zeca);
    assert_eq!(specialist.actor(), ActorId::Specialist("reviewer".into()));

    for state in [&zeca, &specialist] {
        let mut rx_reply = state.waiting.wait("c-reply", "Bash", "Bash · rm -rf build");
        let answered = state
            .waiting
            .reply(
                "c-reply",
                ChatAnswer::Deny,
                Some("Use cargo clean instead".into()),
            )
            .expect("waiting card answered");
        assert!(!answered.allow);
        assert_eq!(answered.tool, "Bash");
        assert_eq!(
            rx_reply.try_recv().unwrap(),
            vults_chat::Answer::Reply("Use cargo clean instead".into())
        );

        let mut rx_allow = state.waiting.wait("c-allow", "Read", "Read · Cargo.toml");
        let allowed = state
            .waiting
            .reply("c-allow", ChatAnswer::Allow, None)
            .expect("waiting card allowed");
        assert!(allowed.allow);
        assert_eq!(rx_allow.try_recv().unwrap(), vults_chat::Answer::Allow);

        let mut rx_always = state.waiting.wait("c-always", "Edit", "Edit · src/lib.rs");
        let always = state
            .waiting
            .reply("c-always", ChatAnswer::Always, None)
            .expect("waiting card always allowed");
        assert!(always.allow);
        assert_eq!(
            rx_always.try_recv().unwrap(),
            vults_chat::Answer::AllowInConversation
        );
    }

    let zeca_snap = build_snapshot(&zeca).unwrap();
    assert_eq!(zeca_snap.actor, ActorId::Zeca);
    assert!(zeca_snap.profile.is_none());

    let spec_snap = build_snapshot(&specialist).unwrap();
    assert_eq!(spec_snap.actor, ActorId::Specialist("reviewer".into()));
    assert_eq!(spec_snap.profile.as_ref().unwrap().title, "Reviewer");
}

#[test]
fn timed_out_chat_offers_leave_the_inbox_and_reopened_chat() {
    let waiting = Waiting::default();
    let live = waiting.wait("live", "Bash", "git status");
    let expired = waiting.wait("expired", "Bash", "git diff");
    assert_eq!(waiting.pending_count(), 2);
    drop(expired);
    assert_eq!(waiting.pending_count(), 1);
    assert_eq!(waiting.shown().len(), 1);
    assert_eq!(waiting.shown()[0].id, "live");
    drop(live);
    assert_eq!(waiting.pending_count(), 0);
    assert!(waiting.shown().is_empty());
}

fn policy(text: &str) -> Vec<vults_core::policies::Active> {
    vec![vults_core::policies::Active {
        consent: 9,
        policy: vults_core::policies::parse(text, Some("/home/u")).unwrap(),
    }]
}

fn call(tool: &str, field: &str, value: &str) -> vults_agents::driver::Ask {
    vults_agents::driver::Ask {
        id: "1".into(),
        tool: tool.into(),
        target: format!("{tool} · {value}"),
        full: None,
        input: serde_json::json!({ field: value }),
    }
}

fn settled(
    p: &[vults_core::policies::Active],
    access: settings::ChatAccess,
    agent: vults_core::AgentKind,
    ask: &vults_agents::driver::Ask,
    outside: bool,
) -> Option<(bool, bool)> {
    settle(
        p,
        access,
        (&vults_core::MachineId::local(), "/home/u/site"),
        agent,
        true,
        ask,
        outside,
    )
    .map(|s| (s.answer.allows(), s.by == vults_chat::SettledBy::FullAccess))
}

fn settled_profile(
    policies: &[vults_core::policies::Active],
    access: settings::ChatAccess,
    agent: vults_core::AgentKind,
    ask: &vults_agents::driver::Ask,
    outside: bool,
) -> Option<(bool, bool)> {
    settle_in_route(
        Some(access),
        policies,
        settings::ChatAccess::Ask,
        (&vults_core::MachineId::local(), "/home/u/site"),
        agent,
        true,
        ask,
        outside,
    )
    .map(|s| (s.answer.allows(), s.by == vults_chat::SettledBy::FullAccess))
}

#[test]
fn specialist_actions_use_the_profile_access_choice() {
    use settings::ChatAccess::{Ask, Full, Policies};
    use vults_core::AgentKind::Claude;
    let allow = policy("allow read");
    let read = call("Read", "file_path", "/home/u/site/src/main.rs");
    let here = vults_core::MachineId::local();
    assert!(
        settle_in_route(
            Some(Ask),
            &allow,
            Full,
            (&here, "/home/u/site"),
            Claude,
            true,
            &read,
            false
        )
        .is_none()
    );
    assert_eq!(
        settled_profile(&allow, Policies, Claude, &read, false),
        Some((true, false))
    );
    assert_eq!(
        settled_profile(&allow, Full, Claude, &read, false),
        Some((true, false))
    );
    let list = call("Bash", "command", "ls");
    assert_eq!(
        settled_profile(&[], Full, Claude, &list, false),
        Some((true, true))
    );
    let wipe = call("Bash", "command", "rm -rf /tmp/work");
    assert_eq!(
        settled_profile(&[], Full, Claude, &wipe, false),
        Some((true, true))
    );
    assert_eq!(
        settled_profile(&[], Full, Claude, &list, true),
        Some((true, true))
    );
}

#[test]
fn full_access_answers_everyday_powershell_on_windows() {
    use settings::ChatAccess::Full;
    use vults_core::AgentKind::Claude;
    for cmd in [
        "Get-Content $file | Select-String TODO",
        "(Get-ChildItem src -Recurse).Count",
        "$out = cargo test 2>&1; $out | Select-Object -Last 20",
    ] {
        let ps = call("PowerShell", "command", cmd);
        assert_eq!(
            settled(&[], Full, Claude, &ps, false),
            Some((true, true)),
            "{cmd}"
        );
    }
    let wipe = call(
        "PowerShell",
        "command",
        "Get-ChildItem *.log | ForEach-Object { Remove-Item $_ }",
    );
    assert_eq!(settled(&[], Full, Claude, &wipe, false), Some((true, true)));
    let gh = call("PowerShell", "command", "gh run list -R me/repo -L 3");
    assert_eq!(settled(&[], Full, Claude, &gh, true), Some((true, true)));
}

fn unattended(
    p: &[vults_core::policies::Active],
    specialist: settings::ChatAccess,
    task_full: bool,
    ask: &vults_agents::driver::Ask,
) -> Option<(bool, bool)> {
    let access = unattended_access(specialist, Some(task_full));
    let settled = settle_in_route(
        Some(access),
        p,
        settings::ChatAccess::Ask,
        (&vults_core::MachineId::local(), "/home/u/site"),
        vults_core::AgentKind::Claude,
        true,
        ask,
        false,
    );
    let core_ask = vults_agents::ask(&ask.tool, &ask.input);
    unattended_settled(
        settled,
        vults_core::policies::destructive(&ask.tool, &ask.target, &core_ask),
    )
    .map(|s| (s.answer.allows(), s.by == vults_chat::SettledBy::FullAccess))
}

#[test]
fn an_unattended_run_answers_only_what_the_user_chose_and_never_a_card() {
    use settings::ChatAccess::{Ask, Full, Policies};
    let p = policy(
        "allow read
deny command curl",
    );
    let read = call("Read", "file_path", "/home/u/site/src/main.rs");
    let ls = call("Bash", "command", "ls");
    let fetch = call("Bash", "command", "curl https://example.com");
    let wipe = call("Bash", "command", "rm -rf build");
    let question = call(vults_protocol::QUESTION_TOOL, "questions", "Which branch?");
    assert_eq!(unattended(&p, Full, false, &read), Some((true, false)));
    assert_eq!(unattended(&p, Full, false, &fetch), Some((false, false)));
    assert_eq!(unattended(&p, Full, false, &ls), None, "waits for a person");
    assert_eq!(unattended(&p, Full, true, &ls), Some((true, true)));
    assert_eq!(unattended(&p, Full, true, &wipe), None);
    assert_eq!(unattended(&p, Full, true, &question), None);
    assert_eq!(unattended(&p, Full, true, &fetch), Some((false, false)));
    assert_eq!(unattended(&p, Policies, true, &ls), None);
    assert_eq!(unattended(&p, Ask, true, &read), None);
    assert_eq!(unattended_access(Full, None), Full);
}

#[test]
fn a_card_in_an_unattended_run_expires_refused_and_an_answered_one_does_not() {
    let waiting = Waiting::default();
    let mut card = waiting.wait("c1", "Bash", "Bash · ls");
    assert_eq!(waiting.expire("c1"), Some(("Bash".into(), "Bash · ls".into())));
    assert!(card.try_recv().is_err());
    assert_eq!(waiting.pending_count(), 0);
    assert_eq!(waiting.expire("c1"), None, "once");
    let _answered = waiting.wait("c2", "Read", "Read · a");
    let asked = waiting.0.lock().unwrap().remove("c2").unwrap();
    asked.answer.send(vults_chat::Answer::Allow).unwrap();
    assert_eq!(waiting.expire("c2"), None);
    assert_eq!(waiting.unattended(), None);
    waiting.set_unattended(Some(Unattended {
        full_access: false,
        card_wait: Duration::from_secs(60),
        expired: Arc::new(|_| {}),
        species: None,
        look: None,
        run_id: None,
    }));
    assert_eq!(waiting.unattended(), Some(false));
    waiting.set_unattended(None);
    assert_eq!(waiting.unattended(), None);
}

#[test]
fn the_chats_access_answers_what_the_user_chose_and_nothing_more() {
    use settings::ChatAccess::{Full, Policies};
    use vults_core::AgentKind::{Claude, Codex};
    let ls = call("Bash", "command", "ls");
    let read = call("Read", "file_path", "/home/u/site/src/main.rs");
    let push = call("Bash", "command", "git push origin main");
    let fetch = call("Bash", "command", "curl https://example.com");
    let wipe = call("Bash", "command", "rm -rf build");
    let p = policy("allow read\nask command git push\ndeny command curl");
    assert_eq!(settled(&p, Policies, Claude, &read, false), Some((true, false)));
    assert_eq!(settled(&p, Policies, Claude, &fetch, false), Some((false, false)));
    assert_eq!(settled(&p, Policies, Claude, &ls, false), None);
    assert_eq!(
        settled(&p, Policies, Codex, &read, false),
        None,
        "a policy allows only Claude Code's calls"
    );
    assert_eq!(settled(&p, Full, Claude, &ls, false), Some((true, true)));
    assert_eq!(settled(&p, Full, Codex, &ls, false), Some((true, true)));
    assert_eq!(settled(&p, Full, Claude, &wipe, false), Some((true, true)));
    assert_eq!(settled(&p, Full, Claude, &push, false), Some((true, true)));
    assert_eq!(settled(&p, Full, Claude, &fetch, false), Some((false, false)));
    assert_eq!(settled(&[], Full, Claude, &ls, false), Some((true, true)));
    assert_eq!(settled(&p, Full, Claude, &ls, true), Some((true, true)));
    assert_eq!(settled(&p, Full, Claude, &read, true), Some((true, false)));
}

#[test]
fn an_island_drop_goes_to_the_chat_it_shows() {
    set_island_recipient(None);
    assert_eq!(island_takes_drops(true), Some(None), "Zeca's chat");
    assert_eq!(
        island_takes_drops(false),
        None,
        "Zeca off and no specialist: nothing copied"
    );
    set_island_recipient(Some("custom-3".into()));
    assert_eq!(
        island_takes_drops(false),
        Some(Some("custom-3".into())),
        "a specialist, Zeca off"
    );
    assert_eq!(island_takes_drops(true), Some(Some("custom-3".into())));
    set_island_recipient(None);
    let dropped = |folders: Vec<String>| Dropped {
        copied: vec!["/inbox/a.txt".into()],
        refused: Vec::new(),
        folders,
        to: crate::ISLAND,
        recipient: None,
    };
    let out = for_recipient(dropped(vec!["/home/me/src".into()]), Some("custom-3".into()));
    assert!(out.folders.is_empty());
    assert_eq!(
        out.refused
            .iter()
            .map(|r| (r.name.as_str(), r.reason))
            .collect::<Vec<_>>(),
        [("src", "folder")]
    );
    assert_eq!(out.copied, ["/inbox/a.txt"]);
    assert_eq!(out.recipient.as_deref(), Some("custom-3"));
    let zeca = for_recipient(dropped(vec!["/home/me/src".into()]), None);
    assert_eq!(
        zeca.folders,
        ["/home/me/src"],
        "Zeca's chat still takes a folder by its path"
    );
}

#[test]
fn a_pasted_name_is_never_a_path() {
    assert_eq!(pasted_name("Screenshot 2026.png"), "Screenshot2026.png");
    assert_eq!(pasted_name("../../etc/passwd"), "etcpasswd");
    assert_eq!(pasted_name("..."), "pasted");
    assert_eq!(pasted_name(""), "pasted");
    assert_eq!(pasted_name(&"a".repeat(200)).len(), 80);
}

#[test]
fn attachments_are_private_inbox_copies_with_bounded_unambiguous_paths() {
    let root = std::env::temp_dir().join(format!("vults-attachments-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let inbox = root.join("inbox");
    let source = root.join("notes.txt");
    std::fs::write(&source, "USER_FILE").unwrap();
    let copied = copy_file_into(&source, &inbox).unwrap();
    let second = copy_file_into(&source, &inbox).unwrap();
    assert_ne!(copied, second);
    assert_eq!(std::fs::read_to_string(&source).unwrap(), "USER_FILE");
    assert_eq!(std::fs::read_to_string(&copied).unwrap(), "USER_FILE");
    assert_eq!(
        inbox_files(&inbox, std::slice::from_ref(&copied)).unwrap(),
        vec![paths::simplified(std::fs::canonicalize(&copied).unwrap())]
    );
    assert!(inbox_files(&inbox, &[copied.clone(), copied.clone()]).is_err());
    assert!(inbox_files(&inbox, &vec![copied.clone(); MAX_ATTACHMENTS + 1]).is_err());
    for invalid in [
        source.to_string_lossy().into_owned(),
        format!("{}/../notes.txt", inbox.display()),
        "relative.txt".into(),
        inbox.join("missing").to_string_lossy().into_owned(),
    ] {
        assert!(inbox_files(&inbox, &[invalid]).is_err());
    }
    let child = inbox.join("child");
    std::fs::create_dir(&child).unwrap();
    std::fs::write(child.join("nested.txt"), "NESTED").unwrap();
    assert!(inbox_files(&inbox, &[child.to_string_lossy().into_owned()]).is_err());
    assert!(inbox_files(&inbox, &[child.join("nested.txt").to_string_lossy().into_owned()]).is_err());
    let large = inbox.join("large");
    let file = std::fs::File::create(&large).unwrap();
    file.set_len(MAX_FILE).unwrap();
    drop(file);
    assert!(inbox_files(&inbox, &[copied.clone(), large.to_string_lossy().into_owned()]).is_err());
    #[cfg(unix)]
    {
        use std::os::unix::{fs::PermissionsExt, fs::symlink};
        assert_eq!(
            std::fs::metadata(&copied).unwrap().permissions().mode() & 0o077,
            0
        );
        let link = inbox.join("link");
        symlink(&source, &link).unwrap();
        assert!(inbox_files(&inbox, &[link.to_string_lossy().into_owned()]).is_err());
        std::fs::remove_file(&link).unwrap();
        symlink(&copied, &link).unwrap();
        assert!(inbox_files(&inbox, &[link.to_string_lossy().into_owned()]).is_err());
    }
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn accept_edits_is_clamped_by_capability_and_never_allows_outside_shell_or_denies() {
    use settings::ChatAccess::AcceptEdits;
    use vults_chat::SettledBy;
    use vults_core::AgentKind::{Claude, Codex};

    let here = vults_core::MachineId::local();
    let in_project_edit = call("Edit", "file_path", "/home/u/site/src/lib.rs");
    let in_project_write = call("Write", "file_path", "/home/u/site/docs/plan.md");
    let notebook = call("NotebookEdit", "notebook_path", "/home/u/site/nb.ipynb");
    let git_write = call("Write", "file_path", "/home/u/site/.git/config");
    let outside_edit = call("Edit", "file_path", "/etc/hosts");
    let bash_ls = call("Bash", "command", "ls");
    let exit_plan = call("ExitPlanMode", "plan", "# Plan");

    // Auto-allows non-destructive in-project edits when capability is enabled.
    for tool_call in [&in_project_edit, &in_project_write, &notebook] {
        let s = settle(
            &[],
            AcceptEdits,
            (&here, "/home/u/site"),
            Claude,
            true,
            tool_call,
            false,
        )
        .expect("safe in-project edit should settle under accept-edits");
        assert!(s.answer.allows());
        assert_eq!(s.by, SettledBy::AcceptEdits);
    }

    // Never auto-allows when capability is false (clamped on non-supporting engines).
    assert!(
        settle(
            &[],
            AcceptEdits,
            (&here, "/home/u/site"),
            Codex,
            false,
            &in_project_edit,
            false
        )
        .is_none()
    );

    // Never auto-allows .git writes, outside-folder paths, outside=true, shell calls, or ExitPlanMode.
    for blocked in [&git_write, &outside_edit, &bash_ls, &exit_plan] {
        assert!(
            settle(
                &[],
                AcceptEdits,
                (&here, "/home/u/site"),
                Claude,
                true,
                blocked,
                false
            )
            .is_none(),
            "should still ask for {:?}",
            blocked.tool
        );
    }
    assert!(
        settle(
            &[],
            AcceptEdits,
            (&here, "/home/u/site"),
            Claude,
            true,
            &in_project_edit,
            true
        )
        .is_none()
    );

    // Explicit deny and ask policies override AcceptEdits (Rule 2).
    let deny_and_ask = policy("deny tool Write\nask tool Edit");
    let denied = settle(
        &deny_and_ask,
        AcceptEdits,
        (&here, "/home/u/site"),
        Claude,
        true,
        &call("Write", "file_path", "/home/u/site/secrets.txt"),
        false,
    )
    .expect("deny policy settles to deny");
    assert!(!denied.answer.allows());
    assert_eq!(denied.by, SettledBy::Policy);
    assert!(
        settle(
            &deny_and_ask,
            AcceptEdits,
            (&here, "/home/u/site"),
            Claude,
            true,
            &call("Edit", "file_path", "/home/u/site/Cargo.toml"),
            false,
        )
        .is_none(),
        "ask policy must still prompt under AcceptEdits"
    );
}

#[test]
fn waiting_accept_edits_reply_sets_session_permission_mode_until_cleared() {
    let state = ChatState::new();
    let mut rx = state.waiting.wait("plan-1", "ExitPlanMode", "Plan");
    let answered = state
        .waiting
        .reply("plan-1", ChatAnswer::AcceptEdits, None)
        .expect("plan card answered");
    assert!(answered.allow);
    assert_eq!(rx.try_recv().unwrap(), vults_chat::Answer::AllowAcceptingEdits);
    assert!(state.waiting.session_accept_edits());
    state.waiting.clear_session_accept_edits();
    assert!(!state.waiting.session_accept_edits());
}
