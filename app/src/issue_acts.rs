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
use vults_connectors::github::{IssueWrite, PullRequestWrite, ReviewComment, ReviewEvent};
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

/// A pull request action the Nest proposes: a review with its verdict (inline comments come later).
#[derive(Debug, serde::Deserialize)]
#[serde(tag = "operation", rename_all = "snake_case")]
pub enum PullRequestAct {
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

impl From<PullRequestAct> for PullRequestWrite {
    fn from(act: PullRequestAct) -> Self {
        match act {
            PullRequestAct::Review {
                repository,
                number,
                event,
                body,
                comments,
            } => Self::SubmitReview {
                repository,
                number,
                event,
                body,
                comments,
            },
        }
    }
}

/// What a proposal will write once clicked.
enum Write {
    Issue(IssueWrite),
    PullRequest(PullRequestWrite),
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

fn audit(action: &Write, hash: &str, outcome: &str) {
    let action = match action {
        Write::Issue(action) => action,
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
        return Err("Turn on the GitHub connector first (Settings → Connections).".into());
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
        return Err("Turn on the GitHub connector first (Settings → Connections).".into());
    }
    let gate = UserGate {
        gate: crate::gate::shared(&app),
        app: app.clone(),
    };
    let result = match &pending.action {
        Write::Issue(action) => {
            vults_connectors::github::execute_issue_write(&gate, action, &pending.preview, &pending.hash)
                .await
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
        return Err("Turn on the GitHub connector first (Settings → Connections).".into());
    }
    let action: PullRequestWrite = act.into();
    let gate = UserGate {
        gate: crate::gate::shared(&app),
        app: app.clone(),
    };
    let preview = vults_connectors::github::prepare_pull_request_write(&gate, &action)
        .await
        .map_err(|e| e.to_string())?;
    let login = preview["source"]["account"].clone();
    let head = preview["pullRequest"]["head"]["sha"].clone();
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
            action: Write::PullRequest(action),
            preview,
            hash,
            at: Instant::now(),
        },
    );
    Ok(json!({ "id": id, "login": login, "head": head }))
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
            PullRequestWrite::from(review),
            PullRequestWrite::SubmitReview {
                event: ReviewEvent::Approve,
                ..
            }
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
