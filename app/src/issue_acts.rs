//! The Nest's GitHub actions: an issue's comment, close, reopen, labels and assignees (C4, C5), and a
//! pull request's review (C7). Each is the existing
//! prepared write: *propose* reads GitHub and binds the account, repository and issue as they are;
//! the Nest shows that preview; only a click *confirms*, which checks the binding again, writes,
//! reads back, and audits the act as the user's. Nothing here runs on its own.

use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tauri::{AppHandle, Manager};
use vults_connectors::github::{
    ActionsControl, IssueWrite, MergeControl, MergeMethod, PullRequestWrite, ReviewComment, ReviewEvent,
};
use vults_core::audit::{Act, Actor, Audit};

/// A proposal older than this is not confirmed: the issue may have moved since its preview.
const FRESH: Duration = Duration::from_secs(10 * 60);

/// What the Nest asks for, by name; mapped to the connector's own typed writes.
#[derive(Debug, serde::Deserialize)]
#[serde(tag = "operation", rename_all = "snake_case")]
pub enum IssueAct {
    Comment {
        repository: String,
        number: u32,
        body: String,
    },
    Close {
        repository: String,
        number: u32,
    },
    Reopen {
        repository: String,
        number: u32,
    },
    AddLabels {
        repository: String,
        number: u32,
        labels: Vec<String>,
    },
    RemoveLabels {
        repository: String,
        number: u32,
        labels: Vec<String>,
    },
    SetAssignees {
        repository: String,
        number: u32,
        assignees: Vec<String>,
    },
}

impl From<IssueAct> for IssueWrite {
    fn from(act: IssueAct) -> Self {
        match act {
            IssueAct::Comment {
                repository,
                number,
                body,
            } => Self::Comment {
                repository,
                number,
                body,
            },
            IssueAct::Close { repository, number } => Self::Close { repository, number },
            IssueAct::Reopen { repository, number } => Self::Reopen { repository, number },
            IssueAct::AddLabels {
                repository,
                number,
                labels,
            } => Self::AddLabels {
                repository,
                number,
                labels,
            },
            IssueAct::RemoveLabels {
                repository,
                number,
                labels,
            } => Self::RemoveLabels {
                repository,
                number,
                labels,
            },
            IssueAct::SetAssignees {
                repository,
                number,
                assignees,
            } => Self::SetAssignees {
                repository,
                number,
                assignees,
            },
        }
    }
}

/// A pull request action the Nest proposes: a review with its verdict and line comments, ready or
/// draft, or a merge with its method.
#[derive(Debug, serde::Deserialize)]
#[serde(tag = "operation", rename_all = "snake_case")]
pub enum PullRequestAct {
    /// *Create PR* from the chat (W4): the branch the conversation works on, against its base.
    Create {
        repository: String,
        base: String,
        head: String,
        title: String,
        body: String,
        draft: bool,
    },
    Ready {
        repository: String,
        number: u32,
    },
    Draft {
        repository: String,
        number: u32,
    },
    /// Bound to the head commit the person saw; the merge control checks it again.
    Merge {
        repository: String,
        number: u32,
        head_sha: String,
        method: MergeMethod,
    },
    Review {
        repository: String,
        number: u32,
        event: ReviewEvent,
        body: String,
        /// Comments on lines of the diff, sent with the review (at most ten).
        #[serde(default)]
        comments: Vec<ReviewComment>,
    },
}

