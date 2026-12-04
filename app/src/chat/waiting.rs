//! Card approval/reply channels, unattended deadlines, and unified conversation decision commands.

use std::collections::HashMap;
use std::sync::Arc;

use tauri::{AppHandle, Manager};
use tokio::sync::oneshot;
use vults_chat::Approver;
use vults_core::audit::{Act, Actor, Audit};

use crate::settings;

use super::actor::{
    ActorId, ChatHost, ChatState, ConversationSnapshot, SpecialistChatState, SpecialistProfileView,
};
use super::routing::{Sync, route_sync};
use super::specialist_defaults::{snapshot_revision, specialist_route, specialist_runtime};

/// A card the chat waits on: its answer's channel, and what it asks (for the audit log).
#[derive(Debug)]
pub(crate) struct Asked {
    pub(crate) answer: oneshot::Sender<vults_chat::Answer>,
    pub(crate) tool: String,
    pub(crate) target: String,
    /// When the card came up (Unix ms), and the turn it came in, for the tool's trace span.
    pub(crate) since_ms: i64,
    pub(crate) turn: Option<Arc<crate::traces::Turn>>,
}

/// Metadata returned when a waiting card is answered via [`Waiting::reply`].
#[derive(Debug)]
pub(crate) struct Answered {
    pub(crate) tool: String,
    pub(crate) target: String,
    pub(crate) act: Act,
    pub(crate) allow: bool,
    pub(crate) since_ms: i64,
    pub(crate) turn: Option<Arc<crate::traces::Turn>>,
}

/// The cards waiting, and the turn running now: a card keeps the turn it came in, so a late click
/// never files it under the next one. Then where the turn works, for what the user chose to
/// answer before a card (ADR 0002).
#[derive(Debug, Default)]
pub(crate) struct Waiting(
    pub(crate) std::sync::Mutex<HashMap<String, Asked>>,
    pub(crate) std::sync::Mutex<Option<Arc<crate::traces::Turn>>>,
    pub(crate) std::sync::Mutex<Option<Scope>>,
    pub(crate) std::sync::Mutex<Option<Unattended>>,
    /// User approved a proposed plan via `Allow and accept edits` for the active conversation.
    pub(crate) std::sync::atomic::AtomicBool,
);

/// A scheduled task's run (S6): nobody is at the window. Its access is capped
/// ([`vults_core::routines::cap`]) and each card it raises waits for a person until its deadline,
/// then is refused and the run stops. Nothing here ever answers a card yes.
#[derive(Clone)]
pub(crate) struct Unattended {
    /// The user chose full access for this task, on a diff they clicked.
    pub(crate) full_access: bool,
    pub(crate) card_wait: std::time::Duration,
    /// A card waited past the deadline (its id): refuse it and end the turn.
    pub(crate) expired: Arc<dyn Fn(&str) + Send + std::marker::Sync>,
    /// Optional vulture override for the scheduled run's bird on the wire.
    pub(crate) species: Option<String>,
    pub(crate) look: Option<String>,
    /// The `scheduled_runs.id` for this run, if recorded.
    pub(crate) run_id: Option<i64>,
}

impl std::fmt::Debug for Unattended {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Unattended")
            .field("full_access", &self.full_access)
            .field("card_wait", &self.card_wait)
            .finish()
    }
}

/// In an unattended run a destructive call waits for a person whatever the access: only a deny
/// is answered without one.
pub(crate) fn unattended_settled(
    settled: Option<vults_chat::Settled>,
    destructive: bool,
) -> Option<vults_chat::Settled> {
    match settled {
        Some(s) if destructive && s.answer.allows() => None,
        other => other,
    }
}

/// What a specialist's access becomes in an unattended run: never more than it has, and full
/// access only when the task has it too. `full`: none in a run with a person at the window.
pub(crate) fn unattended_access(access: settings::ChatAccess, full: Option<bool>) -> settings::ChatAccess {
    use settings::ChatAccess as A;
    use vults_core::routines::Access as R;
    let Some(full) = full else {
        return access;
    };
    let of = match access {
        A::Ask => R::Ask,
        A::AcceptEdits => R::AcceptEdits,
        A::Policies => R::Policies,
        A::Full => R::Full,
    };
    match vults_core::routines::cap(of, full) {
        R::Ask => A::Ask,
        R::AcceptEdits => A::AcceptEdits,
        R::Policies => A::Policies,
        R::Full => A::Full,
    }
}

