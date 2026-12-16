//! The sleep's look at the deep memory (MEM-50): an item that keeps coming back in the agents'
//! sessions, or that the user pinned, becomes a proposal for the memory Zeca keeps; the items about
//! the user go to the sleep's model beside his facts, so a fact they show out of date can become a
//! replace that names them. Every proposal names its items and waits for the user's yes.

use std::path::Path;

use serde_json::Value;
use vults_core::i18n::{Lang, Recurs};
use vults_store::proposals::New;

/// An item said in this many sessions, or given this many times, keeps coming back.
const SESSIONS: i64 = 3;
const USES: i64 = 5;
/// Proposed in one night at most, and items read to find them.
const MAX: usize = 5;
const READ: usize = 50;
/// Items about the user the sleep's model reads.
pub(crate) const ABOUT_USER: usize = 20;

/// Why, naming the item, in the user's language: they read it on the proposal.
fn reason(r: &vults_store::items::Recurring, lang: Lang) -> String {
    let why = if r.sessions >= SESSIONS {
        Recurs::Said(r.sessions)
    } else if r.uses >= USES {
        Recurs::Given(r.uses)
    } else {
        Recurs::Pinned
    };
    vults_core::i18n::sleep_item_reason(lang, r.item.id, why)
}

/// The place an item goes: a preference about the user to what Zeca knows of them, anything else
/// about them to what he learned across projects, a project's to its roost (this computer's only:
/// a distro's folder is not a repository here).
fn place(item: &vults_store::items::Item) -> Option<&'static str> {
    match &item.root {
        None if item.kind == "preference" => Some("user"),
        None => Some("memory"),
        Some(_) if item.machine.is_local() => Some("project"),
        Some(_) => None,
    }
}

/// Proposes the items that keep coming back; the number proposed. Each is proposed once: after a
/// no it never comes back.
pub(crate) fn propose_recurring(lang: Lang) -> Result<usize, String> {
    let mut store = vults_store::Store::open(&crate::history::dir()).map_err(|e| e.to_string())?;
    propose_in(&mut store, lang)
}

fn propose_in(store: &mut vults_store::Store, lang: Lang) -> Result<usize, String> {
    let recurring = store
        .items_recurring(SESSIONS, USES, READ)
        .map_err(|e| e.to_string())?;
    let mut made = 0;
    for r in recurring {
        if made == MAX {
            break;
        }
        let Some(place) = place(&r.item) else {
            continue;
        };
        let Some(target) = crate::memory::file_for(place, r.item.root.as_deref().map(Path::new)) else {
            continue;
        };
        let file = target.file.path();
        if store
            .proposal_ever_added(&file, &r.item.text)
            .map_err(|e| e.to_string())?
        {
            continue;
        }
        let p = New {
            op: "add".into(),
            file,
            place: target.place,
            old: String::new(),
            new: r.item.text.clone(),
            reason: reason(&r, lang),
            source: "sleep".into(),
            folder: target.folder,
        };
        // A text the memory's scan refuses is passed over, not the end of the night.
        if matches!(crate::memory::keep(p, store), Ok(true)) {
            made += 1;
        }
    }
    Ok(made)
}

/// The items about the user, as the sleep's model reads them: one line each, by id.
pub(crate) fn about_user() -> Vec<(i64, String)> {
    vults_store::Store::open(&crate::history::dir())
        .and_then(|s| s.items_about_user(ABOUT_USER))
        .map(|items| {
            items
                .into_iter()
                .map(|i| (i.id, i.text.split_whitespace().collect::<Vec<_>>().join(" ")))
                .collect()
        })
        .unwrap_or_default()
}