impl From<PullRequestAct> for Write {
    fn from(act: PullRequestAct) -> Self {
        match act {
            PullRequestAct::Create {
                repository,
                base,
                head,
                title,
                body,
                draft,
            } => Write::PullRequest(PullRequestWrite::Create {
                repository,
                base,
                head,
                title,
                body,
                draft,
            }),
            PullRequestAct::Ready { repository, number } => {
                Write::PullRequest(PullRequestWrite::Ready { repository, number })
            }
            PullRequestAct::Draft { repository, number } => {
                Write::PullRequest(PullRequestWrite::Draft { repository, number })
            }
            PullRequestAct::Merge {
                repository,
                number,
                head_sha,
                method,
            } => Write::Merge(MergeControl::Merge {
                repository,
                number,
                head_sha,
                method,
            }),
            PullRequestAct::Review {
                repository,
                number,
                event,
                body,
                comments,
            } => Write::PullRequest(PullRequestWrite::SubmitReview {
                repository,
                number,
                event,
                body,
                comments,
            }),
        }
    }
}

/// What a proposal will write once clicked.
enum Write {
    Issue(IssueWrite),
    PullRequest(PullRequestWrite),
    /// A merge with its method; the merge control keeps its own receipt in the audit log.
    Merge(MergeControl),
    /// A failed run's failed jobs again; the Actions control keeps its own receipt.
    Actions(ActionsControl),
    /// A review thread resolved (or reopened): its id, the state asked for, and the account and
    /// pull request read for the preview.
    Thread {
        id: String,
        resolve: bool,
        login: String,
        repository: String,
        number: u64,
    },
}

struct Pending {
    action: Write,
    preview: Value,
    hash: String,
    at: Instant,
}

static NEXT: AtomicU64 = AtomicU64::new(1);
static PENDING: Mutex<Option<HashMap<u64, Pending>>> = Mutex::new(None);

/// The gate for a write the user is making: the GitHub connector on, and the shared budget.
struct UserGate {
    app: AppHandle,
    gate: std::sync::Arc<crate::gate::NetGate>,
}

impl vults_connectors::Gate for UserGate {
    fn allow(&self, connector: &str) -> bool {
        connector == "github" && github_on(&self.app) && vults_connectors::Gate::allow(&*self.gate, connector)
    }
    fn done(&self, connector: &str, ok: bool, took: Duration) {
        vults_connectors::Gate::done(&*self.gate, connector, ok, took);
    }
}

fn github_on(app: &AppHandle) -> bool {
    app.state::<crate::settings::SettingsState>()
        .0
        .lock()
        .is_ok_and(|s| s.connectors.get("github").copied().unwrap_or(false))
}

fn nest_only(window: &tauri::Webview) -> Result<(), String> {
    if window.label() == crate::NEST {
        Ok(())
    } else {
        Err("Issue actions belong to the Nest.".into())
    }
}

/// How long an uncertain new issue blocks the same one: GitHub's search shows it by then.
const CREATE_QUIET: i64 = 15 * 60;

/// The durable receipt of a new issue, keyed by its account, repository and exact content; none
/// for any other write (they read GitHub's current state, which is never behind).
fn create_receipt(pending: &Pending, outcome: &str) -> Option<Audit> {
    let Write::Issue(IssueWrite::Create { repository, .. }) = &pending.action else {
        return None;
    };
    let source = &pending.preview["source"];
    let key = format!(
        "issue-create:{}:{}:{}:{}",
        source["host"].as_str().unwrap_or("github.com"),
        source["account"].as_str().unwrap_or_default(),
        repository,
        pending.hash
    );
    Some(Audit::new(
        Actor::System,
        Act::ExternalWrite,
        "you",
        repository,
        "github_issue_create",
        &json!({"controlKey":key,"receipt":true,"outcome":outcome,"requestHash":pending.hash,"account":source["account"],"host":source["host"]})
            .to_string(),
    ))
}

fn receipt_key(line: &Audit) -> Option<String> {
    serde_json::from_str::<Value>(&line.target).ok()?["controlKey"]
        .as_str()
        .map(str::to_string)
}

/// What a sent new issue leaves: verified, refused before anything went out (it may go again), or
/// uncertain (it may have landed: the same issue waits for GitHub's search to tell).
fn create_outcome(result: &Result<Value, vults_connectors::Error>) -> &'static str {
    use vults_connectors::Error;
    match result {
        Ok(_) => "verified",
        Err(Error::Budget | Error::Auth(_) | Error::RateLimited { .. } | Error::Unavailable(_)) => "rejected",
        Err(_) => "uncertain",
    }
}

