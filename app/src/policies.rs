//! The user's policies (ADR 0002), as Settings → Approvals writes them:
//! the text, seen as a diff against what stood before, accepted with a click. Each acceptance is a
//! consent (`vults_store::consents`) whose own text is the policy: nothing else holds it, so no
//! file can make a policy the user did not accept. One policy per folder (or everywhere); a newer
//! one revokes the older, and revoking takes it out of the core at once.
//!
//! A policy reaches the core only while its consent stands and was given to a diff that ends at
//! that very text (`valid_for`). Without the record, nothing answers.

use std::collections::BTreeMap;
use std::sync::Mutex;

use serde::Serialize;
use tauri::AppHandle;
use vults_core::MachineId;
use vults_core::policies::{self, Active, ParseError};
use vults_store::Store;
use vults_store::consents::{Consent, ConsentId};

/// The consents' kind for a policy.
const KIND: &str = "policy";
/// The subject of a policy that names no folder.
const EVERYWHERE: &str = "everywhere";

/// A standing policy, for Settings.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    pub consent: i64,
    /// Its folder, shown with `~`; none holds everywhere.
    pub project: Option<String>,
    pub text: String,
    /// When it was accepted, Unix seconds.
    pub at: i64,
    /// The WSL distro it holds in, by its name; none for this computer.
    pub machine: Option<String>,
}

/// What Settings shows before the click.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    /// Against the policy that stands for the same folder, or against nothing; empty when the text
    /// is that policy already.
    pub diff: String,
    pub error: Option<ParseError>,
    /// The policy being edited, when the text moved it to another folder: accepting revokes it
    /// too. Its folder as shown, or `everywhere`.
    pub revokes: Option<String>,
}

/// The home folder of each distro that connected since the app started, as its bridge said it:
/// what `~` means in a policy of that machine (docs/dev/wsl.md, B5). A distro that has not
/// connected has none, and a policy of its that needs one does not answer until it does: its
/// sessions cannot arrive before that either.
static HOMES: Mutex<BTreeMap<MachineId, String>> = Mutex::new(BTreeMap::new());

/// A distro's bridge said where its user's home is. Whether that is news.
pub fn machine_home(machine: &MachineId, home: &str) -> bool {
    let mut homes = HOMES.lock().unwrap_or_else(|e| e.into_inner());
    homes.insert(machine.clone(), home.to_owned()).as_deref() != Some(home)
}

/// The home folder on `machine`: this computer's, or what the distro's bridge said.
fn home(machine: &MachineId) -> Option<String> {
    if machine.is_local() {
        return crate::paths::home().to_str().map(str::to_owned);
    }
    HOMES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(machine)
        .cloned()
}

/// The consent's subject of a policy: its folder, or `everywhere`, on this computer exactly as
/// before machines existed (so every consent given then still stands), and for a distro the
/// machine before it: `wsl:<distro>:<folder>`. It is the label of the diff the user accepts, so
/// the click names the machine the policy answers on.
fn subject_on(machine: &MachineId, place: &str) -> String {
    if machine.is_local() {
        place.to_owned()
    } else {
        format!("{machine}:{place}")
    }
}

/// The machine a subject names and the folder (or `everywhere`) on it. A distro's name holds no
/// `/` and its folders start with one, so the machine ends where the folder starts.
fn machine_of(subject: &str) -> (MachineId, &str) {
    let split = |machine: &str, place| {
        Some((
            machine.parse::<MachineId>().ok().filter(|m| !m.is_local())?,
            place,
        ))
    };
    let named = if !subject.starts_with("wsl:") {
        None
    } else if let Some(machine) = subject.strip_suffix(&format!(":{EVERYWHERE}")) {
        split(machine, EVERYWHERE)
    } else {
        subject
            .find(":/")
            .and_then(|at| split(&subject[..at], &subject[at + 1..]))
    };
    named.unwrap_or((MachineId::local(), subject))
}

fn subject(text: &str, machine: &MachineId) -> Result<String, ParseError> {
    let policy = policies::parse(text, home(machine).as_deref())?;
    Ok(subject_on(
        machine,
        policy.project.as_deref().unwrap_or(EVERYWHERE),
    ))
}