/// A merge's reason naming the items it cites, only ones the model was shown.
pub(crate) fn name_items(merge: &mut Value, shown: &[i64]) {
    let cited: Vec<i64> = merge["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_i64)
        .filter(|id| shown.contains(id))
        .collect();
    if cited.is_empty() {
        return;
    }
    let ids = cited
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(", ");
    let reason = merge["reason"].as_str().unwrap_or_default().trim().to_string();
    let named = if reason.is_empty() {
        format!("From deep memory item {ids}.")
    } else {
        format!("{reason} (deep memory item {ids})")
    };
    merge["reason"] = Value::String(named);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_merge_names_only_the_items_it_was_shown() {
        let mut m = json!({"reason": "switched shells", "items": [7, 99, "x"]});
        name_items(&mut m, &[7, 8]);
        assert_eq!(m["reason"], "switched shells (deep memory item 7)");
        let mut none = json!({"reason": "old", "items": [99]});
        name_items(&mut none, &[7]);
        assert_eq!(none["reason"], "old");
        let mut bare = json!({"items": [8, 7]});
        name_items(&mut bare, &[7, 8]);
        assert_eq!(bare["reason"], "From deep memory item 8, 7.");
    }

    #[test]
    fn a_recurring_item_is_proposed_once_naming_itself() {
        use vults_core::MachineId;
        use vults_store::items::{ItemOp, Piece, Via};
        use vults_store::transcripts::{Role, Said, Session, Source};
        let base = std::env::temp_dir().join(format!("vults-sleep-items-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let repo = base.join("app");
        // A repository as `repo_of` reads one: its `.git` and HEAD, no git run.
        std::fs::create_dir_all(repo.join(".git")).unwrap();
        std::fs::write(repo.join(".git").join("HEAD"), "ref: refs/heads/main\n").unwrap();
        let mut store = vults_store::Store::open(&base.join("db")).unwrap();
        let root = repo.to_string_lossy().to_string();
        let piece = |store: &mut vults_store::Store, session: &str, root: &str| {
            let sess = Session {
                machine: MachineId::local(),
                agent: "claude".into(),
                session: session.into(),
                root: root.into(),
                path: String::new(),
                source: Source::Reader,
            };
            let said = Said {
                role: Role::User,
                text: "said".into(),
                ms: 1_000,
                outside: false,
            };
            store.transcript_append(&sess, &[said], 1, false, 1_000).unwrap();
            let p = store
                .digest_pending(2_000, 0, 50)
                .unwrap()
                .into_iter()
                .find(|p| p.session == session)
                .unwrap();
            Piece {
                transcript: p.transcript,
                machine: MachineId::local(),
                agent: "claude".into(),
                session: session.into(),
                root: root.into(),
                from_seq: 1,
                to_seq: 1,
                outside: false,
            }
        };
        let add = |text: &str, about_user: bool| ItemOp::Add {
            kind: if about_user { "preference" } else { "fact" }.into(),
            about_user,
            text: text.into(),
            keywords: Vec::new(),
        };
        for session in ["a", "b", "c"] {
            let p = piece(&mut store, session, &root);
            store
                .items_apply(
                    &p,
                    &[add("Vults sleep test: the suite runs with nextest.", false)],
                    1_500,
                )
                .unwrap();
        }
        let p = piece(&mut store, "d", &root);
        store
            .items_apply(
                &p,
                &[add("Vults sleep test: answers come in Portuguese.", true)],
                1_500,
            )
            .unwrap();
        let user_item = store.items_about_user(5).unwrap().into_iter().next().unwrap().id;
        for _ in 0..5 {
            store
                .items_used(&[user_item], Via::Pull, "codex", None, 1_600)
                .unwrap();
        }

        assert_eq!(propose_in(&mut store, Lang::En).unwrap(), 2);
        let waiting = store.proposals_pending().unwrap();
        let project = waiting.iter().find(|p| p.new.new.contains("nextest")).unwrap();
        assert!(project.new.file.starts_with("roosts/"), "{}", project.new.file);
        assert!(
            project.new.reason.starts_with("Deep memory item ")
                && project
                    .new
                    .reason
                    .ends_with(": said in 3 sessions of your agents."),
            "{}",
            project.new.reason
        );
        assert_eq!(project.new.source, "sleep");
        let user = waiting.iter().find(|p| p.new.new.contains("Portuguese")).unwrap();
        assert_eq!(user.new.file, "system/USER.md");
        assert_eq!(
            user.new.reason,
            format!("Deep memory item {user_item}: given to your agents 5 times.")
        );

        // Turned down: never again, though it keeps coming back.
        for p in &waiting {
            store.proposal_decide(p.id, "rejected", None, 3_000).unwrap();
        }
        assert_eq!(propose_in(&mut store, Lang::En).unwrap(), 0);
        drop(store);
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn an_item_goes_to_its_place() {
        let item = |root: Option<&str>, kind: &str, machine: &str| vults_store::items::Item {
            id: 1,
            machine: machine.parse().unwrap_or_default(),
            root: root.map(Into::into),
            kind: kind.into(),
            status: "active".into(),
            origin: "observed".into(),
            text: "t".into(),
            keywords: String::new(),
            since_ms: 0,
            outside: false,
            pinned: false,
        };
        assert_eq!(place(&item(None, "preference", "local")), Some("user"));
        assert_eq!(place(&item(None, "lesson", "local")), Some("memory"));
        assert_eq!(place(&item(Some("/w/app"), "fact", "local")), Some("project"));
        assert_eq!(place(&item(Some("/home/u/app"), "fact", "wsl:arch")), None);
    }
}