fn audit(action: &Write, hash: &str, outcome: &str) {
    let action = match action {
        Write::Issue(action) => action,
        // Their own receipts (flock_tools::merging, ::actions) audit a merge and a rerun.
        Write::Merge(_) | Write::Actions(_) => return,
        Write::Thread {
            resolve,
            repository,
            number,
            ..
        } => {
            crate::audit::keep(Audit::new(
                Actor::Human,
                Act::ExternalWrite,
                "you",
                repository,
                if *resolve {
                    "github_review_thread_resolve"
                } else {
                    "github_review_thread_unresolve"
                },
                &format!("pull request #{number} · {hash} · {outcome}"),
            ));
            return;
        }
        Write::PullRequest(action) => {
            crate::audit::keep(Audit::new(
                Actor::Human,
                Act::ExternalWrite,
                "you",
                action.repository(),
                action.tool_name(),
                &format!(
                    "pull request #{} · sha256:{hash} · {outcome}",
                    action.number().unwrap_or(0)
                ),
            ));
            return;
        }
    };
    let (repository, number, tool) = match action {
        IssueWrite::Comment {
            repository, number, ..
        } => (repository, *number, "github_issue_comment"),
        IssueWrite::Close { repository, number } => (repository, *number, "github_issue_close"),
        IssueWrite::Reopen { repository, number } => (repository, *number, "github_issue_reopen"),
        IssueWrite::AddLabels {
            repository, number, ..
        } => (repository, *number, "github_issue_add_labels"),
        IssueWrite::RemoveLabels {
            repository, number, ..
        } => (repository, *number, "github_issue_remove_labels"),
        IssueWrite::SetAssignees {
            repository, number, ..
        } => (repository, *number, "github_issue_set_assignees"),
        _ => return,
    };
    crate::audit::keep(Audit::new(
        Actor::Human,
        Act::ExternalWrite,
        "you",
        repository,
        tool,
        &format!("issue #{number} · sha256:{hash} · {outcome}"),
    ));
}

/// Reads GitHub for `act` and keeps it as a proposal: the account it would act as comes back for
/// the preview, with the proposal's id. Nothing is written.
#[tauri::command]
pub async fn github_issue_propose(
    app: AppHandle,
    window: tauri::Webview,
    act: IssueAct,
) -> Result<Value, String> {
    nest_only(&window)?;
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let action: IssueWrite = act.into();
    let gate = UserGate {
        gate: crate::gate::shared(&app),
        app: app.clone(),
    };
    let preview = vults_connectors::github::prepare_issue_write(&gate, &action)
        .await
        .map_err(|e| e.to_string())?;
    let login = preview["binding"]["identity"]["login"].clone();
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let hash = action.request_hash();
    let mut pending = PENDING
        .lock()
        .map_err(|_| "The proposal could not be kept.".to_string())?;
    let map = pending.get_or_insert_with(HashMap::new);
    map.retain(|_, p| p.at.elapsed() < FRESH);
    map.insert(
        id,
        Pending {
            action: Write::Issue(action),
            preview,
            hash,
            at: Instant::now(),
        },
    );
    Ok(json!({ "id": id, "login": login }))
}