fn diff(before: &str, after: &str, subject: &str) -> String {
    vults_agent_config::unified(before, after, subject)
}

fn shown(subject: &str) -> String {
    let (machine, place) = machine_of(subject);
    if place == EVERYWHERE {
        EVERYWHERE.to_owned()
    } else if machine.is_local() {
        crate::paths::shown(std::path::Path::new(place))
    } else {
        // A distro's folder, as the distro names it: this computer's home is not its home.
        place.to_owned()
    }
}

/// Policies are written in Settings only: no other window (the island, the widget, the Nest, all
/// of which show agents' text) may make or take one.
pub(crate) fn from_settings<R: tauri::Runtime>(window: &tauri::Webview<R>) -> Result<(), String> {
    if window.label() == crate::SETTINGS {
        Ok(())
    } else {
        Err("only Settings can do this".into())
    }
}

/// The newest policy consent of each subject, when it stands. Newest by id, never by the clock.
fn standing(all: &[Consent]) -> Vec<&Consent> {
    let mut mine: Vec<&Consent> = all.iter().filter(|c| c.kind == KIND).collect();
    mine.sort_by_key(|c| std::cmp::Reverse(c.id.0));
    let mut seen = std::collections::HashSet::new();
    mine.into_iter()
        .filter(|c| seen.insert(c.subject.as_str()))
        .filter(|c| c.revoked_at.is_none())
        .collect()
}

/// The policies that may answer: each standing consent whose diff ends at its text (against the
/// policy it replaced, or against nothing), that parses, and that holds where its subject says.
fn active_in(store: &Store) -> Vec<Active> {
    let Ok(all) = store.consents() else {
        return Vec::new();
    };
    standing(&all)
        .into_iter()
        .filter_map(|c| {
            let before = all
                .iter()
                .filter(|o| o.kind == KIND && o.subject == c.subject && o.id.0 < c.id.0)
                .max_by_key(|o| o.id.0)
                .map_or("", |o| o.text.as_str());
            let seen = [diff(before, &c.text, &c.subject), diff("", &c.text, &c.subject)];
            if !seen.iter().any(|d| store.valid_for(c.id, d).unwrap_or(false)) {
                tracing::warn!(
                    consent = c.id.0,
                    "a policy's consent does not match its diff: ignored"
                );
                return None;
            }
            // The machine is the subject's: the label of the diff the user accepted.
            let (machine, _) = machine_of(&c.subject);
            let policy = policies::parse(&c.text, home(&machine).as_deref()).ok()?;
            let subject = subject_on(&machine, policy.project.as_deref().unwrap_or(EVERYWHERE));
            (subject == c.subject).then(|| Active {
                consent: c.id.0,
                policy: policy.on(machine),
            })
        })
        .collect()
}

/// The policies for the core, at start-up.
pub fn active() -> Vec<Active> {
    match Store::open(&crate::history::dir()) {
        Ok(store) => active_in(&store),
        Err(e) => {
            tracing::warn!(error = %e, "policies not read: every permission asks");
            Vec::new()
        }
    }
}

fn open() -> Result<Store, String> {
    Store::open(&crate::history::dir()).map_err(|e| e.to_string())
}

/// Tells the core the policies that stand now; the store is closed before the wait.
async fn reload(app: &AppHandle, store: Store) -> Result<(), String> {
    let list = active_in(&store);
    drop(store);
    tracing::info!(count = list.len(), "policies changed");
    crate::runtime::set_policies(app, list).await
}

/// What a click on `text` would do: the diff against the policy in place for its folder, and the
/// edited policy (`replaces`) it would revoke as well when the folder changed.
struct Plan {
    subject: String,
    diff: String,
    /// The policies to revoke: the one for the same folder, and the edited one.
    revoke: Vec<ConsentId>,
    revokes: Option<String>,
}