/// Where the turn running now works, and which agent the chat's CLI is.
#[derive(Debug)]
pub(crate) struct Scope {
    pub(crate) app: AppHandle,
    /// Where the chat's CLI runs: this computer, or the WSL distro its folder is in.
    pub(crate) machine: vults_core::MachineId,
    /// The folder as that machine names it: what a policy's root is compared with.
    pub(crate) folder: String,
    pub(crate) agent: vults_core::AgentKind,
    /// Whether the active Chat provider supports Accept edits (`ChatCaps::accept_edits`).
    pub(crate) accept_edits_cap: bool,
    pub(crate) profile_access: Option<settings::ChatAccess>,
    pub(crate) profile_key: Option<String>,
}

impl Waiting {
    /// In an unattended run, whether its task has full access; none with a person at the window.
    pub(crate) fn unattended(&self) -> Option<bool> {
        self.3.lock().ok().and_then(|u| u.as_ref().map(|u| u.full_access))
    }

    pub(crate) fn set_unattended(&self, unattended: Option<Unattended>) {
        if let Ok(mut u) = self.3.lock() {
            *u = unattended;
        }
    }

    pub(crate) fn clear_session_accept_edits(&self) {
        self.4.store(false, std::sync::atomic::Ordering::Relaxed);
    }

    pub(crate) fn session_accept_edits(&self) -> bool {
        self.4.load(std::sync::atomic::Ordering::Relaxed)
    }

    /// Answers a waiting card by id, delivering `Allow`, `AllowInConversation`, `AllowAcceptingEdits`, `Deny`, or `Reply`.
    #[cfg_attr(not(test), allow(dead_code))]
    pub(crate) fn reply(&self, id: &str, answer: ChatAnswer, words: Option<String>) -> Option<Answered> {
        self.reply_with(id, answer, words, |_, _| {})
    }

    /// Answers a waiting card by id, running `before_send` with `(tool, target)` before releasing
    /// the turn so live state sees the decision first.
    pub(crate) fn reply_with(
        &self,
        id: &str,
        answer: ChatAnswer,
        words: Option<String>,
        before_send: impl FnOnce(&str, &str),
    ) -> Option<Answered> {
        let asked = self.0.lock().ok().and_then(|mut m| m.remove(id))?;
        let (reply, act) = match answer {
            ChatAnswer::Deny if words.is_some() => {
                (vults_chat::Answer::Reply(words.unwrap_or_default()), Act::Deny)
            }
            ChatAnswer::Deny => (vults_chat::Answer::Deny, Act::Deny),
            ChatAnswer::Allow => (vults_chat::Answer::Allow, Act::Allow),
            ChatAnswer::Always => (vults_chat::Answer::AllowInConversation, Act::AllowInConversation),
            ChatAnswer::AcceptEdits => {
                self.4.store(true, std::sync::atomic::Ordering::Relaxed);
                (vults_chat::Answer::AllowAcceptingEdits, Act::AllowAcceptingEdits)
            }
        };
        let allow = reply.allows();
        before_send(&asked.tool, &asked.target);
        let _ = asked.answer.send(reply);
        Some(Answered {
            tool: asked.tool,
            target: asked.target,
            act,
            allow,
            since_ms: asked.since_ms,
            turn: asked.turn,
        })
    }

    /// A card still waiting past its deadline: taken out and dropped, which the CLI reads as a
    /// no. None when a person answered it in time (or it is gone).
    pub(crate) fn expire(&self, id: &str) -> Option<(String, String)> {
        let asked = self.0.lock().ok().and_then(|mut m| {
            m.get(id)
                .is_some_and(|a| !a.answer.is_closed())
                .then(|| m.remove(id))
                .flatten()
        })?;
        if let Some(turn) = &asked.turn {
            crate::traces::tool(turn, &asked.tool, &asked.target, asked.since_ms, "expired");
        }
        Some((asked.tool, asked.target))
    }

    /// Full unattended run config, when running a scheduled task.
    pub(crate) fn unattended_config(&self) -> Option<Unattended> {
        self.3.lock().ok().and_then(|u| u.clone())
    }

    /// The machine the turn running now works on, for the audit's lines.
    pub(crate) fn machine(&self) -> vults_core::MachineId {
        self.2
            .lock()
            .ok()
            .and_then(|scope| scope.as_ref().map(|scope| scope.machine.clone()))
            .unwrap_or_else(vults_core::MachineId::local)
    }