/// The user's click on a proposal's preview: checks the binding again, writes, reads back, audits.
#[tauri::command]
pub async fn github_issue_confirm(app: AppHandle, window: tauri::Webview, id: u64) -> Result<Value, String> {
    nest_only(&window)?;
    let pending = PENDING
        .lock()
        .ok()
        .and_then(|mut p| p.as_mut().and_then(|map| map.remove(&id)))
        .ok_or("That proposal is gone. Make the change again.")?;
    if pending.at.elapsed() >= FRESH {
        audit(&pending.action, &pending.hash, "expired");
        return Err("That proposal is more than ten minutes old. Make the change again.".into());
    }
    if !github_on(&app) {
        audit(&pending.action, &pending.hash, "denied");
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let gate = UserGate {
        gate: crate::gate::shared(&app),
        app: app.clone(),
    };
    if let Write::Thread {
        id, resolve, login, ..
    } = &pending.action
    {
        return confirm_thread(&app, id, *resolve, login, &pending).await;
    }
    // A new issue is the one write a resend repeats, and GitHub's search finds a new issue only
    // a while later: a durable receipt first, as a merge keeps, so it is never sent twice.
    if let Some(reservation) = create_receipt(&pending, "reserved") {
        let absent = create_receipt(&pending, "reconciled_absent");
        let won = tauri::async_runtime::spawn_blocking(move || {
            let mut store = vults_store::Store::open(&crate::history::dir())?;
            let now = crate::history::unix_now();
            if store.reserve_github_control(now, &reservation)? {
                return Ok(true);
            }
            // One left uncertain long enough ago may go again: the write's own search, which
            // GitHub has caught up with by then, refuses it if it did land.
            let key = receipt_key(&reservation);
            if let (Some(key), Some(absent)) = (key, absent)
                && store.reconcile_github_control(&key, now, CREATE_QUIET, &absent)?
            {
                return store.reserve_github_control(now, &reservation);
            }
            Ok::<_, vults_store::Error>(false)
        })
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
        if !won {
            audit(&pending.action, &pending.hash, "duplicate");
            return Err("This issue was already sent. Look at GitHub before sending it again.".into());
        }
    }
    let result = match &pending.action {
        Write::Issue(action) => {
            let result =
                vults_connectors::github::execute_issue_write(&gate, action, &pending.preview, &pending.hash)
                    .await;
            if let Some(line) = create_receipt(&pending, create_outcome(&result)) {
                crate::audit::keep(line);
            }
            result
        }
        Write::PullRequest(action) => {
            vults_connectors::github::execute_pull_request_write(
                &gate,
                action,
                &pending.preview,
                &pending.hash,
            )
            .await
        }
        Write::Merge(control) => {
            // The merge control keeps its own receipt and reservation, as Zeca's does.
            return crate::flock_tools::merging::execute_gated(
                std::sync::Arc::new(gate),
                control.clone(),
                pending.preview.clone(),
                pending.hash.clone(),
                "you".into(),
            )
            .await;
        }
        Write::Actions(control) => {
            return crate::flock_tools::actions::execute_gated(
                &gate,
                control.clone(),
                pending.preview.clone(),
                pending.hash.clone(),
                "you",
            )
            .await;
        }
        // Answered above by confirm_thread, before the issue and pull request writes.
        Write::Thread { .. } => unreachable!("a thread is confirmed by confirm_thread"),
    };
    audit(
        &pending.action,
        &pending.hash,
        if result.is_ok() {
            "verified"
        } else {
            "failed_or_uncertain"
        },
    );
    result.map_err(|e| e.to_string())
}

/// Reads GitHub for a pull request review and keeps it as a proposal: the preview names the account
/// and the exact head commit the verdict is for; the write later checks that commit again.
#[tauri::command]
pub async fn github_pr_propose(
    app: AppHandle,
    window: tauri::Webview,
    act: PullRequestAct,
) -> Result<Value, String> {
    nest_only(&window)?;
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let action: Write = act.into();
    let gate = UserGate {
        gate: crate::gate::shared(&app),
        app: app.clone(),
    };
    let (preview, hash) = match &action {
        Write::PullRequest(write) => (
            vults_connectors::github::prepare_pull_request_write(&gate, write)
                .await
                .map_err(|e| e.to_string())?,
            write.request_hash(),
        ),
        Write::Merge(control) => (
            vults_connectors::github::prepare_merge_control(&gate, control)
                .await
                .map_err(|e| e.to_string())?,
            control.request_hash(),
        ),
        _ => return Err("That is not a pull request action.".into()),
    };
    let login = preview["source"]["account"].clone();
    let head = if preview["pullRequest"]["head"]["sha"].is_string() {
        preview["pullRequest"]["head"]["sha"].clone()
    } else {
        preview["binding"]["pullRequest"]["headSha"].clone()
    };
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let mut pending = PENDING
        .lock()
        .map_err(|_| "The proposal could not be kept.".to_string())?;
    let map = pending.get_or_insert_with(HashMap::new);
    map.retain(|_, p| p.at.elapsed() < FRESH);
    map.insert(
        id,
        Pending {
            action,
            preview,
            hash,
            at: Instant::now(),
        },
    );
    Ok(json!({ "id": id, "login": login, "head": head }))
}

/// *Rerun failed checks* (C11): reads the Actions runs that failed on the pull request's head and
/// proposes rerunning each one's failed jobs (at most five), each previewed and kept as a proposal.
#[tauri::command]
pub async fn github_rerun_propose(
    app: AppHandle,
    window: tauri::Webview,
    repository: String,
    head_sha: String,
) -> Result<Value, String> {
    nest_only(&window)?;
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let request = budget(&app)?;
    let runs = vults_connectors::github::failed_runs(&repository, &head_sha).await;
    request.finish(runs.is_ok());
    let runs = runs.map_err(|e| e.to_string())?;
    let runs = runs.as_array().cloned().unwrap_or_default();
    if runs.is_empty() {
        return Err("No Actions run failed on this commit.".into());
    }
    let gate = UserGate {
        gate: crate::gate::shared(&app),
        app: app.clone(),
    };
    let mut out = Vec::new();
    for run in runs.iter().take(5) {
        let (Some(run_id), Some(attempt)) = (run["id"].as_u64(), run["attempt"].as_u64()) else {
            continue;
        };
        let action = ActionsControl::RerunFailed {
            repository: repository.clone(),
            run_id,
            attempt: attempt as u32,
            head_sha: head_sha.clone(),
        };
        let preview = crate::flock_tools::actions::prepare_gated(&gate, &action, "you").await?;
        let login = preview["source"]["account"].clone();
        let id = NEXT.fetch_add(1, Ordering::Relaxed);
        let hash = action.request_hash();
        if let Ok(mut pending) = PENDING.lock() {
            let map = pending.get_or_insert_with(HashMap::new);
            map.retain(|_, p| p.at.elapsed() < FRESH);
            map.insert(
                id,
                Pending {
                    action: Write::Actions(action),
                    preview,
                    hash,
                    at: Instant::now(),
                },
            );
        }
        out.push(json!({ "id": id, "name": run["name"], "login": login }));
    }
    Ok(Value::Array(out))
}

/// One GitHub request on the connector's budget, or why there is none left.
fn budget(app: &AppHandle) -> Result<crate::gate::ConnectorRequest, String> {
    crate::gate::connector_request(app, "github")
        .ok_or_else(|| "The GitHub connector is off or its daily request limit is spent.".to_string())
}

/// Reads a review thread and keeps resolving (or reopening) it as a proposal.
#[tauri::command]
pub async fn github_thread_propose(
    app: AppHandle,
    window: tauri::Webview,
    id: String,
    resolve: bool,
) -> Result<Value, String> {
    nest_only(&window)?;
    if !github_on(&app) {
        return Err("Turn on the GitHub connector first (Settings → Repositories and issues).".into());
    }
    let request = budget(&app)?;
    let thread = vults_connectors::github::review_thread(&id).await;
    request.finish(thread.is_ok());
    let thread = thread.map_err(|e| e.to_string())?;
    if thread["resolved"] == resolve {
        return Err(if resolve {
            "That thread is already resolved."
        } else {
            "That thread is already open."
        }
        .into());
    }
    if thread[if resolve { "canResolve" } else { "canUnresolve" }] != true {
        return Err("Your GitHub account cannot change that thread.".into());
    }
    let login = thread["login"].as_str().unwrap_or_default().to_owned();
    let action = Write::Thread {
        id: id.clone(),
        resolve,
        login: login.clone(),
        repository: thread["repository"].as_str().unwrap_or_default().to_owned(),
        number: thread["number"].as_u64().unwrap_or(0),
    };
    let pending_id = NEXT.fetch_add(1, Ordering::Relaxed);
    let mut pending = PENDING
        .lock()
        .map_err(|_| "The proposal could not be kept.".to_string())?;
    let map = pending.get_or_insert_with(HashMap::new);
    map.retain(|_, p| p.at.elapsed() < FRESH);
    map.insert(
        pending_id,
        Pending {
            action,
            preview: thread.clone(),
            hash: format!("thread:{id}"),
            at: Instant::now(),
        },
    );
    Ok(json!({ "id": pending_id, "login": login, "path": thread["path"], "line": thread["line"] }))
}

/// The click on a thread's preview: the same account and state again, the write, the reread.
async fn confirm_thread(
    app: &AppHandle,
    id: &str,
    resolve: bool,
    login: &str,
    pending: &Pending,
) -> Result<Value, String> {
    let read = |app: AppHandle, id: String| async move {
        let request = budget(&app)?;
        let thread = vults_connectors::github::review_thread(&id).await;
        request.finish(thread.is_ok());
        thread.map_err(|e| e.to_string())
    };
    let before = read(app.clone(), id.to_owned()).await?;
    if before["login"] != login || before["resolved"] == resolve {
        audit(&pending.action, &pending.hash, "changed_before_write");
        return Err("The thread or your GitHub account changed since the preview. Look at it again.".into());
    }
    let request = budget(app)?;
    let wrote = vults_connectors::github::set_thread_resolved(id, resolve).await;
    request.finish(wrote.is_ok());
    let after = read(app.clone(), id.to_owned()).await;
    let landed = after.as_ref().is_ok_and(|t| t["resolved"] == resolve);
    audit(
        &pending.action,
        &pending.hash,
        if landed { "verified" } else { "failed_or_uncertain" },
    );
    if landed {
        Ok(json!({ "resolved": resolve }))
    } else {
        Err(match wrote {
            Err(e) => format!("GitHub did not change the thread: {e}"),
            Ok(()) => "The thread's new state could not be confirmed. Look at it on GitHub.".into(),
        })
    }
}

/// The preview's *Cancel*: the proposal is dropped, nothing was written.
#[tauri::command]
pub fn github_issue_cancel(id: u64) {
    if let Ok(mut pending) = PENDING.lock()
        && let Some(map) = pending.as_mut()
    {
        map.remove(&id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A new issue keeps a durable receipt by its exact content: sent once, the same one waits
    /// until an uncertain send is old enough for GitHub's search; a refusal frees it at once.
    #[test]
    fn the_same_new_issue_is_never_sent_twice() {
        use vults_connectors::Error;
        let pending = |title: &str| Pending {
            action: Write::Issue(IssueWrite::Create {
                repository: "o/r".into(),
                title: title.into(),
                body: "b".into(),
            }),
            preview: json!({ "source": { "account": "me", "host": "github.com" } }),
            hash: format!("hash-{title}"),
            at: Instant::now(),
        };
        let one = pending("One");
        let line = create_receipt(&one, "reserved").unwrap();
        let key = receipt_key(&line).unwrap();
        assert_eq!(key, "issue-create:github.com:me:o/r:hash-One");
        let comment = Pending {
            action: Write::Issue(IssueWrite::Comment {
                repository: "o/r".into(),
                number: 1,
                body: "b".into(),
            }),
            ..pending("c")
        };
        assert!(
            create_receipt(&comment, "reserved").is_none(),
            "only a new issue keeps one"
        );
        assert_eq!(create_outcome(&Ok(json!({}))), "verified");
        assert_eq!(create_outcome(&Err(Error::Budget)), "rejected");
        assert_eq!(
            create_outcome(&Err(Error::Other("timed out".into()))),
            "uncertain"
        );

        let dir = std::env::temp_dir().join(format!("vults-issue-receipt-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut store = vults_store::Store::open(&dir).unwrap();
        assert!(store.reserve_github_control(100, &line).unwrap());
        assert!(
            !store.reserve_github_control(101, &line).unwrap(),
            "a second send of it waits"
        );
        store
            .append_audit(102, &create_receipt(&one, "uncertain").unwrap())
            .unwrap();
        let absent = create_receipt(&one, "reconciled_absent").unwrap();
        assert!(
            !store
                .reconcile_github_control(&key, 102 + CREATE_QUIET - 1, CREATE_QUIET, &absent)
                .unwrap()
        );
        assert!(
            store
                .reconcile_github_control(&key, 102 + CREATE_QUIET, CREATE_QUIET, &absent)
                .unwrap()
        );
        assert!(
            store.reserve_github_control(200, &line).unwrap(),
            "old and uncertain: it may go again"
        );
        let other = create_receipt(&pending("Two"), "reserved").unwrap();
        assert!(
            store.reserve_github_control(201, &other).unwrap(),
            "another issue is free"
        );
        store
            .append_audit(202, &create_receipt(&pending("Two"), "rejected").unwrap())
            .unwrap();
        assert!(
            store.reserve_github_control(203, &other).unwrap(),
            "a refusal frees it at once"
        );
        drop(store);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_nest_asks_only_for_its_own_operations() {
        let act: IssueAct = serde_json::from_value(
            json!({ "operation": "comment", "repository": "o/r", "number": 2, "body": "hi" }),
        )
        .unwrap();
        assert!(matches!(
            IssueWrite::from(act),
            IssueWrite::Comment { number: 2, .. }
        ));
        let review: PullRequestAct = serde_json::from_value(json!({ "operation": "review", "repository": "o/r", "number": 3, "event": "APPROVE", "body": "" })).unwrap();
        assert!(matches!(
            Write::from(review),
            Write::PullRequest(PullRequestWrite::SubmitReview {
                event: ReviewEvent::Approve,
                ..
            })
        ));
        let merge: PullRequestAct = serde_json::from_value(json!({ "operation": "merge", "repository": "o/r", "number": 3, "head_sha": "abc", "method": "rebase" })).unwrap();
        assert!(matches!(
            Write::from(merge),
            Write::Merge(MergeControl::Merge {
                method: MergeMethod::Rebase,
                ..
            })
        ));
        assert!(
            serde_json::from_value::<PullRequestAct>(
                json!({ "operation": "merge", "repository": "o/r", "number": 3 })
            )
            .is_err()
        );
        for refused in ["create", "edit", "edit_comment", "merge"] {
            assert!(
                serde_json::from_value::<IssueAct>(
                    json!({ "operation": refused, "repository": "o/r", "number": 2 })
                )
                .is_err(),
                "{refused} is not an action the Nest proposes"
            );
        }
    }

    #[test]
    fn a_proposal_is_confirmed_once() {
        let action = IssueWrite::Close {
            repository: "o/r".into(),
            number: 1,
        };
        let hash = action.request_hash();
        PENDING.lock().unwrap().get_or_insert_with(HashMap::new).insert(
            999_001,
            Pending {
                action: Write::Issue(action),
                preview: Value::Null,
                hash,
                at: Instant::now(),
            },
        );
        github_issue_cancel(999_001);
        assert!(
            PENDING.lock().unwrap().as_ref().unwrap().get(&999_001).is_none(),
            "Cancel drops it"
        );
    }
}