fn plan(
    store: &Store,
    text: &str,
    replaces: Option<i64>,
    machine: &MachineId,
) -> Result<Result<Plan, ParseError>, String> {
    if text.len() > policies::MAX_TEXT {
        return Err("A policy is at most 16 KB.".into());
    }
    let subject = match subject(text, machine) {
        Ok(s) => s,
        Err(e) => return Ok(Err(e)),
    };
    let all = store.consents().map_err(|e| e.to_string())?;
    let standing = standing(&all);
    let same = standing.iter().find(|c| c.subject == subject);
    let edited = replaces.and_then(|id| standing.iter().find(|c| c.id.0 == id && c.subject != subject));
    Ok(Ok(Plan {
        diff: diff(same.map_or("", |c| c.text.as_str()), text, &subject),
        revoke: same.iter().chain(edited.iter()).map(|c| c.id).collect(),
        revokes: edited.map(|c| shown(&c.subject)),
        subject,
    }))
}

/// The standing policies.
#[tauri::command]
pub fn policies_list() -> Result<Vec<Row>, String> {
    let store = open()?;
    let all = store.consents().map_err(|e| e.to_string())?;
    Ok(standing(&all)
        .into_iter()
        .map(|c| Row {
            consent: c.id.0,
            project: (machine_of(&c.subject).1 != EVERYWHERE).then(|| shown(&c.subject)),
            text: c.text.clone(),
            at: c.at,
            machine: machine_of(&c.subject).0.distro().map(str::to_owned),
        })
        .collect())
}

/// The diff a click would accept, or why the text is not a policy. `replaces` is the policy being
/// edited, if any.
#[tauri::command]
pub fn policy_preview(
    window: tauri::Webview,
    text: String,
    replaces: Option<i64>,
    machine: Option<MachineId>,
) -> Result<Preview, String> {
    from_settings(&window)?;
    let machine = machine.unwrap_or_default();
    let store = open()?;
    Ok(match plan(&store, &text, replaces, &machine)? {
        Ok(p) => Preview {
            diff: p.diff,
            error: None,
            revokes: p.revokes,
        },
        Err(e) => Preview {
            diff: String::new(),
            error: Some(e),
            revokes: None,
        },
    })
}

/// The click: records the consent to `text` after the user saw `shown`, and revokes the policy it
/// replaces (and the edited one, when its folder changed). Refused when the diff is no longer what
/// was shown (another window accepted first).
#[tauri::command]
pub async fn policy_accept(
    app: AppHandle,
    window: tauri::Webview,
    text: String,
    shown: String,
    replaces: Option<i64>,
    machine: Option<MachineId>,
) -> Result<(), String> {
    from_settings(&window)?;
    let machine = machine.unwrap_or_default();
    let mut store = open()?;
    let plan =
        plan(&store, &text, replaces, &machine)?.map_err(|_| "This is not a policy yet.".to_string())?;
    if plan.diff.is_empty() {
        return Err("This policy is already the one in place.".into());
    }
    if plan.diff != shown {
        return Err("The policy changed since you looked: review it again.".into());
    }
    let id = store
        .consent(KIND, &plan.subject, &plan.diff, &text)
        .map_err(|e| e.to_string())?;
    for old in plan.revoke {
        store.revoke(old).map_err(|e| e.to_string())?;
    }
    tracing::info!(consent = id.0, "policy accepted");
    reload(&app, store).await
}

/// Takes a policy back: from now on its cards ask again.
#[tauri::command]
pub async fn policy_revoke(app: AppHandle, window: tauri::Webview, consent: i64) -> Result<(), String> {
    from_settings(&window)?;
    let mut store = open()?;
    let all = store.consents().map_err(|e| e.to_string())?;
    if !standing(&all).iter().any(|c| c.id.0 == consent) {
        return Err("No such policy.".into());
    }
    store.revoke(ConsentId(consent)).map_err(|e| e.to_string())?;
    tracing::info!(consent, "policy revoked");
    reload(&app, store).await
}

/// A distro connected and said where its home is: the policies that waited for it answer now.
pub async fn machine_connected(app: &AppHandle, machine: &MachineId, home: &str) {
    if !machine_home(machine, home) {
        return;
    }
    if let Ok(store) = open() {
        let _ = reload(app, store).await;
    }
}