    pub(crate) fn subject(&self) -> String {
        self.2
            .lock()
            .ok()
            .and_then(|scope| scope.as_ref().and_then(|scope| scope.profile_key.clone()))
            .unwrap_or_else(|| "zeca".into())
    }

    pub(crate) fn pending_count(&self) -> usize {
        self.0
            .lock()
            .map(|m| m.values().filter(|a| !a.answer.is_closed()).count())
            .unwrap_or_default()
    }

    pub(crate) fn shown(&self) -> Vec<WaitingView> {
        self.0
            .lock()
            .map(|m| {
                m.iter()
                    .filter(|(_, a)| !a.answer.is_closed())
                    .map(|(id, a)| WaitingView {
                        id: id.clone(),
                        tool: a.tool.clone(),
                        target: a.target.clone(),
                        detail: Default::default(),
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    /// Every card still waiting is closed unanswered (a no, for the CLI); each gets its span.
    pub(crate) fn close_all(&self) {
        let closed: Vec<Asked> = self
            .0
            .lock()
            .map(|mut m| m.drain().map(|(_, a)| a).collect())
            .unwrap_or_default();
        for a in closed {
            if let Some(turn) = &a.turn {
                crate::traces::tool(turn, &a.tool, &a.target, a.since_ms, "stopped");
            }
        }
    }
}

impl Approver for Waiting {
    fn wait(&self, id: &str, tool: &str, target: &str) -> oneshot::Receiver<vults_chat::Answer> {
        let (answer, rx) = oneshot::channel();
        if let Ok(mut map) = self.0.lock() {
            let asked = Asked {
                answer,
                tool: tool.to_owned(),
                target: target.to_owned(),
                since_ms: crate::traces::now_ms(),
                turn: self.1.lock().ok().and_then(|t| t.clone()),
            };
            map.insert(id.to_string(), asked);
        }
        // Unattended, the card waits for a person until its deadline, never longer.
        if let Some(u) = self.3.lock().ok().and_then(|u| u.clone()) {
            let id = id.to_owned();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(u.card_wait).await;
                (u.expired)(&id);
            });
        }
        rx
    }

    /// The user's rule for this conversation answered: on the record as the rule's, with its span.
    fn ruled(&self, tool: &str, target: &str) {
        crate::audit::keep(
            Audit::new(Actor::Rule, Act::Allow, &self.subject(), "", tool, target).on(&self.machine()),
        );
        if let Some(turn) = self.1.lock().ok().and_then(|t| t.clone()) {
            let now = crate::traces::now_ms();
            crate::traces::tool(&turn, tool, target, now, "ok");
        }
    }

    /// The user's choice for the chat, read now: a change in Settings holds for the next call.
    fn settle(&self, ask: &vults_agents::driver::Ask, outside: bool) -> Option<vults_chat::Settled> {
        let scope = self.2.lock().ok()?;
        let scope = scope.as_ref()?;
        let mut access = settings::chat_access(&scope.app);
        let mut profile_access = scope
            .profile_key
            .as_deref()
            .map(|key| settings::specialist_chat_access(&scope.app, key))
            .or(scope.profile_access);
        let unattended = self.unattended();
        if unattended.is_none() && scope.accept_edits_cap && self.session_accept_edits() {
            if access == settings::ChatAccess::Ask {
                access = settings::ChatAccess::AcceptEdits;
            }
            if profile_access == Some(settings::ChatAccess::Ask) {
                profile_access = Some(settings::ChatAccess::AcceptEdits);
            }
        }
        // An unattended run never has more than its specialist, nor full access unless its task
        // has it too.
        let profile_access = Some(unattended_access(profile_access.unwrap_or(access), unattended));
        let settled = settle_in_route(
            profile_access,
            &crate::policies::active(),
            access,
            (&scope.machine, &scope.folder),
            scope.agent,
            scope.accept_edits_cap,
            ask,
            outside,
        );
        if unattended.is_none() {
            return settled;
        }
        let core_ask = vults_agents::ask(&ask.tool, &ask.input);
        unattended_settled(
            settled,
            vults_core::policies::destructive(&ask.tool, &ask.target, &core_ask),
        )
    }

    fn settled(&self, tool: &str, target: &str, s: vults_chat::Settled) {
        let (actor, act) = match (s.by, s.answer.allows()) {
            (vults_chat::SettledBy::Policy, true) => (Actor::Policy, Act::Allow),
            (vults_chat::SettledBy::Policy, false) => (Actor::Policy, Act::Deny),
            (vults_chat::SettledBy::AcceptEdits, allow) => {
                (Actor::AcceptEdits, if allow { Act::Allow } else { Act::Deny })
            }
            (vults_chat::SettledBy::FullAccess, allow) => {
                (Actor::FullAccess, if allow { Act::Allow } else { Act::Deny })
            }
        };
        let audit = Audit::new(actor, act, &self.subject(), "", tool, target).on(&self.machine());
        crate::audit::keep(match s.consent {
            Some(consent) => audit.by_consent(consent),
            None => audit,
        });
        if let Some(turn) = self.1.lock().ok().and_then(|t| t.clone()) {
            let status = if s.answer.allows() { "ok" } else { "denied" };
            crate::traces::tool(&turn, tool, target, crate::traces::now_ms(), status);
        }
    }
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn settle_in_route(
    profile_access: Option<settings::ChatAccess>,
    policies: &[vults_core::policies::Active],
    access: settings::ChatAccess,
    (machine, folder): (&vults_core::MachineId, &str),
    agent: vults_core::AgentKind,
    accept_edits_cap: bool,
    ask: &vults_agents::driver::Ask,
    outside: bool,
) -> Option<vults_chat::Settled> {
    // Questions and ExitPlanMode prompts are always answered by the human, never auto-settled.
    if ask.tool == vults_protocol::QUESTION_TOOL || ask.tool == "ExitPlanMode" {
        return None;
    }
    let access = profile_access.unwrap_or(access);
    if access == settings::ChatAccess::Ask {
        return None;
    }
    settle(
        policies,
        access,
        (machine, folder),
        agent,
        accept_edits_cap,
        ask,
        outside,
    )
}

fn edit_input_path(input: &serde_json::Value) -> Option<&str> {
    ["file_path", "path", "notebook_path"]
        .into_iter()
        .find_map(|key| input.get(key).and_then(|v| v.as_str()))
}

/// What the user's choice answers before a card. Their policies speak first, as on the island: a
/// deny denies, an allow allows. Full access allows every other call; Accept edits (when supported
/// by the active engine capability) auto-allows non-destructive in-project file edits while
/// continuing to ask on shell/network/external/outside calls and honoring every deny/ask policy.
pub(crate) fn settle(
    policies: &[vults_core::policies::Active],
    access: settings::ChatAccess,
    (machine, folder): (&vults_core::MachineId, &str),
    agent: vults_core::AgentKind,
    accept_edits_cap: bool,
    ask: &vults_agents::driver::Ask,
    outside: bool,
) -> Option<vults_chat::Settled> {
    use vults_chat::{Answer, Settled, SettledBy};
    use vults_core::policies::{self, Verdict};
    if ask.tool == vults_protocol::QUESTION_TOOL || ask.tool == "ExitPlanMode" {
        return None;
    }
    // Read from the call's whole input, as the island reads an agent's: the whole command, and
    // whether the card's text cut it.
    let core_ask = vults_agents::ask(&ask.tool, &ask.input);
    // Where the chat's CLI runs: a policy answers on the machine it was written for.
    let call = policies::Call {
        machine,
        agent,
        root: Some(folder),
        cwd: Some(folder),
        tool: &ask.tool,
        target: &ask.target,
        ask: &core_ask,
    };
    let by_policy = |answer, consent| Settled {
        answer,
        by: SettledBy::Policy,
        consent: Some(consent),
    };
    match policies::decide(policies, &call) {
        Verdict::Deny { consent } => Some(by_policy(Answer::Deny, consent)),
        Verdict::Allow { consent } => Some(by_policy(Answer::Allow, consent)),
        Verdict::Ask if access == settings::ChatAccess::Full => Some(Settled {
            answer: Answer::Allow,
            by: SettledBy::FullAccess,
            consent: None,
        }),
        Verdict::Ask
            if access == settings::ChatAccess::AcceptEdits
                && accept_edits_cap
                && !outside
                && policies::why_ask(policies, &call).is_none()
                && vults_core::risk::is_safe_project_edit(
                    folder,
                    &ask.tool,
                    edit_input_path(&ask.input),
                    &ask.target,
                    &core_ask,
                ) =>
        {
            Some(Settled {
                answer: Answer::Allow,
                by: SettledBy::AcceptEdits,
                consent: None,
            })
        }
        Verdict::Ask => None,
    }
}

/// A card the chat waits on, for a window that opens while it waits.
#[derive(serde::Serialize, Clone, Debug)]
pub struct WaitingView {
    pub(crate) id: String,
    pub(crate) tool: String,
    pub(crate) target: String,
    #[serde(flatten)]
    pub(crate) detail: vults_chat::Detail,
}

/// A click on the chat's card.
#[derive(Debug, Clone, Copy, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ChatAnswer {
    Deny,
    Allow,
    /// *Always in this conversation*: this whole command again, until the conversation ends.
    Always,
    /// Approve (e.g. a proposed plan) and switch this session to accept-edits mode.
    AcceptEdits,
}

/// The user's answer to a permission card. Only a click calls this.
#[tauri::command]
pub fn chat_decide(window: tauri::Webview, host: tauri::State<'_, ChatHost>, id: String, answer: ChatAnswer) {
    let state = host.front();
    // Like an agent's card, the chat's is answered on the island or in the Nest (ADR 0006).
    if !crate::runtime::card_host(&window) {
        return;
    }
    decide_for(window.app_handle(), &window, &state, &id, answer, "zeca", None);
}

/// A no with the user's own words, typed while a card waits or picked for the agent's question:
/// the agent reads them (Claude Code); one that takes no words gets a plain no. The words are never
/// kept in the audit log, only that the user said no.
#[tauri::command]
pub fn chat_reply(window: tauri::Webview, host: tauri::State<'_, ChatHost>, id: String, text: String) {
    let state = host.front();
    if !crate::runtime::card_host(&window) {
        return;
    }
    let words = sanitize_reply(&text);
    decide_for(
        window.app_handle(),
        &window,
        &state,
        &id,
        ChatAnswer::Deny,
        "zeca",
        words,
    );
}

fn sanitize_reply(text: &str) -> Option<String> {
    let trimmed: String = text.trim().chars().take(4000).collect();
    (!trimmed.is_empty()).then_some(trimmed)
}

#[tauri::command]
pub fn conversation_decide(
    window: tauri::Webview,
    app: AppHandle,
    actor: ActorId,
    id: String,
    answer: ChatAnswer,
) -> Result<(), String> {
    if !crate::runtime::card_host(&window) {
        return Err("Cards are answered from the island or the Nest.".into());
    }
    let Some(state) = resolve_existing(&app, &window, &actor)? else {
        return Ok(());
    };
    decide_for(&app, &window, &state, &id, answer, actor.subject(), None);
    Ok(())
}

#[tauri::command]
pub fn conversation_reply(
    window: tauri::Webview,
    app: AppHandle,
    actor: ActorId,
    id: String,
    text: String,
) -> Result<(), String> {
    if !crate::runtime::card_host(&window) {
        return Err("Cards are answered from the island or the Nest.".into());
    }
    let Some(state) = resolve_existing(&app, &window, &actor)? else {
        return Ok(());
    };
    let words = sanitize_reply(&text);
    decide_for(
        &app,
        &window,
        &state,
        &id,
        ChatAnswer::Deny,
        actor.subject(),
        words,
    );
    Ok(())
}

pub(crate) async fn steer_for(
    state: &ChatState,
    text: String,
    generation: u32,
) -> vults_agents::driver::SteerOutcome {
    use vults_agents::driver::SteerOutcome;
    if text.trim().is_empty() || text.len() > 1_000_000 {
        return SteerOutcome::Refused;
    }
    let steer = state
        .read_slot(|slot| {
            slot.check_generation(generation)
                .ok()
                .and_then(|()| slot.steer.clone())
        })
        .ok()
        .flatten();
    match steer {
        Some(s) => s.0.steer(text).await,
        None => SteerOutcome::Refused,
    }
}

/// A message the user sends while Zeca replies, read by his engine before its next step instead
/// of waiting for the reply to end (X7).
#[tauri::command]
pub async fn chat_steer(
    window: tauri::Webview,
    host: tauri::State<'_, ChatHost>,
    text: String,
    generation: u32,
) -> Result<vults_agents::driver::SteerOutcome, String> {
    if !crate::runtime::card_host(&window) {
        return Ok(vults_agents::driver::SteerOutcome::Refused);
    }
    let state = host.front();
    Ok(steer_for(&state, text, generation).await)
}

/// Unified mid-turn steer for either Zeca or a Specialist conversation (`ActorId` parity).
#[tauri::command]
pub async fn conversation_steer(
    window: tauri::Webview,
    app: AppHandle,
    actor: ActorId,
    text: String,
    generation: u32,
) -> Result<vults_agents::driver::SteerOutcome, String> {
    if !crate::runtime::card_host(&window) {
        return Ok(vults_agents::driver::SteerOutcome::Refused);
    }
    let Some(state) = resolve_existing(&app, &window, &actor)? else {
        return Ok(vults_agents::driver::SteerOutcome::Refused);
    };
    Ok(steer_for(&state, text, generation).await)
}

#[tauri::command]
pub async fn conversation_snapshot(
    window: tauri::Webview,
    app: AppHandle,
    actor: ActorId,
) -> Result<ConversationSnapshot, String> {
    let state = match &actor {
        ActorId::Zeca => app.state::<ChatHost>().front(),
        ActorId::Specialist(profile) => {
            specialist_route(&window)?;
            specialist_runtime(&app, profile).await?
        }
    };
    build_snapshot(&state)
}

fn resolve_existing(
    app: &AppHandle,
    window: &tauri::Webview,
    actor: &ActorId,
) -> Result<Option<ChatState>, String> {
    match actor {
        ActorId::Zeca => Ok(Some(app.state::<ChatHost>().front())),
        ActorId::Specialist(profile) => {
            specialist_route(window)?;
            app.state::<SpecialistChatState>().existing(profile)
        }
    }
}

pub(crate) fn build_snapshot(state: &ChatState) -> Result<ConversationSnapshot, String> {
    let mut waiting = state.waiting.shown();
    state.read_slot(|slot| {
        for item in &mut waiting {
            if let Some(detail) = slot.live.permissions.get(&item.id) {
                item.detail = detail.clone();
            }
            item.detail.outside.clone_from(&slot.live.outside);
        }
        ConversationSnapshot {
            actor: slot.actor.clone(),
            seq: slot.seq,
            generation: slot.generation,
            current: slot.current.map(|c| c.0),
            busy: slot.live.busy,
            tools: slot.live.tools,
            started: slot.live.started,
            partial: slot.live.text.clone(),
            activity: slot.live.activity.clone(),
            waiting,
            draft: slot.draft.clone(),
            choice: slot.specialist_choice.clone(),
            profile: slot.profile.as_ref().map(|p| SpecialistProfileView {
                title: p.title.clone(),
                revision: snapshot_revision(p),
                species: p.species.clone(),
                look: p.look.clone(),
            }),
        }
    })
}

pub(crate) fn decide_for(
    app: &AppHandle,
    window: &tauri::Webview,
    state: &ChatState,
    id: &str,
    answer: ChatAnswer,
    subject: &str,
    words: Option<String>,
) {
    tracing::info!(?answer, "chat permission answered");
    let answer_str = match answer {
        ChatAnswer::Deny => "deny",
        ChatAnswer::Allow => "allow",
        ChatAnswer::Always => "always",
        ChatAnswer::AcceptEdits => "allow",
    };
    let answered = state.waiting.reply_with(id, answer, words, |tool, target| {
        let _ = state.mutate_slot(|slot| {
            let full_target = slot
                .live
                .permissions
                .remove(id)
                .and_then(|d| d.full)
                .unwrap_or_else(|| target.to_owned());
            slot.live.note(&vults_chat::activity::Event::Decision {
                tool: tool.to_owned(),
                target: full_target,
                answer: answer_str.into(),
                by: "human".into(),
            });
        });
    });
    if let Some(answered) = answered {
        route_sync(
            app,
            (subject != "zeca").then_some(subject),
            Sync::Answered {
                from: window.label().to_string(),
                id: id.to_owned(),
                answer,
            },
        );
        // The chat's own CLI asked: Zeca's, not one of the flock's sessions.
        crate::audit::keep(
            Audit::new(
                Actor::Human,
                answered.act,
                subject,
                "",
                &answered.tool,
                &answered.target,
            )
            .on(&state.waiting.machine()),
        );
        if let Some(turn) = &answered.turn {
            let status = if answered.allow { "ok" } else { "denied" };
            crate::traces::tool(turn, &answered.tool, &answered.target, answered.since_ms, status);
        }
    }
}

pub(crate) fn attention(app: &AppHandle) -> Option<vults_core::AttentionItem> {
    let count = app
        .try_state::<ChatHost>()?
        .all()
        .iter()
        .map(|s| s.waiting.pending_count())
        .sum::<usize>()
        + app
            .try_state::<SpecialistChatState>()
            .map_or(0, |state| state.pending_count());
    (count > 0).then_some(vults_core::AttentionItem {
        level: vults_core::Attention::NeedsYou,
        source: vults_core::AttentionSource::Chat { count },
    })
}