/// *Forget this machine*: every policy that stands for it is revoked, and the core told. Gives
/// how many went.
pub async fn forget_machine(app: &AppHandle, machine: &MachineId) -> Result<usize, String> {
    if machine.is_local() {
        return Ok(0);
    }
    let mut store = open()?;
    let gone = revoke_machine(&mut store, machine)?;
    if gone > 0 {
        tracing::info!(%machine, count = gone, "a forgotten machine's policies revoked");
        reload(app, store).await?;
    }
    Ok(gone)
}

fn revoke_machine(store: &mut Store, machine: &MachineId) -> Result<usize, String> {
    let all = store.consents().map_err(|e| e.to_string())?;
    let ids: Vec<ConsentId> = standing(&all)
        .into_iter()
        .filter(|c| &machine_of(&c.subject).0 == machine)
        .map(|c| c.id)
        .collect();
    for id in &ids {
        store.revoke(*id).map_err(|e| e.to_string())?;
    }
    Ok(ids.len())
}

/// How many policies stand for each other machine, for Settings → Machines.
pub fn count_by_machine() -> BTreeMap<MachineId, usize> {
    let mut count = BTreeMap::new();
    if let Ok(store) = open()
        && let Ok(all) = store.consents()
    {
        for c in standing(&all) {
            let (machine, _) = machine_of(&c.subject);
            if !machine.is_local() {
                *count.entry(machine).or_default() += 1;
            }
        }
    }
    count
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    fn store(name: &str) -> Store {
        let dir = std::env::temp_dir().join(format!("vults-policies-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        Store::open(&dir).unwrap()
    }

    const TEXT: &str = "project /srv/site\nallow command git status\n";

    #[test]
    fn no_policy_answers_without_the_consent_record() {
        let mut s = store("record");
        assert!(active_in(&s).is_empty(), "nothing accepted, nothing answers");
        // Accepted as Settings does: the diff against nothing, then the click.
        let shown = diff("", TEXT, "/srv/site");
        let id = s.consent(KIND, "/srv/site", &shown, TEXT).unwrap();
        let list = active_in(&s);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].consent, id.0);
        // Revoked: gone.
        s.revoke(id).unwrap();
        assert!(active_in(&s).is_empty());
        // A consent to another diff than the one ending at its text: never active.
        s.consent(KIND, "/srv/site", "some other diff", TEXT).unwrap();
        assert!(active_in(&s).is_empty());
        // A consent filed under another folder than the text names: never active.
        let elsewhere = diff("", TEXT, "/srv/other");
        s.consent(KIND, "/srv/other", &elsewhere, TEXT).unwrap();
        assert!(active_in(&s).is_empty());
        // Another kind of consent is no policy.
        s.consent("connector", "/srv/site", &shown, TEXT).unwrap();
        assert!(active_in(&s).is_empty());
    }

    #[test]
    fn a_newer_policy_replaces_the_older_and_its_diff_is_against_it() {
        let mut s = store("replace");
        let first = s
            .consent(KIND, "/srv/site", &diff("", TEXT, "/srv/site"), TEXT)
            .unwrap();
        let next = "project /srv/site\nallow command git status\ndeny external\n";
        let shown = diff(TEXT, next, "/srv/site");
        assert!(shown.contains("+deny external"));
        let second = s.consent(KIND, "/srv/site", &shown, next).unwrap();
        s.revoke(first).unwrap();
        let list = active_in(&s);
        assert_eq!(list.iter().map(|a| a.consent).collect::<Vec<_>>(), [second.0]);
        assert_eq!(list[0].policy.lines.len(), 2);
        // Revoking the newest leaves nothing: the older one was revoked when it was replaced.
        s.revoke(second).unwrap();
        assert!(active_in(&s).is_empty());
    }

    #[test]
    fn an_edit_that_moves_a_policy_revokes_the_one_edited() {
        let mut s = store("move");
        let broad = "allow read\n";
        let id = s
            .consent(KIND, EVERYWHERE, &diff("", broad, EVERYWHERE), broad)
            .unwrap();
        let here = MachineId::local();
        let p = plan(&s, TEXT, Some(id.0), &here).unwrap().unwrap();
        assert_eq!(p.subject, "/srv/site");
        assert_eq!(p.revoke, [id], "the everywhere policy goes with the click");
        assert_eq!(p.revokes.as_deref(), Some(EVERYWHERE));
        assert!(
            p.diff.contains("+allow command git status"),
            "against nothing in its new folder"
        );
        // Without saying it edits, a new folder's policy leaves the others standing.
        let fresh = plan(&s, TEXT, None, &here).unwrap().unwrap();
        assert!(fresh.revoke.is_empty() && fresh.revokes.is_none());
    }

    #[test]
    fn a_distros_policy_names_its_machine_in_what_the_user_accepts_and_holds_only_there() {
        let mut s = store("machine");
        let arch = MachineId::wsl("Arch").unwrap();
        machine_home(&arch, "/home/ana");
        let text = "project ~/site\nallow read\n";
        // The diff the user sees is labelled with the machine and the distro's own folder.
        let p = plan(&s, text, None, &arch).unwrap().unwrap();
        assert_eq!(p.subject, "wsl:Arch:/home/ana/site");
        assert!(p.diff.contains("wsl:Arch:/home/ana/site"), "{}", p.diff);
        let id = s.consent(KIND, &p.subject, &p.diff, text).unwrap();
        let list = active_in(&s);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].policy.machine, arch);
        assert_eq!(list[0].policy.project.as_deref(), Some("/home/ana/site"));
        // The same text accepted for this computer is another policy, under another subject.
        let here = plan(&s, TEXT, None, &MachineId::local()).unwrap().unwrap();
        assert_eq!(here.subject, "/srv/site");
        assert!(
            here.revoke.is_empty(),
            "a distro's policy is not this computer's to replace"
        );
        // A consent to a distro's subject whose text names another folder never answers.
        let other = "project /srv/other\nallow read\n";
        s.consent(
            KIND,
            "wsl:Arch:/srv/site",
            &diff("", other, "wsl:Arch:/srv/site"),
            other,
        )
        .unwrap();
        assert_eq!(active_in(&s).len(), 1);
        // A distro whose home is not known yet: its policy with a tilde is no policy yet.
        let quiet = MachineId::wsl("Quiet").unwrap();
        assert!(plan(&s, text, None, &quiet).unwrap().is_err());
        let everywhere = plan(&s, "allow read\n", None, &quiet).unwrap().unwrap();
        assert_eq!(everywhere.subject, "wsl:Quiet:everywhere");
        s.consent(KIND, &everywhere.subject, &everywhere.diff, "allow read\n")
            .unwrap();
        let list = active_in(&s);
        assert_eq!(list.len(), 2);
        assert!(
            list.iter()
                .any(|a| a.policy.machine == quiet && a.policy.project.is_none())
        );
        // Forgetting a machine revokes its policies and no other's.
        assert_eq!(revoke_machine(&mut s, &quiet).unwrap(), 1);
        let left = active_in(&s);
        assert_eq!(left.iter().map(|a| a.consent).collect::<Vec<_>>(), [id.0]);
    }

    #[test]
    fn a_subject_names_its_machine_only_in_the_form_the_app_writes() {
        let arch = MachineId::wsl("Arch").unwrap();
        assert_eq!(machine_of("wsl:Arch:/home/ana"), (arch.clone(), "/home/ana"));
        assert_eq!(machine_of("wsl:Arch:everywhere"), (arch, EVERYWHERE));
        // A distro's name may hold a colon: the folder still starts at the first slash.
        let odd = MachineId::wsl("a:b").unwrap();
        assert_eq!(machine_of("wsl:a:b:/srv"), (odd, "/srv"));
        for local in [
            "everywhere",
            "/srv/site",
            "C:\\proj",
            "/srv/wsl:x:/y",
            "wsl:",
            "wsl:Arch",
        ] {
            assert_eq!(machine_of(local), (MachineId::local(), local), "{local}");
        }
        assert_eq!(subject_on(&MachineId::local(), "/srv/site"), "/srv/site");
    }
}
