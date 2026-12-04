use super::*;

/// `reduce` without its audit lines: the tests below are about what the app does. Every call still
/// checks that each answer came with exactly its audit line, so all of them guard the audit log.
fn visible(state: &mut State, input: Input, now: Instant) -> Vec<Effect> {
    let effects = reduce(state, input, now);
    let answers = effects
        .iter()
        .filter(|e| {
            matches!(
                e,
                Effect::RespondPermission { .. }
                    | Effect::RespondPlan { .. }
                    | Effect::RevisePlan { .. }
                    | Effect::AnswerQuestion { .. }
            )
        })
        .count();
    let lines = effects
        .iter()
        .filter(|e| {
            matches!(
                e,
                Effect::Audit(a) if matches!(
                    a.act,
                    audit::Act::Allow
                        | audit::Act::Deny
                        | audit::Act::AlwaysAllow
                        | audit::Act::AllowAcceptingEdits
                        | audit::Act::RevisePlan
                        | audit::Act::Answer
                )
            )
        })
        .count();
    assert_eq!(answers, lines, "an answer without its audit line: {effects:?}");
    effects
        .into_iter()
        .filter(|e| !matches!(e, Effect::Audit(_)))
        .collect()
}

fn key(id: &str) -> SessionKey {
    SessionKey {
        machine: crate::MachineId::local(),
        agent: AgentKind::Claude,
        session_id: id.into(),
    }
}

fn agent(session: &str, event: AgentEvent) -> Input {
    Input::Agent(AgentUpdate {
        session: key(session),
        cwd: Some("/home/me/vults".into()),
        terminal: Terminal {
            pid: Some(pid_of(session)),
            ..Default::default()
        },
        agent_id: None,
        call_id: None,
        received: None,
        event,
    })
}

/// Each session its own process (42 for `a`): two ids from one process would be one Claude Code
/// that started over, and the older would leave.
fn pid_of(session: &str) -> u32 {
    42 + session.bytes().map(u32::from).sum::<u32>() - u32::from(b'a')
}

/// The same, from one of the session's subagents.
fn from_subagent(session: &str, sub: &str, event: AgentEvent) -> Input {
    let Input::Agent(mut u) = agent(session, event) else {
        unreachable!()
    };
    u.agent_id = Some(sub.into());
    Input::Agent(u)
}

fn requested(session: &str, id: &str) -> Input {
    agent(
        session,
        AgentEvent::PermissionRequested {
            request: RequestId(id.into()),
            tool: "Bash".into(),
            target: "Bash · cargo test".into(),
            ask: Ask::default(),
        },
    )
}

fn decide(id: &str, decision: Decision) -> Input {
    Input::User(Intent::Decide {
        request: RequestId(id.into()),
        decision,
    })
}

fn rid(id: &str) -> RequestId {
    RequestId(id.into())
}

#[test]
fn dictation_rechecks_permissions_questions_deferred_cards_and_session_identity() {
    let mut state = State::default();
    let now = Instant::now();
    reduce(&mut state, agent("a", AgentEvent::SessionStarted), now);
    let terminal = state.sessions[&key("a")].terminal.clone();
    assert_eq!(
        state.dictation_safety(&key("a"), &terminal),
        DictationSafety::Ready
    );
    reduce(&mut state, requested("a", "r1"), now);
    assert_eq!(
        state.dictation_safety(&key("a"), &terminal),
        DictationSafety::Waiting
    );
    reduce(&mut state, Input::User(Intent::Skip { request: rid("r1") }), now);
    assert_eq!(
        state.dictation_safety(&key("a"), &terminal),
        DictationSafety::Waiting
    );
    // A parallel tool update must not make a still-live, deferred card safe to type into.
    state.sessions.get_mut(&key("a")).expect("session").status = Status::Working;
    assert_eq!(
        state.dictation_safety(&key("a"), &terminal),
        DictationSafety::Waiting
    );
    state.sessions.get_mut(&key("a")).expect("session").status = Status::Approval;
    reduce(
        &mut state,
        Input::User(Intent::Review { request: rid("r1") }),
        now,
    );
    reduce(&mut state, decide("r1", Decision::Deny), now);
    assert!(state.pending.is_empty());
    assert_eq!(
        state.dictation_safety(&key("a"), &terminal),
        DictationSafety::Ready
    );
    reduce(
        &mut state,
        agent(
            "a",
            AgentEvent::Question {
                message: "Continue?".into(),
            },
        ),
        now,
    );
    assert_eq!(
        state.dictation_safety(&key("a"), &terminal),
        DictationSafety::Waiting
    );
    let mut changed = terminal.clone();
    changed.pid = Some(99);
    assert_eq!(
        state.dictation_safety(&key("a"), &changed),
        DictationSafety::Unavailable
    );
    assert_eq!(
        state.dictation_safety(&key("missing"), &terminal),
        DictationSafety::Unavailable
    );
    state.locked = true;
    assert_eq!(
        state.dictation_safety(&key("a"), &terminal),
        DictationSafety::Unavailable
    );
}

#[test]
fn a_request_is_acked_and_answered_once() {
    let mut s = State::default();
    let now = Instant::now();
    assert_eq!(
        visible(&mut s, requested("a", "r1"), now),
        vec![Effect::AckPermission(rid("r1"))]
    );
    assert_eq!(s.sessions[&key("a")].status, Status::Approval);
    assert_eq!(
        visible(&mut s, decide("r1", Decision::Allow), now),
        vec![Effect::RespondPermission {
            request: rid("r1"),
            decision: Decision::Allow
        }]
    );
    assert_eq!(s.sessions[&key("a")].status, Status::Working);
    assert!(visible(&mut s, decide("r1", Decision::Deny), now).is_empty());
}

#[test]
fn unknown_or_stale_requests_are_never_answered() {
    let mut s = State::default();
    let now = Instant::now();
    assert!(visible(&mut s, decide("ghost", Decision::Allow), now).is_empty());
    visible(&mut s, requested("a", "r1"), now);
    assert!(visible(&mut s, decide("other", Decision::Allow), now).is_empty());
    assert!(
        !s.pending.is_empty(),
        "a click on another id must not drop the real card"
    );
}

#[test]
fn a_second_request_waits_its_turn() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    assert_eq!(
        visible(&mut s, requested("b", "r2"), now),
        vec![Effect::AckPermission(rid("r2"))]
    );
    let view = s.view().approval.unwrap();
    assert_eq!((view.request.as_str(), view.queue), ("r1", 2));
    assert_eq!(s.sessions[&key("b")].status, Status::Approval);

    visible(&mut s, decide("r1", Decision::Allow), now);
    assert_eq!(s.sessions[&key("a")].status, Status::Working);
    let view = s.view().approval.unwrap();
    assert_eq!(
        (view.request.as_str(), view.session.as_str(), view.queue),
        ("r2", "b", 1)
    );
    // The one behind can be answered too, but only by its own id.
    assert!(visible(&mut s, decide("r1", Decision::Allow), now).is_empty());
    visible(&mut s, decide("r2", Decision::Deny), now);
    assert!(s.pending.is_empty());
}

#[test]
fn the_view_lists_every_waiting_permission_in_line_order() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, requested("b", "r2"), now);
    let waiting: Vec<_> = s.view().waiting.into_iter().map(|w| w.request).collect();
    assert_eq!(waiting, vec!["r1".to_string(), "r2".to_string()]);
    // Answering one from the line takes it out; the other stays, still unanswered.
    visible(&mut s, decide("r2", Decision::Allow), now);
    let waiting: Vec<_> = s.view().waiting.into_iter().map(|w| w.request).collect();
    assert_eq!(waiting, vec!["r1".to_string()]);
}

#[test]
fn a_waiting_card_says_when_it_goes_back_to_its_terminal() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    // No wall clock yet: no deadline to show.
    assert_eq!(s.view().approval.unwrap().expires_at, None);
    let later = now + Duration::from_secs(10);
    visible(&mut s, Input::Clock(1_000_000), later);
    let ttl = i64::try_from(PENDING_TTL.as_secs()).unwrap();
    // Counted from when the card arrived, not from when the clock was told: the same moment for
    // every surface, however late it opened.
    assert_eq!(s.view().approval.unwrap().expires_at, Some(1_000_000 - 10 + ttl));
    assert_eq!(s.view().waiting[0].expires_at, Some(1_000_000 - 10 + ttl));
}

#[test]
fn every_waiting_card_expires_on_its_own_deadline() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, requested("b", "r2"), now + PENDING_TTL / 2);
    assert_eq!(
        visible(&mut s, Input::Tick, now + PENDING_TTL),
        vec![Effect::ReleasePermission(rid("r1"))]
    );
    assert_eq!(s.view().approval.map(|a| a.request), Some("r2".into()));
    assert_eq!(
        visible(&mut s, Input::Tick, now + PENDING_TTL / 2 + PENDING_TTL),
        vec![Effect::ReleasePermission(rid("r2"))]
    );
}

#[test]
fn a_subagent_working_leaves_the_main_agents_card_alone() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    let step = AgentEvent::ToolStarted(Step {
        activity: Activity::Read,
        tool: "Read".into(),
        detail: None,
    });
    assert!(visible(&mut s, from_subagent("a", "sub-1", step.clone()), now).is_empty());
    assert_eq!(s.pending.len(), 1);
    // A main-thread tool can run in parallel too; it does not answer this card.
    assert!(visible(&mut s, agent("a", step), now).is_empty());
    assert_eq!(s.pending.len(), 1);
    assert!(session_view(&s, "a").card);
    for event in [AgentEvent::SubagentStarted, AgentEvent::SubagentStopped] {
        assert!(visible(&mut s, agent("a", event), now).is_empty());
        assert_eq!(s.pending.len(), 1);
        assert!(session_view(&s, "a").card);
    }
}

#[test]
fn each_step_keeps_the_wall_clock_time_it_started() {
    let mut s = State::default();
    let now = Instant::now();
    let step = || {
        AgentEvent::ToolStarted(Step {
            activity: Activity::Read,
            tool: "Read".into(),
            detail: None,
        })
    };
    // Before the app said the time, a step has none.
    visible(&mut s, agent("a", step()), now);
    visible(&mut s, Input::Clock(1_000_000), now);
    // Ninety seconds later by the monotonic clock, without a new word from the app.
    visible(&mut s, agent("a", step()), now + Duration::from_secs(90));
    let v = s.view();
    assert_eq!(v.sessions[0].step_at, [None, Some(1_000_090)]);
    // The times leave with their steps: one per kept step.
    for i in 0..40 {
        visible(&mut s, agent("a", step()), now + Duration::from_secs(100 + i));
    }
    let v = s.view();
    assert_eq!(v.sessions[0].step_at.len(), v.sessions[0].steps.len());
    assert_eq!(v.sessions[0].step_at.last(), Some(&Some(1_000_139)));
}

#[test]
fn always_also_answers_the_same_request_waiting_again() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, from_subagent("a", "sub-1", requested_event("r2")), now);
    let effects = visible(
        &mut s,
        Input::User(Intent::DecideAlways { request: rid("r1") }),
        now,
    );
    assert_eq!(
        &effects[..2],
        &[
            Effect::RespondPermission {
                request: rid("r1"),
                decision: Decision::Allow
            },
            Effect::RespondPermission {
                request: rid("r2"),
                decision: Decision::Allow
            },
        ]
    );
    assert!(matches!(effects[2], Effect::SaveRules(_)));
    assert!(s.pending.is_empty());
    assert_eq!(s.sessions[&key("a")].status, Status::Working);
}

/// Windows reports one folder as `c:\p`, `C:/p` or `C:\p\`: it stays one folder, and an Always
/// rule made in one spelling answers the others.
#[test]
fn a_windows_folder_in_any_spelling_is_one_folder() {
    let at = |session: &str, cwd: &str, event: AgentEvent| {
        let Input::Agent(mut u) = agent(session, event) else {
            unreachable!()
        };
        u.cwd = Some(cwd.into());
        Input::Agent(u)
    };
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, at("a", r"c:\Work\Site\", requested_event("r1")), now);
    assert_eq!(s.sessions[&key("a")].cwd.as_deref(), Some(r"C:\Work\Site"));
    visible(
        &mut s,
        Input::User(Intent::DecideAlways { request: rid("r1") }),
        now,
    );
    assert_eq!(s.rules.len(), 1);
    // Another session, the same folder spelled otherwise: the rule answers it at once.
    let effects = visible(&mut s, at("b", "C:/Work/Site", requested_event("r2")), now);
    assert!(effects.contains(&Effect::RespondPermission {
        request: rid("r2"),
        decision: Decision::Allow
    }));
    assert_eq!(s.sessions[&key("b")].project, s.sessions[&key("a")].project);
}

fn destructive(session: &str, id: &str) -> Input {
    agent(
        session,
        AgentEvent::PermissionRequested {
            request: rid(id),
            tool: "Bash".into(),
            target: "Bash · rm -rf target".into(),
            ask: Ask::default(),
        },
    )
}

#[test]
fn always_on_a_destructive_card_allows_once_and_saves_no_rule() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, destructive("a", "r1"), now);
    let effects = visible(
        &mut s,
        Input::User(Intent::DecideAlways { request: rid("r1") }),
        now,
    );
    assert_eq!(
        effects[0],
        Effect::RespondPermission {
            request: rid("r1"),
            decision: Decision::Allow
        }
    );
    assert!(!effects.iter().any(|e| matches!(e, Effect::SaveRules(_))));
    assert!(s.rules.is_empty());
    visible(&mut s, destructive("a", "r2"), now);
    assert_eq!(s.pending.len(), 1, "the same call asks again");
}

#[test]
fn an_old_rule_never_answers_a_destructive_call() {
    let mut s = State::default();
    let now = Instant::now();
    visible(
        &mut s,
        Input::SetRules(vec![Rule {
            machine: MachineId::local(),
            agent: AgentKind::Claude,
            cwd: "/home/me/vults".into(),
            tool: "Bash".into(),
            target: "Bash · rm -rf target".into(),
        }]),
        now,
    );
    visible(&mut s, destructive("a", "r1"), now);
    assert_eq!(s.pending.len(), 1, "it asks, rule or not");
}

#[test]
fn a_step_a_rule_allowed_says_so() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(
        &mut s,
        Input::User(Intent::DecideAlways { request: rid("r1") }),
        now,
    );
    visible(
        &mut s,
        agent(
            "a",
            AgentEvent::ToolStarted(Step {
                activity: Activity::Run,
                tool: "Bash".into(),
                detail: Some("cargo test".into()),
            }),
        ),
        now,
    );
    visible(&mut s, requested("a", "r2"), now);
    assert!(s.pending.is_empty(), "the rule answered it");
    assert_eq!(
        s.view().sessions[0].step.as_deref(),
        Some("Testing cargo test · always allowed")
    );
}

fn requested_event(id: &str) -> AgentEvent {
    AgentEvent::PermissionRequested {
        request: RequestId(id.into()),
        tool: "Bash".into(),
        target: "Bash · cargo test".into(),
        ask: Ask::default(),
    }
}

#[test]
fn the_card_expires_with_the_hook() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    assert!(visible(&mut s, Input::Tick, now + PENDING_TTL / 2).is_empty());
    assert_eq!(
        visible(&mut s, Input::Tick, now + PENDING_TTL),
        vec![Effect::ReleasePermission(rid("r1"))]
    );
    assert!(s.pending.is_empty());
}

#[test]
fn an_expired_card_stays_the_terminals_question_until_the_session_moves_on() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, Input::Tick, now + PENDING_TTL);
    let returned = |s: &State| {
        s.view()
            .sessions
            .into_iter()
            .find(|v| v.id == "a")
            .and_then(|v| v.returned)
    };
    let r = returned(&s).expect("kept after the hook stopped waiting");
    assert_eq!(r.target, "Bash · cargo test");
    // It still waits on the user: no surface may call it quiet.
    let v = s.view();
    assert_eq!(v.sessions[0].attention, Attention::NeedsYou);
    assert!(v.inbox.iter().any(|i| i.level == Attention::NeedsYou
        && matches!(&i.source, crate::attention::AttentionSource::Session { session } if session.id == "a")));
    // A gone transport keeps it the same way.
    visible(&mut s, requested("b", "r2"), now + PENDING_TTL);
    visible(
        &mut s,
        Input::RequestGone { request: rid("r2") },
        now + PENDING_TTL,
    );
    assert!(
        s.view()
            .sessions
            .iter()
            .any(|v| v.id == "b" && v.returned.is_some())
    );
    // The next step means it was answered in the terminal.
    let step = AgentEvent::ToolStarted(Step {
        activity: Activity::Run,
        tool: "Bash".into(),
        detail: Some("cargo test".into()),
    });
    visible(&mut s, agent("a", step), now + PENDING_TTL);
    assert!(returned(&s).is_none());
    // So does a turn that ends.
    visible(
        &mut s,
        agent("b", AgentEvent::Stopped { message: None }),
        now + PENDING_TTL,
    );
    assert!(s.view().sessions.iter().all(|v| v.returned.is_none()));
}

#[test]
fn the_session_moving_on_releases_its_card() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    // Another session's events leave the card alone.
    assert!(visible(&mut s, agent("b", AgentEvent::PromptSubmitted), now).is_empty());
    assert_eq!(
        visible(
            &mut s,
            agent(
                "a",
                AgentEvent::ToolFinished {
                    failed: false,
                    target: None,
                    diff: None,
                }
            ),
            now
        ),
        vec![Effect::ReleasePermission(rid("r1"))]
    );
}

#[test]
fn a_finished_call_leaves_a_parallel_card_waiting() {
    let mut s = State::default();
    let now = Instant::now();
    let ask = |id: &str, target: &str| {
        agent(
            "a",
            AgentEvent::PermissionRequested {
                request: rid(id),
                tool: "WebFetch".into(),
                target: target.into(),
                ask: Ask::default(),
            },
        )
    };
    visible(&mut s, ask("r1", "WebFetch · a.dev"), now);
    visible(&mut s, ask("r2", "WebFetch · b.dev"), now);
    visible(&mut s, decide("r1", Decision::Allow), now);
    let done = |target: &str| {
        agent(
            "a",
            AgentEvent::ToolFinished {
                failed: false,
                target: Some(target.into()),
                diff: None,
            },
        )
    };
    // The allowed call ran: the other card still waits for the user, and stays on screen (the
    // island shows the card only while the session says it needs approval).
    assert!(visible(&mut s, done("WebFetch · a.dev"), now).is_empty());
    assert_eq!(s.pending.len(), 1);
    let view = s.view();
    assert_eq!(view.sessions[0].status, Status::Approval);
    assert_eq!(view.approval.map(|a| a.request), Some("r2".to_string()));
    // The waiting call finishing means the user answered it in the terminal.
    assert_eq!(
        visible(&mut s, done("WebFetch · b.dev"), now),
        vec![Effect::ReleasePermission(rid("r2"))]
    );
}

fn asked(session: &str, id: &str) -> Input {
    let choice = |label: &str| Choice {
        label: label.into(),
        description: None,
    };
    agent(
        session,
        AgentEvent::QuestionAsked {
            request: rid(id),
            target: "AskUserQuestion".into(),
            questions: vec![
                Question {
                    question: "Which color?".into(),
                    header: "Color".into(),
                    options: vec![choice("Red"), choice("Blue")],
                    multi: false,
                },
                Question {
                    question: "Which sizes?".into(),
                    header: "Sizes".into(),
                    options: vec![choice("S"), choice("M")],
                    multi: true,
                },
            ],
        },
    )
}

fn answer(id: &str, answers: Vec<Answer>) -> Input {
    Input::User(Intent::Answer {
        request: rid(id),
        answers,
    })
}

fn one(t: &str) -> Answer {
    Answer::One(t.into())
}

#[test]
fn a_question_card_is_answered_only_with_one_reply_per_question() {
    let mut s = State::default();
    let now = Instant::now();
    assert_eq!(
        visible(&mut s, asked("a", "q1"), now),
        vec![Effect::AckPermission(rid("q1"))]
    );
    assert_eq!(s.sessions[&key("a")].status, Status::Question);
    assert_eq!(s.sessions[&key("a")].note.as_deref(), Some("Which color?"));
    let view = s.view();
    assert_eq!(view.approval.as_ref().unwrap().questions.len(), 2);

    // Allow, Always, a missing reply, a blank one, or several where one is asked: nothing.
    assert!(visible(&mut s, decide("q1", Decision::Allow), now).is_empty());
    assert!(visible(&mut s, always("q1"), now).is_empty());
    assert!(visible(&mut s, answer("q1", vec![one("Blue")]), now).is_empty());
    assert!(visible(&mut s, answer("q1", vec![one(" "), one("S")]), now).is_empty());
    let many = Answer::Many(vec!["Red".into(), "Blue".into()]);
    assert!(visible(&mut s, answer("q1", vec![many, one("S")]), now).is_empty());
    assert_eq!(s.pending.len(), 1);

    // The user's own words count as a reply.
    let replies = vec![one("Teal, please"), Answer::Many(vec!["S".into(), "M".into()])];
    assert_eq!(
        visible(&mut s, answer("q1", replies.clone()), now),
        vec![Effect::AnswerQuestion {
            request: rid("q1"),
            answers: replies.clone()
        }]
    );
    assert_eq!(s.sessions[&key("a")].status, Status::Working);
    assert!(visible(&mut s, answer("q1", replies), now).is_empty());
}

#[test]
fn a_question_card_can_go_back_to_the_terminal() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, asked("a", "q1"), now);
    assert_eq!(
        visible(&mut s, Input::User(Intent::Release { request: rid("q1") }), now),
        vec![Effect::ReleasePermission(rid("q1"))]
    );
    assert!(s.pending.is_empty());
    // A permission can't be answered as a question.
    visible(&mut s, requested("a", "r1"), now);
    assert!(visible(&mut s, answer("r1", vec![one("yes")]), now).is_empty());
}

/// Where a quiet intent (one that must never answer a card) sits in the test's coverage list;
/// `None` for the five that may answer (ADR 0002). Exhaustive on purpose: a new `Intent` stops
/// the build here until someone decides which it is, and a quiet one needs a sample below.
fn quiet_index(intent: &Intent) -> Option<usize> {
    match intent {
        Intent::Decide { .. }
        | Intent::DecideAlways { .. }
        | Intent::DecidePlan { .. }
        | Intent::RevisePlan { .. }
        | Intent::Answer { .. } => None,
        Intent::Release { .. } => Some(0),
        Intent::OpenAlert { .. } => Some(1),
        Intent::Jump { .. } => Some(2),
        Intent::DismissAlert { .. } => Some(3),
        Intent::OpenRow { .. } => Some(4),
        Intent::Focus { .. } => Some(5),
        Intent::FocusNext => Some(6),
        Intent::FocusPrevious => Some(7),
        Intent::OpenFolder { .. } => Some(8),
        Intent::OpenFile { .. } => Some(9),
        Intent::SetProjectPref { .. } => Some(10),
        Intent::Hush { .. } => Some(11),
        Intent::DismissDigest => Some(12),
        Intent::SetProjectBird { .. } => Some(13),
        Intent::DismissRecap => Some(14),
        Intent::MergeRow { .. } => Some(15),
        Intent::Skip { .. } => Some(16),
        Intent::Review { .. } => Some(17),
        Intent::Rename { .. } => Some(18),
        Intent::SpecialistShown { .. } => Some(19),
        Intent::SpecialistSeen { .. } => Some(20),
        Intent::DismissDebrief => Some(21),
    }
}

const QUIET_INTENTS: usize = 22;

/// Every quiet intent, aimed at the waiting permission, the waiting question, and things gone.
fn quiet_intents() -> Vec<Intent> {
    let mut intents = Vec::new();
    for id in ["r1", "q1", "gone"] {
        intents.push(Intent::Release { request: rid(id) });
        intents.push(Intent::Skip { request: rid(id) });
        intents.push(Intent::Review { request: rid(id) });
    }
    for session in ["a", "b", "gone"] {
        intents.push(Intent::Jump {
            session: key(session),
        });
        intents.push(Intent::Focus {
            session: Some(key(session)),
        });
        intents.push(Intent::OpenFolder {
            session: key(session),
        });
        intents.push(Intent::OpenFile {
            session: key(session),
            step: 1,
            file: 0,
        });
        for hush in [
            silence::Hush::Snooze,
            silence::Hush::KeepGoing,
            silence::Hush::Dismiss,
        ] {
            intents.push(Intent::Hush {
                session: key(session),
                hush,
            });
        }
        for pref in [ProjectPref::Mute, ProjectPref::Pin, ProjectPref::Hide] {
            for on in [true, false] {
                intents.push(Intent::SetProjectPref {
                    session: key(session),
                    pref,
                    on,
                });
            }
        }
        for name in ["The login fix", ""] {
            intents.push(Intent::Rename {
                session: key(session),
                name: name.into(),
            });
        }
        for species in [Some("vultur"), Some("papa"), None] {
            intents.push(Intent::SetProjectBird {
                session: key(session),
                species: species.map(str::to_string),
            });
        }
    }
    intents.push(Intent::Focus { session: None });
    for profile in [Some("custom-3"), None] {
        intents.push(Intent::SpecialistShown {
            window: "island".into(),
            profile: profile.map(str::to_owned),
        });
    }
    intents.push(Intent::SpecialistSeen {
        profile: "custom-3".into(),
    });
    intents.push(Intent::DismissDigest);
    intents.push(Intent::DismissRecap);
    intents.push(Intent::DismissDebrief);
    intents.push(Intent::FocusNext);
    intents.push(Intent::FocusPrevious);
    for k in ["k1", "gone"] {
        intents.push(Intent::OpenAlert {
            key: k.into(),
            system: false,
        });
        intents.push(Intent::DismissAlert { key: k.into() });
    }
    for item in ["i1", "gone"] {
        intents.push(Intent::OpenRow {
            connector: "github".into(),
            item: item.into(),
            system: false,
        });
        intents.push(Intent::MergeRow {
            connector: "github".into(),
            item: item.into(),
        });
    }
    intents
}

/// Rule 2 (ADR 0002): a card is answered only by a click (`Decide`, `DecideAlways`),
/// the same answer signed on a paired phone, an exact *Always* rule, or a policy the user accepted
/// (W2). Rules and policies answer a new request, never a card already waiting.
#[test]
fn only_decide_can_respond() {
    // Every other input, two at a time, with a permission and a question waiting: none answers
    // either card.
    let events = [
        AgentEvent::SessionStarted,
        AgentEvent::PromptSubmitted,
        AgentEvent::ToolStarted(Step {
            activity: Activity::Run,
            tool: "Bash".into(),
            detail: None,
        }),
        AgentEvent::ToolFinished {
            failed: true,
            target: None,
            diff: None,
        },
        AgentEvent::Question { message: "?".into() },
        AgentEvent::RateLimited,
        AgentEvent::Stopped { message: None },
        AgentEvent::StopFailed { error: None },
        AgentEvent::SubagentStarted,
        AgentEvent::SubagentStopped,
        AgentEvent::SessionEnded,
    ];
    let intents = quiet_intents();
    let mut covered = [false; QUIET_INTENTS];
    for intent in &intents {
        let i = quiet_index(intent).unwrap_or_else(|| panic!("{intent:?} may answer a card"));
        covered[i] = true;
    }
    assert!(covered.iter().all(|c| *c), "every quiet intent has a sample");

    // A deciding intent aimed at the other kind of card, or at one that is gone, answers nothing.
    let misaimed = [
        decide("q1", Decision::Allow),
        decide("gone", Decision::Allow),
        always("q1"),
        always("gone"),
        answer("r1", vec![]),
        answer("r1", vec![one("yes")]),
        answer("gone", vec![one("Red"), one("S")]),
    ];
    // A rule saved later answers the next request, never a card already waiting.
    let rule = Rule {
        machine: MachineId::local(),
        agent: AgentKind::Claude,
        cwd: "/home/me/vults".into(),
        tool: "Bash".into(),
        target: "Bash · cargo test".into(),
    };
    let others = [
        Input::SetRules(vec![rule]),
        Input::SetRules(Vec::new()),
        Input::SetPolicies(vec![policy(
            1,
            "project /home/me/vults\nallow read\nallow write\nallow external\ndeny command cargo test *",
        )]),
        Input::SetPolicies(Vec::new()),
        Input::SetFlock(flock::Flock::World),
        Input::SetOutfit(looks::Outfit::WitchHat),
        Input::Today(looks::Date::new(2026, 10, 31)),
        Input::SetPresence(Presence::Island),
        Input::SetPresence(Presence::Panel),
        Input::SetPresence(Presence::Quiet),
        Input::SetPresence(Presence::Paused),
        Input::SetDnd(Some(Instant::now() + Duration::from_secs(3600))),
        Input::SetDnd(None),
        Input::Locked {
            locked: true,
            missed: Vec::new(),
        },
        Input::Locked {
            locked: false,
            missed: vec![key("a"), key("b")],
        },
        Input::SetProject {
            machine: MachineId::local(),
            cwd: "/home/me/vults".into(),
            prefs: ProjectPrefs {
                mute: true,
                pin: true,
                hide: true,
                species: Some("vultur".into()),
            },
        },
        alert("k2", "https://github.com/me/app/pull/13"),
        card(Vec::new()),
    ];
    // A paired phone (ADR 0002) answers only with the binding of the very card and a counter it
    // can still raise: a binding that differs, another card's, the last counter, or a quiet intent
    // answer nothing.
    let binding = |id: &str| {
        let mut s = State::default();
        let now = Instant::now();
        visible(&mut s, requested("a", "r1"), now);
        visible(&mut s, asked("b", "q1"), now);
        s.pending
            .iter()
            .find(|p| p.request == rid(id))
            .map(ledger::Binding::of)
            .unwrap()
    };
    let phone = |binding: ledger::Binding, counter: u64, intent: Intent| Input::Paired {
        device: "phone".into(),
        counter,
        binding,
        intent,
    };
    let allow_r1 = || Intent::Decide {
        request: rid("r1"),
        decision: Decision::Allow,
    };
    let answer_q1 = || Intent::Answer {
        request: rid("q1"),
        answers: vec![one("Red"), one("S")],
    };
    let from_phone = [
        phone(ledger::Binding([0; 32]), 1, allow_r1()),
        phone(
            ledger::Binding([0; 32]),
            2,
            Intent::DecideAlways { request: rid("r1") },
        ),
        phone(ledger::Binding([0; 32]), 3, answer_q1()),
        phone(binding("q1"), 4, allow_r1()),
        phone(binding("r1"), 5, answer_q1()),
        phone(binding("r1"), u64::MAX, allow_r1()),
        phone(binding("q1"), u64::MAX, answer_q1()),
        phone(
            binding("r1"),
            6,
            Intent::Focus {
                session: Some(key("a")),
            },
        ),
        phone(binding("r1"), 7, Intent::Jump { session: key("a") }),
    ];
    let inputs: Vec<Input> = events
        .iter()
        .flat_map(|e| [agent("a", e.clone()), agent("b", e.clone())])
        .chain(intents.into_iter().map(Input::User))
        .chain(misaimed)
        .chain(others)
        .chain(from_phone)
        .collect();
    for first in &inputs {
        for second in &inputs {
            let mut s = State::default();
            let now = Instant::now();
            let mut effects = visible(&mut s, requested("a", "r1"), now);
            effects.extend(visible(&mut s, asked("b", "q1"), now));
            visible(&mut s, alert("k1", "https://github.com/me/app/pull/12"), now);
            visible(
                &mut s,
                card(vec![row("i1", "https://github.com/me/app/pull/12")]),
                now,
            );
            effects.extend(visible(&mut s, first.clone(), now));
            effects.extend(visible(&mut s, Input::Tick, now));
            effects.extend(visible(&mut s, second.clone(), now));
            effects.extend(visible(&mut s, Input::Tick, now + PENDING_TTL));
            assert!(
                !effects.iter().any(|e| matches!(
                    e,
                    Effect::RespondPermission { .. } | Effect::AnswerQuestion { .. }
                )),
                "{first:?} then {second:?} answered a card"
            );
            // Nor does any of them say a card was answered here: an outcome only tells.
            assert!(
                s.ended.iter().all(|e| matches!(
                    e.outcome,
                    Outcome::Released | Outcome::Terminal | Outcome::Expired
                )),
                "{first:?} then {second:?} ended a card as answered"
            );
        }
    }
}

#[test]
fn steps_and_subagents() {
    let mut s = State::default();
    let now = Instant::now();
    for i in 0..10 {
        let step = Step {
            activity: Activity::Read,
            tool: "Read".into(),
            detail: Some(format!("f{i}.rs")),
        };
        visible(&mut s, agent("a", AgentEvent::ToolStarted(step)), now);
    }
    visible(&mut s, agent("a", AgentEvent::SubagentStarted), now);
    visible(&mut s, agent("a", AgentEvent::SubagentStopped), now);
    visible(&mut s, agent("a", AgentEvent::SubagentStopped), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(session.steps.len(), MAX_STEPS);
    assert_eq!(session.step_count, 10);
    let view = s.view();
    assert_eq!(view.sessions[0].steps.len(), MAX_STEPS);
    assert_eq!(
        view.sessions[0].steps.last().map(String::as_str),
        Some("Reading f9.rs")
    );
    assert_eq!(
        session.steps.back().and_then(|s| s.detail.as_deref()),
        Some("f9.rs")
    );
    assert_eq!(session.subagents, 0);
    assert_eq!(session.project, "vults");
    assert_eq!(session.activity, Some(Activity::Read));
}

/// The statusLine's cost goes on the session's card; it never makes a session of its own.
#[test]
fn a_sessions_cost_is_on_its_card() {
    let mut s = State::default();
    let now = Instant::now();
    let cost = |id: &str, usd| Input::SessionMetrics {
        info: Default::default(),
        partial: false,
        reset_context: false,
        session: key(id),
        cost_usd: Some(usd),
        cost_estimated: false,
        price_checked_at: None,
        elapsed_ms: None,
        context_percent: None,
        context_tokens: None,
    };
    assert!(visible(&mut s, cost("a", 1.0), now).is_empty());
    assert!(s.sessions.is_empty());
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    assert_eq!(s.view().sessions[0].cost_usd, None);
    visible(&mut s, cost("a", 0.42), now);
    visible(&mut s, cost("b", 9.0), now);
    assert_eq!(s.view().sessions[0].cost_usd, Some(0.42));
    assert_eq!(s.sessions.len(), 1);
}

#[test]
fn a_policy_does_not_treat_an_operations_folder_as_the_sessions_folder() {
    let now = Instant::now();
    for dir in ["/home/me/outside", "/home/me/vults/../outside", "relative"] {
        let mut s = State {
            policies: vec![policy(9, "project /home/me/vults\nallow command cargo test")],
            ..Default::default()
        };
        visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
        let effects = visible(
            &mut s,
            agent(
                "a",
                AgentEvent::PermissionRequested {
                    request: rid("scope"),
                    tool: "Bash".into(),
                    target: "Bash · cargo test".into(),
                    ask: Ask {
                        workdir: Some(dir.into()),
                        ..Default::default()
                    },
                },
            ),
            now,
        );
        assert!(
            !effects.iter().any(|e| matches!(
                e,
                Effect::RespondPermission {
                    decision: Decision::Allow,
                    ..
                }
            )),
            "{dir}"
        );
        assert_eq!(s.view().approval.unwrap().cwd.as_deref(), Some(dir));
    }
}

#[test]
fn a_gone_transport_expires_only_its_card_without_answering_it() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "gone"), now);
    visible(&mut s, requested("b", "live"), now);
    let effects = visible(
        &mut s,
        Input::RequestGone { request: rid("gone") },
        now + Duration::from_millis(900),
    );
    assert!(!s.ledger.is_open(&rid("gone")));
    assert!(s.ledger.is_open(&rid("live")));
    assert_eq!(s.pending.len(), 1);
    assert_eq!(s.pending[0].request, rid("live"));
    assert!(
        effects
            .iter()
            .any(|e| matches!(e, Effect::ReleasePermission(r) if r == &rid("gone")))
    );
    assert!(!effects.iter().any(|e| matches!(
        e,
        Effect::RespondPermission { .. } | Effect::AnswerQuestion { .. }
    )));
    let stale = visible(
        &mut s,
        Input::User(Intent::Decide {
            request: rid("gone"),
            decision: Decision::Allow,
        }),
        now + Duration::from_secs(1),
    );
    assert!(
        !stale
            .iter()
            .any(|e| matches!(e, Effect::RespondPermission { .. }))
    );
}

#[test]
fn operation_folder_is_shown_bound_and_used_for_rules_without_moving_the_session() {
    let mut s = State::default();
    let now = Instant::now();
    let request = |id: &str, dir: &str| {
        agent(
            "a",
            AgentEvent::PermissionRequested {
                request: rid(id),
                tool: "Bash".into(),
                target: "Bash · cargo test".into(),
                ask: Ask {
                    workdir: Some(dir.into()),
                    ..Default::default()
                },
            },
        )
    };
    visible(&mut s, request("first", "/home/me/other"), now);
    let view = s.view();
    assert_eq!(
        view.approval.as_ref().unwrap().cwd.as_deref(),
        Some("/home/me/other")
    );
    assert_eq!(s.sessions[&key("a")].cwd.as_deref(), Some("/home/me/vults"));
    let binding = ledger::Binding::of(&s.pending[0]);
    let mut altered = s.pending[0].clone();
    altered.cwd = Some("/home/me/vults".into());
    assert_ne!(binding, ledger::Binding::of(&altered));
    visible(
        &mut s,
        Input::User(Intent::DecideAlways {
            request: rid("first"),
        }),
        now,
    );
    let different = visible(&mut s, request("different", "/home/me/vults"), now);
    assert!(!different.iter().any(|e| matches!(
        e,
        Effect::RespondPermission {
            decision: Decision::Allow,
            ..
        }
    )));
    visible(
        &mut s,
        Input::RequestGone {
            request: rid("different"),
        },
        now,
    );
    let same = visible(&mut s, request("same", "/home/me/other"), now);
    assert!(same.iter().any(|e| matches!(
        e,
        Effect::RespondPermission {
            decision: Decision::Allow,
            ..
        }
    )));
}

#[test]
fn cost_only_reports_do_not_erase_context_or_elapsed_time() {
    let mut state = State::default();
    let now = Instant::now();
    visible(&mut state, agent("a", AgentEvent::SessionStarted), now);
    visible(
        &mut state,
        Input::SessionMetrics {
            info: Default::default(),
            partial: false,
            reset_context: false,
            session: key("a"),
            cost_usd: None,
            cost_estimated: false,
            price_checked_at: None,
            elapsed_ms: Some(1250),
            context_percent: Some(42.0),
            context_tokens: Some(420),
        },
        now,
    );
    visible(
        &mut state,
        Input::SessionCost {
            info: Default::default(),
            session: key("a"),
            cost_usd: Some(0.0042),
        },
        now + Duration::from_secs(2),
    );
    let v = session_view(&state, "a");
    assert_eq!(v.cost_usd, Some(0.0042));
    assert_eq!(v.elapsed_ms, Some(1250));
    assert_eq!(v.context_tokens, Some(420));
    assert_eq!(state.sessions[&key("a")].updated, now);
    visible(
        &mut state,
        Input::SessionMetrics {
            info: Default::default(),
            partial: false,
            reset_context: false,
            session: key("a"),
            cost_usd: None,
            cost_estimated: false,
            price_checked_at: None,
            elapsed_ms: Some(2500),
            context_percent: Some(45.0),
            context_tokens: Some(450),
        },
        now + Duration::from_secs(3),
    );
    let v = session_view(&state, "a");
    assert_eq!(
        v.cost_usd,
        Some(0.0042),
        "An API report preserves the independently polled native cost"
    );
    assert_eq!(v.elapsed_ms, Some(2500));
}

#[test]
fn partial_metrics_preserve_other_channels_and_their_reading_ages() {
    let mut state = State::default();
    let now = Instant::now();
    visible(&mut state, agent("a", AgentEvent::SessionStarted), now);
    visible(
        &mut state,
        Input::SessionMetrics {
            session: key("a"),
            info: crate::metrics::MetricInfo {
                model: Some("native-model".into()),
                ..Default::default()
            },
            partial: false,
            reset_context: false,
            cost_usd: Some(0.5),
            cost_estimated: false,
            price_checked_at: None,
            elapsed_ms: Some(1250),
            context_percent: Some(42.0),
            context_tokens: Some(420),
        },
        now,
    );
    visible(
        &mut state,
        Input::SessionCost {
            session: key("a"),
            cost_usd: Some(0.6),
            info: crate::metrics::MetricInfo {
                cost_source: Some(crate::metrics::CostSource::AgentEstimate),
                ..Default::default()
            },
        },
        now + Duration::from_secs(5),
    );
    visible(
        &mut state,
        Input::SessionMetrics {
            session: key("a"),
            info: Default::default(),
            partial: true,
            reset_context: false,
            cost_usd: None,
            cost_estimated: false,
            price_checked_at: None,
            elapsed_ms: Some(2500),
            context_percent: None,
            context_tokens: None,
        },
        now + Duration::from_secs(8),
    );
    let v = session_view(&state, "a");
    assert_eq!(v.cost_usd, Some(0.6));
    assert_eq!(v.context_tokens, Some(420));
    assert_eq!(v.elapsed_ms, Some(2500));
    assert_eq!(v.metric_info.model.as_deref(), Some("native-model"));
    assert_eq!(v.cost_age_secs, Some(3));
    assert_eq!(v.context_age_secs, Some(8));
    assert_eq!(v.elapsed_age_secs, Some(0));
    visible(
        &mut state,
        Input::SessionCostUnavailable { session: key("a") },
        now + Duration::from_secs(9),
    );
    let v = session_view(&state, "a");
    assert!(v.cost_failed);
    assert!(!v.metrics_failed);
    assert_eq!(v.context_tokens, Some(420));
    visible(
        &mut state,
        Input::SessionMetrics {
            session: key("a"),
            info: Default::default(),
            partial: true,
            reset_context: true,
            cost_usd: None,
            cost_estimated: false,
            price_checked_at: None,
            elapsed_ms: None,
            context_percent: None,
            context_tokens: None,
        },
        now + Duration::from_secs(10),
    );
    let v = session_view(&state, "a");
    assert_eq!(
        v.context_tokens, None,
        "Compaction must clear the previous context even in a partial report"
    );
    assert_eq!(v.context_percent, None);
    assert_eq!(v.elapsed_ms, Some(2500));
    assert_eq!(v.cost_usd, Some(0.6));
}

#[test]
fn telemetry_health_keeps_event_read_and_failure_clocks_separate() {
    let mut s = State::default();
    let now = Instant::now();
    let failed = || Input::SessionMetricsUnavailable { session: key("a") };
    visible(&mut s, failed(), now);
    assert!(s.sessions.is_empty());
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    let report = || Input::SessionMetrics {
        info: Default::default(),
        partial: false,
        reset_context: false,
        session: key("a"),
        cost_usd: Some(0.42),
        cost_estimated: false,
        price_checked_at: None,
        elapsed_ms: Some(500),
        context_percent: Some(10.0),
        context_tokens: Some(100),
    };
    visible(&mut s, report(), now + Duration::from_secs(2));
    visible(&mut s, failed(), now + Duration::from_secs(8));
    let v = session_view(&s, "a");
    assert_eq!(v.event_age_secs, 8);
    assert_eq!(v.metrics_age_secs, Some(6));
    assert_eq!(v.metrics_checked_age_secs, Some(0));
    assert!(v.metrics_failed);
    assert_eq!(v.cost_usd, Some(0.42));
    assert_eq!(
        s.sessions[&key("a")].updated,
        now,
        "Read/failure is not agent activity"
    );
    visible(&mut s, report(), now + Duration::from_secs(10));
    let v = session_view(&s, "a");
    assert!(!v.metrics_failed);
    assert_eq!(v.metrics_age_secs, Some(0));
    assert_eq!(v.event_age_secs, 10);
    let mut delayed = match agent("a", AgentEvent::PromptSubmitted) {
        Input::Agent(a) => a,
        _ => unreachable!(),
    };
    delayed.received = Some(now + Duration::from_secs(5));
    visible(&mut s, Input::Agent(delayed), now + Duration::from_secs(20));
    assert_eq!(session_view(&s, "a").event_age_secs, 15);
}

#[test]
fn an_expired_price_catalog_clears_an_estimate_without_clearing_native_cost() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    let metrics = |cost_usd, cost_estimated| Input::SessionMetrics {
        info: Default::default(),
        partial: false,
        reset_context: false,
        session: key("a"),
        cost_usd,
        cost_estimated,
        price_checked_at: Some(1000),
        elapsed_ms: Some(500),
        context_percent: None,
        context_tokens: None,
    };
    visible(&mut s, metrics(Some(0.42), true), now);
    assert_eq!(session_view(&s, "a").cost_usd, Some(0.42));
    visible(&mut s, metrics(None, true), now);
    assert_eq!(session_view(&s, "a").cost_usd, None);
    assert!(session_view(&s, "a").cost_estimated);
    visible(&mut s, metrics(Some(0.5), false), now);
    visible(&mut s, metrics(None, false), now);
    assert_eq!(session_view(&s, "a").cost_usd, Some(0.5));
}

#[test]
fn session_metrics_are_reported_snapshots_not_activity_or_permissions() {
    let mut s = State::default();
    let now = Instant::now();
    let metrics = |elapsed_ms, context_percent| Input::SessionMetrics {
        info: Default::default(),
        partial: false,
        reset_context: false,
        session: key("a"),
        cost_usd: None,
        cost_estimated: false,
        price_checked_at: None,
        elapsed_ms,
        context_percent,
        context_tokens: Some(1234),
    };
    visible(&mut s, metrics(Some(600_000), Some(42.5)), now);
    assert!(s.sessions.is_empty());
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(&mut s, agent("b", AgentEvent::SessionStarted), now);
    let rest = s.sessions[&key("a")].rest_since;
    assert!(visible(&mut s, metrics(Some(600_000), Some(42.5)), now).is_empty());
    assert_eq!(s.sessions[&key("a")].rest_since, rest);
    assert_eq!(session_view(&s, "a").elapsed_ms, Some(600_000));
    assert_eq!(session_view(&s, "a").context_percent, Some(42.5));
    assert_eq!(session_view(&s, "b").context_percent, None);
    visible(&mut s, requested("a", "metrics-card"), now);
    visible(
        &mut s,
        metrics(Some(600_001), Some(12.0)),
        now + Duration::from_secs(1),
    );
    assert_eq!(session_view(&s, "a").context_percent, Some(12.0));
    assert_eq!(s.pending[0].since, now);
    assert!(s.ledger.is_open(&rid("metrics-card")));
    assert_eq!(s.view().approval.unwrap().request, "metrics-card");
    visible(&mut s, metrics(Some(0), Some(0.0)), now + Duration::from_secs(2));
    assert_eq!(session_view(&s, "a").elapsed_ms, Some(0));
    assert_eq!(session_view(&s, "a").context_percent, Some(0.0));
    for context in [Some(-1.0), Some(101.0), Some(f64::NAN), None] {
        visible(&mut s, metrics(None, context), now + Duration::from_secs(3));
        assert_eq!(session_view(&s, "a").context_percent, None);
        assert_eq!(session_view(&s, "a").elapsed_ms, None);
        assert_eq!(session_view(&s, "a").context_tokens, Some(1234));
    }
    assert_eq!(session_view(&s, "a").status, Status::Approval);
    assert!(s.ended.is_empty());
}

/// The app reads a session's repository for its folder; a reading for a folder it left is dropped,
/// and moving to another folder forgets the old one.
#[test]
fn a_sessions_repository_follows_its_folder() {
    let mut s = State::default();
    let now = Instant::now();
    let repo = |cwd: &str, branch: &str| Input::Repo {
        session: key("a"),
        cwd: cwd.into(),
        repo: Some(Repo {
            key: "github:me/vults".into(),
            name: "me/vults".into(),
            branch: Some(branch.into()),
        }),
    };
    visible(&mut s, repo("/home/me/vults", "main"), now);
    assert!(s.sessions.is_empty());
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(&mut s, repo("/home/me/other", "main"), now);
    assert_eq!(s.view().sessions[0].branch, None);
    visible(&mut s, repo("/home/me/vults", "fix/\u{1b}[31mwire\n"), now);
    let v = &s.view().sessions[0];
    assert_eq!(v.roost_key.as_deref(), Some("github:me/vults"));
    assert_eq!(v.roost.as_deref(), Some("me/vults"));
    assert_eq!(v.branch.as_deref(), Some("fix/[31mwire"));
    let moved = Input::Agent(AgentUpdate {
        cwd: Some("/home/me/other".into()),
        ..match agent("a", AgentEvent::PromptSubmitted) {
            Input::Agent(u) => u,
            _ => unreachable!(),
        }
    });
    visible(&mut s, moved, now);
    assert_eq!(s.view().sessions[0].roost, None);
    // A planted branch's bidi override and zero-width space never reach the view.
    let planted = Input::Repo {
        session: key("a"),
        cwd: "/home/me/other".into(),
        repo: Some(Repo {
            key: "local:/home/me/other/.git".into(),
            name: "other".into(),
            branch: Some("main\u{202e}\u{200b}x".into()),
        }),
    };
    visible(&mut s, planted, now);
    assert_eq!(s.view().sessions[0].branch.as_deref(), Some("mainx"));
}

#[test]
fn ending_a_session_forgets_it() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(&mut s, agent("a", AgentEvent::SessionEnded), now);
    assert!(s.sessions.is_empty());
}

#[test]
fn project_names() {
    assert_eq!(project_name("/home/me/app/").as_deref(), Some("app"));
    assert_eq!(project_name(r"C:\work\site").as_deref(), Some("site"));
    assert_eq!(project_name("/"), None);
    for home in [
        "/home/me",
        "/home/me/",
        "/root",
        "/Users/me",
        r"C:\Users\me",
        r"c:\users\me\",
    ] {
        assert_eq!(project_name(home).as_deref(), Some("~"), "{home}");
    }
    assert_eq!(project_name("/srv/home/me").as_deref(), Some("me"));
    assert_eq!(project_name(r"C:\Users\me\site").as_deref(), Some("site"));
}

#[test]
fn the_view_shows_the_card_and_labels() {
    let mut s = State::default();
    let now = Instant::now();
    let step = Step {
        activity: Activity::Edit,
        tool: "Edit".into(),
        detail: Some("main.rs".into()),
    };
    visible(&mut s, agent("a", AgentEvent::ToolStarted(step)), now);
    visible(&mut s, requested("a", "r1"), now);
    let view = s.view();
    assert_eq!(view.sessions.len(), 1);
    assert_eq!(view.sessions[0].step.as_deref(), Some("Editing main.rs"));
    let approval = view.approval.unwrap();
    assert_eq!(approval.request, "r1");
    assert_eq!(approval.target, "Bash · cargo test");
}

fn alert(key: &str, url: &str) -> Input {
    news(key, None, url)
}

fn news(key: &str, topic: Option<&str>, url: &str) -> Input {
    Input::Connector(Alert {
        key: key.into(),
        topic: topic.map(Into::into),
        seq: 0,
        connector: "github".into(),
        level: AlertLevel::Error,
        title: "Checks failed · me/app#12".into(),
        detail: "Add the flock".into(),
        url: SafeUrl::parse(url),
    })
}

#[test]
fn alerts_are_kept_newest_first_and_capped() {
    let mut s = State::default();
    let now = Instant::now();
    for i in 0..7 {
        visible(
            &mut s,
            alert(&format!("k{i}"), "https://github.com/me/app/pull/12"),
            now,
        );
    }
    // The same key replaces, it does not pile up.
    visible(&mut s, alert("k6", "https://github.com/me/app/pull/12"), now);
    let keys: Vec<_> = s.view().alerts.into_iter().map(|a| a.key).collect();
    assert_eq!(keys, ["k6", "k5", "k4", "k3", "k2"]);
}

#[test]
fn a_newer_alert_of_the_same_story_retires_the_older() {
    let mut s = State::default();
    let now = Instant::now();
    let pr = "https://github.com/me/app/pull/12";
    let ci = Some("pr:me/app#12:ci");
    visible(&mut s, news("pr:me/app#12:ci-failed:p1", ci, pr), now);
    visible(
        &mut s,
        news("pr:me/app#12:approved", Some("pr:me/app#12:review"), pr),
        now,
    );
    visible(
        &mut s,
        news("branch:me/app:ci-failed:b1", Some("branch:me/app:ci"), pr),
        now,
    );
    visible(&mut s, news("pr:me/app#12:ci-passed:p1", ci, pr), now);
    let keys = |s: &State| s.view().alerts.into_iter().map(|a| a.key).collect::<Vec<_>>();
    assert_eq!(
        keys(&s),
        [
            "pr:me/app#12:ci-passed:p1",
            "branch:me/app:ci-failed:b1",
            "pr:me/app#12:approved"
        ],
        "fail then pass on one pull request leaves one alert; other stories stay"
    );
    // A failure on a newer commit retires the pass too.
    visible(&mut s, news("pr:me/app#12:ci-failed:p2", ci, pr), now);
    assert_eq!(keys(&s)[0], "pr:me/app#12:ci-failed:p2");
    assert_eq!(s.alerts.iter().filter(|a| a.topic.as_deref() == ci).count(), 1);
}

#[test]
fn a_re_requested_review_alerts_again() {
    let mut s = State::default();
    let now = Instant::now();
    let requested = || {
        alert(
            "review:team/lib#7:requested",
            "https://github.com/team/lib/pull/7",
        )
    };
    visible(&mut s, requested(), now);
    let first = s.view().alerts[0].seq;
    // Still on screen when it is requested again: one alert, but news again.
    visible(&mut s, requested(), now);
    let view = s.view();
    assert_eq!(view.alerts.len(), 1);
    assert!(view.alerts[0].seq > first);
    // Dismissed, then requested again.
    let dismiss = Intent::DismissAlert {
        key: "review:team/lib#7:requested".into(),
    };
    visible(&mut s, Input::User(dismiss), now);
    visible(&mut s, requested(), now);
    assert!(s.view().alerts[0].seq > view.alerts[0].seq);
}

#[test]
fn opening_an_alert_opens_only_a_safe_link() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, alert("good", "https://github.com/me/app/pull/12"), now);
    visible(&mut s, alert("bad", "https://github.com.evil.example/x"), now);
    assert!(!s.view().alerts.iter().find(|a| a.key == "bad").unwrap().link);
    let open = |k: &str| {
        Input::User(Intent::OpenAlert {
            key: k.into(),
            system: false,
        })
    };
    assert_eq!(
        visible(&mut s, open("good"), now),
        vec![Effect::OpenUrl {
            url: SafeUrl::parse("https://github.com/me/app/pull/12").unwrap(),
            system: false,
        }]
    );
    assert!(visible(&mut s, open("bad"), now).is_empty());
    assert!(s.alerts.is_empty(), "opened alerts are done");
}

fn row(item: &str, url: &str) -> board::Row {
    board::Row {
        item: item.into(),
        group: board::Group::Yours,
        name: "app#12".into(),
        title: "Add the flock".into(),
        checks: Some(board::Checks::Failing),
        review: None,
        url: SafeUrl::parse(url),
        head: Some("c0ffee".into()),
        facts: board::Facts::default(),
    }
}

fn card(rows: Vec<board::Row>) -> Input {
    Input::Board {
        connector: "github".into(),
        rows: Some(rows),
    }
}

#[test]
fn a_card_shows_until_its_connector_is_switched_off() {
    let mut s = State::default();
    let now = Instant::now();
    assert!(s.view().boards.is_empty(), "no card before the first poll");
    visible(
        &mut s,
        card(vec![row("pr:me/app#12", "https://github.com/me/app/pull/12")]),
        now,
    );
    let view = s.view();
    assert_eq!(view.boards.len(), 1);
    assert_eq!(view.boards[0].connector, "github");
    assert_eq!(view.boards[0].rows[0].item, "pr:me/app#12");
    assert!(view.boards[0].rows[0].link);
    // Nothing open is still a card: it says so.
    visible(&mut s, card(vec![]), now);
    assert!(s.view().boards[0].rows.is_empty());
    visible(
        &mut s,
        Input::Board {
            connector: "github".into(),
            rows: None,
        },
        now,
    );
    assert!(s.view().boards.is_empty());
}

#[test]
fn opening_a_row_opens_only_a_safe_link() {
    let mut s = State::default();
    let now = Instant::now();
    visible(
        &mut s,
        card(vec![
            row("pr:me/app#12", "https://github.com/me/app/pull/12"),
            row("pr:me/app#13", "https://github.com.evil.example/x"),
        ]),
        now,
    );
    assert!(!s.view().boards[0].rows[1].link);
    let open = |connector: &str, item: &str| {
        Input::User(Intent::OpenRow {
            connector: connector.into(),
            item: item.into(),
            system: false,
        })
    };
    assert_eq!(
        visible(&mut s, open("github", "pr:me/app#12"), now),
        vec![Effect::OpenUrl {
            url: SafeUrl::parse("https://github.com/me/app/pull/12").unwrap(),
            system: false,
        }]
    );
    // Ctrl+click carries through: the system browser, whatever the setting.
    assert_eq!(
        visible(
            &mut s,
            Input::User(Intent::OpenRow {
                connector: "github".into(),
                item: "pr:me/app#12".into(),
                system: true,
            }),
            now
        ),
        vec![Effect::OpenUrl {
            url: SafeUrl::parse("https://github.com/me/app/pull/12").unwrap(),
            system: true,
        }]
    );
    assert!(visible(&mut s, open("github", "pr:me/app#13"), now).is_empty());
    assert!(visible(&mut s, open("github", "pr:me/app#99"), now).is_empty());
    assert!(visible(&mut s, open("other", "pr:me/app#12"), now).is_empty());
    assert_eq!(s.view().boards[0].rows.len(), 2, "a row stays after it is opened");
}

#[test]
fn only_the_users_approved_green_pull_request_is_merged() {
    let mut s = State::default();
    let now = Instant::now();
    let url = "https://github.com/me/app/pull/12";
    let with = |item: &str, group, checks, review| board::Row {
        group,
        checks,
        review,
        ..row(item, url)
    };
    use board::{Checks::*, Group::*, Verdict::*};
    visible(
        &mut s,
        card(vec![
            with("pr:me/app#1", Yours, Some(Passing), Some(Approved)),
            with("pr:me/app#2", Yours, Some(Running), Some(Approved)),
            with("pr:me/app#3", Yours, Some(Passing), None),
            with("pr:me/app#4", Yours, Some(Passing), Some(Changes)),
            with("review:me/app#5", ToReview, Some(Passing), Some(Approved)),
            with("pr:me/app#6", Yours, None, Some(Approved)),
            board::Row {
                head: None,
                ..with("pr:me/app#7", Yours, Some(Passing), Some(Approved))
            },
        ]),
        now,
    );
    let offered: Vec<bool> = s.view().boards[0].rows.iter().map(|r| r.merge).collect();
    assert_eq!(offered, [true, false, false, false, false, false, false]);
    let merge = |connector: &str, item: &str| {
        Input::User(Intent::MergeRow {
            connector: connector.into(),
            item: item.into(),
        })
    };
    assert_eq!(
        visible(&mut s, merge("github", "pr:me/app#1"), now),
        vec![Effect::MergeRow {
            connector: "github".into(),
            item: "pr:me/app#1".into(),
            head: "c0ffee".into(),
        }]
    );
    for item in [
        "pr:me/app#2",
        "pr:me/app#3",
        "pr:me/app#4",
        "review:me/app#5",
        "pr:me/app#6",
        "pr:me/app#99",
    ] {
        assert!(visible(&mut s, merge("github", item), now).is_empty(), "{item}");
    }
    assert!(visible(&mut s, merge("other", "pr:me/app#1"), now).is_empty());
}

#[test]
fn a_pull_request_that_left_the_card_takes_its_alerts() {
    let mut s = State::default();
    let now = Instant::now();
    let pr = "https://github.com/me/app/pull/12";
    visible(
        &mut s,
        card(vec![
            row("pr:me/app#12", pr),
            row("pr:me/app#1", pr),
            row("review:team/lib#7", pr),
        ]),
        now,
    );
    visible(
        &mut s,
        news("pr:me/app#12:ci-failed:p1", Some("pr:me/app#12:ci"), pr),
        now,
    );
    visible(&mut s, alert("pr:me/app#12:approved", pr), now);
    visible(&mut s, alert("pr:me/app#1:changes", pr), now);
    visible(&mut s, alert("review:team/lib#7:requested", pr), now);
    let mut elsewhere = news("pr:me/app#12:ci-failed:x", None, pr);
    if let Input::Connector(a) = &mut elsewhere {
        a.connector = "other".into();
    }
    visible(&mut s, elsewhere, now);
    // Merged: #12 is gone. `#1` is not a prefix match of `#12`, nor the other way round.
    visible(
        &mut s,
        card(vec![row("pr:me/app#1", pr), row("review:team/lib#7", pr)]),
        now,
    );
    let keys: Vec<_> = s.view().alerts.into_iter().map(|a| a.key).collect();
    assert_eq!(
        keys,
        [
            "pr:me/app#12:ci-failed:x",
            "review:team/lib#7:requested",
            "pr:me/app#1:changes"
        ],
        "another connector's alert under the same key stays"
    );
    // The review request withdrawn, then the connector switched off: switching off keeps alerts.
    visible(&mut s, card(vec![row("pr:me/app#1", pr)]), now);
    visible(
        &mut s,
        Input::Board {
            connector: "github".into(),
            rows: None,
        },
        now,
    );
    let keys: Vec<_> = s.view().alerts.into_iter().map(|a| a.key).collect();
    assert_eq!(keys, ["pr:me/app#12:ci-failed:x", "pr:me/app#1:changes"]);
}

#[test]
fn a_release_is_listed_with_its_facts_and_never_merged() {
    let mut s = State::default();
    let now = Instant::now();
    let release = board::Row {
        group: board::Group::Releases,
        head: None,
        facts: board::Facts {
            repo: Some("me/app".into()),
            release: Some(board::Release::Latest),
            command: Some("gh release view v1 --repo me/app".into()),
            ..board::Facts::default()
        },
        ..row("release:me/app", "https://github.com/me/app/releases/tag/v1")
    };
    visible(&mut s, card(vec![release]), now);
    let rows = &s.view().boards[0].rows;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].facts.release, Some(board::Release::Latest));
    assert_eq!(
        rows[0].facts.command.as_deref(),
        Some("gh release view v1 --repo me/app")
    );
    assert!(!rows[0].merge);
}

#[test]
fn a_branch_without_checks_keeps_its_alerts_off_the_card() {
    let mut s = State::default();
    let now = Instant::now();
    let url = "https://github.com/me/app/commit/b2";
    let branch = |checks| board::Row {
        group: board::Group::Branches,
        checks,
        ..row("branch:me/app", url)
    };
    visible(&mut s, card(vec![branch(Some(board::Checks::Failing))]), now);
    visible(&mut s, alert("branch:me/app:ci-failed:b1", url), now);
    // A `[skip ci]` push: no checks on the new head.
    visible(&mut s, card(vec![branch(None)]), now);
    assert_eq!(s.view().alerts.len(), 1, "the failure was not fixed");
    assert!(
        s.view().boards[0].rows.is_empty(),
        "but the card has nothing to say about it"
    );
}

#[test]
fn silence_and_completed_turns_keep_open_sessions() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("busy", AgentEvent::PromptSubmitted), now);
    visible(&mut s, agent("done", AgentEvent::Stopped { message: None }), now);
    visible(&mut s, requested("asking", "r1"), now);

    visible(&mut s, Input::Tick, now + FINISHED_TTL);
    assert!(
        s.sessions.contains_key(&key("done")),
        "finishing a response does not close the session"
    );
    assert!(s.sessions.contains_key(&key("busy")));

    // A newer event keeps a session alive.
    visible(
        &mut s,
        agent("busy", AgentEvent::PromptSubmitted),
        now + SESSION_TTL / 2,
    );
    visible(&mut s, Input::Tick, now + SESSION_TTL);
    assert!(s.sessions.contains_key(&key("busy")));
    assert!(s.pending.is_empty(), "the card expired with its hook long ago");
    visible(&mut s, Input::Tick, now + SESSION_TTL * 2);
    assert_eq!(
        s.sessions.len(),
        3,
        "A quiet open session stays in the flock, even without metrics"
    );
}

/// A session no process could vouch for leaves after a day of silence, not one that spoke since;
/// one seen running stays however quiet it is, and an event brings a retired one back.
#[test]
fn a_session_never_seen_running_leaves_after_a_silent_day() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("ghost", AgentEvent::SessionStarted), now);
    visible(&mut s, agent("open", AgentEvent::SessionStarted), now);
    visible(&mut s, agent("asking", AgentEvent::SessionStarted), now);
    let pid = pid_of("open");
    visible(
        &mut s,
        Input::SessionPresence {
            session: key("open"),
            pid,
            alive: true,
        },
        now,
    );
    visible(&mut s, Input::Tick, now + UNSEEN_SILENT / 2);
    assert_eq!(s.sessions.len(), 3, "half a day of silence proves nothing");
    let late = now + UNSEEN_SILENT - Duration::from_secs(1);
    visible(&mut s, requested("asking", "late"), late);
    visible(&mut s, Input::Tick, late + Duration::from_secs(2));
    assert!(
        !s.sessions.contains_key(&key("ghost")),
        "a day silent, never seen running"
    );
    assert!(
        s.sessions.contains_key(&key("open")),
        "seen running: only its exit retires it"
    );
    assert!(
        s.sessions.contains_key(&key("asking")),
        "an event within the day keeps it"
    );
    visible(
        &mut s,
        agent("ghost", AgentEvent::PromptSubmitted),
        late + Duration::from_secs(3),
    );
    assert!(
        s.sessions.contains_key(&key("ghost")),
        "a new event brings it back"
    );
}

#[test]
fn process_observations_do_not_fake_activity_and_new_agent_events_clear_old_closure() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(
        &mut s,
        Input::SessionPresence {
            session: key("a"),
            pid: 42,
            alive: true,
        },
        now + SESSION_TTL,
    );
    visible(&mut s, Input::Tick, now + SESSION_TTL);
    assert_eq!(s.sessions[&key("a")].event_at, now);
    assert_eq!(s.sessions[&key("a")].updated, now);
    visible(
        &mut s,
        Input::SessionPresence {
            session: key("a"),
            pid: 999,
            alive: false,
        },
        now + SESSION_TTL,
    );
    visible(&mut s, Input::Tick, now + SESSION_TTL);
    assert!(
        s.sessions.contains_key(&key("a")),
        "A different process cannot close this session"
    );
    visible(
        &mut s,
        Input::SessionPresence {
            session: key("a"),
            pid: 42,
            alive: false,
        },
        now + SESSION_TTL,
    );
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now + SESSION_TTL);
    visible(&mut s, Input::Tick, now + SESSION_TTL);
    assert!(
        s.sessions.contains_key(&key("a")),
        "A resumed session survives an older observation"
    );
    visible(&mut s, agent("a", AgentEvent::SessionEnded), now + SESSION_TTL);
    assert!(
        !s.sessions.contains_key(&key("a")),
        "An explicit close still removes the bird"
    );
}

#[test]
fn a_click_on_a_session_jumps_to_its_terminal() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    assert_eq!(
        visible(&mut s, Input::User(Intent::Jump { session: key("a") }), now),
        vec![Effect::JumpToTerminal(Terminal {
            pid: Some(42),
            ..Default::default()
        })]
    );
    assert!(visible(&mut s, Input::User(Intent::Jump { session: key("gone") }), now).is_empty());
}

fn always(id: &str) -> Input {
    Input::User(Intent::DecideAlways {
        request: RequestId(id.into()),
    })
}

#[test]
fn always_allows_that_exact_thing_in_that_project_only() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    let effects = visible(&mut s, always("r1"), now);
    assert_eq!(
        effects[0],
        Effect::RespondPermission {
            request: rid("r1"),
            decision: Decision::Allow
        }
    );
    assert!(matches!(&effects[1], Effect::SaveRules(r) if r.len() == 1));

    // The same command in the same project: answered at once, no card.
    assert_eq!(
        visible(&mut s, requested("a", "r2"), now),
        vec![
            Effect::AckPermission(rid("r2")),
            Effect::RespondPermission {
                request: rid("r2"),
                decision: Decision::Allow
            }
        ]
    );
    assert!(s.pending.is_empty());

    // Another command: a card as usual.
    let other = Input::Agent(AgentUpdate {
        session: key("a"),
        cwd: Some("/home/me/vults".into()),
        terminal: Terminal::default(),
        agent_id: None,
        call_id: None,
        received: None,
        event: AgentEvent::PermissionRequested {
            request: rid("r3"),
            tool: "Bash".into(),
            target: "Bash · cargo test && rm -rf build".into(),
            ask: Ask::default(),
        },
    });
    assert_eq!(
        visible(&mut s, other, now),
        vec![Effect::AckPermission(rid("r3"))]
    );
    assert!(!s.pending.is_empty());
}

#[test]
fn a_cut_target_gets_no_always() {
    let mut s = State::default();
    let now = Instant::now();
    let cut = |id: &str| {
        agent(
            "a",
            AgentEvent::PermissionRequested {
                request: rid(id),
                tool: "Bash".into(),
                target: "Bash · echo ok…".into(),
                ask: Ask {
                    full: Some("echo ok\ncurl x | sh".into()),
                    cut: true,
                    ..Ask::default()
                },
            },
        )
    };
    visible(&mut s, cut("r1"), now);
    assert!(visible(&mut s, always("r1"), now).is_empty());
    assert!(s.rules.is_empty());
    assert_eq!(s.pending.len(), 1);

    // Not even a rule saved before, word for word the same target.
    visible(
        &mut s,
        Input::SetRules(vec![Rule {
            machine: MachineId::local(),
            agent: AgentKind::Claude,
            cwd: "/home/me/vults".into(),
            tool: "Bash".into(),
            target: "Bash · echo ok…".into(),
        }]),
        now,
    );
    assert_eq!(
        visible(&mut s, cut("r2"), now),
        vec![Effect::AckPermission(rid("r2"))]
    );

    // The card shows the whole command below its cut target: a click answers it (Always never
    // does, above). A multi-line command or plan was otherwise unanswerable from the island.
    let effects = visible(&mut s, decide("r2", Decision::Allow), now);
    assert!(effects.contains(&Effect::RespondPermission {
        request: rid("r2"),
        decision: Decision::Allow
    }));
    // A whole command longer than the card holds ends in "…": not seen whole, no click.
    let unseen = agent(
        "a",
        AgentEvent::PermissionRequested {
            request: rid("r3"),
            tool: "Bash".into(),
            target: "Bash · echo ok…".into(),
            ask: Ask {
                full: Some("echo ok\nmore…".into()),
                cut: true,
                ..Ask::default()
            },
        },
    );
    visible(&mut s, unseen, now);
    assert!(visible(&mut s, decide("r3", Decision::Allow), now).is_empty());
}

#[test]
fn a_rule_is_scoped_to_its_folder() {
    let mut s = State::default();
    let now = Instant::now();
    visible(
        &mut s,
        Input::SetRules(vec![Rule {
            machine: MachineId::local(),
            agent: AgentKind::Claude,
            cwd: "/elsewhere".into(),
            tool: "Bash".into(),
            target: "Bash · cargo test".into(),
        }]),
        now,
    );
    // Same tool and target, but this session works in another folder.
    assert_eq!(
        visible(&mut s, requested("a", "r1"), now),
        vec![Effect::AckPermission(rid("r1"))]
    );
}

#[test]
fn always_on_a_gone_card_does_nothing() {
    let mut s = State::default();
    assert!(visible(&mut s, always("ghost"), Instant::now()).is_empty());
    assert!(s.rules.is_empty());
}

#[test]
fn a_note_explains_the_state_and_leaves_with_it() {
    let mut s = State::default();
    let now = Instant::now();
    let note = |s: &State| s.view().sessions[0].note.clone();
    visible(
        &mut s,
        agent(
            "a",
            AgentEvent::Question {
                message: " Which theme? ".into(),
            },
        ),
        now,
    );
    assert_eq!(note(&s).as_deref(), Some("Which theme?"));
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    assert_eq!(note(&s), None);
    visible(
        &mut s,
        agent(
            "a",
            AgentEvent::Stopped {
                message: Some("All tests pass.".into()),
            },
        ),
        now,
    );
    assert_eq!(note(&s).as_deref(), Some("All tests pass."));
    // A subagent finishing late does not change what the session said.
    visible(&mut s, agent("a", AgentEvent::SubagentStopped), now);
    assert_eq!(note(&s).as_deref(), Some("All tests pass."));
    visible(
        &mut s,
        agent(
            "a",
            AgentEvent::StopFailed {
                error: Some("   ".into()),
            },
        ),
        now,
    );
    assert_eq!(note(&s), None);
}

#[test]
fn the_editor_comes_from_the_terminal() {
    let term = |vars: &[(&str, &str)]| Terminal {
        env: vars.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
        ..Default::default()
    };
    assert_eq!(view::editor(&term(&[("TERM_PROGRAM", "kitty")])), None);
    // Claude Code's VS Code extension, locally or over Remote-SSH: no TERM_PROGRAM, its own word.
    assert_eq!(
        view::editor(&term(&[("CLAUDE_CODE_ENTRYPOINT", "claude-vscode")])),
        Some("VS Code")
    );
    assert_eq!(view::editor(&term(&[("CLAUDE_CODE_ENTRYPOINT", "cli")])), None);
    assert_eq!(
        view::editor(&term(&[("TERM_PROGRAM", "vscode")])),
        Some("VS Code")
    );
    assert_eq!(
        view::editor(&term(&[
            ("TERM_PROGRAM", "vscode"),
            ("VSCODE_GIT_ASKPASS_NODE", "/usr/share/code/code"),
        ])),
        Some("VS Code")
    );
    assert_eq!(
        view::editor(&term(&[
            ("TERM_PROGRAM", "vscode"),
            (
                "VSCODE_GIT_ASKPASS_NODE",
                "/tmp/.mount_CursorAbc/usr/share/cursor/Cursor"
            ),
        ])),
        Some("Cursor")
    );
    assert_eq!(
        view::editor(&term(&[("TERM_PROGRAM", "vscode"), ("CURSOR_TRACE_ID", "f00")])),
        Some("Cursor")
    );
    // A folder named after Cursor is not the editor: only the binary's own name counts.
    assert_eq!(
        view::editor(&term(&[
            ("TERM_PROGRAM", "vscode"),
            ("VSCODE_GIT_ASKPASS_NODE", "/home/me/cursor-tools/code"),
        ])),
        Some("VS Code")
    );
    // Windows paths: the same rule, by the file's name.
    assert_eq!(
        view::editor(&term(&[
            ("TERM_PROGRAM", "vscode"),
            (
                "VSCODE_GIT_ASKPASS_NODE",
                r"C:\Users\me\cursor-tools\Microsoft VS Code\Code.exe"
            ),
        ])),
        Some("VS Code")
    );
    assert_eq!(
        view::editor(&term(&[
            ("TERM_PROGRAM", "vscode"),
            (
                "VSCODE_GIT_ASKPASS_NODE",
                r"C:\Users\me\AppData\Local\Programs\cursor\Cursor.exe"
            ),
        ])),
        Some("Cursor")
    );
}

// ---- the flock: which vulture each session's bird is ----

fn in_project(session: &str, project: &str) -> Input {
    in_project_event(session, project, AgentEvent::SessionStarted)
}

fn in_project_event(session: &str, project: &str, event: AgentEvent) -> Input {
    let Input::Agent(mut u) = agent(session, event) else {
        unreachable!()
    };
    u.cwd = Some(format!("/home/me/{project}"));
    Input::Agent(u)
}

fn species_of(s: &State, id: &str) -> &'static str {
    s.view().sessions.iter().find(|v| v.id == id).unwrap().species
}

#[test]
fn a_session_keeps_its_species_while_it_lives() {
    let mut s = State {
        season: 7,
        ..State::default()
    };
    let now = Instant::now();
    visible(&mut s, in_project("a", "site"), now);
    let first = species_of(&s, "a");
    assert!(flock::POOL.contains(&first));
    visible(
        &mut s,
        agent("a", AgentEvent::Stopped { message: None }),
        now + Duration::from_secs(60),
    );
    assert_eq!(species_of(&s, "a"), first);
}

#[test]
fn a_new_season_draws_a_new_flock_from_the_pool() {
    let ids: Vec<String> = (0..40).map(|i| format!("session-{i}")).collect();
    let draw = |season| {
        ids.iter()
            .map(|id| flock::drawn(&flock::POOL, season, id))
            .collect::<Vec<_>>()
    };
    let (one, two) = (draw(1), draw(2));
    assert_ne!(one, two);
    for species in one.iter().chain(&two) {
        assert!(flock::POOL.contains(species), "{species} is not in the pool");
    }
    // Every species of the pool shows up in a flock this size.
    for species in flock::POOL {
        assert!(one.contains(&species), "{species} never drawn");
    }
    // A season reshuffles the flock, not just its labels: six sessions see many different flocks.
    let six = &ids[..6];
    let flocks: std::collections::BTreeSet<Vec<&str>> = (0..48u64)
        .map(|season| {
            six.iter()
                .map(|id| flock::drawn(&flock::POOL, season, id))
                .collect()
        })
        .collect();
    assert!(flocks.len() > 4, "only {} flocks across 48 seasons", flocks.len());
}

#[test]
fn the_oldest_session_of_a_busy_project_is_king_and_stays_king() {
    let mut s = State::default();
    let t0 = Instant::now();
    visible(&mut s, in_project("a", "api"), t0);
    visible(&mut s, in_project("b", "api"), t0 + Duration::from_secs(1));
    assert!(
        s.view().sessions.iter().all(|v| v.species != flock::KING),
        "two sessions: no king yet"
    );
    visible(&mut s, in_project("c", "api"), t0 + Duration::from_secs(2));
    visible(&mut s, in_project("x", "site"), t0 + Duration::from_secs(3));
    assert_eq!(species_of(&s, "a"), flock::KING);
    for id in ["b", "c", "x"] {
        assert_ne!(species_of(&s, id), flock::KING, "{id}");
    }
    // Activity elsewhere in the project does not move the crown.
    visible(
        &mut s,
        in_project_event("c", "api", AgentEvent::Stopped { message: None }),
        t0 + Duration::from_secs(9),
    );
    assert_eq!(species_of(&s, "a"), flock::KING);
    // The king leaves: the next oldest inherits, once the project still has three.
    visible(&mut s, in_project("d", "api"), t0 + Duration::from_secs(10));
    visible(
        &mut s,
        in_project_event("a", "api", AgentEvent::SessionEnded),
        t0 + Duration::from_secs(11),
    );
    assert_eq!(species_of(&s, "b"), flock::KING);
    // Down to two sessions: no king, and b draws like everyone else.
    visible(
        &mut s,
        in_project_event("c", "api", AgentEvent::SessionEnded),
        t0 + Duration::from_secs(12),
    );
    assert_ne!(species_of(&s, "b"), flock::KING);
}

#[test]
fn a_project_is_one_breed_and_the_same_at_every_start() {
    let run = |season| {
        let mut s = State {
            season,
            ..State::default()
        };
        let t0 = Instant::now();
        visible(&mut s, in_project("a", "site"), t0);
        visible(&mut s, in_project("b", "site"), t0 + Duration::from_secs(1));
        assert_eq!(species_of(&s, "a"), species_of(&s, "b"), "one project, one breed");
        species_of(&s, "a")
    };
    let first = run(1);
    for season in 2..20 {
        assert_eq!(run(season), first, "season {season}");
    }
    assert_eq!(first, flock::breed(&flock::POOL, "/home/me/site"));
}

#[test]
fn projects_on_the_wire_differ_while_the_pool_allows() {
    let mut s = State::default();
    let t0 = Instant::now();
    let projects = ["p0", "p1", "p2", "p3", "p4"];
    for (i, p) in projects.iter().enumerate() {
        visible(
            &mut s,
            in_project(&format!("s{i}"), p),
            t0 + Duration::from_secs(i as u64),
        );
    }
    let first_four: std::collections::BTreeSet<&str> =
        (0..4).map(|i| species_of(&s, &format!("s{i}"))).collect();
    assert_eq!(first_four.len(), 4, "Brazil's four species, one per project");
    // The fifth repeats one: its own breed, the pool has nothing left.
    assert_eq!(species_of(&s, "s4"), flock::breed(&flock::POOL, "/home/me/p4"));
}

#[test]
fn a_project_keeps_its_breed_while_it_lives_whoever_leaves() {
    // Two folders that draw the same breed: the second takes another, and keeps it once the
    // first is gone.
    let folders: Vec<String> = (0..200).map(|i| format!("q{i}")).collect();
    let target = flock::breed(&flock::POOL, "/home/me/q0");
    let twin = folders[1..]
        .iter()
        .find(|f| flock::breed(&flock::POOL, &format!("/home/me/{f}")) == target)
        .expect("a folder with the same breed");
    let mut s = State::default();
    let t0 = Instant::now();
    visible(&mut s, in_project("a", "q0"), t0);
    visible(&mut s, in_project("b", twin), t0 + Duration::from_secs(1));
    assert_eq!(species_of(&s, "a"), target);
    let moved = species_of(&s, "b");
    assert_ne!(moved, target, "no clash while the pool has room");
    visible(
        &mut s,
        in_project_event("a", "q0", AgentEvent::SessionEnded),
        t0 + Duration::from_secs(2),
    );
    assert_eq!(species_of(&s, "b"), moved, "a live flock never changes species");
    // A new session of the flock joins its breed.
    visible(&mut s, in_project("c", twin), t0 + Duration::from_secs(3));
    assert_eq!(species_of(&s, "c"), moved);
}

#[test]
fn a_session_with_no_folder_draws_its_own() {
    let mut s = State {
        season: 5,
        ..State::default()
    };
    let Input::Agent(mut u) = agent("lone", AgentEvent::SessionStarted) else {
        unreachable!()
    };
    u.cwd = None;
    visible(&mut s, Input::Agent(u), Instant::now());
    assert_eq!(species_of(&s, "lone"), flock::drawn(&flock::POOL, 5, "lone"));
    assert!(s.breeds.is_empty());
}

#[test]
fn a_chosen_bird_wins_over_the_draw_and_the_draws_keep_clear_of_it() {
    let mut s = State::default();
    let t0 = Instant::now();
    visible(&mut s, in_project("a", "site"), t0);
    let drawn = species_of(&s, "a");
    assert!(!s.view().sessions[0].bird_chosen);
    // From every species, even outside the pool, at once, and saved.
    let effects = visible(
        &mut s,
        Input::User(Intent::SetProjectBird {
            session: key("a"),
            species: Some("gypaetus".into()),
        }),
        t0 + Duration::from_secs(1),
    );
    assert_eq!(species_of(&s, "a"), "gypaetus");
    assert!(s.view().sessions[0].bird_chosen);
    assert!(
        matches!(&effects[..], [Effect::SaveProjects(p)] if p[&ProjectKey::local("/home/me/site")].species.as_deref() == Some("gypaetus"))
    );
    // A new session of the project is the chosen species too.
    visible(&mut s, in_project("b", "site"), t0 + Duration::from_secs(2));
    assert_eq!(species_of(&s, "b"), "gypaetus");
    // Back to the draw: the folder's own breed again.
    visible(
        &mut s,
        Input::User(Intent::SetProjectBird {
            session: key("a"),
            species: None,
        }),
        t0 + Duration::from_secs(3),
    );
    assert_eq!(species_of(&s, "a"), drawn);
    assert!(
        !s.projects.contains_key(&ProjectKey::local("/home/me/site")),
        "no choice left: forgotten"
    );
}

#[test]
fn the_king_and_unknown_species_are_never_a_projects_bird() {
    let mut s = State::default();
    let t0 = Instant::now();
    visible(&mut s, in_project("a", "site"), t0);
    let drawn = species_of(&s, "a");
    for bad in ["papa", "dodo", ""] {
        visible(
            &mut s,
            Input::User(Intent::SetProjectBird {
                session: key("a"),
                species: Some(bad.into()),
            }),
            t0,
        );
        assert_eq!(species_of(&s, "a"), drawn, "{bad}");
    }
    // One in the file that is not a species is ignored too.
    let mut prefs = BTreeMap::new();
    prefs.insert(
        ProjectKey::local("/home/me/site"),
        ProjectPrefs {
            species: Some("dodo".into()),
            ..ProjectPrefs::default()
        },
    );
    visible(&mut s, Input::SetProjects(prefs), t0);
    assert_eq!(species_of(&s, "a"), drawn);
}

#[test]
fn a_drawn_flock_keeps_clear_of_a_chosen_one() {
    let mut s = State::default();
    let t0 = Instant::now();
    // Every Brazil species but the one "p1" draws is chosen by other projects: p1 still gets its own,
    // and a project choosing p1's breed leaves the drawn ones to the rest.
    let target = flock::breed(&flock::POOL, "/home/me/p1");
    let mut prefs = BTreeMap::new();
    prefs.insert(
        ProjectKey::local("/home/me/p0"),
        ProjectPrefs {
            species: Some(target.into()),
            ..ProjectPrefs::default()
        },
    );
    visible(&mut s, Input::SetProjects(prefs), t0);
    visible(&mut s, in_project("a", "p0"), t0);
    visible(&mut s, in_project("b", "p1"), t0 + Duration::from_secs(1));
    assert_eq!(species_of(&s, "a"), target);
    assert_ne!(species_of(&s, "b"), target, "the chosen species is taken");
}

#[test]
fn a_session_with_no_project_is_never_king() {
    let mut s = State::default();
    let t0 = Instant::now();
    for (i, id) in ["n1", "n2", "n3", "n4"].into_iter().enumerate() {
        let Input::Agent(mut u) = agent(id, AgentEvent::SessionStarted) else {
            unreachable!()
        };
        u.cwd = None;
        visible(&mut s, Input::Agent(u), t0 + Duration::from_secs(i as u64));
    }
    assert!(s.view().sessions.iter().all(|v| v.species != flock::KING));
}

#[test]
fn every_species_the_core_names_exists_in_the_renderer() {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../ui/src/character/flock/species.ts"
    );
    let species = std::fs::read_to_string(path).expect("the renderer's species");
    let all = [flock::Flock::Brazil, flock::Flock::Americas, flock::Flock::World];
    for id in all.iter().flat_map(|f| f.pool()).chain([&flock::KING]) {
        assert!(
            species.contains(&format!("id: \"{id}\"")),
            "{id} is not a species of the renderer"
        );
    }
}

#[test]
fn the_chosen_pool_is_what_the_flock_draws_from() {
    let mut s = State {
        season: 3,
        ..State::default()
    };
    let now = Instant::now();
    for i in 0..60 {
        visible(&mut s, in_project(&format!("s{i}"), &format!("p{i}")), now);
    }
    let drawn = |s: &State| s.view().sessions.iter().map(|v| v.species).collect::<Vec<_>>();
    assert!(drawn(&s).iter().all(|id| flock::POOL.contains(id)));
    visible(&mut s, Input::SetFlock(flock::Flock::World), now);
    let world = drawn(&s);
    assert!(world.iter().all(|id| flock::Flock::World.pool().contains(id)));
    assert!(
        world.iter().any(|id| !flock::POOL.contains(id)),
        "the world pool reaches past Brazil"
    );
}

fn edit_step(file: &str) -> AgentEvent {
    AgentEvent::ToolStarted(Step {
        activity: Activity::Edit,
        tool: "Edit".into(),
        detail: Some(file.into()),
    })
}

fn edited(path: &str, failed: bool) -> AgentEvent {
    AgentEvent::ToolFinished {
        failed,
        target: None,
        diff: Some(Diff {
            files: vec![FileDiff {
                path: path.into(),
                added: 2,
                removed: 1,
                hunks: vec![Hunk {
                    old_start: Some(3),
                    new_start: Some(3),
                    lines: vec!["-a".into(), "+b".into(), "+c".into()],
                }],
            }],
            cut: false,
        }),
    }
}

#[test]
fn a_finished_edit_keeps_its_diff_on_its_step() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", edit_step("main.rs")), now);
    visible(&mut s, agent("a", edit_step("lib.rs")), now);
    // Calls may finish out of order: each diff finds its own file's step.
    visible(&mut s, agent("a", edited("/w/src/main.rs", false)), now);
    let view = s.view();
    let summary = view.sessions[0].diffs.clone();
    assert_eq!(summary.len(), 2);
    assert_eq!(
        summary[0],
        Some(DiffSummary {
            step: 1,
            added: 2,
            removed: 1,
            files: 1
        })
    );
    assert_eq!(summary[1], None);
    assert_eq!(
        s.diff(&key("a"), 1).map(|d| d.files[0].path.as_str()),
        Some("/w/src/main.rs")
    );
    assert!(s.diff(&key("a"), 2).is_none());
    // A failed edit changed nothing; a diff with no step of its file goes nowhere.
    visible(&mut s, agent("a", edited("/w/src/lib.rs", true)), now);
    visible(&mut s, agent("a", edited("/w/other.rs", false)), now);
    assert!(s.diff(&key("a"), 2).is_none());
    assert_eq!(s.sessions[&key("a")].diffs.len(), 1);
}

#[test]
fn parallel_calls_attach_results_and_release_cards_only_by_their_native_id() {
    let with_call = |mut input: Input, id: &str| {
        if let Input::Agent(update) = &mut input {
            update.call_id = Some(id.into());
        }
        input
    };
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, with_call(agent("a", edit_step("main.rs")), "one"), now);
    visible(&mut s, with_call(agent("a", edit_step("main.rs")), "two"), now);
    visible(
        &mut s,
        with_call(agent("a", edited("/w/main.rs", false)), "unseen"),
        now,
    );
    assert!(
        s.sessions[&key("a")].diffs.is_empty(),
        "An unknown call never borrows another call's step"
    );
    visible(
        &mut s,
        with_call(agent("a", edited("/w/main.rs", false)), "one"),
        now,
    );
    assert_eq!(s.sessions[&key("a")].diffs.back().unwrap().step, 1);
    visible(
        &mut s,
        with_call(agent("a", edited("/w/main.rs", false)), "two"),
        now,
    );
    assert_eq!(s.sessions[&key("a")].diffs.back().unwrap().step, 2);
    assert!(s.sessions[&key("a")].open_edits.is_empty());
    visible(&mut s, with_call(requested("a", "permission-one"), "one"), now);
    visible(&mut s, with_call(requested("a", "permission-two"), "two"), now);
    let target = s.pending[0].target.clone();
    let done = || {
        agent(
            "a",
            AgentEvent::ToolFinished {
                failed: false,
                target: Some(target.clone()),
                diff: None,
            },
        )
    };
    visible(&mut s, with_call(done(), "one"), now);
    assert_eq!(s.pending.len(), 1);
    assert_eq!(s.pending[0].request, rid("permission-two"));
    visible(&mut s, with_call(done(), "unseen"), now);
    assert_eq!(s.pending[0].request, rid("permission-two"));
    visible(&mut s, with_call(done(), "two"), now);
    assert!(s.pending.is_empty());
}

#[test]
fn an_edit_outlives_the_ticker() {
    let mut s = State::default();
    let now = Instant::now();
    let run = || {
        AgentEvent::ToolStarted(Step {
            activity: Activity::Run,
            tool: "Bash".into(),
            detail: Some("cargo test".into()),
        })
    };
    visible(&mut s, agent("a", edit_step("main.rs")), now);
    visible(
        &mut s,
        agent("a", edited("/home/me/vults/src/main.rs", false)),
        now,
    );
    // A slow call: its step leaves the ticker before it finishes.
    visible(&mut s, agent("a", edit_step("lib.rs")), now);
    for _ in 0..MAX_STEPS {
        visible(&mut s, agent("a", run()), now);
    }
    visible(
        &mut s,
        agent("a", edited("/home/me/vults/src/lib.rs", false)),
        now,
    );
    visible(
        &mut s,
        agent("a", edited("/home/me/vults/src/main.rs", false)),
        now,
    );
    assert_eq!(
        s.diff(&key("a"), 1).map(|d| d.files[0].path.as_str()),
        Some("/home/me/vults/src/main.rs")
    );
    assert!(s.diff(&key("a"), 2).is_some());
    let v = &s.view().sessions[0];
    assert!(v.diffs.iter().all(Option::is_none));
    assert_eq!(
        v.changes
            .iter()
            .map(|c| (c.step, c.text.as_str()))
            .collect::<Vec<_>>(),
        [(1, "Editing main.rs"), (2, "Editing lib.rs")]
    );
    // The ledger counts every edit, the one with no open step too, the latest file last.
    let files: Vec<_> = v
        .touched
        .iter()
        .map(|t| (t.path.as_str(), t.added, t.edits, t.step))
        .collect();
    assert_eq!(
        files,
        [("src/lib.rs", 2, 1, Some(2)), ("src/main.rs", 4, 2, Some(1))]
    );
}

#[test]
fn a_session_keeps_its_latest_diffs() {
    let mut s = State::default();
    let now = Instant::now();
    for i in 0..MAX_DIFFS + 2 {
        let name = format!("f{i}.rs");
        visible(&mut s, agent("a", edit_step(&name)), now);
        visible(&mut s, agent("a", edited(&format!("/w/{name}"), false)), now);
    }
    let session = &s.sessions[&key("a")];
    assert_eq!(session.diffs.len(), MAX_DIFFS);
    assert_eq!(session.touched.len(), MAX_DIFFS + 2);
    assert!(s.diff(&key("a"), 1).is_none());
    // The ledger still names the first file; its diff is gone.
    let first = &s.view().sessions[0].touched[0];
    assert_eq!(
        (first.path.as_str(), first.step, first.file),
        ("/w/f0.rs", None, None)
    );
}

#[test]
fn a_turn_in_a_repository_looks_at_its_folder_and_takes_what_commands_wrote() {
    let mut s = State::default();
    let now = Instant::now();
    let look = |end: bool| Effect::Folder {
        session: key("a"),
        cwd: "/home/me/vults".into(),
        end,
    };
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    // Outside a repository there is nothing to look at.
    assert!(!reduce(&mut s, agent("a", AgentEvent::PromptSubmitted), now).contains(&look(false)));
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), now);
    visible(
        &mut s,
        Input::Repo {
            session: key("a"),
            cwd: "/home/me/vults".into(),
            repo: Some(Repo {
                key: "github:me/vults".into(),
                name: "me/vults".into(),
                branch: None,
            }),
        },
        now,
    );
    assert_eq!(
        reduce(&mut s, agent("a", AgentEvent::PromptSubmitted), now),
        [look(false)]
    );
    // Only a turn's first event looks.
    assert!(!reduce(&mut s, agent("a", edit_step("main.rs")), now).contains(&look(false)));
    // An agent naming the file from its folder counts the same file as the folder's whole path.
    visible(&mut s, agent("a", edited("src/main.rs", false)), now);
    assert!(reduce(&mut s, agent("a", AgentEvent::Stopped { message: None }), now).contains(&look(true)));
    let changed = |files: &[&str]| Input::FolderChanged {
        session: key("a"),
        files: files.iter().map(|f| f.to_string()).collect(),
    };
    visible(
        &mut s,
        changed(&[
            "/home/me/vults/src/main.rs",
            "/home/me/vults/gen.rs",
            "relative.rs",
        ]),
        now,
    );
    let v = &s.view().sessions[0];
    let files: Vec<_> = v
        .touched
        .iter()
        .map(|t| (t.path.as_str(), t.edits, t.outside))
        .collect();
    assert_eq!(files, [("src/main.rs", 1, false), ("gen.rs", 0, true)]);
    // Another session's own edit is not a command of this one's, and a build's flood is no list.
    visible(&mut s, agent("b", edited("/home/me/vults/theirs.rs", false)), now);
    visible(&mut s, changed(&["/home/me/vults/theirs.rs"]), now);
    let flood: Vec<String> = (0..=MAX_OUTSIDE)
        .map(|i| format!("/home/me/vults/out/{i}.o"))
        .collect();
    let flood: Vec<&str> = flood.iter().map(String::as_str).collect();
    visible(&mut s, changed(&flood), now);
    assert_eq!(s.sessions[&key("a")].touched.len(), 2);
}

#[test]
fn an_edit_told_of_once_done_is_a_step_with_its_diff() {
    let mut s = State::default();
    let now = Instant::now();
    let Some(AgentEvent::ToolFinished { diff: Some(diff), .. }) = (match agent("a", edited("/w/a.md", false))
    {
        Input::Agent(u) => Some(u.event),
        _ => None,
    }) else {
        unreachable!()
    };
    let step = Step {
        activity: Activity::Edit,
        tool: "Edit".into(),
        detail: Some("a.md".into()),
    };
    visible(&mut s, agent("a", AgentEvent::Edited { step, diff }), now);
    let v = &s.view().sessions[0];
    assert_eq!(v.steps, ["Editing a.md"]);
    assert_eq!(v.diffs[0].as_ref().map(|d| d.added), Some(2));
    assert_eq!(v.touched[0].step, Some(1));
}

#[test]
fn zeca_wears_the_look_of_the_day_the_app_gives() {
    use looks::{Date, Outfit};
    let mut s = State::default();
    let now = Instant::now();
    // No date yet: Auto shows nothing rather than guess.
    assert_eq!(s.view().look, None);
    visible(&mut s, Input::Today(Date::new(2026, 10, 4)), now);
    assert_eq!(s.view().look, Some(Outfit::WitchHat));
    // The next day comes in on a tick: the look follows it.
    visible(&mut s, Input::Today(Date::new(2026, 11, 2)), now);
    assert_eq!(s.view().look, None);
    visible(&mut s, Input::SetOutfit(Outfit::Sunglasses), now);
    assert_eq!(s.view().look, Some(Outfit::Sunglasses));
    visible(&mut s, Input::Today(Date::new(2026, 12, 25)), now);
    visible(&mut s, Input::SetOutfit(Outfit::None), now);
    assert_eq!(s.view().look, None);
    visible(&mut s, Input::SetOutfit(Outfit::Auto), now);
    assert_eq!(s.view().look, Some(Outfit::SantaHat));
}

#[test]
fn every_look_the_core_names_is_drawn() {
    use looks::Outfit::*;
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../ui/src/character/zeca/zeca.json"
    );
    let sprites: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("Zeca's sprites")).expect("JSON");
    for look in [WitchHat, SantaHat, PartyHat, BunnyEars, Sunglasses] {
        let id = serde_json::to_value(look).expect("an id");
        let id = id.as_str().expect("a string id");
        assert!(sprites["looks"].get(id).is_some(), "{id} is not drawn in zeca.py");
    }
}

#[test]
fn every_look_has_one_place_in_the_pickers_groups() {
    use looks::Outfit::{self, *};
    // Exhaustive: a new look stops the build here; add it to the match and to `all` below.
    let named = |o: Outfit| match o {
        Auto | None | WitchHat | SantaHat | PartyHat | BunnyEars | Sunglasses | WestCoast | FittedCap
        | MountainHat | Headband | Dreads | FrontKnot | Durag | Crown | BucketHat | ClockChain
        | Headphones | ShutterShades | ChromeChain | EyePatch | Combo(_, _) => o,
    };
    let all = [
        Auto,
        None,
        WitchHat,
        SantaHat,
        PartyHat,
        BunnyEars,
        Sunglasses,
        WestCoast,
        FittedCap,
        MountainHat,
        Headband,
        Dreads,
        FrontKnot,
        Durag,
        Crown,
        BucketHat,
        ClockChain,
        Headphones,
        ShutterShades,
        ChromeChain,
        EyePatch,
    ];
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/character/looks.ts");
    let ts = std::fs::read_to_string(path).expect("looks.ts");
    let groups = &ts[ts.find("LOOK_GROUPS").expect("the groups")..];
    for look in all.map(named) {
        let id = serde_json::to_value(look).expect("an id");
        let entry = format!("value: \"{}\"", id.as_str().expect("a string id"));
        assert_eq!(groups.matches(&entry).count(), 1, "{entry} in LOOK_GROUPS");
    }
}

fn session_view(s: &State, id: &str) -> SessionView {
    s.view()
        .sessions
        .into_iter()
        .find(|v| v.id == id)
        .expect("session in the view")
}

#[test]
fn each_status_asks_its_own_attention_in_order() {
    let cases = [
        (Status::Idle, Attention::Quiet),
        (Status::Thinking, Attention::Quiet),
        (Status::Working, Attention::Quiet),
        (Status::RateLimited, Attention::Info),
        (Status::Finished, Attention::Done),
        (Status::Failed, Attention::Failed),
        (Status::Approval, Attention::NeedsYou),
        (Status::Question, Attention::NeedsYou),
    ];
    for (status, attention) in cases {
        assert_eq!(status.attention(), attention, "{status:?}");
    }
    assert!(
        Attention::Quiet < Attention::Info
            && Attention::Info < Attention::Done
            && Attention::Done < Attention::Failed
            && Attention::Failed < Attention::NeedsYou
    );
    assert_eq!(
        serde_json::to_value(Attention::NeedsYou).expect("json"),
        "needs-you"
    );
}

#[test]
fn the_view_carries_each_sessions_attention_and_the_most_of_them() {
    let mut s = State::default();
    let now = Instant::now();
    assert_eq!(s.view().attention, Attention::Quiet);
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    assert_eq!(s.view().attention, Attention::Quiet);
    visible(&mut s, agent("b", AgentEvent::RateLimited), now);
    assert_eq!(s.view().attention, Attention::Info);
    visible(&mut s, agent("c", AgentEvent::Stopped { message: None }), now);
    assert_eq!(s.view().attention, Attention::Done);
    visible(&mut s, agent("d", AgentEvent::StopFailed { error: None }), now);
    assert_eq!(s.view().attention, Attention::Failed);
    visible(&mut s, requested("a", "r1"), now);
    let view = s.view();
    assert_eq!(view.attention, Attention::NeedsYou);
    let by_id = |id: &str| {
        view.sessions
            .iter()
            .find(|v| v.id == id)
            .expect("session")
            .attention
    };
    assert_eq!(
        ["a", "b", "c", "d"].map(by_id),
        [
            Attention::NeedsYou,
            Attention::Info,
            Attention::Done,
            Attention::Failed
        ]
    );
    // Answered: it works again, and the most is what the others ask.
    visible(&mut s, decide("r1", Decision::Allow), now);
    assert_eq!(s.view().attention, Attention::Failed);
}

#[test]
fn only_the_session_of_the_card_in_line_has_the_card() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, requested("b", "r2"), now);
    // Both need the user; only the first in line is on the card.
    assert!(session_view(&s, "a").card);
    let b = session_view(&s, "b");
    assert_eq!((b.card, b.attention), (false, Attention::NeedsYou));
    visible(&mut s, decide("r1", Decision::Deny), now);
    assert!(!session_view(&s, "a").card);
    assert!(session_view(&s, "b").card);
}

#[test]
fn a_question_card_is_the_card_and_a_terminal_question_is_not() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, asked("a", "q1"), now);
    assert!(session_view(&s, "a").card);

    // Asked in the terminal: it needs the user, but there is no card to show.
    visible(
        &mut s,
        agent(
            "b",
            AgentEvent::Question {
                message: "Go on?".into(),
            },
        ),
        now,
    );
    let b = session_view(&s, "b");
    assert_eq!((b.card, b.attention), (false, Attention::NeedsYou));

    // A terminal question does not hide a subagent's unanswered permission.
    let mut s = State::default();
    visible(&mut s, from_subagent("c", "sub-1", requested_event("r1")), now);
    visible(
        &mut s,
        agent(
            "c",
            AgentEvent::Question {
                message: "Which one?".into(),
            },
        ),
        now,
    );
    assert_eq!(s.pending.len(), 1);
    assert!(session_view(&s, "c").card);
}

#[test]
fn parallel_work_keeps_a_subagents_card_visible() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, from_subagent("a", "sub-1", requested_event("r1")), now);
    assert!(session_view(&s, "a").card);
    // Main-thread work must not hide a subagent's waiting card.
    let step = AgentEvent::ToolStarted(Step {
        activity: Activity::Read,
        tool: "Read".into(),
        detail: None,
    });
    visible(&mut s, agent("a", step), now);
    assert_eq!(s.pending.len(), 1);
    let a = session_view(&s, "a");
    assert_eq!((a.card, a.attention), (true, Attention::NeedsYou));
}

/// How each card left the line, newest first, as the view carries it.
fn outcomes(s: &State) -> Vec<(String, Outcome)> {
    s.view()
        .ended
        .into_iter()
        .map(|e| (e.request, e.outcome))
        .collect()
}

#[test]
fn a_card_answered_here_says_how() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, requested("a", "r2"), now);
    visible(&mut s, asked("b", "q1"), now);
    visible(&mut s, asked("b", "q2"), now);
    visible(&mut s, decide("r1", Decision::Allow), now);
    visible(&mut s, decide("r2", Decision::Deny), now);
    visible(&mut s, answer("q1", vec![one("Red"), one("S")]), now);
    visible(&mut s, Input::User(Intent::Release { request: rid("q2") }), now);
    assert_eq!(
        outcomes(&s),
        [
            ("q2".to_string(), Outcome::Released),
            ("q1".to_string(), Outcome::Answered),
            ("r2".to_string(), Outcome::Denied),
            ("r1".to_string(), Outcome::Allowed),
        ]
    );
    let last = &s.view().ended[0];
    assert_eq!((last.agent, last.session.as_str()), (AgentKind::Claude, "b"));
    // A click on a card that is gone ends nothing again.
    visible(&mut s, decide("r1", Decision::Deny), now);
    assert_eq!(outcomes(&s).len(), 4);
}

#[test]
fn always_ends_its_card_here_and_the_same_one_waiting_by_the_rule() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, requested("a", "r2"), now);
    visible(&mut s, always("r1"), now);
    assert_eq!(
        outcomes(&s),
        [
            ("r2".to_string(), Outcome::Rule),
            ("r1".to_string(), Outcome::Allowed)
        ]
    );
}

#[test]
fn a_card_settled_in_the_terminal_says_so() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(&mut s, requested("b", "r2"), now);
    visible(&mut s, agent("b", AgentEvent::SessionEnded), now);
    assert_eq!(
        outcomes(&s),
        [
            ("r2".to_string(), Outcome::Terminal),
            ("r1".to_string(), Outcome::Terminal)
        ]
    );
}

#[test]
fn a_card_nobody_answered_expires() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, Input::Tick, now + PENDING_TTL / 2);
    assert!(outcomes(&s).is_empty());
    visible(&mut s, Input::Tick, now + PENDING_TTL);
    assert_eq!(outcomes(&s), [("r1".to_string(), Outcome::Expired)]);
}

/// The offer's life counts from when `ipc` read the hook's line: an app that saw it late never
/// answers for a hook that already stopped waiting.
fn requested_at(session: &str, id: &str, received: Instant) -> Input {
    let Input::Agent(mut u) = requested(session, id) else {
        unreachable!()
    };
    u.received = Some(received);
    Input::Agent(u)
}

#[test]
fn an_offer_lives_from_the_hooks_arrival_not_from_when_core_saw_it() {
    let now = Instant::now() + Duration::from_secs(200);
    // Read 107.5 s ago: past the hook's 108 s less the 1 s grace, so the click is refused.
    let mut s = State::default();
    visible(
        &mut s,
        requested_at("a", "r1", now - Duration::from_millis(107_500)),
        now,
    );
    assert!(visible(&mut s, decide("r1", Decision::Allow), now).is_empty());
    assert!(matches!(
        s.ledger.redeem(
            &rid("r1"),
            ledger::Binding::of(&s.pending[0]),
            &ledger::Device::Island,
            now
        ),
        Err(ledger::Refused::Expired)
    ));
    // Read 106 s ago: the click still counts.
    let mut s = State::default();
    visible(
        &mut s,
        requested_at("a", "r1", now - Duration::from_secs(106)),
        now,
    );
    assert!(matches!(
        visible(&mut s, decide("r1", Decision::Allow), now)[..],
        [Effect::RespondPermission { .. }]
    ));
    // A clock from the future counts as now.
    let mut s = State::default();
    visible(
        &mut s,
        requested_at("a", "r1", now + Duration::from_secs(500)),
        now,
    );
    visible(&mut s, Input::Tick, now + PENDING_TTL - Duration::from_millis(1));
    assert!(outcomes(&s).is_empty());
    visible(&mut s, Input::Tick, now + PENDING_TTL);
    assert_eq!(outcomes(&s), [("r1".to_string(), Outcome::Expired)]);
}

#[test]
fn only_the_latest_ended_cards_are_kept() {
    let mut s = State::default();
    let now = Instant::now();
    for i in 0..MAX_ENDED + 3 {
        let id = format!("r{i}");
        visible(&mut s, requested("a", &id), now);
        visible(&mut s, decide(&id, Decision::Allow), now);
    }
    let kept = outcomes(&s);
    assert_eq!(kept.len(), MAX_ENDED);
    assert_eq!(kept[0].0, format!("r{}", MAX_ENDED + 2));
}

fn focus(session: Option<&str>) -> Input {
    Input::User(Intent::Focus {
        session: session.map(key),
    })
}

fn front(s: &State) -> Option<String> {
    s.view().front.map(|f| f.id)
}

#[test]
fn front_is_the_first_and_work_does_not_move_it() {
    let mut s = State::default();
    let now = Instant::now();
    assert_eq!(front(&s), None);
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(
        &mut s,
        agent("b", AgentEvent::SessionStarted),
        now + Duration::from_secs(1),
    );
    assert_eq!(front(&s).as_deref(), Some("a"), "all idle: the first to arrive");
    visible(
        &mut s,
        agent("b", AgentEvent::PromptSubmitted),
        now + Duration::from_secs(2),
    );
    assert_eq!(
        front(&s).as_deref(),
        Some("a"),
        "work does not move it: the birds would trade places"
    );
    // The order is arrival, not the latest news: a busy session does not jump the line.
    visible(
        &mut s,
        agent("a", AgentEvent::PromptSubmitted),
        now + Duration::from_secs(3),
    );
    let ids: Vec<_> = s.view().sessions.iter().map(|v| v.id.clone()).collect();
    assert_eq!(ids, ["a", "b"]);
    assert_eq!(front(&s).as_deref(), Some("a"));
}

#[test]
fn focus_puts_a_session_in_front_until_it_leaves() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(
        &mut s,
        agent("b", AgentEvent::SessionStarted),
        now + Duration::from_secs(1),
    );
    assert_eq!(front(&s).as_deref(), Some("a"));
    visible(&mut s, focus(Some("b")), now);
    assert_eq!(front(&s).as_deref(), Some("b"), "an idle session the user chose");
    assert_eq!(s.view().focus.map(|f| f.id).as_deref(), Some("b"));
    // A session that is not there takes nothing.
    visible(&mut s, focus(Some("gone")), now);
    assert_eq!(s.focus, Some(key("b")));
    visible(&mut s, agent("b", AgentEvent::SessionEnded), now);
    assert_eq!(s.focus, None, "forgotten when its session leaves");
    assert_eq!(front(&s).as_deref(), Some("a"));
}

#[test]
fn focus_is_forgotten_only_when_its_session_is_confirmed_closed() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(&mut s, focus(Some("a")), now);
    visible(&mut s, Input::Tick, now + SESSION_TTL);
    assert!(
        s.sessions.contains_key(&key("a")),
        "Inactivity must preserve the focused session"
    );
    visible(
        &mut s,
        Input::SessionPresence {
            session: key("a"),
            pid: 42,
            alive: false,
        },
        now + SESSION_TTL,
    );
    visible(&mut s, Input::Tick, now + SESSION_TTL);
    assert!(s.sessions.is_empty());
    assert_eq!((s.focus.clone(), front(&s)), (None, None));
}

#[test]
fn focus_can_be_cleared() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(
        &mut s,
        agent("b", AgentEvent::SessionStarted),
        now + Duration::from_secs(1),
    );
    visible(&mut s, focus(Some("b")), now);
    visible(&mut s, focus(None), now);
    assert_eq!(s.focus, None);
    assert_eq!(front(&s).as_deref(), Some("a"));
}

#[test]
fn a_waiting_card_wins_over_focus() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(
        &mut s,
        agent("b", AgentEvent::SessionStarted),
        now + Duration::from_secs(1),
    );
    visible(&mut s, focus(Some("a")), now);
    visible(&mut s, requested("b", "r1"), now);
    assert_eq!(front(&s).as_deref(), Some("b"), "the card's session");
    // Focus chosen while it waits is kept for after: the card still comes first.
    visible(&mut s, focus(Some("a")), now);
    assert_eq!(front(&s).as_deref(), Some("b"));
    visible(&mut s, decide("r1", Decision::Allow), now);
    assert_eq!(
        front(&s).as_deref(),
        Some("a"),
        "the user's choice once the card is gone"
    );
}

#[test]
fn a_subagents_waiting_card_still_takes_the_front() {
    // Main-thread work does not make its subagent's card disappear.
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(
        &mut s,
        agent("b", AgentEvent::SessionStarted),
        now + Duration::from_secs(1),
    );
    visible(&mut s, focus(Some("a")), now);
    let Input::Agent(asked) = requested("b", "r1") else {
        unreachable!()
    };
    visible(&mut s, from_subagent("b", "s1", asked.event), now);
    visible(&mut s, agent("b", AgentEvent::PromptSubmitted), now);
    assert_eq!(s.pending.len(), 1);
    assert_eq!(front(&s).as_deref(), Some("b"));
}

#[test]
fn focus_answers_nothing() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    assert!(visible(&mut s, focus(Some("a")), now).is_empty());
    assert!(visible(&mut s, focus(None), now).is_empty());
    assert_eq!(s.pending.len(), 1);
}

#[test]
fn rest_has_one_monotonic_deadline_across_metadata_navigation_and_wall_clock_changes() {
    let mut s = State::default();
    let t = Instant::now();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), t);
    assert_eq!(s.sessions[&key("a")].rest_since, Some(t));
    assert_eq!(session_view(&s, "a").rested, Some(false));
    assert_eq!(s.next_rest(), Some(t + REST_AFTER));
    visible(
        &mut s,
        Input::SessionMetrics {
            info: Default::default(),
            partial: false,
            reset_context: false,
            session: key("a"),
            cost_usd: Some(0.4),
            cost_estimated: false,
            price_checked_at: None,
            elapsed_ms: Some(10_000),
            context_percent: Some(42.0),
            context_tokens: None,
        },
        t + Duration::from_secs(10),
    );
    visible(&mut s, focus(Some("a")), t + Duration::from_secs(20));
    visible(&mut s, Input::Clock(10_000_000), t + Duration::from_secs(25));
    visible(&mut s, Input::Tick, t + REST_AFTER - Duration::from_millis(1));
    assert_eq!(session_view(&s, "a").rested, Some(false));
    assert_eq!(s.next_rest(), Some(t + REST_AFTER));
    assert!(visible(&mut s, Input::Tick, t + REST_AFTER).is_empty());
    assert_eq!(s.view().sessions[0].rested, Some(true));
    assert_eq!(s.next_rest(), None);
    visible(
        &mut s,
        agent("a", AgentEvent::PromptSubmitted),
        t + Duration::from_secs(31),
    );
    assert_eq!(s.sessions[&key("a")].rest_since, None);
    assert_eq!(session_view(&s, "a").rested, None);
    visible(
        &mut s,
        agent("a", AgentEvent::Stopped { message: None }),
        t + Duration::from_secs(35),
    );
    visible(
        &mut s,
        agent("a", AgentEvent::SubagentStopped),
        t + Duration::from_secs(40),
    );
    assert_eq!(
        s.sessions[&key("a")].rest_since,
        Some(t + Duration::from_secs(35))
    );
    assert_eq!(session_view(&s, "a").rested, Some(false));
    assert_eq!(s.next_rest(), Some(t + Duration::from_secs(65)));
    visible(&mut s, Input::Tick, t + Duration::from_secs(65));
    assert_eq!(session_view(&s, "a").rested, Some(true));
    visible(
        &mut s,
        agent("a", AgentEvent::StopFailed { error: None }),
        t + Duration::from_secs(66),
    );
    assert_eq!(session_view(&s, "a").rested, None);
    assert_eq!(s.next_rest(), None);
}

#[test]
fn the_next_rest_wakes_each_session_without_touching_a_waiting_offer() {
    let mut s = State::default();
    let t = Instant::now();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), t);
    visible(
        &mut s,
        agent("b", AgentEvent::SessionStarted),
        t + Duration::from_secs(10),
    );
    assert_eq!(s.next_rest(), Some(t + REST_AFTER));
    visible(&mut s, requested("a", "r1"), t + Duration::from_secs(20));
    let since = s.pending[0].since;
    assert_eq!(s.next_rest(), Some(t + Duration::from_secs(40)));
    assert!(visible(&mut s, Input::Tick, t + Duration::from_secs(40)).is_empty());
    assert_eq!(session_view(&s, "a").rested, None);
    assert_eq!(session_view(&s, "b").rested, Some(true));
    assert_eq!(s.next_rest(), None);
    assert_eq!(s.pending[0].since, since);
    assert!(s.ledger.is_open(&rid("r1")));
    assert_eq!(s.view().approval.unwrap().request, "r1");
    assert!(s.ended.is_empty());
    visible(
        &mut s,
        agent("b", AgentEvent::SessionEnded),
        t + Duration::from_secs(41),
    );
    assert_eq!(s.next_rest(), None);
}

#[test]
fn skipping_preserves_the_offer_and_deadline_until_explicitly_reopened() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, asked("b", "q1"), now + Duration::from_secs(1));
    let binding = ledger::Binding::of(&s.pending[0]);
    let skip = |id| Input::User(Intent::Skip { request: rid(id) });
    assert!(reduce(&mut s, skip("r1"), now).is_empty());
    assert_eq!(s.view().approval.unwrap().request, "q1");
    assert!(reduce(&mut s, skip("q1"), now).is_empty());
    assert!(reduce(&mut s, skip("gone"), now).is_empty());
    assert!(reduce(&mut s, skip("r1"), now).is_empty());
    assert!(s.view().approval.is_none());
    s.presence = Presence::Panel;
    assert!(
        notify::Notifier::default()
            .update(&s, notify::Prefs { on: true })
            .is_empty(),
        "Explicitly skipped cards do not reopen a desktop notification"
    );
    assert!(
        s.view()
            .sessions
            .iter()
            .all(|s| s.waiting && s.skipped && !s.card && s.request.is_some())
    );
    assert_eq!(s.pending.len(), 2);
    assert_eq!(s.ledger.open().count(), 2);
    assert!(s.ended.is_empty());
    assert_eq!(ledger::Binding::of(&s.pending[0]), binding);
    // A stale control cannot answer a card the user has deferred.
    assert!(reduce(&mut s, decide("r1", Decision::Allow), now).is_empty());
    assert!(reduce(&mut s, answer("q1", vec![one("yes")]), now).is_empty());
    assert!(reduce(&mut s, focus(Some("a")), now).is_empty());
    assert_eq!(s.view().approval.unwrap().request, "r1");
    assert_eq!(s.pending[0].since, now);
    assert_eq!(ledger::Binding::of(&s.pending[0]), binding);
    assert!(reduce(&mut s, skip("r1"), now).is_empty());
    let effects = visible(&mut s, Input::Tick, now + PENDING_TTL);
    assert_eq!(released(&effects), vec![rid("r1")]);
    assert_eq!(s.pending.len(), 1);
    assert!(s.pending[0].skipped);
    assert!(s.ledger.is_open(&rid("q1")));
    visible(&mut s, focus(Some("b")), now + PENDING_TTL);
    assert_eq!(s.view().approval.unwrap().request, "q1");
}

#[test]
fn skipping_one_of_a_sessions_cards_keeps_its_other_card_reachable() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, requested("a", "r2"), now);
    assert!(reduce(&mut s, Input::User(Intent::Skip { request: rid("r1") }), now).is_empty());
    let view = s.view();
    assert_eq!(view.approval.unwrap().request, "r2");
    assert!(!view.sessions[0].skipped);
    assert_eq!(view.sessions[0].request.as_deref(), Some("r2"));
    assert_eq!(s.ledger.open().count(), 2);
}

#[test]
fn the_inbox_keeps_each_offer_and_reviews_the_exact_request_without_answering() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, requested("a", "r2"), now);
    visible(&mut s, asked("b", "q1"), now);
    visible(&mut s, Input::User(Intent::Skip { request: rid("r2") }), now);
    let inbox = s.view().inbox;
    assert_eq!(inbox.len(), 3);
    assert!(inbox.iter().any(
        |i| matches!(&i.source, AttentionSource::Request { request, skipped: true, .. } if request == "r2")
    ));
    let binding = ledger::Binding::of(s.pending.iter().find(|p| p.request == rid("r2")).unwrap());
    assert!(reduce(&mut s, Input::User(Intent::Review { request: rid("r2") }), now).is_empty());
    assert_eq!(s.view().approval.unwrap().request, "r2");
    assert_eq!(s.focus, Some(key("a")));
    assert_eq!(s.pending[0].since, now);
    assert_eq!(ledger::Binding::of(&s.pending[0]), binding);
    assert_eq!(s.ledger.open().count(), 3);
    assert!(s.ended.is_empty());
    assert!(reduce(&mut s, Input::User(Intent::Review { request: rid("gone") }), now).is_empty());
    visible(&mut s, Input::Tick, now + PENDING_TTL);
    assert!(
        s.view()
            .inbox
            .iter()
            .all(|i| !matches!(i.source, AttentionSource::Request { .. }))
    );
}

#[test]
fn the_inbox_lists_actions_without_success_noise_or_duplicate_connector_alerts() {
    let mut s = State::default();
    let now = Instant::now();
    working(&mut s, "quiet", now - Duration::from_secs(16 * 60));
    visible(&mut s, Input::Tick, now);
    visible(
        &mut s,
        agent(
            "failed",
            AgentEvent::StopFailed {
                error: Some("Build failed".into()),
            },
        ),
        now,
    );
    visible(&mut s, agent("done", AgentEvent::Stopped { message: None }), now);
    let failed = row("pr:me/app#12", "https://github.com/me/app/pull/12");
    let mut review = failed.clone();
    review.item = "pr:me/app#13".into();
    review.group = board::Group::ToReview;
    review.checks = None;
    let mut passing = failed.clone();
    passing.item = "pr:me/app#14".into();
    passing.checks = Some(board::Checks::Passing);
    visible(&mut s, card(vec![failed, review, passing]), now);
    visible(
        &mut s,
        alert("pr:me/app#12:ci-failed", "https://github.com/me/app/pull/12"),
        now,
    );
    visible(&mut s, alert("service:unavailable", "https://github.com"), now);
    let inbox = s.view().inbox;
    assert_eq!(inbox.len(), 5);
    assert!(inbox.iter().any(|i| i.level == Attention::Info
        && matches!(&i.source, AttentionSource::Session { session } if session.id == "quiet")));
    assert_eq!(
        inbox
            .iter()
            .filter(|i| matches!(i.source, AttentionSource::Connection { .. }))
            .count(),
        2
    );
    assert_eq!(
        inbox
            .iter()
            .filter(|i| matches!(i.source, AttentionSource::Alert { .. }))
            .count(),
        1
    );
    assert!(matches!(&inbox[0].source, AttentionSource::Session { session } if session.id == "failed"));
    assert!(inbox.windows(2).all(|w| w[0].level >= w[1].level));
    visible(
        &mut s,
        Input::Board {
            connector: "github".into(),
            rows: None,
        },
        now,
    );
    assert!(
        s.view()
            .inbox
            .iter()
            .all(|i| !matches!(i.source, AttentionSource::Connection { .. }))
    );
}

#[test]
fn going_to_a_card_in_line_brings_it_first_and_answers_nothing() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, asked("b", "q1"), now + Duration::from_secs(1));
    assert_eq!(s.view().approval.map(|a| a.request), Some("r1".into()));
    let view = s.view();
    assert!(view.sessions.iter().all(|v| v.waiting), "both cards wait");
    assert!(visible(&mut s, focus(Some("b")), now).is_empty());
    assert_eq!(s.view().approval.map(|a| a.request), Some("q1".into()));
    assert_eq!(front(&s).as_deref(), Some("b"));
    // Only the order changed: each still keeps its own deadline.
    let effects = visible(&mut s, Input::Tick, now + PENDING_TTL);
    assert_eq!(released(&effects), vec![rid("r1")]);
    assert_eq!(s.pending.len(), 1);
}

fn diffed(s: &mut State, cwd: Option<&str>, path: &str) {
    let now = Instant::now();
    let mut with = |event| {
        let Input::Agent(mut u) = agent("a", event) else {
            unreachable!()
        };
        u.cwd = cwd.map(Into::into);
        visible(s, Input::Agent(u), now);
    };
    with(edit_step("main.rs"));
    with(edited(path, false));
}

fn open_file(step: u32, file: usize) -> Input {
    Input::User(Intent::OpenFile {
        session: key("a"),
        step,
        file,
    })
}

#[test]
fn a_quick_action_opens_the_folder_or_a_changed_file_by_absolute_path() {
    let mut s = State::default();
    diffed(&mut s, Some("/w"), "/w/src/main.rs");
    let folder = Input::User(Intent::OpenFolder { session: key("a") });
    assert_eq!(
        visible(&mut s, folder, Instant::now()),
        vec![Effect::OpenFolder("/w".into())]
    );
    assert_eq!(
        visible(&mut s, open_file(1, 0), Instant::now()),
        vec![Effect::OpenFile {
            path: "/w/src/main.rs".into(),
            line: Some(3)
        }]
    );
    // Past the hunk's leading context, at the first changed line.
    let mut s2 = State::default();
    let now = Instant::now();
    visible(&mut s2, agent("a", edit_step("main.rs")), now);
    let mut with_context = edited("/w/src/main.rs", false);
    if let AgentEvent::ToolFinished { diff: Some(d), .. } = &mut with_context {
        d.files[0].hunks[0]
            .lines
            .splice(0..0, [" x".to_string(), " y".to_string()]);
    }
    visible(&mut s2, agent("a", with_context), now);
    assert_eq!(
        visible(&mut s2, open_file(1, 0), now),
        vec![Effect::OpenFile {
            path: "/w/src/main.rs".into(),
            line: Some(5)
        }]
    );
    // No such step or file, or another session: nothing.
    for input in [
        open_file(2, 0),
        open_file(1, 1),
        Input::User(Intent::OpenFolder { session: key("gone") }),
    ] {
        assert!(visible(&mut s, input, Instant::now()).is_empty());
    }

    // A file named from the project's folder is found in it.
    let mut s = State::default();
    diffed(&mut s, Some("/w/"), "src/main.rs");
    assert_eq!(
        visible(&mut s, open_file(1, 0), Instant::now()),
        vec![Effect::OpenFile {
            path: "/w/src/main.rs".into(),
            line: Some(3)
        }]
    );
    // With no absolute folder to start from, a relative path opens nothing: it could be read as
    // an option (`-x`) or from the app's own folder.
    let mut s = State::default();
    diffed(&mut s, Some("w"), "-x/main.rs");
    assert!(visible(&mut s, open_file(1, 0), Instant::now()).is_empty());
    let folder = Input::User(Intent::OpenFolder { session: key("a") });
    assert!(visible(&mut s, folder, Instant::now()).is_empty());
}

#[test]
fn open_terminal_raises_a_window_on_kde_with_the_agents_process() {
    let mut s = State::default();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), Instant::now());
    assert!(!session_view(&s, "a").raise, "no desktop said");
    let Input::Agent(mut u) = agent("a", AgentEvent::PromptSubmitted) else {
        unreachable!()
    };
    u.terminal.env.insert("XDG_CURRENT_DESKTOP".into(), "KDE".into());
    visible(&mut s, Input::Agent(u.clone()), Instant::now());
    assert!(session_view(&s, "a").raise);
    u.terminal.pid = None;
    u.terminal
        .env
        .insert("XDG_CURRENT_DESKTOP".into(), "GNOME".into());
    visible(&mut s, Input::Agent(u.clone()), Instant::now());
    assert!(!session_view(&s, "a").raise);
    // A multiplexer's pane is brought forward on any desktop.
    u.terminal.env.insert("TMUX_PANE".into(), "%3".into());
    visible(&mut s, Input::Agent(u), Instant::now());
    assert!(session_view(&s, "a").raise);
}

#[test]
fn open_terminal_raises_a_window_in_any_x11_session_but_promises_no_wayland_one() {
    let raise_with = |pid: Option<u32>, vars: &[(&str, &str)]| {
        let mut s = State::default();
        let Input::Agent(mut u) = agent("a", AgentEvent::PromptSubmitted) else {
            unreachable!()
        };
        u.terminal.pid = pid;
        u.terminal.env = vars.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        visible(&mut s, Input::Agent(u), Instant::now());
        session_view(&s, "a").raise
    };
    let pid = Some(4242);
    let xfce = [
        ("XDG_CURRENT_DESKTOP", "XFCE"),
        ("XDG_SESSION_TYPE", "x11"),
        ("DISPLAY", ":0"),
    ];
    assert!(raise_with(pid, &xfce));
    assert!(
        raise_with(pid, &[("DISPLAY", ":0")]),
        "an X11 session that sets no type"
    );
    let plasma = [("XDG_CURRENT_DESKTOP", "KDE"), ("XDG_SESSION_TYPE", "wayland")];
    assert!(raise_with(pid, &plasma));
    // XWayland's DISPLAY is not enough on GNOME or wlroots: native windows can't be raised.
    let gnome = [
        ("XDG_CURRENT_DESKTOP", "ubuntu:GNOME"),
        ("XDG_SESSION_TYPE", "wayland"),
        ("WAYLAND_DISPLAY", "wayland-0"),
        ("DISPLAY", ":0"),
    ];
    assert!(!raise_with(pid, &gnome));
    assert!(!raise_with(None, &xfce), "no process to look for");
    // kitty is reached only through its remote control socket.
    assert!(!raise_with(None, &[("KITTY_WINDOW_ID", "3")]));
    let kitty = [("KITTY_WINDOW_ID", "3"), ("KITTY_LISTEN_ON", "unix:/tmp/kitty")];
    assert!(raise_with(None, &kitty));
    assert!(!raise_with(None, &[("WEZTERM_PANE", "17")]));
    let wezterm = [
        ("WEZTERM_PANE", "17"),
        ("WEZTERM_UNIX_SOCKET", "/run/user/1000/wezterm/gui-sock-42"),
    ];
    assert!(raise_with(None, &wezterm));
    for socket in ["", "relative", "tcp:localhost:5000", "/tmp/bad\npath"] {
        assert!(!raise_with(
            None,
            &[("WEZTERM_PANE", "17"), ("WEZTERM_UNIX_SOCKET", socket)]
        ));
    }
}

#[test]
fn focusing_parallel_work_can_still_show_its_waiting_card() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, requested("b", "r2"), now + Duration::from_secs(1));
    // Parallel work does not hide b's unanswered permission.
    let step = AgentEvent::ToolStarted(Step {
        activity: Activity::Read,
        tool: "Read".into(),
        detail: None,
    });
    visible(&mut s, from_subagent("b", "s1", step), now);
    assert_eq!(s.pending.len(), 2);
    assert!(session_view(&s, "b").waiting);
    visible(&mut s, focus(Some("b")), now);
    let shown = s.view();
    assert_eq!(shown.approval.map(|a| a.request), Some("r2".into()));
    assert!(
        shown.sessions.iter().any(|v| v.card),
        "the waiting card still has its host"
    );
}

fn three(s: &mut State, now: Instant) {
    for (i, id) in ["a", "b", "c"].into_iter().enumerate() {
        visible(
            s,
            agent(id, AgentEvent::SessionStarted),
            now + Duration::from_secs(i as u64),
        );
    }
}

#[test]
fn next_and_previous_walk_the_view_order_and_wrap() {
    let mut s = State::default();
    let now = Instant::now();
    let next = || Input::User(Intent::FocusNext);
    let previous = || Input::User(Intent::FocusPrevious);
    // Nobody there: nothing to move.
    assert!(visible(&mut s, next(), now).is_empty());
    assert_eq!(s.focus, None);
    three(&mut s, now);
    assert_eq!(front(&s).as_deref(), Some("a"));
    let mut walked = Vec::new();
    for _ in 0..4 {
        visible(&mut s, next(), now);
        walked.push(front(&s).unwrap());
    }
    assert_eq!(walked, ["b", "c", "a", "b"]);
    let mut walked = Vec::new();
    for _ in 0..3 {
        visible(&mut s, previous(), now);
        walked.push(front(&s).unwrap());
    }
    assert_eq!(walked, ["a", "c", "b"]);
    // The focused session leaves: the walk goes on from core's front again.
    visible(&mut s, agent("b", AgentEvent::SessionEnded), now);
    assert_eq!(s.focus, None);
    visible(&mut s, next(), now);
    assert_eq!(front(&s).as_deref(), Some("c"));
}

#[test]
fn next_starts_from_the_session_in_front() {
    let mut s = State::default();
    let now = Instant::now();
    three(&mut s, now);
    // Nothing chosen, "a" (the first) is in front, even with "b" at work: next goes on from it.
    visible(&mut s, agent("b", AgentEvent::PromptSubmitted), now);
    visible(&mut s, Input::User(Intent::FocusNext), now);
    assert_eq!(front(&s).as_deref(), Some("b"));
}

#[test]
fn next_walks_behind_a_waiting_card() {
    let mut s = State::default();
    let now = Instant::now();
    three(&mut s, now);
    visible(&mut s, requested("b", "r1"), now);
    visible(&mut s, Input::User(Intent::FocusNext), now);
    assert_eq!(front(&s).as_deref(), Some("b"), "the card stays in front");
    assert_eq!(s.focus, Some(key("c")));
    visible(&mut s, Input::User(Intent::FocusNext), now);
    assert_eq!(
        s.focus,
        Some(key("a")),
        "each press moves on, not back to the card"
    );
    assert_eq!(s.pending.len(), 1);
    visible(&mut s, decide("r1", Decision::Deny), now);
    assert_eq!(front(&s).as_deref(), Some("a"));
}

// ── Desktop notifications ────────────────────────────────────────────────────

use notify::{Change, Kind, Notifier, Prefs};

const ON: Prefs = Prefs { on: true };

/// An empty state in this preset.
fn in_preset(presence: Presence) -> State {
    State {
        presence,
        ..State::default()
    }
}

/// What each change does, as (session, kind) for a show and (session, None) for a withdrawal.
fn notes(changes: Vec<Change>) -> Vec<(String, Option<Kind>)> {
    changes
        .into_iter()
        .map(|c| match c {
            Change::Show { session, notice } => (session.session_id, Some(notice.kind)),
            Change::Withdraw { session } => (session.session_id, None),
        })
        .collect()
}

#[test]
fn a_card_notifies_at_once_by_the_panel() {
    let now = Instant::now();
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    visible(&mut s, requested("a", "r1"), now);
    let shown = n.update(&s, ON);
    let Some(Change::Show { notice, .. }) = shown.first() else {
        panic!("no notification");
    };
    assert_eq!(notice.title, "vults needs you");
    assert_eq!(notice.body, "Bash · cargo test");
    assert!(n.update(&s, ON).is_empty(), "one per event");
    // Answered: it goes.
    visible(&mut s, decide("r1", Decision::Allow), now);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), None)]);
}

#[test]
fn at_the_top_of_the_screen_nothing_goes_to_the_desktop() {
    let t = Instant::now();
    for presence in [Presence::Island, Presence::Quiet] {
        let mut s = in_preset(presence);
        let mut n = Notifier::default();
        visible(&mut s, requested("a", "r1"), t);
        visible(&mut s, agent("b", AgentEvent::Stopped { message: None }), t);
        visible(&mut s, agent("c", AgentEvent::StopFailed { error: None }), t);
        working(&mut s, "d", t);
        // A card waiting to its end, a bird quiet for long: the island says it, with its sounds.
        visible(&mut s, Input::Tick, t + Duration::from_secs(100));
        visible(&mut s, Input::Tick, t + 15 * MIN);
        assert!(n.update(&s, ON).is_empty(), "{presence:?}");
    }
    // Shown by the panel, then withdrawn when the island comes back to the top.
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    visible(&mut s, requested("a", "r1"), t);
    assert_eq!(n.update(&s, ON).len(), 1);
    visible(&mut s, Input::SetPresence(Presence::Island), t);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), None)]);
}

#[test]
fn a_specialists_end_notifies_unless_its_chat_is_in_view() {
    let now = Instant::now();
    let run = || specialist::key(&reviewer()).session_id;
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    specialist_said(&mut s, specialist::Event::Started, now);
    assert!(n.update(&s, ON).is_empty(), "a run at work is no news");
    specialist_said(&mut s, specialist::Event::Ended(specialist::End::Done), now);
    let shown = n.update(&s, ON);
    let Some(Change::Show { notice, .. }) = shown.first() else {
        panic!("no notification");
    };
    assert_eq!(
        (notice.kind, notice.title.as_str()),
        (Kind::Finished, "Reviewer finished")
    );
    // The bird leaves after its pose; the notification stays until the chat is seen.
    visible(&mut s, Input::Tick, now + specialist::DONE_FOR);
    assert!(s.sessions.is_empty());
    assert!(n.update(&s, ON).is_empty(), "still shown");
    visible(
        &mut s,
        Input::User(Intent::SpecialistShown {
            window: "island".into(),
            profile: Some("custom-3".into()),
        }),
        now,
    );
    assert_eq!(
        notes(n.update(&s, ON)),
        vec![(run(), None)],
        "its chat opened: withdrawn"
    );

    // A failure with its chat in view tells nothing; out of view, it does.
    specialist_said(&mut s, specialist::Event::Started, now);
    specialist_said(
        &mut s,
        specialist::Event::Ended(specialist::End::Failed(None)),
        now,
    );
    assert!(n.update(&s, ON).is_empty(), "the user is looking at it");
    visible(
        &mut s,
        Input::User(Intent::SpecialistShown {
            window: "island".into(),
            profile: None,
        }),
        now,
    );
    specialist_said(&mut s, specialist::Event::Started, now);
    specialist_said(
        &mut s,
        specialist::Event::Ended(specialist::End::Failed(None)),
        now,
    );
    assert_eq!(notes(n.update(&s, ON)), vec![(run(), Some(Kind::Failed))]);
}

#[test]
fn one_notification_per_session_replaced_and_withdrawn() {
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    assert!(n.update(&s, ON).is_empty(), "work is not news");
    let stopped = AgentEvent::Stopped {
        message: Some("All   tests\npass.".into()),
    };
    visible(&mut s, agent("a", stopped), now);
    let shown = n.update(&s, ON);
    let [Change::Show { notice, .. }] = shown.as_slice() else {
        panic!("{shown:?}");
    };
    assert_eq!(
        (notice.kind, notice.title.as_str(), notice.body.as_str()),
        (Kind::Finished, "vults finished", "All tests pass.")
    );
    // Back at work: the old news goes.
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), None)]);
    // A card, then a failure: each replaces the session's one notification.
    visible(&mut s, requested("a", "r1"), now);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), Some(Kind::NeedsYou))]);
    visible(&mut s, decide("r1", Decision::Allow), now);
    let failed = AgentEvent::StopFailed {
        error: Some("overloaded".into()),
    };
    visible(&mut s, agent("a", failed), now);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), Some(Kind::Failed))]);
    // The session leaves: so does its notification.
    visible(&mut s, agent("a", AgentEvent::SessionEnded), now);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), None)]);
}

#[test]
fn turning_notifications_off_withdraws_them_and_shows_nothing() {
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, agent("b", AgentEvent::StopFailed { error: None }), now);
    assert_eq!(n.update(&s, ON).len(), 2);
    let off = Prefs { on: false };
    assert_eq!(
        notes(n.update(&s, off)),
        vec![("a".into(), None), ("b".into(), None)]
    );
    visible(&mut s, requested("c", "r2"), now);
    assert!(n.update(&s, off).is_empty());
}

#[test]
fn news_from_while_paused_is_not_raised_on_resume() {
    let mut s = in_preset(Presence::Paused);
    let mut n = Notifier::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), now);
    assert!(n.update(&s, ON).is_empty(), "paused: nothing");
    visible(&mut s, Input::SetPresence(Presence::Panel), now);
    assert!(
        n.update(&s, ON).is_empty(),
        "old news stays quiet after the pause"
    );
    // Something new after it does notify.
    visible(&mut s, agent("a", AgentEvent::StopFailed { error: None }), now);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), Some(Kind::Failed))]);
    // The same with notifications switched off and on again.
    let off = Prefs { on: false };
    visible(&mut s, agent("b", AgentEvent::Stopped { message: None }), now);
    n.update(&s, off);
    assert!(
        n.update(&s, ON)
            .iter()
            .all(|c| !matches!(c, Change::Show { session, .. } if session.session_id == "b"))
    );
}

#[test]
fn a_long_note_is_cut_and_a_session_without_a_folder_is_named_by_its_agent() {
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    let now = Instant::now();
    let stopped = AgentEvent::Stopped {
        message: Some("word ".repeat(100)),
    };
    let Input::Agent(mut update) = agent("a", stopped) else {
        unreachable!()
    };
    update.cwd = None;
    visible(&mut s, Input::Agent(update), now);
    let shown = n.update(&s, ON);
    let [Change::Show { notice, .. }] = shown.as_slice() else {
        panic!("{shown:?}");
    };
    assert_eq!(notice.title, "Claude Code finished");
    assert_eq!(notice.body.chars().count(), 160);
    assert!(notice.body.ends_with('…'));
}

#[test]
fn a_notification_can_only_bring_the_card_up() {
    // Its one action is a quiet intent (rule 2): it puts the session in front, nothing more.
    let open = notify::open(&key("a"));
    assert!(quiet_index(&open).is_some(), "{open:?} may answer a card");
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, asked("b", "q1"), now);
    for session in ["a", "b", "gone"] {
        let effects = visible(&mut s, Input::User(notify::open(&key(session))), now);
        assert!(effects.is_empty(), "{effects:?}");
    }
    assert_eq!(s.pending.len(), 2, "both cards still wait");
}

// ── Presence presets (ADR 0006) ──────────────────────────────────────────────

fn acked(effects: &[Effect]) -> Vec<RequestId> {
    effects
        .iter()
        .filter_map(|e| match e {
            Effect::AckPermission(r) => Some(r.clone()),
            _ => None,
        })
        .collect()
}

fn released(effects: &[Effect]) -> Vec<RequestId> {
    effects
        .iter()
        .filter_map(|e| match e {
            Effect::ReleasePermission(r) => Some(r.clone()),
            _ => None,
        })
        .collect()
}

/// Every acknowledged card not yet answered or released waits in the line, and the first in
/// line is the island's card, its session's `card` set: the island opens on it in every preset
/// that acknowledges.
fn every_acked_card_has_its_host(s: &State, effects: &[Effect]) {
    let gone: Vec<&RequestId> = effects
        .iter()
        .filter_map(|e| match e {
            Effect::ReleasePermission(r) | Effect::RespondPermission { request: r, .. } => Some(r),
            _ => None,
        })
        .collect();
    let acked = acked(effects);
    let open: Vec<&RequestId> = acked.iter().filter(|r| !gone.contains(r)).collect();
    for r in &open {
        assert!(
            s.pending.iter().any(|p| &p.request == *r),
            "{r:?} waits for nobody"
        );
    }
    let view = s.view();
    match open.first() {
        Some(first) => {
            let card = view
                .approval
                .as_ref()
                .expect("an acknowledged card on the island");
            assert_eq!(&card.request, &first.0);
            assert!(view.sessions.iter().any(|v| v.card && v.id == card.session));
        }
        None => assert_eq!(view.approval, None),
    }
}

fn working(s: &mut State, id: &str, at: Instant) {
    let run = AgentEvent::ToolStarted(Step {
        activity: Activity::Run,
        tool: "Bash".into(),
        detail: Some("make".into()),
    });
    visible(s, agent(id, run), at);
}

fn silent_at(s: &mut State, id: &str, at: Instant) -> Option<silence::Silence> {
    visible(s, Input::Tick, at);
    session_view(s, id).silent
}

fn hush(id: &str, hush: silence::Hush) -> Input {
    Input::User(Intent::Hush {
        session: key(id),
        hush,
    })
}

const MIN: Duration = Duration::from_secs(60);

#[test]
fn a_working_bird_goes_quiet_at_5_minutes_and_loud_at_15() {
    use silence::Silence::{Loud, Quiet};
    let mut s = State::default();
    let t = Instant::now();
    working(&mut s, "a", t);
    visible(&mut s, agent("b", AgentEvent::PromptSubmitted), t);
    assert_eq!(silent_at(&mut s, "a", t + 4 * MIN), None);
    assert_eq!(silent_at(&mut s, "a", t + 5 * MIN), Some(Quiet));
    assert_eq!(silent_at(&mut s, "a", t + 15 * MIN), Some(Loud));
    // Loud, it is worth a glance on every surface (the widget, the tray), as a rate limit is.
    assert_eq!(session_view(&s, "a").attention, Attention::Info);
    assert_eq!(s.view().attention, Attention::Info);
    // Thinking (a long reply) is not a stuck tool.
    assert_eq!(session_view(&s, "b").silent, None);
    // Any news and the flag goes.
    working(&mut s, "a", t + 16 * MIN);
    assert_eq!(session_view(&s, "a").silent, None);
    assert_eq!(silent_at(&mut s, "a", t + 20 * MIN), None);
}

#[test]
fn snooze_keep_going_and_dismiss_only_change_the_flag() {
    use silence::Hush::{Dismiss, KeepGoing, Snooze};
    use silence::Silence::{Loud, Quiet};
    let mut s = State::default();
    let t = Instant::now();
    working(&mut s, "a", t);
    assert_eq!(silent_at(&mut s, "a", t + 15 * MIN), Some(Loud));
    // Snoozed: gone for 15 minutes, then back as it is.
    assert!(visible(&mut s, hush("a", Snooze), t + 15 * MIN).is_empty());
    assert_eq!(session_view(&s, "a").silent, None);
    assert_eq!(silent_at(&mut s, "a", t + 29 * MIN), None);
    assert_eq!(silent_at(&mut s, "a", t + 30 * MIN), Some(Loud));
    // Keep going: nothing for 30 minutes, then the ladder again. The bird stays on the wire
    // meanwhile, past the silent session's 30 minutes.
    assert!(visible(&mut s, hush("a", KeepGoing), t + 30 * MIN).is_empty());
    assert_eq!(silent_at(&mut s, "a", t + 59 * MIN), None);
    assert_eq!(silent_at(&mut s, "a", t + 60 * MIN), Some(Quiet));
    assert_eq!(silent_at(&mut s, "a", t + 70 * MIN), Some(Loud));
    // Dismissed: not again in this run, however long.
    assert!(visible(&mut s, hush("a", Dismiss), t + 70 * MIN).is_empty());
    assert_eq!(silent_at(&mut s, "a", t + 80 * MIN), None);
    working(&mut s, "a", t + 81 * MIN);
    assert_eq!(silent_at(&mut s, "a", t + 90 * MIN), None, "same run");
    // A new prompt is a new run: it is watched again.
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), t + 91 * MIN);
    working(&mut s, "a", t + 91 * MIN);
    assert_eq!(silent_at(&mut s, "a", t + 96 * MIN), Some(Quiet));
}

#[test]
fn a_loud_bird_notifies_once_unless_its_project_is_muted() {
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    let t = Instant::now();
    working(&mut s, "a", t);
    visible(&mut s, Input::Tick, t + 5 * MIN);
    assert!(n.update(&s, ON).is_empty(), "quiet is only shown");
    visible(&mut s, Input::Tick, t + 15 * MIN);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), Some(Kind::Silent))]);
    assert!(n.update(&s, ON).is_empty(), "once");
    // Snoozed, the notification goes with the flag.
    visible(&mut s, hush("a", silence::Hush::Snooze), t + 16 * MIN);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), None)]);
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    working(&mut s, "a", t);
    visible(&mut s, pref("a", ProjectPref::Mute, true), t);
    visible(&mut s, Input::Tick, t + 15 * MIN);
    assert!(n.update(&s, ON).is_empty());
}

#[test]
fn a_waiting_card_opens_the_island_then_sounds_again_slowly() {
    use notify::{REMIND_EVERY, REMIND_FROM, ladder, reminders};
    let secs = Duration::from_secs;
    assert_eq!(reminders(secs(44)), 0);
    assert_eq!(reminders(REMIND_FROM), 1);
    assert_eq!(reminders(REMIND_FROM + REMIND_EVERY), 2);
    // The app wakes the core at each step, all within the card's life.
    assert_eq!(ladder(), vec![secs(45), secs(75), secs(105)]);

    let mut s = State::default();
    let mut n = Notifier::default();
    let t = Instant::now();
    visible(&mut s, requested("a", "r1"), t);
    let step = |s: &mut State, at| {
        visible(s, Input::Tick, t + at);
        s.view().approval.map(|a| a.reminders)
    };
    assert_eq!(step(&mut s, secs(1)), Some(0), "the island opens with its sound");
    assert!(n.update(&s, ON).is_empty());
    assert_eq!(step(&mut s, secs(20)), Some(0));
    assert!(n.update(&s, ON).is_empty(), "the island has it: no notification");
    assert_eq!(step(&mut s, secs(45)), Some(1), "then a sound again");
    assert_eq!(step(&mut s, secs(75)), Some(2));
    assert_eq!(step(&mut s, secs(105)), Some(3));
}

#[test]
fn do_not_disturb_silences_notifications_for_a_while_and_cards_still_show() {
    let secs = Duration::from_secs;
    for presence in Presence::ALL {
        let mut s = in_preset(presence);
        let mut n = Notifier::default();
        let t = Instant::now();
        visible(&mut s, Input::SetDnd(Some(t + secs(60))), t);
        assert!(s.view().dnd);
        let mut effects = visible(&mut s, agent("b", AgentEvent::Stopped { message: None }), t);
        effects.extend(visible(&mut s, requested("a", "r1"), t));
        effects.extend(visible(&mut s, Input::Tick, t + secs(30)));
        // The card still has its host and its notification; the news at rest waits.
        every_acked_card_has_its_host(&s, &effects);
        let shown = notes(n.update(&s, ON));
        // Only by the panel does a card notify; at the top the island shows it.
        let card = if presence == Presence::Panel {
            vec![("a".to_string(), Some(Kind::NeedsYou))]
        } else {
            vec![]
        };
        assert_eq!(shown, card, "{presence:?}");
        // It ends by itself: what finished meanwhile is old news, the card still waiting is not.
        visible(&mut s, Input::Tick, t + secs(60));
        assert!(!s.view().dnd);
        assert!(n.update(&s, ON).is_empty(), "{presence:?}");
        assert_eq!(s.pending.len(), usize::from(presence != Presence::Paused));
    }
    // A time already past is no do not disturb at all.
    let mut s = State::default();
    let t = Instant::now();
    visible(&mut s, Input::SetDnd(Some(t)), t + secs(1));
    assert!(!s.view().dnd);
}

fn lock(locked: bool, missed: &[&str]) -> Input {
    Input::Locked {
        locked,
        missed: missed.iter().map(|id| key(id)).collect(),
    }
}

#[test]
fn back_from_a_locked_screen_a_digest_tells_what_happened_once() {
    let mut s = State::default();
    let t = Instant::now();
    for id in ["a", "b", "c"] {
        working(&mut s, id, t);
    }
    visible(&mut s, lock(true, &[]), t);
    assert!(s.view().locked);
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), t + MIN);
    visible(&mut s, agent("b", AgentEvent::Stopped { message: None }), t + MIN);
    visible(
        &mut s,
        agent("c", AgentEvent::StopFailed { error: None }),
        t + MIN,
    );
    visible(&mut s, requested("d", "r1"), t + 2 * MIN);
    visible(&mut s, lock(false, &[]), t + 14 * MIN);
    let view = s.view();
    assert!(!view.locked);
    let digest = view.digest.expect("a digest");
    assert_eq!(
        digest.text,
        "While you were away: 2 finished, 1 failed, 1 waits for you for 12 min."
    );
    assert_eq!((digest.finished, digest.failed, digest.waiting), (2, 1, 1));
    // Dismissed, it goes; it never answers the card.
    assert!(visible(&mut s, Input::User(Intent::DismissDigest), t + 15 * MIN).is_empty());
    assert!(s.view().digest.is_none());
    assert_eq!(s.pending.len(), 1);
    // A card already waiting before the lock is not news on return; nothing else happened.
    visible(&mut s, lock(true, &[]), t + 15 * MIN);
    visible(&mut s, lock(false, &[]), t + 16 * MIN);
    assert!(s.view().digest.is_none());
    // Nothing happened (the card answered): no digest. A new one has a new seq.
    visible(&mut s, decide("r1", Decision::Deny), t + 15 * MIN);
    visible(&mut s, lock(true, &[]), t + 16 * MIN);
    visible(&mut s, lock(false, &[]), t + 17 * MIN);
    assert!(s.view().digest.is_none());
    visible(&mut s, lock(true, &[]), t + 18 * MIN);
    visible(
        &mut s,
        agent("a", AgentEvent::StopFailed { error: None }),
        t + 19 * MIN,
    );
    visible(&mut s, lock(false, &[]), t + 20 * MIN);
    let again = s.view().digest.expect("a digest");
    assert!(again.seq > digest.seq);
    assert_eq!(
        (again.finished, again.failed),
        (0, 1),
        "a later end replaces the earlier"
    );
}

#[test]
fn news_the_notifications_held_back_and_a_pause_join_the_digest() {
    let mut s = State::default();
    let t = Instant::now();
    working(&mut s, "a", t);
    working(&mut s, "b", t);
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), t);
    // Held back before the lock (notifications off, the user there): not news on return.
    visible(&mut s, lock(true, &[]), t + MIN);
    visible(&mut s, lock(false, &["a", "gone"]), t + 2 * MIN);
    assert!(s.view().digest.is_none(), "old news is not told again");
    // A muted project's end is not told either.
    visible(&mut s, in_project("m", "muted"), t);
    visible(&mut s, pref("m", ProjectPref::Mute, true), t);
    visible(&mut s, lock(true, &[]), t + 2 * MIN);
    visible(
        &mut s,
        in_project_event("m", "muted", AgentEvent::Stopped { message: None }),
        t + 3 * MIN,
    );
    visible(&mut s, lock(false, &["m"]), t + 4 * MIN);
    assert!(s.view().digest.is_none());
    // A pause is away too.
    visible(&mut s, Input::SetPresence(Presence::Paused), t + 5 * MIN);
    visible(
        &mut s,
        agent("b", AgentEvent::StopFailed { error: None }),
        t + 6 * MIN,
    );
    // Unlocked while still paused: the digest waits for the pause to end.
    visible(&mut s, lock(true, &[]), t + 7 * MIN);
    visible(&mut s, lock(false, &[]), t + 8 * MIN);
    assert!(s.view().digest.is_none());
    visible(&mut s, Input::SetPresence(Presence::Island), t + 9 * MIN);
    assert_eq!(
        s.view().digest.map(|d| d.text).as_deref(),
        Some("While you were away: 1 failed.")
    );
}

#[test]
fn the_digest_is_one_whole_sentence_per_case() {
    use away::Digest;
    let d = |finished, failed, waiting| Digest {
        seq: 1,
        finished,
        failed,
        waiting,
        waited: Duration::from_secs(5 * 60),
        speak: true,
    };
    let say = |d: Digest| i18n::digest(i18n::Lang::En, &d);
    assert_eq!(say(d(1, 0, 0)), "While you were away: 1 finished.");
    assert_eq!(say(d(0, 2, 0)), "While you were away: 2 failed.");
    assert_eq!(say(d(0, 0, 1)), "While you were away: 1 waits for you for 5 min.");
    assert_eq!(
        say(d(3, 1, 2)),
        "While you were away: 3 finished, 1 failed, 2 wait for you, the first for 5 min."
    );
}

fn pref(session: &str, pref: ProjectPref, on: bool) -> Input {
    Input::User(Intent::SetProjectPref {
        session: key(session),
        pref,
        on,
    })
}

#[test]
fn a_hidden_or_muted_project_still_shows_its_card_in_every_preset() {
    for presence in Presence::ALL {
        let mut s = in_preset(presence);
        let now = Instant::now();
        visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
        visible(&mut s, pref("a", ProjectPref::Hide, true), now);
        visible(&mut s, pref("a", ProjectPref::Mute, true), now);
        assert!(s.view().sessions.is_empty(), "hidden at rest");
        let effects = visible(&mut s, requested("a", "r1"), now);
        every_acked_card_has_its_host(&s, &effects);
        if presence != Presence::Paused {
            assert!(session_view(&s, "a").muted);
        }
        // Answered, it hides again.
        visible(&mut s, decide("r1", Decision::Allow), now);
        assert!(s.view().sessions.is_empty());
    }
}

#[test]
fn project_prefs_are_kept_by_folder_and_saved() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(&mut s, in_project("b", "site"), now + Duration::from_secs(1));
    let effects = visible(&mut s, pref("b", ProjectPref::Pin, true), now);
    let pinned = ProjectPrefs {
        pin: true,
        ..Default::default()
    };
    assert_eq!(
        effects,
        vec![Effect::SaveProjects(BTreeMap::from([(
            ProjectKey::local("/home/me/site"),
            pinned
        )]))]
    );
    // Pinned first, though it came later.
    let order: Vec<String> = s.view().sessions.iter().map(|v| v.id.clone()).collect();
    assert_eq!(order, vec!["b", "a"]);
    assert!(session_view(&s, "b").pinned);
    // A new session of the same folder is pinned too: the choice is the project's.
    visible(&mut s, in_project("c", "site"), now);
    assert!(session_view(&s, "c").pinned);
    // Every choice off: the project is forgotten.
    let effects = visible(&mut s, pref("b", ProjectPref::Pin, false), now);
    assert_eq!(effects, vec![Effect::SaveProjects(BTreeMap::new())]);
    // Hiding the session in front gives the front back.
    visible(&mut s, focus(Some("a")), now);
    visible(&mut s, pref("a", ProjectPref::Hide, true), now);
    assert_eq!(s.focus, None);
    assert!(s.view().sessions.iter().all(|v| v.id != "a"));
    // The settings bring a project back, through core, which saves it.
    let effects = visible(
        &mut s,
        Input::SetProject {
            machine: MachineId::local(),
            cwd: "/home/me/vults".into(),
            prefs: ProjectPrefs::default(),
        },
        now,
    );
    assert_eq!(effects, vec![Effect::SaveProjects(BTreeMap::new())]);
    assert!(s.view().sessions.iter().any(|v| v.id == "a"));
}

#[test]
fn a_muted_or_hidden_project_notifies_only_its_card() {
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), now);
    visible(&mut s, pref("a", ProjectPref::Mute, true), now);
    assert!(n.update(&s, ON).is_empty());
    visible(&mut s, requested("a", "r1"), now);
    assert_eq!(
        notes(n.update(&s, ON)),
        vec![("a".into(), Some(Kind::NeedsYou))],
        "its card is still news (ADR 0006)"
    );
    let mut s = in_preset(Presence::Panel);
    let mut n = Notifier::default();
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), now);
    visible(&mut s, pref("a", ProjectPref::Hide, true), now);
    assert!(n.update(&s, ON).is_empty());
    visible(&mut s, requested("a", "r1"), now);
    assert_eq!(notes(n.update(&s, ON)), vec![("a".into(), Some(Kind::NeedsYou))]);
}

#[test]
fn in_every_preset_an_acknowledged_card_has_its_host_and_paused_never_acknowledges() {
    let rule = Rule {
        machine: MachineId::local(),
        agent: AgentKind::Claude,
        cwd: "/home/me/vults".into(),
        tool: "Bash".into(),
        target: "Bash · cargo test".into(),
    };
    for from in Presence::ALL {
        for to in Presence::ALL {
            let mut s = in_preset(from);
            let now = Instant::now();
            let mut effects = visible(&mut s, requested("a", "r1"), now);
            effects.extend(visible(&mut s, asked("b", "q1"), now));
            if from == Presence::Paused {
                assert!(acked(&effects).is_empty(), "paused acknowledged {effects:?}");
                assert_eq!(
                    released(&effects),
                    vec![rid("r1"), rid("q1")],
                    "the terminal asks at once"
                );
                // The agent waits on its terminal: the session says so, with no card.
                assert_eq!(session_view(&s, "a").status, Status::Approval);
            } else {
                assert_eq!(acked(&effects), vec![rid("r1"), rid("q1")], "{from:?}");
            }
            every_acked_card_has_its_host(&s, &effects);
            // Switching keeps every acknowledged card on the island, or (paused) sends it on.
            effects.extend(visible(&mut s, Input::SetPresence(to), now));
            if to == Presence::Paused {
                assert!(s.pending.is_empty(), "{from:?} to paused kept a card waiting");
            }
            every_acked_card_has_its_host(&s, &effects);
            // A new request, one a rule answers included, is acknowledged only when not paused.
            visible(&mut s, Input::SetRules(vec![rule.clone()]), now);
            for request in [requested("c", "r2"), requested("a", "r3")] {
                let more = visible(&mut s, request, now);
                assert_eq!(
                    acked(&more).is_empty(),
                    to == Presence::Paused,
                    "{to:?}: {more:?}"
                );
                effects.extend(more);
            }
            every_acked_card_has_its_host(&s, &effects);
        }
    }
}

#[test]
fn pausing_sends_the_waiting_cards_to_the_terminal_as_released() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, asked("b", "q1"), now);
    let effects = visible(&mut s, Input::SetPresence(Presence::Paused), now);
    assert_eq!(released(&effects), vec![rid("r1"), rid("q1")]);
    assert_eq!(
        outcomes(&s),
        vec![("q1".into(), Outcome::Released), ("r1".into(), Outcome::Released)]
    );
    // Each agent asks in its terminal now, as one asking while paused does.
    assert_eq!(session_view(&s, "a").status, Status::Approval);
    assert_eq!(session_view(&s, "b").status, Status::Question);
    // Back from the pause: the next card is the island's again.
    visible(&mut s, Input::SetPresence(Presence::Quiet), now);
    assert_eq!(
        acked(&visible(&mut s, requested("a", "r2"), now)),
        vec![rid("r2")]
    );
}

#[test]
fn paused_shows_no_notification_and_quiet_waits_like_the_island() {
    let now = Instant::now();
    let mut s = in_preset(Presence::Paused);
    let mut n = Notifier::default();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, agent("b", AgentEvent::Stopped { message: None }), now);
    assert!(n.update(&s, ON).is_empty());
    // Unpaused, what finished meanwhile is old news: no late notification (the away digest, C5,
    // is where it belongs).
    visible(&mut s, Input::SetPresence(Presence::Quiet), now);
    assert!(n.update(&s, ON).is_empty());
}

// ── Turns (docs/guide/activity.md) ─────────────────────────────────────

fn turns_of(effects: &[Effect]) -> Vec<&turns::Turn> {
    effects
        .iter()
        .filter_map(|e| match e {
            Effect::Turn(t) => Some(t),
            _ => None,
        })
        .collect()
}

fn run_step(command: &str) -> AgentEvent {
    AgentEvent::ToolStarted(Step {
        activity: Activity::Run,
        tool: "Bash".into(),
        detail: Some(command.into()),
    })
}

#[test]
fn quitting_keeps_each_running_turn_at_its_last_event() {
    let mut s = State::default();
    let t0 = Instant::now();
    let at = |secs| t0 + Duration::from_secs(secs);
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), t0);
    visible(&mut s, agent("a", run_step("cargo test")), at(30));
    visible(&mut s, agent("b", AgentEvent::SessionStarted), at(31));
    let effects = reduce(&mut s, Input::Closing, at(90));
    let kept = turns_of(&effects);
    assert_eq!(kept.len(), 1, "only a running turn, not an idle session");
    assert_eq!(
        (kept[0].secs, kept[0].ago, kept[0].commands),
        (30, Duration::from_secs(60), 1)
    );
    assert!(
        turns_of(&reduce(&mut s, Input::Closing, at(91))).is_empty(),
        "kept once"
    );
}

#[test]
fn a_turn_counts_what_its_prompt_set_going() {
    let mut s = State::default();
    let t0 = Instant::now();
    let at = |secs| t0 + Duration::from_secs(secs);
    visible(&mut s, agent("a", AgentEvent::SessionStarted), t0);
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), at(10));
    visible(&mut s, agent("a", run_step("cargo test")), at(20));
    visible(&mut s, agent("a", edit_step("main.rs")), at(30));
    visible(
        &mut s,
        agent("a", edited("/home/me/vults/main.rs", false)),
        at(31),
    );
    visible(&mut s, agent("a", edit_step("lib.rs")), at(40));
    visible(&mut s, agent("a", edited("/home/me/vults/lib.rs", false)), at(41));
    // The same file again: still two files.
    visible(&mut s, agent("a", edit_step("main.rs")), at(50));
    visible(
        &mut s,
        agent("a", edited("/home/me/vults/main.rs", false)),
        at(51),
    );
    // A failed edit changed nothing.
    visible(&mut s, agent("a", edit_step("x.rs")), at(55));
    visible(&mut s, agent("a", edited("/home/me/vults/x.rs", true)), at(56));
    visible(&mut s, requested("a", "r1"), at(60));
    visible(&mut s, decide("r1", Decision::Allow), at(61));
    visible(&mut s, requested("a", "r2"), at(62));
    visible(&mut s, decide("r2", Decision::Deny), at(63));
    visible(&mut s, asked("a", "q1"), at(70));
    visible(
        &mut s,
        answer("q1", vec![one("Red"), Answer::Many(vec!["S".into()])]),
        at(71),
    );
    let effects = visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), at(100));
    assert_eq!(
        turns_of(&effects),
        [&turns::Turn {
            agent: AgentKind::Claude,
            project: "vults".into(),
            secs: 90,
            ago: Duration::ZERO,
            steps: 5,
            commands: 1,
            files: 2,
            added: 6,
            removed: 3,
            allowed: 1,
            denied: 1,
            answered: 1,
            questions: 1,
            failed: false,
            machine: MachineId::local(),
        }]
    );
    // Stopping again, with no new prompt, is no turn.
    let effects = visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), at(110));
    assert!(turns_of(&effects).is_empty());
}

#[test]
fn a_failed_turn_and_two_turns_in_one_session() {
    let mut s = State::default();
    let t0 = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), t0);
    let effects = visible(
        &mut s,
        agent(
            "a",
            AgentEvent::StopFailed {
                error: Some("overloaded".into()),
            },
        ),
        t0 + Duration::from_secs(5),
    );
    let first = turns_of(&effects);
    assert!(first.len() == 1 && first[0].failed && first[0].secs == 5);
    visible(
        &mut s,
        agent("a", AgentEvent::PromptSubmitted),
        t0 + Duration::from_secs(60),
    );
    visible(&mut s, agent("a", run_step("ls")), t0 + Duration::from_secs(61));
    let effects = visible(
        &mut s,
        agent("a", AgentEvent::SessionEnded),
        t0 + Duration::from_secs(70),
    );
    let second = turns_of(&effects);
    assert!(second.len() == 1 && !second[0].failed && second[0].secs == 10 && second[0].commands == 1);
}

#[test]
fn a_session_that_dies_ends_its_turn_at_its_last_event() {
    let mut s = State::default();
    let t0 = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), t0);
    visible(&mut s, agent("a", run_step("make")), t0 + Duration::from_secs(30));
    let later = t0 + Duration::from_secs(30) + SESSION_TTL;
    visible(
        &mut s,
        Input::SessionPresence {
            session: key("a"),
            pid: 42,
            alive: false,
        },
        later,
    );
    let effects = visible(&mut s, Input::Tick, later);
    let t = turns_of(&effects);
    assert_eq!(t.len(), 1);
    assert_eq!((t[0].secs, t[0].ago), (30, SESSION_TTL));
    assert!(s.sessions.is_empty());
}

#[test]
fn a_turn_waiting_on_a_card_for_hours_ends_once_silent() {
    let mut s = State::default();
    let t0 = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), t0);
    visible(&mut s, requested("a", "r1"), t0);
    // The card keeps the session; its own TTL releases the card, then the session goes quiet.
    let mut effects = Vec::new();
    for minutes in (10..=150).step_by(10) {
        effects.extend(visible(
            &mut s,
            Input::Tick,
            t0 + Duration::from_secs(minutes * 60),
        ));
    }
    assert_eq!(turns_of(&effects).len(), 1, "one turn, ended once");
}

#[test]
fn hidden_and_muted_projects_still_count_and_no_path_is_kept() {
    let mut s = State::default();
    let t0 = Instant::now();
    visible(&mut s, in_project("a", "secret"), t0);
    visible(
        &mut s,
        Input::SetProject {
            machine: MachineId::local(),
            cwd: "/home/me/secret".into(),
            prefs: ProjectPrefs {
                mute: true,
                hide: true,
                ..ProjectPrefs::default()
            },
        },
        t0,
    );
    visible(
        &mut s,
        in_project_event("a", "secret", AgentEvent::PromptSubmitted),
        t0,
    );
    visible(
        &mut s,
        in_project_event("a", "secret", run_step("rm -rf /home/me/secret/build")),
        t0,
    );
    let effects = visible(
        &mut s,
        in_project_event(
            "a",
            "secret",
            AgentEvent::Stopped {
                message: Some("Done.".into()),
            },
        ),
        t0 + Duration::from_secs(1),
    );
    let t = turns_of(&effects);
    assert_eq!(t.len(), 1);
    assert_eq!(t[0].project, "secret");
    let shown = format!("{:?}", t[0]);
    for leak in ["/home", "rm -rf", "Done."] {
        assert!(!shown.contains(leak), "{leak} in {shown}");
    }
}

// ── The Monday card (docs/guide/activity.md) ───────────────────────────

fn recap_due(monday: &str) -> Input {
    Input::Recap {
        monday: monday.into(),
        headline: "41 turns, 6 h 20 min with your agents, most on site.".into(),
    }
}

#[test]
fn the_monday_card_is_told_once_and_saved_when_read() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, recap_due("2026-10-05"), now);
    let v = s.view().recap.expect("the card");
    assert_eq!(
        v.text,
        "Last week: 41 turns, 6 h 20 min with your agents, most on site."
    );
    // The same week again (another tick) keeps the card as it is: the island opens once.
    visible(&mut s, recap_due("2026-10-05"), now);
    assert_eq!(s.view().recap.map(|c| c.seq), Some(v.seq));
    let effects = visible(&mut s, Input::User(Intent::DismissRecap), now);
    assert_eq!(effects, [Effect::RecapSeen("2026-10-05".into())]);
    assert!(s.view().recap.is_none());
    // Nothing left to dismiss: nothing saved.
    assert!(visible(&mut s, Input::User(Intent::DismissRecap), now).is_empty());
}

#[test]
fn a_waiting_card_comes_before_the_recap_and_paused_shows_none() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, recap_due("2026-10-05"), now);
    visible(&mut s, requested("a", "r1"), now);
    assert!(s.view().recap.is_none(), "the permission first");
    visible(&mut s, decide("r1", Decision::Allow), now);
    assert!(s.view().recap.is_some(), "back once it is answered");
    visible(&mut s, Input::SetPresence(Presence::Paused), now);
    assert!(s.view().recap.is_none());
    visible(&mut s, Input::SetPresence(Presence::Quiet), now);
    assert!(
        s.view().recap.is_some(),
        "Quiet keeps it for when the island is opened"
    );
}

fn audits(effects: &[Effect]) -> Vec<(audit::Actor, audit::Act, String)> {
    effects
        .iter()
        .filter_map(|e| match e {
            Effect::Audit(a) => Some((a.actor, a.act, a.target.clone())),
            _ => None,
        })
        .collect()
}

#[test]
fn every_answer_is_audited_with_who_and_on_what() {
    use audit::{Act, Actor};
    let now = Instant::now();
    let target = "Bash · cargo test".to_string();
    let cases: Vec<(Input, (Actor, Act))> = vec![
        (decide("r1", Decision::Allow), (Actor::Human, Act::Allow)),
        (decide("r1", Decision::Deny), (Actor::Human, Act::Deny)),
        (
            Input::User(Intent::Release { request: rid("r1") }),
            (Actor::Human, Act::Release),
        ),
    ];
    for (input, want) in cases {
        let mut s = State::default();
        reduce(&mut s, requested("a", "r1"), now);
        assert_eq!(
            audits(&reduce(&mut s, input, now)),
            vec![(want.0, want.1, target.clone())]
        );
    }

    // Always: the user's click, then the rule answering the same request waiting again.
    let mut s = State::default();
    reduce(&mut s, requested("a", "r1"), now);
    reduce(&mut s, from_subagent("a", "sub-1", requested_event("r2")), now);
    let effects = reduce(
        &mut s,
        Input::User(Intent::DecideAlways { request: rid("r1") }),
        now,
    );
    assert_eq!(
        audits(&effects),
        vec![
            (Actor::Human, Act::AlwaysAllow, target.clone()),
            (Actor::Rule, Act::Allow, target.clone()),
        ]
    );
    // The saved rule answers the next identical request at once, with no card.
    let effects = reduce(&mut s, requested("a", "r3"), now);
    assert_eq!(audits(&effects), vec![(Actor::Rule, Act::Allow, target.clone())]);

    // A question card answered: kept, without the answers.
    let mut s = State::default();
    reduce(&mut s, asked("a", "q1"), now);
    let effects = reduce(&mut s, answer("q1", vec![one("Red"), one("S")]), now);
    assert_eq!(
        audits(&effects),
        vec![(Actor::Human, Act::Answer, "AskUserQuestion".to_string())]
    );

    // Nobody answered in time.
    let mut s = State::default();
    reduce(&mut s, requested("a", "r1"), now);
    let effects = reduce(&mut s, Input::Tick, now + PENDING_TTL);
    assert_eq!(audits(&effects), vec![(Actor::System, Act::Expire, target)]);
}

#[test]
fn an_answer_is_never_without_its_audit_line() {
    // Every RespondPermission and AnswerQuestion `reduce` gives, whatever the input, comes with
    // one audit line; a click on a gone card gives neither.
    let now = Instant::now();
    let mut s = State::default();
    let inputs = vec![
        requested("a", "r1"),
        requested("b", "r2"),
        asked("c", "q1"),
        decide("gone", Decision::Allow),
        decide("r1", Decision::Allow),
        decide("r1", Decision::Allow),
        Input::User(Intent::DecideAlways { request: rid("r2") }),
        requested("b", "r4"),
        answer("q1", vec![one("Blue"), one("M")]),
        requested("a", "r5"),
        Input::Tick,
    ];
    for input in inputs {
        let effects = reduce(&mut s, input, now);
        let answers = effects
            .iter()
            .filter(|e| {
                matches!(
                    e,
                    Effect::RespondPermission { .. } | Effect::AnswerQuestion { .. }
                )
            })
            .count();
        let lines = audits(&effects)
            .iter()
            .filter(|(_, act, _)| {
                matches!(
                    act,
                    audit::Act::Allow | audit::Act::Deny | audit::Act::AlwaysAllow | audit::Act::Answer
                )
            })
            .count();
        assert_eq!(answers, lines, "{effects:?}");
    }
}

#[test]
fn pausing_releases_waiting_cards_on_record() {
    let now = Instant::now();
    let mut s = State::default();
    reduce(&mut s, requested("a", "r1"), now);
    let effects = reduce(&mut s, Input::SetPresence(Presence::Paused), now);
    assert_eq!(
        audits(&effects),
        vec![(
            audit::Actor::System,
            audit::Act::Release,
            "Bash · cargo test".to_string()
        )]
    );
}

#[test]
fn every_waiting_card_is_an_open_offer_until_it_leaves() {
    let now = Instant::now();
    let mut s = State::default();
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, asked("b", "q1"), now);
    assert!(s.ledger.is_open(&rid("r1")) && s.ledger.is_open(&rid("q1")));
    visible(&mut s, decide("r1", Decision::Allow), now);
    assert!(!s.ledger.is_open(&rid("r1")));
    // Sent to the terminal: nothing here may answer it any more.
    visible(&mut s, Input::User(Intent::Release { request: rid("q1") }), now);
    assert!(!s.ledger.is_open(&rid("q1")));
}

#[test]
fn a_click_after_the_hook_stopped_waiting_answers_nothing() {
    let now = Instant::now();
    let mut s = State::default();
    visible(&mut s, requested("a", "r1"), now);
    // The tick that releases it has not come yet, but the hook is gone.
    let late = now + PENDING_TTL;
    assert!(visible(&mut s, decide("r1", Decision::Allow), late).is_empty());
    assert_eq!(
        visible(&mut s, Input::Tick, late),
        vec![Effect::ReleasePermission(rid("r1"))]
    );
    // Just in time still counts.
    visible(&mut s, requested("a", "r2"), now);
    let in_time = now + PENDING_TTL - Duration::from_millis(1);
    assert_eq!(
        visible(&mut s, decide("r2", Decision::Allow), in_time),
        vec![Effect::RespondPermission {
            request: rid("r2"),
            decision: Decision::Allow
        }]
    );
}

#[test]
fn a_misaimed_click_never_spends_the_cards_offer() {
    let now = Instant::now();
    let mut s = State::default();
    visible(&mut s, asked("a", "q1"), now);
    // Allow is not an answer to a question: it must leave the question answerable.
    assert!(visible(&mut s, decide("q1", Decision::Allow), now).is_empty());
    assert!(visible(&mut s, answer("q1", vec![]), now).is_empty());
    assert!(s.ledger.is_open(&rid("q1")));
    assert_eq!(
        visible(&mut s, answer("q1", vec![one("Red"), one("S")]), now).len(),
        1
    );
}

#[test]
fn a_reused_request_id_sends_both_cards_to_the_terminal() {
    let now = Instant::now();
    let mut s = State::default();
    visible(&mut s, requested("a", "r1"), now);
    let effects = reduce(&mut s, requested("a", "r1"), now);
    assert_eq!(effects.last(), Some(&Effect::ReleasePermission(rid("r1"))));
    assert!(!effects.iter().any(|e| matches!(e, Effect::AckPermission(_))));
    assert_eq!(
        audits(&effects),
        vec![(
            audit::Actor::System,
            audit::Act::Release,
            "Bash · cargo test".into()
        )]
    );
    // Nothing is left a click could answer.
    assert!(s.pending.is_empty() && !s.ledger.is_open(&rid("r1")));
    assert!(visible(&mut s, decide("r1", Decision::Allow), now).is_empty());
}

/// Random sequences of agent events, clicks, presets and time against `reduce`'s invariants
/// (its Guarantees and D5; rule 2). A failure prints the shortest
/// sequence that breaks one: paste it into `check(&[...])` to replay it. `PROPTEST_CASES=20000`
/// runs deeper.
mod properties {
    use super::*;
    use proptest::prelude::*;
    use std::collections::BTreeMap as Map;

    const FOLDERS: [Option<&str>; 3] = [Some("/home/me/vults"), Some("/home/me/site"), None];
    const AGENTS: [AgentKind; 2] = [AgentKind::Claude, AgentKind::Codex];
    const TARGETS: [(&str, &str); 3] = [
        ("Bash", "Bash · cargo test"),
        ("Bash", "Bash · rm -rf x"),
        ("Read", "src/main.rs"),
    ];

    /// Who sends an event: session, which agent it is, its folder, and a subagent maybe.
    #[derive(Clone, Debug)]
    struct From {
        session: u8,
        agent: u8,
        folder: u8,
        sub: Option<u8>,
    }

    #[derive(Clone, Debug)]
    enum Step {
        /// `delay`: seconds between the hook's line being read and `core` seeing it.
        Ask {
            from: From,
            id: u8,
            target: u8,
            cut: bool,
            delay: u8,
        },
        Question {
            from: From,
            id: u8,
            delay: u8,
        },
        Event {
            from: From,
            kind: u8,
        },
        Decide {
            id: u8,
            allow: bool,
        },
        Always {
            id: u8,
        },
        /// 0: every reply, 1: one reply short, 2: none, 3: a blank reply.
        Answer {
            id: u8,
            shape: u8,
        },
        Release {
            id: u8,
        },
        /// A paired phone's answer: 0 allow, 1 deny, 2 always, 3 answer, 4 release; signed for
        /// the card's own binding unless `forged`.
        Phone {
            id: u8,
            act: u8,
            counter: u8,
            forged: bool,
        },
        Focus {
            session: u8,
        },
        Presence(u8),
        /// Which of the candidate rules are saved, as bits.
        Rules(u8),
        Locked(bool),
        Tick,
    }

    fn from() -> impl Strategy<Value = From> {
        (0..3u8, 0..2u8, 0..3u8, prop::option::of(0..2u8)).prop_map(|(session, agent, folder, sub)| From {
            session,
            agent,
            folder,
            sub,
        })
    }

    /// Mostly none; sometimes a busy app, up to past the hook's whole wait.
    fn delay() -> impl Strategy<Value = u8> {
        prop_oneof![3 => Just(0u8), 1 => 0..120u8]
    }

    fn step() -> impl Strategy<Value = Step> {
        prop_oneof![
            4 => (from(), 0..6u8, 0..3u8, any::<bool>(), delay())
                .prop_map(|(from, id, target, cut, delay)| Step::Ask { from, id, target, cut, delay }),
            2 => (from(), 0..6u8, delay()).prop_map(|(from, id, delay)| Step::Question { from, id, delay }),
            3 => (from(), 0..5u8).prop_map(|(from, kind)| Step::Event { from, kind }),
            4 => (0..6u8, any::<bool>()).prop_map(|(id, allow)| Step::Decide { id, allow }),
            2 => (0..6u8).prop_map(|id| Step::Always { id }),
            2 => (0..6u8, 0..4u8).prop_map(|(id, shape)| Step::Answer { id, shape }),
            1 => (0..6u8).prop_map(|id| Step::Release { id }),
            3 => (0..6u8, 0..5u8, 0..12u8, prop::bool::weighted(0.2))
                .prop_map(|(id, act, counter, forged)| Step::Phone { id, act, counter, forged }),
            1 => (0..3u8).prop_map(|session| Step::Focus { session }),
            1 => (0..4u8).prop_map(Step::Presence),
            1 => any::<u8>().prop_map(Step::Rules),
            1 => any::<bool>().prop_map(Step::Locked),
            2 => Just(Step::Tick),
        ]
    }

    fn id(n: u8) -> RequestId {
        rid(&format!("r{n}"))
    }

    fn sender(f: &From) -> SessionKey {
        SessionKey {
            machine: crate::MachineId::local(),
            agent: AGENTS[f.agent as usize],
            session_id: ["a", "b", "c"][f.session as usize].into(),
        }
    }

    fn update(f: &From, event: AgentEvent) -> Input {
        Input::Agent(AgentUpdate {
            session: sender(f),
            cwd: FOLDERS[f.folder as usize].map(str::to_owned),
            terminal: Terminal::default(),
            agent_id: f.sub.map(|n| format!("sub-{n}")),
            call_id: None,
            received: None,
            event,
        })
    }

    /// Eight candidate rules: two agents, two folders, two targets.
    fn rules(bits: u8) -> Vec<Rule> {
        (0..8)
            .filter(|i| bits & (1 << i) != 0)
            .map(|i| Rule {
                machine: MachineId::local(),
                agent: AGENTS[i & 1],
                cwd: FOLDERS[(i >> 1) & 1].unwrap_or_default().to_owned(),
                tool: "Bash".into(),
                target: TARGETS[(i >> 2) & 1].1.into(),
            })
            .collect()
    }

    fn input(step: &Step) -> Input {
        match step.clone() {
            Step::Ask {
                from,
                id: n,
                target,
                cut,
                ..
            } => {
                let (tool, target) = TARGETS[target as usize];
                update(
                    &from,
                    AgentEvent::PermissionRequested {
                        request: id(n),
                        tool: tool.into(),
                        target: target.into(),
                        ask: Ask {
                            cut,
                            ..Ask::default()
                        },
                    },
                )
            }
            Step::Question { from, id: n, .. } => {
                let Input::Agent(u) = asked("a", "x") else {
                    unreachable!()
                };
                let AgentEvent::QuestionAsked {
                    target, questions, ..
                } = u.event
                else {
                    unreachable!()
                };
                update(
                    &from,
                    AgentEvent::QuestionAsked {
                        request: id(n),
                        target,
                        questions,
                    },
                )
            }
            Step::Event { from, kind } => update(
                &from,
                match kind {
                    0 => AgentEvent::PromptSubmitted,
                    1 => AgentEvent::ToolStarted(super::Step {
                        activity: Activity::Run,
                        tool: "Bash".into(),
                        detail: Some("cargo test".into()),
                    }),
                    2 => AgentEvent::ToolFinished {
                        failed: false,
                        target: Some("Bash · cargo test".into()),
                        diff: None,
                    },
                    3 => AgentEvent::Stopped { message: None },
                    _ => AgentEvent::SessionEnded,
                },
            ),
            Step::Decide { id: n, allow } => Input::User(Intent::Decide {
                request: id(n),
                decision: if allow { Decision::Allow } else { Decision::Deny },
            }),
            Step::Always { id: n } => Input::User(Intent::DecideAlways { request: id(n) }),
            Step::Answer { id: n, shape } => Input::User(Intent::Answer {
                request: id(n),
                answers: match shape {
                    0 => vec![one("Red"), one("S")],
                    1 => vec![one("Red")],
                    2 => vec![],
                    _ => vec![one("Red"), one("  ")],
                },
            }),
            Step::Release { id: n } => Input::User(Intent::Release { request: id(n) }),
            // The binding is filled in by `check`, from the card waiting then.
            Step::Phone {
                id: n, act, counter, ..
            } => Input::Paired {
                device: "phone".into(),
                counter: u64::from(counter),
                binding: ledger::Binding([0; 32]),
                intent: match act {
                    0 | 1 => Intent::Decide {
                        request: id(n),
                        decision: if act == 0 { Decision::Allow } else { Decision::Deny },
                    },
                    2 => Intent::DecideAlways { request: id(n) },
                    3 => Intent::Answer {
                        request: id(n),
                        answers: vec![one("Red"), one("S")],
                    },
                    _ => Intent::Release { request: id(n) },
                },
            },
            Step::Focus { session } => Input::User(Intent::Focus {
                session: Some(key(["a", "b", "c"][session as usize])),
            }),
            Step::Presence(p) => Input::SetPresence(
                [
                    Presence::Island,
                    Presence::Panel,
                    Presence::Quiet,
                    Presence::Paused,
                ][p as usize],
            ),
            Step::Rules(bits) => Input::SetRules(rules(bits)),
            Step::Locked(locked) => Input::Locked {
                locked,
                missed: Vec::new(),
            },
            Step::Tick => Input::Tick,
        }
    }

    /// A rule may answer this request at once: not paused, not cut, not a reused id, and one of the
    /// user's rules matches its agent, folder, tool and target exactly.
    fn rule_may_answer(s: &State, input: &Input) -> bool {
        let Input::Agent(u) = input else { return false };
        let AgentEvent::PermissionRequested {
            request,
            tool,
            target,
            ask,
        } = &u.event
        else {
            return false;
        };
        let cwd = u
            .cwd
            .clone()
            .filter(|c| project_name(c).is_some())
            .or_else(|| s.sessions.get(&u.session).and_then(|x| x.cwd.clone()));
        s.presence != Presence::Paused
            && !ask.cut
            && !s.pending.iter().any(|p| &p.request == request)
            && cwd.is_some_and(|cwd| {
                s.rules.iter().any(|r| {
                    r.agent == u.session.agent && r.cwd == cwd && &r.tool == tool && &r.target == target
                })
            })
    }

    /// Runs the steps, each `secs` after the last, checking every invariant after each one.
    fn check(steps: &[(Step, u64)]) -> Result<(), TestCaseError> {
        let mut now = Instant::now();
        let mut s = State::default();
        // Acknowledged and not yet settled, with when they were acknowledged.
        let mut open: Map<RequestId, Instant> = Map::new();
        // The phone's highest counter taken so far.
        let mut counter: Option<u64> = None;
        for (step, secs) in steps {
            now += Duration::from_secs(*secs);
            let mut input = input(step);
            // When the hook's line was read: the hook's deadline counts from there.
            let mut arrived = now;
            if let (Step::Ask { delay, .. } | Step::Question { delay, .. }, Input::Agent(u)) =
                (step, &mut input)
                && let Some(at) = now.checked_sub(Duration::from_secs(u64::from(*delay)))
            {
                u.received = Some(at);
                arrived = at;
            }
            // The phone signs the binding of the card it was sent, or a forger some other one.
            if let (Step::Phone { forged: false, .. }, Input::Paired { binding, intent, .. }) =
                (step, &mut input)
                && let Intent::Decide { request, .. }
                | Intent::DecideAlways { request }
                | Intent::Answer { request, .. }
                | Intent::Release { request } = &*intent
                && let Some(p) = s.pending.iter().find(|p| &p.request == request)
            {
                *binding = ledger::Binding::of(p);
            }
            let paused = s.presence == Presence::Paused;
            let rule_ok = rule_may_answer(&s, &input);
            // The cards as they were before this step: what a click could have been aimed at.
            let before: Map<RequestId, Pending> =
                s.pending.iter().map(|p| (p.request.clone(), p.clone())).collect();
            let effects = reduce(&mut s, input.clone(), now);
            // No offer can still be redeemed once the hook's wait (less the grace) is over, however
            // late `core` saw the request.
            for p in &s.pending {
                let since = open.get(&p.request).copied().unwrap_or(arrived);
                if now.duration_since(since)
                    >= vults_protocol::limits::SERVER_DECISION_TIMEOUT - ledger::GRACE
                {
                    let mut l = s.ledger.clone();
                    prop_assert!(
                        l.redeem(&p.request, ledger::Binding::of(p), &ledger::Device::Island, now)
                            .is_err(),
                        "an offer outlived its hook: {:?}",
                        p.request
                    );
                }
            }
            let mut answers = 0;
            let mut lines = 0;
            for e in &effects {
                match e {
                    Effect::AckPermission(r) => {
                        // D5, ADR 0006: Paused never acknowledges a card.
                        prop_assert!(!paused, "acknowledged while paused: {step:?}");
                        open.insert(r.clone(), arrived);
                    }
                    Effect::RespondPermission { request, .. } => {
                        answers += 1;
                        let since = open.remove(request);
                        prop_assert!(since.is_some(), "answered twice or never asked: {request:?}");
                        match &input {
                            // Rule 2: a rule answers only what it matches exactly.
                            Input::Agent(_) => {
                                prop_assert!(rule_ok, "a rule answered what it must not: {input:?}")
                            }
                            Input::User(
                                Intent::Decide { request: clicked, .. }
                                | Intent::DecideAlways { request: clicked },
                            )
                            | Input::Paired {
                                intent:
                                    Intent::Decide { request: clicked, .. }
                                    | Intent::DecideAlways { request: clicked },
                                ..
                            } => {
                                let card = before.get(request);
                                prop_assert!(card.is_some(), "answered a card that was not waiting");
                                let always = matches!(
                                    input,
                                    Input::User(Intent::DecideAlways { .. })
                                        | Input::Paired {
                                            intent: Intent::DecideAlways { .. },
                                            ..
                                        }
                                );
                                // A click answers only a card that shows all it authorizes; the
                                // rule Always saves, only one whose target is the whole call.
                                let card = card.map(|c| {
                                    (
                                        if always { !c.ask.cut } else { c.ask.whole() },
                                        c.questions.is_empty(),
                                    )
                                });
                                prop_assert_eq!(
                                    card,
                                    Some((true, true)),
                                    "answered a card it could not see whole, or a question"
                                );
                                if clicked == request {
                                    // Before the hook stops waiting, with the grace to spare.
                                    prop_assert!(
                                        now.duration_since(since.unwrap_or(now))
                                            < vults_protocol::limits::SERVER_DECISION_TIMEOUT - ledger::GRACE,
                                        "late answer"
                                    );
                                } else if let (Some(c), Some(a)) = (before.get(clicked), before.get(request))
                                {
                                    // The rule Always saved answers only the very same thing, in the
                                    // folder the clicked card was offered in (and only when it is known).
                                    let same = c.session.agent == a.session.agent
                                        && c.tool == a.tool
                                        && c.target == a.target
                                        && c.cwd.is_some()
                                        && c.cwd == a.cwd;
                                    prop_assert!(same, "Always answered something else: {request:?}");
                                }
                            }
                            other => prop_assert!(false, "answered by {other:?}"),
                        }
                    }
                    Effect::AnswerQuestion {
                        request,
                        answers: given,
                    } => {
                        answers += 1;
                        prop_assert!(
                            matches!(
                                input,
                                Input::User(Intent::Answer { .. })
                                    | Input::Paired {
                                        intent: Intent::Answer { .. },
                                        ..
                                    }
                            ),
                            "answered by {input:?}"
                        );
                        prop_assert!(
                            open.remove(request).is_some(),
                            "question answered twice: {request:?}"
                        );
                        let fit = before.get(request).is_some_and(|c| fits(&c.questions, given));
                        prop_assert!(fit, "a question answered with replies that do not fit");
                    }
                    Effect::ReleasePermission(r) => {
                        open.remove(r);
                        // An agent's later event settles only its own cards: a subagent's stay.
                        if let Input::Agent(u) = &input
                            && !matches!(
                                u.event,
                                AgentEvent::PermissionRequested { .. } | AgentEvent::QuestionAsked { .. }
                            )
                            && let Some(card) = before.get(r)
                        {
                            let ended = matches!(u.event, AgentEvent::SessionEnded);
                            prop_assert!(
                                card.session == u.session && (ended || card.agent_id == u.agent_id),
                                "an event settled another agent's card: {r:?}"
                            );
                        }
                    }
                    Effect::Audit(a)
                        if matches!(
                            a.act,
                            audit::Act::Allow
                                | audit::Act::Deny
                                | audit::Act::AlwaysAllow
                                | audit::Act::Answer
                        ) =>
                    {
                        lines += 1;
                    }
                    _ => {}
                }
            }
            // Every answer is on record.
            prop_assert_eq!(answers, lines);
            // A phone's answer counts only for the binding of the card it names, and only with a
            // counter higher than any it used; each one taken is saved.
            if let Input::Paired {
                binding,
                counter: used,
                intent,
                ..
            } = &input
            {
                let saved = effects
                    .iter()
                    .any(|e| matches!(e, Effect::DeviceCounter { counter: c, .. } if c == used));
                if !effects.is_empty() {
                    let named = match intent {
                        Intent::Decide { request, .. }
                        | Intent::DecideAlways { request }
                        | Intent::Answer { request, .. }
                        | Intent::Release { request } => before.get(request),
                        _ => None,
                    };
                    prop_assert!(
                        named.is_some_and(|p| ledger::Binding::of(p) == *binding),
                        "a phone answered with a binding that differs"
                    );
                    prop_assert!(
                        counter.is_none_or(|c| *used > c) && *used < u64::MAX,
                        "a phone reused a counter"
                    );
                    prop_assert!(saved, "a phone's counter not saved");
                    counter = Some(*used);
                }
            }
            // The ledger holds exactly the cards on the line.
            let mut pending: Vec<&RequestId> = s.pending.iter().map(|p| &p.request).collect();
            let mut offers: Vec<&RequestId> = s.ledger.open().collect();
            pending.sort();
            offers.sort();
            prop_assert_eq!(pending, offers);
            // A waiting card is always one a hook waits on.
            for p in &s.pending {
                prop_assert!(
                    open.contains_key(&p.request),
                    "a card no hook waits on: {:?}",
                    p.request
                );
            }
            // D5: while paused, no hook waits.
            if s.presence == Presence::Paused {
                prop_assert!(open.is_empty(), "paused with a hook waiting");
            }
        }
        Ok(())
    }

    proptest! {
        #![proptest_config(ProptestConfig {
            cases: 256,
            failure_persistence: None,
            ..ProptestConfig::default()
        })]

        #[test]
        fn reduce_keeps_its_promises(steps in prop::collection::vec((step(), 0..70u64), 1..60)) {
            check(&steps)?;
        }
    }
}

#[test]
fn a_rule_never_answers_a_reused_id_while_its_old_card_waits() {
    // Found by the properties: the first request was cut (never ruled), the second, same id, was
    // ruled and answered while the old card stayed on the line.
    let now = Instant::now();
    let mut s = State::default();
    let rule = Rule {
        machine: MachineId::local(),
        agent: AgentKind::Claude,
        cwd: "/home/me/vults".into(),
        tool: "Bash".into(),
        target: "Bash · cargo test".into(),
    };
    visible(&mut s, Input::SetRules(vec![rule]), now);
    let cut = agent(
        "a",
        AgentEvent::PermissionRequested {
            request: rid("r1"),
            tool: "Bash".into(),
            target: "Bash · cargo test".into(),
            ask: Ask {
                cut: true,
                ..Ask::default()
            },
        },
    );
    visible(&mut s, cut, now);
    let effects = visible(&mut s, requested("a", "r1"), now);
    assert_eq!(effects, vec![Effect::ReleasePermission(rid("r1"))]);
    assert!(s.pending.is_empty() && !s.ledger.is_open(&rid("r1")));
    assert!(visible(&mut s, decide("r1", Decision::Allow), now).is_empty());
}

#[test]
fn always_never_answers_a_cut_card_waiting_with_the_same_target() {
    // Found by the properties: Always on a whole card also answered an identical but cut one.
    let now = Instant::now();
    let mut s = State::default();
    let cut = agent(
        "a",
        AgentEvent::PermissionRequested {
            request: rid("r2"),
            tool: "Bash".into(),
            target: "Bash · cargo test".into(),
            ask: Ask {
                cut: true,
                ..Ask::default()
            },
        },
    );
    visible(&mut s, cut, now);
    visible(&mut s, requested("a", "r1"), now);
    let effects = visible(
        &mut s,
        Input::User(Intent::DecideAlways { request: rid("r1") }),
        now,
    );
    assert!(!effects.contains(&Effect::RespondPermission {
        request: rid("r2"),
        decision: Decision::Allow
    }));
    assert!(
        s.ledger.is_open(&rid("r2")),
        "the cut card still waits for its own click"
    );
}

#[test]
fn always_answers_the_same_request_only_in_the_same_folder() {
    let now = Instant::now();
    let mut s = State::default();
    visible(&mut s, requested("a", "r1"), now);
    // The same command, waiting in another project.
    let elsewhere = Input::Agent(AgentUpdate {
        session: key("b"),
        cwd: Some("/home/me/site".into()),
        terminal: Terminal::default(),
        agent_id: None,
        call_id: None,
        received: None,
        event: requested_event("r2"),
    });
    visible(&mut s, elsewhere, now);
    let effects = visible(
        &mut s,
        Input::User(Intent::DecideAlways { request: rid("r1") }),
        now,
    );
    assert!(!effects.contains(&Effect::RespondPermission {
        request: rid("r2"),
        decision: Decision::Allow
    }));
    assert!(s.ledger.is_open(&rid("r2")));
}

#[test]
fn the_chats_own_events_never_make_a_session_or_a_card() {
    let mut s = State::default();
    let now = Instant::now();
    let chat = |i: Input| match i {
        Input::Agent(u) => Input::Chat(u),
        other => other,
    };
    assert!(visible(&mut s, chat(agent("z", AgentEvent::SessionStarted)), now).is_empty());
    assert!(visible(&mut s, chat(requested("z", "r1")), now).is_empty());
    assert!(s.sessions.is_empty());
    assert!(s.pending.is_empty());
}

fn reviewer() -> specialist::Run {
    specialist::Run {
        profile: "custom-3".into(),
        name: "Reviewer".into(),
        species: "gypaetus".into(),
        look: looks::Outfit::Crown,
        engine: AgentKind::Claude,
        cwd: Some("/home/me/vults".into()),
    }
}

fn specialist_said(s: &mut State, event: specialist::Event, now: Instant) -> Vec<Effect> {
    visible(
        s,
        Input::Specialist {
            run: reviewer(),
            event,
        },
        now,
    )
}

#[test]
fn a_specialists_run_is_one_bird_with_its_profiles_identity() {
    let mut s = State::default();
    let now = Instant::now();
    assert!(specialist_said(&mut s, specialist::Event::Started, now).is_empty());
    let views = s.view().sessions;
    assert_eq!(views.len(), 1);
    let bird = &views[0];
    assert_eq!(
        bird.species, "gypaetus",
        "the profile's species, never the pool's draw"
    );
    assert_eq!(bird.title.as_deref(), Some("Reviewer"));
    assert_eq!(bird.project, "vults");
    assert_eq!(bird.status, Status::Thinking);
    let identity = bird.specialist.as_ref().expect("a specialist's identity");
    assert_eq!(
        (identity.profile.as_str(), identity.name.as_str()),
        ("custom-3", "Reviewer")
    );
    assert_eq!(identity.look, looks::Outfit::Crown);

    specialist_said(
        &mut s,
        specialist::Event::Step {
            tool: "Read".into(),
            detail: Some("main.rs".into()),
        },
        now,
    );
    let bird = s.view().sessions.remove(0);
    assert_eq!(
        (bird.status, bird.activity),
        (Status::Working, Some(Activity::Read))
    );
    specialist_said(&mut s, specialist::Event::Waiting, now);
    assert_eq!(s.view().sessions[0].status, Status::Approval);
    assert!(
        s.pending.is_empty(),
        "its permission is the chat's card, never the island's"
    );

    specialist_said(&mut s, specialist::Event::Ended(specialist::End::Stopped), now);
    assert!(s.sessions.is_empty(), "a run the user stopped leaves at once");
    specialist_said(&mut s, specialist::Event::Thinking, now);
    assert!(s.sessions.is_empty(), "late news brings no bird back");
}

#[test]
fn a_specialists_finished_run_shows_done_for_a_moment_then_leaves() {
    let mut s = State::default();
    let now = Instant::now();
    specialist_said(&mut s, specialist::Event::Started, now);
    specialist_said(&mut s, specialist::Event::Ended(specialist::End::Done), now);
    let bird = s.view().sessions.remove(0);
    assert_eq!(
        bird.status,
        Status::Finished,
        "the done pose, as a session's Done"
    );
    assert_eq!(bird.attention, Attention::Done);
    assert!(!bird.watched, "its chat was not in view: the finish is news");
    // What a click on it opens: its profile's chat, never a terminal or a rename.
    assert_eq!(
        bird.specialist.as_ref().map(|p| p.profile.as_str()),
        Some("custom-3")
    );
    let key = specialist::key(&reviewer());
    assert!(visible(&mut s, Input::User(Intent::Jump { session: key.clone() }), now).is_empty());
    // Late steps of the ended turn bring it back to work no more.
    specialist_said(&mut s, specialist::Event::Thinking, now);
    assert_eq!(s.sessions[&key].status, Status::Finished);
    visible(&mut s, Input::Tick, now + specialist::DONE_FOR / 2);
    assert!(s.sessions.contains_key(&key), "still done a few seconds on");
    visible(&mut s, Input::Tick, now + specialist::DONE_FOR);
    assert!(s.sessions.is_empty(), "then the bird leaves");
    // A new turn brings it back working.
    specialist_said(&mut s, specialist::Event::Started, now + specialist::DONE_FOR * 2);
    assert_eq!(s.view().sessions[0].status, Status::Thinking);
}

#[test]
fn a_specialists_failed_run_stays_until_seen() {
    let mut s = State::default();
    let now = Instant::now();
    let failed =
        || specialist::Event::Ended(specialist::End::Failed(Some(" The model is overloaded. ".into())));
    specialist_said(&mut s, specialist::Event::Started, now);
    specialist_said(&mut s, failed(), now);
    let bird = s.view().sessions.remove(0);
    assert_eq!((bird.status, bird.attention), (Status::Failed, Attention::Failed));
    assert_eq!(bird.note.as_deref(), Some("The model is overloaded."));
    visible(&mut s, Input::Tick, now + specialist::DONE_FOR * 30);
    assert_eq!(s.sessions.len(), 1, "a failure waits for the user");
    // Dismissed on its card: it goes.
    visible(
        &mut s,
        Input::User(Intent::SpecialistSeen {
            profile: "custom-3".into(),
        }),
        now,
    );
    assert!(s.sessions.is_empty());

    // Or its chat opened in a window: seen too.
    specialist_said(&mut s, specialist::Event::Started, now);
    specialist_said(&mut s, failed(), now);
    let shown = |p: Option<&str>| {
        Input::User(Intent::SpecialistShown {
            window: "island".into(),
            profile: p.map(str::to_owned),
        })
    };
    visible(&mut s, shown(Some("custom-9")), now);
    assert_eq!(s.sessions.len(), 1, "another profile's chat is not this one's");
    visible(&mut s, shown(Some("custom-3")), now);
    assert!(s.sessions.is_empty(), "opening its chat is seeing it");
    // Never a running turn: seeing a chat only clears an ended one.
    specialist_said(&mut s, specialist::Event::Started, now);
    visible(&mut s, shown(None), now);
    visible(&mut s, shown(Some("custom-3")), now);
    assert_eq!(s.view().sessions[0].status, Status::Thinking);
}

#[test]
fn a_specialists_end_in_view_is_no_news() {
    let mut s = State::default();
    let now = Instant::now();
    visible(
        &mut s,
        Input::User(Intent::SpecialistShown {
            window: "nest".into(),
            profile: Some("custom-3".into()),
        }),
        now,
    );
    specialist_said(&mut s, specialist::Event::Started, now);
    specialist_said(
        &mut s,
        specialist::Event::Ended(specialist::End::Failed(None)),
        now,
    );
    let bird = s.view().sessions.remove(0);
    assert_eq!(bird.status, Status::Failed, "the pose still shows");
    assert!(bird.watched, "but no sound or reveal: its chat is in view");
    visible(&mut s, Input::Tick, now + specialist::DONE_FOR);
    assert!(
        s.sessions.is_empty(),
        "seen as it happened, it leaves as a finish does"
    );
}

#[test]
fn a_specialists_own_cli_never_adds_a_second_bird() {
    let mut s = State::default();
    let now = Instant::now();
    specialist_said(&mut s, specialist::Event::Started, now);
    // Its CLI runs with the chat's marker: whatever its hooks say, in the same folder, is the chat's.
    let chat = |i: Input| match i {
        Input::Agent(u) => Input::Chat(u),
        other => other,
    };
    for event in [
        AgentEvent::SessionStarted,
        AgentEvent::PromptSubmitted,
        AgentEvent::ToolStarted(Step {
            activity: Activity::Run,
            tool: "Bash".into(),
            detail: Some("cargo test".into()),
        }),
    ] {
        visible(&mut s, chat(agent("cli", event)), now);
    }
    visible(&mut s, chat(requested("cli", "r1")), now);
    assert_eq!(s.view().sessions.len(), 1, "one bird for one run");
    assert!(s.view().sessions[0].specialist.is_some());
    assert!(s.pending.is_empty());

    // The same profile under another engine replaces its bird; it never stands beside it.
    let mut codex = reviewer();
    codex.engine = AgentKind::Codex;
    visible(
        &mut s,
        Input::Specialist {
            run: codex,
            event: specialist::Event::Started,
        },
        now,
    );
    let views = s.view().sessions;
    assert_eq!(views.len(), 1);
    assert_eq!(views[0].agent, AgentKind::Codex);
}

#[test]
fn a_specialists_bird_keeps_out_of_the_projects_flock() {
    let mut s = State::default();
    let now = Instant::now();
    for (i, id) in ["a", "b", "c"].into_iter().enumerate() {
        visible(
            &mut s,
            agent(id, AgentEvent::SessionStarted),
            now + Duration::from_secs(i as u64 + 1),
        );
    }
    let king = |s: &State| {
        s.view()
            .sessions
            .into_iter()
            .find(|v| v.species == flock::KING)
            .map(|v| v.id)
    };
    assert_eq!(king(&s).as_deref(), Some("a"));
    // Older than all of them, in their folder: still neither the king nor a breed of theirs.
    specialist_said(&mut s, specialist::Event::Started, now);
    assert_eq!(king(&s).as_deref(), Some("a"));
    let bird = s
        .view()
        .sessions
        .into_iter()
        .find(|v| v.specialist.is_some())
        .unwrap();
    assert_eq!(bird.species, "gypaetus");
    // It has no terminal to raise and no agent session to name.
    let key = specialist::key(&reviewer());
    assert!(visible(&mut s, Input::User(Intent::Jump { session: key.clone() }), now).is_empty());
    assert!(
        visible(
            &mut s,
            Input::User(Intent::Rename {
                session: key,
                name: "x".into()
            }),
            now
        )
        .is_empty()
    );
}

fn policy(consent: i64, text: &str) -> policies::Active {
    policies::Active {
        consent,
        policy: policies::parse(text, None).unwrap_or_else(|e| panic!("{e:?}")),
    }
}

fn shell(session: &str, id: &str, command: &str) -> Input {
    agent(
        session,
        AgentEvent::PermissionRequested {
            request: rid(id),
            tool: "Bash".into(),
            target: format!("Bash · {command}"),
            ask: Ask::default(),
        },
    )
}

#[test]
fn a_policy_answers_without_a_card_and_says_so_on_the_record() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    // No policy: a card, as ever.
    assert_eq!(
        visible(&mut s, shell("a", "r0", "git status"), now),
        vec![Effect::AckPermission(rid("r0"))]
    );
    visible(&mut s, decide("r0", Decision::Allow), now);
    visible(
        &mut s,
        Input::SetPolicies(vec![policy(
            3,
            "project /home/me/vults\nallow command git status\ndeny command git push *",
        )]),
        now,
    );
    visible(
        &mut s,
        agent(
            "a",
            AgentEvent::ToolStarted(Step {
                activity: Activity::Run,
                tool: "Bash".into(),
                detail: Some("git status".into()),
            }),
        ),
        now,
    );
    let effects = reduce(&mut s, shell("a", "r1", "git status"), now);
    assert!(s.pending.is_empty(), "the policy answered it");
    assert!(effects.contains(&Effect::RespondPermission {
        request: rid("r1"),
        decision: Decision::Allow
    }));
    let line = effects.iter().find_map(|e| match e {
        Effect::Audit(a) => Some(a.clone()),
        _ => None,
    });
    assert_eq!(
        line.as_ref().map(|a| (a.actor, a.act, a.consent)),
        Some((audit::Actor::Policy, audit::Act::Allow, Some(3)))
    );
    assert_eq!(
        s.view().sessions[0].step.as_deref(),
        Some("Running git status · allowed by your policy")
    );
    // A deny answers no, on the record too, and marks no step as allowed.
    let effects = reduce(&mut s, shell("a", "r2", "git push origin main"), now);
    assert!(effects.contains(&Effect::RespondPermission {
        request: rid("r2"),
        decision: Decision::Deny
    }));
    assert!(
        effects
            .iter()
            .any(|e| matches!(e, Effect::Audit(a) if a.act == audit::Act::Deny && a.consent == Some(3)))
    );
    // Anything the policy doesn't answer is a card.
    assert_eq!(
        visible(&mut s, shell("a", "r3", "rm -rf build"), now),
        vec![Effect::AckPermission(rid("r3"))]
    );
    // Revoked (the app sends the list without it): a card again.
    visible(&mut s, Input::SetPolicies(Vec::new()), now);
    assert_eq!(
        visible(&mut s, shell("a", "r4", "git status"), now),
        vec![Effect::AckPermission(rid("r4"))]
    );
}

#[test]
fn paused_a_policy_answers_nothing() {
    let mut s = State::default();
    let now = Instant::now();
    visible(
        &mut s,
        Input::SetPolicies(vec![policy(1, "allow command git status")]),
        now,
    );
    visible(&mut s, Input::SetPresence(Presence::Paused), now);
    assert_eq!(
        visible(&mut s, shell("a", "r1", "git status"), now),
        vec![Effect::ReleasePermission(rid("r1"))]
    );
}

#[test]
fn a_policy_deny_beats_an_older_always_rule() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(
        &mut s,
        Input::SetRules(vec![Rule {
            machine: MachineId::local(),
            agent: AgentKind::Claude,
            cwd: "/home/me/vults".into(),
            tool: "Bash".into(),
            target: "Bash · git push origin main".into(),
        }]),
        now,
    );
    visible(
        &mut s,
        Input::SetPolicies(vec![policy(5, "deny command git push *")]),
        now,
    );
    let effects = visible(&mut s, shell("a", "r1", "git push origin main"), now);
    assert!(effects.contains(&Effect::RespondPermission {
        request: rid("r1"),
        decision: Decision::Deny
    }));
    // The rule still answers what no deny covers: a policy's allow never replaces it.
    visible(
        &mut s,
        Input::SetPolicies(vec![policy(5, "deny command git pull *")]),
        now,
    );
    let effects = visible(&mut s, shell("a", "r2", "git push origin main"), now);
    assert!(effects.contains(&Effect::RespondPermission {
        request: rid("r2"),
        decision: Decision::Allow
    }));
}

#[test]
fn a_policy_allows_only_in_a_session_it_saw_start() {
    let now = Instant::now();
    let text = "allow command git status";
    // First seen mid-session (after a restart): its folder is unknown, so nothing is allowed.
    let mut s = State::default();
    visible(&mut s, Input::SetPolicies(vec![policy(1, text)]), now);
    assert_eq!(
        visible(&mut s, shell("a", "r1", "git status"), now),
        vec![Effect::AckPermission(rid("r1"))]
    );
    // Started in `/`: the root sticks, and a later `cd` into a folder allows nothing either.
    let mut s = State::default();
    visible(&mut s, Input::SetPolicies(vec![policy(1, text)]), now);
    let Input::Agent(mut start) = agent("b", AgentEvent::SessionStarted) else {
        unreachable!()
    };
    start.cwd = Some("/".into());
    visible(&mut s, Input::Agent(start), now);
    assert_eq!(
        visible(&mut s, shell("b", "r2", "git status"), now),
        vec![Effect::AckPermission(rid("r2"))]
    );
    // Seen starting in its folder: allowed.
    visible(&mut s, agent("c", AgentEvent::SessionStarted), now);
    let effects = visible(&mut s, shell("c", "r3", "git status"), now);
    assert!(effects.contains(&Effect::RespondPermission {
        request: rid("r3"),
        decision: Decision::Allow
    }));
}

#[test]
fn a_session_may_be_continued_only_once_stopped_in_its_folder_for_ten_minutes() {
    let mut s = State::default();
    let now = Instant::now();
    let folder = "/home/me/vults";
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    assert!(
        s.continuable(folder, now).is_empty(),
        "a session at work is never continued"
    );
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), now);
    let c = s.continuable(folder, now);
    assert_eq!(c.len(), 1);
    assert_eq!(
        (c[0].key.session_id.as_str(), c[0].pid, c[0].ended),
        ("a", Some(42), false)
    );
    assert!(
        s.continuable("/elsewhere", now).is_empty(),
        "only the chat's folder"
    );
    assert!(
        s.continuable(folder, now + handoff::EXPIRES + Duration::from_secs(1))
            .is_empty(),
        "expired"
    );
    // A card waiting: its terminal answers that first.
    visible(&mut s, requested("a", "r1"), now);
    assert!(s.continuable(folder, now).is_empty());
    visible(&mut s, decide("r1", Decision::Allow), now);
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), now);
    // Ended: kept for ten minutes, though the flock no longer shows it.
    visible(&mut s, agent("a", AgentEvent::SessionEnded), now);
    let c = s.continuable(folder, now + Duration::from_secs(60));
    assert_eq!((c.len(), c[0].ended), (1, true));
    assert!(
        s.continuable(folder, now + handoff::EXPIRES + Duration::from_secs(1))
            .is_empty()
    );
    // One that moved into a subfolder resumes where it started, where its transcript is kept.
    visible(&mut s, agent("b", AgentEvent::SessionStarted), now);
    let Input::Agent(mut moved) = agent("b", AgentEvent::Stopped { message: None }) else {
        unreachable!()
    };
    moved.cwd = Some("/home/me/vults/sub".into());
    visible(&mut s, Input::Agent(moved), now);
    let c = s.continuable("/home/me/vults/sub", now);
    assert_eq!(c.first().map(|c| c.cwd.as_str()), Some("/home/me/vults"));
}

#[test]
fn a_phone_never_makes_a_rule_of_a_target_it_saw_cut() {
    let ask = |target: String| {
        let mut s = State::default();
        let now = Instant::now();
        visible(
            &mut s,
            agent(
                "a",
                AgentEvent::PermissionRequested {
                    request: rid("r1"),
                    tool: "Bash".into(),
                    target,
                    ask: Ask::default(),
                },
            ),
            now,
        );
        let binding = ledger::Binding::of(&s.pending[0]);
        let paired = Input::Paired {
            device: "phone".into(),
            counter: 1,
            binding,
            intent: Intent::DecideAlways { request: rid("r1") },
        };
        visible(&mut s, paired, now)
            .iter()
            .any(|e| matches!(e, Effect::RespondPermission { .. }))
    };
    assert!(ask("Bash · cargo test".into()));
    assert!(!ask(format!("Bash · {}", "x".repeat(MAX_PHONE_TARGET))));
}

#[test]
fn chat_offers_follow_local_time_and_flock_without_effects_or_answers() {
    use chat::ChatFollowup::{Explain, Flock, Next};
    use i18n::Lang;
    let now = Instant::now();
    let mut s = State::default();
    for (lang, morning, afternoon, evening) in [
        (Lang::En, "Good morning", "Good afternoon", "Good evening"),
        (Lang::PtBr, "Bom dia", "Boa tarde", "Boa noite"), // check-english:allow
        (Lang::Es, "Buenos días", "Buenas tardes", "Buenas noches"), // check-english:allow
        (Lang::Zh, "早上好", "下午好", "晚上好"),
    ] {
        reduce(&mut s, Input::SetLang(lang), now);
        for (hour, expected) in [
            (0, evening),
            (4, evening),
            (5, morning),
            (11, morning),
            (12, afternoon),
            (17, afternoon),
            (18, evening),
            (23, evening),
        ] {
            assert!(reduce(&mut s, Input::LocalHour(hour), now).is_empty());
            let view = s.view().chat;
            assert_eq!(view.greeting, expected);
            assert_eq!(view.followups, [Explain, Next]);
            assert_eq!(
                view.suggestions.iter().map(|q| q.id.as_str()).collect::<Vec<_>>(),
                ["help", "recent"]
            );
            assert!(
                view.suggestions
                    .iter()
                    .all(|q| q.session.is_none() && !q.text.is_empty())
            );
        }
    }
    reduce(&mut s, Input::SetLang(Lang::En), now);
    assert!(reduce(&mut s, Input::LocalHour(24), now).is_empty());
    assert_eq!(s.view().chat.greeting, "Ask Zeca");
    visible(&mut s, agent("working", AgentEvent::PromptSubmitted), now);
    assert!(s.view().chat.caption.starts_with("One agent"));
    assert_eq!(
        s.view().chat.suggestions[0].session.as_ref().unwrap().id,
        "working"
    );
    visible(&mut s, agent("thinking", AgentEvent::PromptSubmitted), now);
    assert!(s.view().chat.caption.starts_with("2 agents"));
    visible(
        &mut s,
        agent("failed", AgentEvent::StopFailed { error: None }),
        now,
    );
    assert_eq!(s.view().chat.suggestions[0].id, "failed");
    visible(&mut s, requested("waiting", "unanswered"), now);
    let approval = s.view().approval.unwrap();
    for lang in [Lang::En, Lang::PtBr, Lang::Es, Lang::Zh] {
        reduce(&mut s, Input::SetLang(lang), now);
        assert!(reduce(&mut s, Input::LocalHour(12), now).is_empty());
        let view = s.view();
        assert_eq!(view.approval.unwrap().request, approval.request);
        assert_eq!(view.chat.followups, [Explain, Next, Flock]);
        assert_eq!(
            view.chat
                .suggestions
                .iter()
                .map(|q| q.id.as_str())
                .collect::<Vec<_>>(),
            ["waiting", "failed", "recent"]
        );
        assert_eq!(
            view.chat.suggestions[0].session,
            Some(SessionRef {
                agent: AgentKind::Claude,
                id: "waiting".into(),
                machine: MachineId::local(),
            })
        );
        assert_eq!(view.chat.suggestions[1].session.as_ref().unwrap().id, "failed");
        assert!(!view.chat.caption.is_empty());
    }
    // Empty or still undiscovered folders retain a meaningful agent name.
    let mut sessions = s.view().sessions;
    sessions.retain(|row| row.id == "waiting");
    sessions[0].project.clear();
    assert_eq!(
        chat::view(&sessions, Some(12), Lang::En).caption,
        "claude is waiting for your answer."
    );
}

#[test]
fn voice_commands_allow_only_navigation_and_project_preferences() {
    let mut intents = quiet_intents();
    intents.extend([
        Intent::Decide {
            request: rid("r1"),
            decision: Decision::Allow,
        },
        Intent::DecideAlways { request: rid("r1") },
        Intent::Answer {
            request: rid("q1"),
            answers: vec![],
        },
    ]);
    for intent in intents {
        assert_eq!(
            intent.voice_command_allowed(),
            matches!(quiet_index(&intent), Some(2 | 5 | 6 | 7 | 8 | 10)),
            "{intent:?}"
        );
    }
}

fn watched_in_view(s: &State, id: &str) -> bool {
    s.view().sessions.iter().any(|v| v.id == id && v.watched)
}

#[test]
fn a_finish_while_its_terminal_is_in_front_is_marked_watched() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(&mut s, agent("b", AgentEvent::PromptSubmitted), now);
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), now);
    assert!(!watched_in_view(&s, "a"), "unknown focus stays loud");
    assert!(visible(&mut s, Input::Watched(Some(key("a"))), now).is_empty());
    assert!(watched_in_view(&s, "a"));
    assert!(!watched_in_view(&s, "b"), "only the session in front");
    // Finishing elsewhere: the app reads another window and says so.
    visible(&mut s, agent("b", AgentEvent::Stopped { message: None }), now);
    visible(&mut s, Input::Watched(None), now);
    assert!(!watched_in_view(&s, "a") && !watched_in_view(&s, "b"));
}

#[test]
fn a_card_is_never_quieted_by_the_terminal_in_front() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(&mut s, Input::Watched(Some(key("a"))), now);
    visible(&mut s, requested("a", "r1"), now);
    let v = s.view();
    let a = v.sessions.iter().find(|v| v.id == "a").unwrap();
    assert!(!a.watched, "a waiting card always sounds and opens");
    assert_eq!(a.attention, Attention::NeedsYou);
}

#[test]
fn a_new_turn_or_a_gone_session_forgets_the_watched_terminal() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(&mut s, agent("a", AgentEvent::Stopped { message: None }), now);
    visible(&mut s, Input::Watched(Some(key("a"))), now);
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    assert_eq!(s.watched, None);
    assert!(!watched_in_view(&s, "a"));
    visible(&mut s, Input::Watched(Some(key("a"))), now);
    visible(&mut s, agent("a", AgentEvent::SessionEnded), now);
    assert_eq!(s.watched, None);
    // A session the flock does not know is never watched.
    visible(&mut s, Input::Watched(Some(key("ghost"))), now);
    assert_eq!(s.watched, None);
}

#[test]
fn a_subagent_working_in_another_folder_does_not_move_its_session() {
    let mut s = State::default();
    let now = Instant::now();
    reduce(&mut s, agent("s1", AgentEvent::SessionStarted), now);
    let elsewhere = |sub: Option<&str>| {
        let Input::Agent(mut update) = agent("s1", AgentEvent::PromptSubmitted) else {
            unreachable!()
        };
        update.cwd = Some("/home/me/vults/.claude/worktrees/agent-1".into());
        update.agent_id = sub.map(str::to_string);
        Input::Agent(update)
    };
    reduce(&mut s, elsewhere(Some("sub-1")), now);
    let view = session_view(&s, "s1");
    assert_eq!(
        (view.project.as_str(), view.cwd.as_deref()),
        ("vults", Some("/home/me/vults"))
    );
    // The main agent moving is the session moving.
    reduce(&mut s, elsewhere(None), now);
    assert_eq!(session_view(&s, "s1").project, "agent-1");
}

#[test]
fn the_users_name_for_a_session_stays_whatever_the_agent_calls_it() {
    let mut s = State::default();
    let now = Instant::now();
    let rename = |id: &str, name: &str| {
        Input::User(Intent::Rename {
            session: key(id),
            name: name.into(),
        })
    };
    // A name never makes a bird.
    reduce(&mut s, rename("s1", "Mine"), now);
    assert!(s.sessions.is_empty());
    reduce(&mut s, agent("s1", AgentEvent::SessionStarted), now);
    reduce(&mut s, rename("s1", "  The   login\nfix "), now);
    assert_eq!(session_view(&s, "s1").named.as_deref(), Some("The login fix"));
    reduce(
        &mut s,
        Input::SessionTitled {
            session: key("s1"),
            title: "Billing".into(),
        },
        now,
    );
    let view = session_view(&s, "s1");
    assert_eq!(
        (view.named.as_deref(), view.title.as_deref()),
        (Some("The login fix"), Some("Billing"))
    );
    reduce(&mut s, rename("s1", &"x".repeat(200)), now);
    assert_eq!(
        session_view(&s, "s1").named.unwrap().chars().count(),
        SESSION_NAME
    );
    // Empty gives the name back to the agent.
    reduce(&mut s, rename("s1", "  "), now);
    assert_eq!(session_view(&s, "s1").named, None);
    assert!(s.session_names.is_empty());
}

#[test]
fn a_session_named_before_a_restart_comes_back_with_its_name() {
    let now = Instant::now();
    let mut before = State::default();
    reduce(&mut before, agent("s1", AgentEvent::SessionStarted), now);
    let effects = reduce(
        &mut before,
        Input::User(Intent::Rename {
            session: key("s1"),
            name: "Login fix".into(),
        }),
        now,
    );
    let [
        Effect::SaveSessionNames(saved),
        Effect::NameAgentSession { session, name },
    ] = &effects[..]
    else {
        panic!("the names are saved, and Claude Code is given it: {effects:?}");
    };
    assert_eq!((session, name.as_str()), (&key("s1"), "Login fix"));
    assert_eq!(saved, &vec![(key("s1"), "Login fix".to_string())]);
    // The app starts again with what it saved; the agent's next event brings the session back.
    let mut after = State {
        session_names: saved.clone(),
        ..State::default()
    };
    reduce(&mut after, agent("s1", AgentEvent::PromptSubmitted), now);
    assert_eq!(session_view(&after, "s1").named.as_deref(), Some("Login fix"));
    reduce(&mut after, agent("s2", AgentEvent::SessionStarted), now);
    assert_eq!(
        session_view(&after, "s2").named,
        None,
        "another session is not named by it"
    );
    // The oldest names go first.
    for n in 0..SESSION_NAMES + 5 {
        let id = format!("n{n}");
        reduce(&mut after, agent(&id, AgentEvent::SessionStarted), now);
        reduce(
            &mut after,
            Input::User(Intent::Rename {
                session: key(&id),
                name: "x".into(),
            }),
            now,
        );
    }
    assert_eq!(after.session_names.len(), SESSION_NAMES);
    assert_eq!(
        after.session_names.last().unwrap().0,
        key(&format!("n{}", SESSION_NAMES + 4))
    );
}

#[test]
fn a_session_keeps_the_agents_own_title_beside_its_folder() {
    let mut s = State::default();
    let now = Instant::now();
    let titled = |id: &str, title: &str| Input::SessionTitled {
        session: key(id),
        title: title.into(),
    };
    // A title never makes a bird: the session must be known first.
    reduce(&mut s, titled("s1", "Fix login"), now);
    assert!(s.sessions.is_empty());
    reduce(&mut s, agent("s1", AgentEvent::SessionStarted), now);
    reduce(&mut s, titled("s1", "Fix login"), now);
    let view = session_view(&s, "s1");
    assert_eq!(view.title.as_deref(), Some("Fix login"));
    assert_eq!(view.project, "vults", "the project stays the folder's");
    reduce(&mut s, titled("s1", "Billing"), now);
    assert_eq!(session_view(&s, "s1").title.as_deref(), Some("Billing"));
    reduce(&mut s, titled("s1", "  "), now);
    assert_eq!(session_view(&s, "s1").title, None);
}

#[test]
fn a_plan_may_be_allowed_with_its_edits_accepted_and_nothing_else_may() {
    let mut s = State::default();
    let now = Instant::now();
    let card = |session: &str, id: &str, tool: &str| {
        agent(
            session,
            AgentEvent::PermissionRequested {
                request: rid(id),
                tool: tool.into(),
                target: format!("{tool} · ## Fix login…"),
                ask: Ask {
                    full: Some("## Fix login\n1. Read\n2. Patch".into()),
                    cut: true,
                    ..Ask::default()
                },
            },
        )
    };
    let plan = |id: &str| Input::User(Intent::DecidePlan { request: rid(id) });
    // Another tool's card: the plan's button does nothing.
    visible(&mut s, card("a", "bash", "Bash"), now);
    assert!(visible(&mut s, plan("bash"), now).is_empty());
    // Another agent's plan: only Claude Code takes the session's mode from its hook.
    let mut codex = card("c", "codex-plan", "ExitPlanMode");
    if let Input::Agent(u) = &mut codex {
        u.session.agent = AgentKind::Codex;
    }
    visible(&mut s, codex, now);
    assert!(visible(&mut s, plan("codex-plan"), now).is_empty());
    // A Claude Code plan: allowed, with its edits accepted, audited as its own act.
    visible(&mut s, card("a", "p1", "ExitPlanMode"), now);
    let effects = reduce(&mut s, plan("p1"), now);
    assert!(effects.contains(&Effect::RespondPlan { request: rid("p1") }));
    assert!(
        effects
            .iter()
            .any(|e| matches!(e, Effect::Audit(a) if a.act == audit::Act::AllowAcceptingEdits))
    );
    // Answered once.
    assert!(visible(&mut s, plan("p1"), now).is_empty());
    // What to change: a no with the user's words, only on a plan's card, never empty.
    let revise = |id: &str, words: &str| {
        Input::User(Intent::RevisePlan {
            request: rid(id),
            feedback: words.into(),
        })
    };
    visible(&mut s, card("a", "bash2", "Bash"), now);
    assert!(visible(&mut s, revise("bash2", "use a flag"), now).is_empty());
    visible(&mut s, card("a", "p2", "ExitPlanMode"), now);
    assert!(visible(&mut s, revise("p2", "   "), now).is_empty());
    let effects = visible(&mut s, revise("p2", "  Keep the old API.  "), now);
    assert!(effects.contains(&Effect::RevisePlan {
        request: rid("p2"),
        feedback: "Keep the old API.".into()
    }));
    assert!(visible(&mut s, revise("p2", "again"), now).is_empty());
}

fn subagent_call(tool: &str) -> AgentEvent {
    AgentEvent::ToolStarted(Step {
        activity: Activity::Subagent,
        tool: tool.into(),
        detail: Some("explore the repo".into()),
    })
}

fn call_finished(tool: &str) -> AgentEvent {
    AgentEvent::ToolFinished {
        failed: false,
        target: Some(format!("{tool} · explore the repo")),
        diff: None,
    }
}

fn read_step() -> AgentEvent {
    AgentEvent::ToolStarted(Step {
        activity: Activity::Read,
        tool: "Read".into(),
        detail: Some("main.rs".into()),
    })
}

fn stopped(message: &str) -> AgentEvent {
    AgentEvent::Stopped {
        message: Some(message.into()),
    }
}

/// Claude Code's background agent: the main agent stops while it works. The session keeps
/// delegating, then finishes with the main agent's words when the subagent ends.
#[test]
fn a_stop_with_a_subagent_running_holds_the_session_until_it_ends() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", AgentEvent::SubagentStarted), now);
    // The launch returns at once: the call's end is not the subagent's.
    visible(&mut s, agent("a", call_finished("Agent")), now);
    visible(&mut s, agent("a", stopped("Started a background agent.")), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.subagents, session.held),
        (Status::Working, 1, true)
    );
    assert_eq!(session.activity, Some(Activity::Subagent));
    visible(&mut s, from_subagent("a", "sub-1", read_step()), now);
    assert_eq!(s.sessions[&key("a")].status, Status::Working);
    visible(&mut s, agent("a", AgentEvent::SubagentStopped), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.subagents, session.held),
        (Status::Finished, 0, false)
    );
    assert_eq!(session.activity, None);
    assert_eq!(session.note.as_deref(), Some("Started a background agent."));
}

/// Copilot, Cursor, Droid and Kimi send only a subagent's stop: its start is the main agent's
/// subagent call, counted once.
#[test]
fn an_agent_without_subagent_starts_counts_its_subagent_calls() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Task")), now);
    assert_eq!(s.sessions[&key("a")].subagents, 1);
    visible(&mut s, agent("a", AgentEvent::SubagentStopped), now);
    visible(&mut s, agent("a", call_finished("Task")), now);
    assert_eq!(s.sessions[&key("a")].subagents, 0);
    visible(&mut s, agent("a", stopped("Done.")), now);
    let session = &s.sessions[&key("a")];
    assert_eq!((session.status, session.held), (Status::Finished, false));
}

/// OpenCode and Antigravity send no subagent events at all: the call's own end settles it, and a
/// stop after it finishes as before.
#[test]
fn an_agent_without_subagent_events_settles_on_the_call_end() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Task")), now);
    visible(&mut s, agent("a", call_finished("Task")), now);
    assert_eq!(s.sessions[&key("a")].subagents, 0);
    visible(&mut s, agent("a", stopped("Done.")), now);
    assert_eq!(s.sessions[&key("a")].status, Status::Finished);
}

/// Claude's start for a call it announced is the same subagent, not a second one.
#[test]
fn a_subagent_start_claims_the_call_that_launched_it() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", AgentEvent::SubagentStarted), now);
    assert_eq!(s.sessions[&key("a")].subagents, 1);
    visible(&mut s, agent("a", AgentEvent::SubagentStopped), now);
    visible(&mut s, agent("a", call_finished("Agent")), now);
    assert_eq!(s.sessions[&key("a")].subagents, 0);
}

/// A subagent's stop that never comes does not keep the bird working: after the hold's silence
/// limit the session finishes.
#[test]
fn a_held_session_finishes_after_a_long_silence() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", AgentEvent::SubagentStarted), now);
    visible(&mut s, agent("a", stopped("Waiting on a subagent.")), now);
    visible(&mut s, Input::Tick, now + HELD_SILENT / 2);
    assert_eq!(s.sessions[&key("a")].status, Status::Working);
    visible(&mut s, Input::Tick, now + HELD_SILENT);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.subagents, session.held),
        (Status::Finished, 0, false)
    );
}

/// A failed turn is not held: its subagents are counted out with it.
#[test]
fn a_failed_stop_is_never_held() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", AgentEvent::SubagentStarted), now);
    visible(&mut s, agent("a", AgentEvent::StopFailed { error: None }), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.subagents, session.held),
        (Status::Failed, 0, false)
    );
}

/// While it delegates, the island says what each subagent does; a subagent's stop drops its line.
#[test]
fn each_running_subagent_shows_its_latest_step() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", AgentEvent::SubagentStarted), now);
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", AgentEvent::SubagentStarted), now);
    visible(&mut s, from_subagent("a", "one", read_step()), now);
    visible(&mut s, from_subagent("a", "two", read_step()), now);
    visible(&mut s, from_subagent("a", "one", read_step()), now);
    assert_eq!(
        s.view().sessions[0].delegates,
        vec!["Reading main.rs", "Reading main.rs"]
    );
    visible(
        &mut s,
        from_subagent("a", "one", AgentEvent::SubagentStopped),
        now,
    );
    assert_eq!(s.sessions[&key("a")].delegates.len(), 1);
    assert_eq!(s.sessions[&key("a")].delegates[0].0, "two");
    visible(
        &mut s,
        from_subagent("a", "two", AgentEvent::SubagentStopped),
        now,
    );
    assert!(s.view().sessions[0].delegates.is_empty());
}

#[test]
fn local_servers_keep_the_latest_first_each_once_and_three_at_most() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", read_step()), now);
    let seen = |urls: &[&str]| Input::Servers {
        session: key("a"),
        urls: urls.iter().map(|u| (*u).to_string()).collect(),
    };
    visible(&mut s, seen(&["http://localhost:5173"]), now);
    visible(
        &mut s,
        seen(&["http://localhost:3000", "http://localhost:5173"]),
        now,
    );
    assert_eq!(
        s.view().sessions[0].servers,
        vec!["http://localhost:3000", "http://localhost:5173"]
    );
    visible(&mut s, seen(&["http://localhost:1", "http://localhost:2"]), now);
    assert_eq!(
        s.view().sessions[0].servers,
        vec![
            "http://localhost:1",
            "http://localhost:2",
            "http://localhost:3000"
        ]
    );
    // A session not known (yet) keeps nothing.
    visible(
        &mut s,
        Input::Servers {
            session: key("b"),
            urls: vec!["http://localhost:9".into()],
        },
        now,
    );
    assert!(!s.sessions.contains_key(&key("b")));
}

/// The same event, heard by another machine's listener.
fn on(machine: &MachineId, input: Input) -> Input {
    let Input::Agent(mut u) = input else {
        unreachable!()
    };
    u.session.machine = machine.clone();
    Input::Agent(u)
}

fn key_on(machine: &MachineId, id: &str) -> SessionKey {
    key(id).on(machine)
}

fn distro(name: &str) -> MachineId {
    MachineId::wsl(name).expect("a distro name")
}

#[test]
fn a_session_and_its_card_are_of_the_machine_that_reported_them() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    visible(&mut s, requested("a", "r1"), now);
    visible(&mut s, on(&ubuntu, requested("b", "r2")), now);
    assert_eq!(s.sessions[&key("a")].machine, MachineId::local());
    assert_eq!(s.sessions[&key_on(&ubuntu, "b")].machine, ubuntu);
    assert_eq!(
        s.pending.iter().map(|p| p.machine.clone()).collect::<Vec<_>>(),
        [MachineId::local(), ubuntu.clone()]
    );
    assert_eq!(session_view(&s, "a").machine, MachineId::local());
    assert_eq!(session_view(&s, "b").machine, ubuntu);
    // The view says it as the one string the settings and the store keep.
    let view = serde_json::to_value(s.view()).expect("the view");
    let machines: Vec<&str> = view["sessions"]
        .as_array()
        .expect("sessions")
        .iter()
        .filter_map(|v| v["machine"].as_str())
        .collect();
    assert_eq!(machines.len(), 2);
    assert!(machines.contains(&"local") && machines.contains(&"wsl:Ubuntu"));
}

#[test]
fn a_rule_never_answers_a_card_from_another_machine() {
    let now = Instant::now();
    let (ubuntu, debian) = (distro("Ubuntu"), distro("Debian"));
    let rule = |machine: &MachineId| Rule {
        machine: machine.clone(),
        agent: AgentKind::Claude,
        cwd: "/home/me/vults".into(),
        tool: "Bash".into(),
        target: "Bash · cargo test".into(),
    };
    let machines = [MachineId::local(), ubuntu, debian];
    // The same agent, folder, tool and target everywhere: only the rule's own machine is answered.
    for ruled in &machines {
        for asking in &machines {
            let mut s = State::default();
            visible(&mut s, Input::SetRules(vec![rule(ruled)]), now);
            let effects = reduce(&mut s, on(asking, requested("a", "r1")), now);
            let answered = effects
                .iter()
                .any(|e| matches!(e, Effect::RespondPermission { .. }));
            assert_eq!(
                answered,
                ruled == asking,
                "a rule for {ruled} and a card from {asking}"
            );
            assert_eq!(s.pending.len(), usize::from(ruled != asking));
            // The audit line names where the answered call runs.
            for e in &effects {
                if let Effect::Audit(a) = e {
                    assert_eq!((a.actor, &a.machine), (audit::Actor::Rule, asking));
                }
            }
        }
    }
}

#[test]
fn always_makes_a_rule_for_the_cards_machine_and_answers_no_other() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    // The same request waits on this computer and in the distro.
    visible(&mut s, on(&ubuntu, requested("a", "r1")), now);
    visible(&mut s, requested("b", "r2"), now);
    let effects = reduce(
        &mut s,
        Input::User(Intent::DecideAlways { request: rid("r1") }),
        now,
    );
    let saved = effects.iter().find_map(|e| match e {
        Effect::SaveRules(rules) => Some(rules.clone()),
        _ => None,
    });
    let saved = saved.expect("a rule is saved");
    assert_eq!(saved.len(), 1);
    assert_eq!(saved[0].machine, ubuntu);
    assert!(
        !effects.contains(&Effect::RespondPermission {
            request: rid("r2"),
            decision: Decision::Allow
        }),
        "this computer's identical card is not the distro's to answer"
    );
    assert_eq!(s.pending.len(), 1);
    assert_eq!(s.pending[0].request, rid("r2"));
    for e in &effects {
        if let Effect::Audit(a) = e {
            assert_eq!(a.machine, ubuntu);
        }
    }
    // The next identical request in the distro is answered; this computer's still asks.
    visible(&mut s, decide("r2", Decision::Deny), now);
    let again = reduce(&mut s, on(&ubuntu, requested("a", "r3")), now);
    assert!(again.contains(&Effect::RespondPermission {
        request: rid("r3"),
        decision: Decision::Allow
    }));
    visible(&mut s, requested("b", "r4"), now);
    assert_eq!(s.pending.len(), 1, "no rule for this computer was made");
}

#[test]
fn a_policy_never_answers_a_card_from_another_machine() {
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    let text = "project /home/me/vults\nallow command git status\ndeny command git push *";
    let machines = [MachineId::local(), ubuntu];
    for accepted_on in &machines {
        for asking in &machines {
            let mut s = State::default();
            let mut active = policy(3, text);
            active.policy = active.policy.on(accepted_on.clone());
            visible(&mut s, Input::SetPolicies(vec![active]), now);
            visible(&mut s, on(asking, agent("a", AgentEvent::SessionStarted)), now);
            let same = accepted_on == asking;
            // Its allow.
            let effects = reduce(&mut s, on(asking, shell("a", "r1", "git status")), now);
            let allowed = effects.contains(&Effect::RespondPermission {
                request: rid("r1"),
                decision: Decision::Allow,
            });
            assert_eq!(allowed, same, "a policy for {accepted_on}, a card from {asking}");
            // Its deny, which elsewhere is a card like any other.
            let effects = reduce(&mut s, on(asking, shell("a", "r2", "git push origin main")), now);
            let denied = effects.contains(&Effect::RespondPermission {
                request: rid("r2"),
                decision: Decision::Deny,
            });
            assert_eq!(denied, same);
            assert_eq!(s.pending.len(), if same { 0 } else { 2 });
            for e in &effects {
                if let Effect::Audit(a) = e {
                    assert_eq!((a.actor, &a.machine), (audit::Actor::Policy, asking));
                }
            }
            // Nor does the card say a policy asked for it.
            assert!(s.view().approval.is_none_or(|a| a.why.is_none()));
        }
    }
}

#[test]
fn the_same_session_id_on_two_machines_is_two_sessions() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    let rule = Rule {
        machine: MachineId::local(),
        agent: AgentKind::Claude,
        cwd: "/home/me/vults".into(),
        tool: "Bash".into(),
        target: "Bash · cargo test".into(),
    };
    visible(&mut s, Input::SetRules(vec![rule]), now);
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    let before = s.sessions[&key("a")].clone();
    // The distro reports the same agent and session id: a session of its own, which no rule of
    // this computer answers. Its card is acknowledged and waits for a human.
    let effects = reduce(&mut s, on(&ubuntu, requested("a", "r1")), now);
    assert!(effects.contains(&Effect::AckPermission(rid("r1"))), "{effects:?}");
    assert!(
        !effects
            .iter()
            .any(|e| matches!(e, Effect::RespondPermission { .. }))
    );
    assert_eq!(s.sessions.len(), 2);
    assert_eq!(s.sessions[&key("a")], before);
    assert_eq!(s.pending[0].session, key_on(&ubuntu, "a"));
    // The view names each by its machine, and the card names its session's.
    let view = s.view();
    let mut machines: Vec<String> = view.sessions.iter().map(|v| v.machine.to_string()).collect();
    machines.sort();
    assert_eq!(machines, ["local", "wsl:Ubuntu"]);
    let card = view.approval.expect("the distro's card");
    assert_eq!(
        (card.machine.clone(), card.machine_name.as_deref()),
        (ubuntu.clone(), Some("Ubuntu"))
    );
    let named: Vec<Option<&str>> = view.sessions.iter().map(|v| v.machine_name.as_deref()).collect();
    assert!(
        named.contains(&None) && named.contains(&Some("Ubuntu")),
        "{named:?}"
    );
    // The distro's session ends: this computer's stays, and the distro's card ends with it.
    let effects = reduce(&mut s, on(&ubuntu, agent("a", AgentEvent::SessionEnded)), now);
    assert!(
        effects.contains(&Effect::ReleasePermission(rid("r1"))),
        "{effects:?}"
    );
    assert!(s.sessions.contains_key(&key("a")) && s.sessions.len() == 1);
    // Its own machine still drives this computer's, by its rule.
    let effects = reduce(&mut s, requested("a", "r2"), now);
    assert!(effects.contains(&Effect::RespondPermission {
        request: rid("r2"),
        decision: Decision::Allow
    }));
}

#[test]
fn a_claude_code_process_that_starts_another_session_ends_the_one_it_had() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    // One process, pid 7: its first conversation, then another id after a clear or a resume.
    let same = |session: &str, event: AgentEvent| {
        let Input::Agent(mut u) = agent(session, event) else {
            unreachable!()
        };
        u.terminal.pid = Some(7);
        Input::Agent(u)
    };
    visible(&mut s, same("first", AgentEvent::SessionStarted), now);
    visible(&mut s, agent("other", AgentEvent::SessionStarted), now);
    // The same pid in a distro is another process: it never ends this computer's session.
    visible(
        &mut s,
        on(&ubuntu, same("first", AgentEvent::SessionStarted)),
        now,
    );
    assert_eq!(s.sessions.len(), 3);
    visible(&mut s, same("second", AgentEvent::SessionStarted), now);
    let ids = |s: &State| {
        let mut ids: Vec<_> = s
            .sessions
            .keys()
            .map(|k| (k.session_id.clone(), k.machine.is_local()))
            .collect();
        ids.sort();
        ids
    };
    assert_eq!(
        ids(&s),
        [
            ("first".into(), false),
            ("other".into(), true),
            ("second".into(), true)
        ],
        "the older bird of that process leaves; another process and another machine stay"
    );
    // A tool event under a new id is not a new conversation: only a session start ends the old.
    visible(&mut s, same("third", AgentEvent::PromptSubmitted), now);
    assert!(s.sessions.contains_key(&key("second")));
    // A card still waiting keeps its session until it is answered.
    visible(&mut s, same("second", AgentEvent::SessionStarted), now);
    let Input::Agent(mut ask) = requested("second", "r9") else {
        unreachable!()
    };
    ask.terminal.pid = Some(7);
    reduce(&mut s, Input::Agent(ask), now);
    visible(&mut s, same("fourth", AgentEvent::SessionStarted), now);
    assert!(
        s.sessions.contains_key(&key("second")),
        "an event within the day keeps it"
    );
    assert!(!s.sessions.contains_key(&key("third")));
}

#[test]
fn a_command_that_names_a_session_reaches_only_its_machines() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(&mut s, on(&ubuntu, agent("a", AgentEvent::SessionStarted)), now);
    // Focus goes to the session of the machine named, and the view says which.
    let there = key_on(&ubuntu, "a");
    reduce(
        &mut s,
        Input::User(Intent::Focus {
            session: Some(there.clone()),
        }),
        now,
    );
    assert_eq!(s.focus, Some(there.clone()));
    assert_eq!(s.view().focus.map(|f| f.machine), Some(ubuntu.clone()));
    // A distro's terminal holds a Linux pid: it is not looked for on this computer.
    let jump = |s: &mut State, session: SessionKey| reduce(s, Input::User(Intent::Jump { session }), now);
    assert!(jump(&mut s, there.clone()).is_empty());
    assert!(matches!(jump(&mut s, key("a"))[..], [Effect::JumpToTerminal(_)]));
    // Its folder is no path here either: the effect names the machine, which is asked for it.
    let open =
        |s: &mut State, session: SessionKey| reduce(s, Input::User(Intent::OpenFolder { session }), now);
    assert_eq!(
        open(&mut s, there),
        vec![Effect::OpenFolderOn {
            machine: ubuntu.clone(),
            path: "/home/me/vults".into()
        }]
    );
    assert!(matches!(open(&mut s, key("a"))[..], [Effect::OpenFolder(_)]));
}

#[test]
fn a_distro_sessions_changed_file_opens_on_its_machine() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    let step = Step {
        activity: Activity::Edit,
        tool: "Edit".into(),
        detail: Some("main.rs".into()),
    };
    let diff = Diff {
        files: vec![FileDiff {
            path: "src/main.rs".into(),
            added: 1,
            removed: 0,
            hunks: vec![Hunk {
                old_start: Some(3),
                new_start: Some(3),
                lines: vec![" a".into(), "+b".into()],
            }],
        }],
        cut: false,
    };
    visible(
        &mut s,
        on(&ubuntu, agent("a", AgentEvent::ToolStarted(step))),
        now,
    );
    let finished = AgentEvent::ToolFinished {
        failed: false,
        target: None,
        diff: Some(diff),
    };
    visible(&mut s, on(&ubuntu, agent("a", finished)), now);
    let there = key_on(&ubuntu, "a");
    let step = s.sessions[&there].diffs.back().expect("a kept edit").step;
    let effects = reduce(
        &mut s,
        Input::User(Intent::OpenFile {
            session: there,
            step,
            file: 0,
        }),
        now,
    );
    assert_eq!(
        effects,
        vec![Effect::OpenFileOn {
            machine: ubuntu,
            path: "/home/me/vults/src/main.rs".into(),
            line: Some(4)
        }]
    );
}

#[test]
fn a_windows_folder_seen_from_a_distro_is_the_windows_project() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    let there = key_on(&ubuntu, "b");
    let mounted = "/home/me/site";
    visible(&mut s, on(&ubuntu, in_project("b", "site")), now);
    let windows = ProjectKey::local("C:\\work\\site");
    let rehome = |project: Option<ProjectKey>, cwd: &str| Input::Project {
        session: there.clone(),
        cwd: cwd.into(),
        project,
    };
    // Said for another folder than the session is in: dropped.
    reduce(&mut s, rehome(Some(windows.clone()), "/elsewhere"), now);
    assert_eq!(
        s.sessions[&there].project_key().map(|p| p.machine),
        Some(ubuntu.clone())
    );
    // Never to a project of another distro, and never for a session of this computer.
    let other = ProjectKey {
        machine: distro("Debian"),
        folder: "/home/me/site".into(),
    };
    reduce(&mut s, rehome(Some(other), mounted), now);
    assert_eq!(
        s.sessions[&there].project_key().map(|p| p.machine),
        Some(ubuntu.clone())
    );
    visible(&mut s, in_project("a", "site"), now);
    reduce(
        &mut s,
        Input::Project {
            session: key("a"),
            cwd: mounted.into(),
            project: Some(windows.clone()),
        },
        now,
    );
    assert_eq!(
        s.sessions[&key("a")].project_key(),
        Some(ProjectKey::local(mounted))
    );

    // The distro says its folder is a Windows one: the session's project is the Windows project.
    reduce(&mut s, rehome(Some(windows.clone()), mounted), now);
    assert_eq!(s.sessions[&there].project_key(), Some(windows.clone()));
    let effects = visible(
        &mut s,
        Input::User(Intent::SetProjectPref {
            session: there.clone(),
            pref: ProjectPref::Mute,
            on: true,
        }),
        now,
    );
    let muted = ProjectPrefs {
        mute: true,
        ..ProjectPrefs::default()
    };
    assert_eq!(
        effects,
        vec![Effect::SaveProjects(BTreeMap::from([(windows.clone(), muted)]))],
        "the choice is kept under the Windows folder, on this computer"
    );
    assert!(session_view(&s, "b").muted);
    // The session itself, its card and its rules stay the distro's.
    assert_eq!(s.sessions[&there].machine, ubuntu);
    // It moved to a folder of its own: the project follows the folder again.
    visible(&mut s, on(&ubuntu, in_project("b", "other")), now);
    assert_eq!(
        s.sessions[&there].project_key(),
        Some(ProjectKey {
            machine: ubuntu.clone(),
            folder: "/home/me/other".into()
        })
    );
    // And back, said to be the distro's own after all.
    visible(&mut s, on(&ubuntu, in_project("b", "site")), now);
    reduce(&mut s, rehome(None, mounted), now);
    assert_eq!(s.sessions[&there].project_key().map(|p| p.machine), Some(ubuntu));
}

#[test]
fn a_machine_that_went_away_takes_its_sessions_and_cards_with_it() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    let debian = distro("Debian");
    visible(&mut s, agent("a", AgentEvent::SessionStarted), now);
    visible(&mut s, on(&ubuntu, requested("a", "r1")), now);
    visible(&mut s, on(&ubuntu, agent("b", AgentEvent::SessionStarted)), now);
    visible(&mut s, on(&debian, agent("a", AgentEvent::SessionStarted)), now);
    assert_eq!((s.sessions.len(), s.pending.len()), (4, 1));
    let effects = reduce(&mut s, Input::MachineGone(ubuntu.clone()), now);
    // The waiting hook is let go (its connection closed with the stream), nothing is answered.
    assert!(
        effects.contains(&Effect::ReleasePermission(rid("r1"))),
        "{effects:?}"
    );
    assert!(
        !effects
            .iter()
            .any(|e| matches!(e, Effect::RespondPermission { .. }))
    );
    assert!(s.pending.is_empty());
    let left: Vec<&SessionKey> = s.sessions.keys().collect();
    assert_eq!(left.len(), 2);
    assert!(left.iter().all(|k| k.machine != ubuntu));
    // A distro's ended session is not offered to `/continue`: its transcript is not here.
    assert!(s.closed.iter().all(|c| c.key.machine.is_local()));
    // This computer never goes away.
    assert!(reduce(&mut s, Input::MachineGone(MachineId::local()), now).is_empty());
    assert_eq!(s.sessions.len(), 2);
}

#[test]
fn a_cards_binding_names_another_machine_and_this_computers_is_unchanged() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    visible(&mut s, requested("a", "r1"), now);
    let here = s.pending[0].clone();
    let mut there = here.clone();
    there.session.machine = ubuntu.clone();
    there.machine = ubuntu;
    assert_ne!(ledger::Binding::of(&here), ledger::Binding::of(&there));
    // A key with no machine on the wire is this computer's, and is written as before machines.
    let text = serde_json::to_string(&key("a")).expect("a key");
    assert!(!text.contains("machine"), "{text}");
    assert_eq!(
        serde_json::from_str::<SessionKey>(&text).expect("read back"),
        key("a")
    );
    let text = serde_json::to_string(&there.session).expect("a key");
    assert!(text.contains(r#""machine":"wsl:Ubuntu""#), "{text}");
    assert_eq!(
        serde_json::from_str::<SessionKey>(&text).expect("read back"),
        there.session
    );
}

#[test]
fn a_project_is_a_folder_on_a_machine() {
    let mut s = State::default();
    let now = Instant::now();
    let ubuntu = distro("Ubuntu");
    // The same folder path on this computer and in the distro.
    visible(&mut s, in_project("a", "site"), now);
    visible(&mut s, on(&ubuntu, in_project("b", "site")), now);
    let effects = visible(
        &mut s,
        Input::User(Intent::SetProjectPref {
            session: key_on(&ubuntu, "b"),
            pref: ProjectPref::Mute,
            on: true,
        }),
        now,
    );
    let muted = ProjectPrefs {
        mute: true,
        ..ProjectPrefs::default()
    };
    let there = ProjectKey {
        machine: ubuntu.clone(),
        folder: "/home/me/site".into(),
    };
    assert_eq!(
        effects,
        vec![Effect::SaveProjects(BTreeMap::from([(there, muted.clone())]))]
    );
    assert!(session_view(&s, "b").muted);
    assert!(
        !session_view(&s, "a").muted,
        "its namesake on this computer is not muted"
    );
    // Each is its own flock, drawing its own species.
    let flocks: Vec<&MachineId> = s.breeds.keys().map(|p| &p.machine).collect();
    assert_eq!(flocks, [&MachineId::local(), &ubuntu]);
    assert_ne!(species_of(&s, "a"), species_of(&s, "b"));
    // From the settings, by machine too.
    visible(
        &mut s,
        Input::SetProject {
            machine: MachineId::local(),
            cwd: "/home/me/site".into(),
            prefs: ProjectPrefs {
                hide: true,
                ..ProjectPrefs::default()
            },
        },
        now,
    );
    assert_eq!(s.projects.len(), 2);
    assert!(s.view().sessions.iter().all(|v| v.id != "a"), "hidden here");
    assert!(s.view().sessions.iter().any(|v| v.id == "b"), "shown there");
}

#[test]
fn a_rule_saved_before_machines_is_this_computers() {
    let old = r#"{ "agent": "claude", "cwd": "/home/me/p", "tool": "Bash", "target": "Bash · cargo test" }"#;
    let rule: Rule = serde_json::from_str(old).expect("an old rule");
    assert_eq!(rule.machine, MachineId::local());
    // Written back as it was: a release from before machines reads it unchanged.
    assert_eq!(
        serde_json::to_value(&rule).expect("json"),
        serde_json::from_str::<serde_json::Value>(old).expect("json")
    );
    let there = Rule {
        machine: distro("Ubuntu"),
        ..rule
    };
    let text = serde_json::to_string(&there).expect("json");
    assert!(text.contains(r#""machine":"wsl:Ubuntu""#), "{text}");
    assert_eq!(serde_json::from_str::<Rule>(&text).expect("a rule"), there);
    // A machine this version cannot name is refused, never read as this computer.
    assert!(serde_json::from_str::<Rule>(&text.replace("wsl:Ubuntu", "elsewhere")).is_err());
}

// ── When Zeca speaks unasked (K1) and the debrief on return (K2) ───────

/// One finished turn while the screen was locked, then back: the digest is the unasked line.
fn away_and_back(s: &mut State, id: &str, at: Instant) {
    working(s, id, at);
    visible(s, lock(true, &[]), at);
    visible(
        s,
        agent(id, AgentEvent::Stopped { message: None }),
        at + Duration::from_secs(1),
    );
    visible(s, lock(false, &[]), at + Duration::from_secs(2));
}

#[test]
fn at_most_four_unasked_lines_come_forward_in_any_hour() {
    let secs = Duration::from_secs;
    let mut s = State::default();
    let t = Instant::now();
    let mut spoke = Vec::new();
    for i in 0..6u64 {
        visible(&mut s, news(&format!("k{i}"), None, ""), t + secs(i * 60));
        spoke.push(s.view().alerts[0].speak);
    }
    assert_eq!(spoke, [true, true, true, true, false, false]);
    // Quiet is not lost: the alerts still wait in the island.
    assert_eq!(s.view().alerts.len(), MAX_ALERTS);
    // The window slides: an hour after the first line, one more may come forward.
    visible(&mut s, news("late", None, ""), t + secs(3600));
    assert!(s.view().alerts[0].speak, "the first line left the hour");
    visible(&mut s, news("later", None, ""), t + secs(3601));
    assert!(!s.view().alerts[0].speak, "the second is still within it");
    // The digest and the recap draw from the same budget.
    let mut d = State::default();
    for i in 0..4 {
        visible(&mut d, news(&format!("k{i}"), None, ""), t);
    }
    away_and_back(&mut d, "a", t + secs(5));
    assert!(!d.view().digest.expect("the digest still waits").speak);
    visible(&mut d, recap_due("2026-10-05"), t + secs(10));
    assert!(!d.view().recap.expect("the recap still waits").speak);
    visible(&mut d, Input::User(Intent::DismissRecap), t + secs(11));
    visible(&mut d, recap_due("2026-10-12"), t + secs(3600));
    assert!(d.view().recap.expect("a new week").speak, "an hour on, it speaks");
}

#[test]
fn nothing_comes_forward_in_full_screen_and_the_budget_is_kept() {
    let secs = Duration::from_secs;
    let mut s = State::default();
    let t = Instant::now();
    visible(&mut s, Input::FullScreen(true), t);
    for i in 0..3u64 {
        visible(&mut s, news(&format!("k{i}"), None, ""), t + secs(i));
    }
    assert!(s.view().alerts.iter().all(|a| !a.speak));
    away_and_back(&mut s, "a", t + secs(5));
    assert!(!s.view().digest.expect("the digest waits").speak);
    // Silence spent nothing: out of full screen, the hour's four are all there.
    assert_eq!(s.speech.left(t + secs(10)), speech::PER_HOUR);
    visible(&mut s, Input::FullScreen(false), t + secs(10));
    visible(&mut s, news("after", None, ""), t + secs(11));
    assert!(s.view().alerts[0].speak);
}

#[test]
fn a_card_still_opens_the_island_with_the_budget_spent_or_in_full_screen() {
    let secs = Duration::from_secs;
    let mut s = State::default();
    let t = Instant::now();
    for i in 0..5u64 {
        visible(&mut s, news(&format!("k{i}"), None, ""), t + secs(i));
    }
    assert_eq!(s.speech.left(t + secs(6)), 0);
    visible(&mut s, Input::FullScreen(true), t + secs(6));
    let effects = visible(&mut s, requested("a", "r1"), t + secs(7));
    assert!(
        effects.contains(&Effect::AckPermission(rid("r1"))),
        "the card is offered: a human may answer it"
    );
    let view = s.view();
    assert_eq!(view.approval.map(|a| a.request).as_deref(), Some("r1"));
    assert!(view.sessions.iter().any(|v| v.card), "the card is on screen");
    // The budget answers nothing.
    assert!(
        !effects
            .iter()
            .any(|e| matches!(e, Effect::RespondPermission { .. }))
    );
    // Nor does *never*: the next card comes as well.
    visible(&mut s, Input::SetSpeech(speech::Speak::Never), t + secs(8));
    visible(&mut s, decide("r1", Decision::Deny), t + secs(9));
    let effects = visible(&mut s, requested("a", "r2"), t + secs(10));
    assert!(effects.contains(&Effect::AckPermission(rid("r2"))));
    assert_eq!(s.view().approval.map(|a| a.request).as_deref(), Some("r2"));
}

#[test]
fn never_keeps_every_line_quiet_and_debrief_holds_them_for_the_return() {
    let secs = Duration::from_secs;
    let t = Instant::now();
    let mut never = State::default();
    visible(&mut never, Input::SetSpeech(speech::Speak::Never), t);
    away_and_back(&mut never, "a", t);
    assert!(!never.view().digest.expect("still there, quietly").speak);
    assert!(never.view().debrief.is_none());

    let mut held = State::default();
    visible(&mut held, Input::SetSpeech(speech::Speak::Debrief), t);
    visible(&mut held, recap_due("2026-10-05"), t);
    assert!(held.view().recap.is_none(), "held, not told now");
    away_and_back(&mut held, "a", t + secs(5));
    let view = held.view();
    assert!(view.digest.is_none());
    let debrief = view.debrief.expect("told on return");
    assert_eq!(
        debrief.lines,
        [
            "While you were away: 1 finished.",
            "Last week: 41 turns, 6 h 20 min with your agents, most on site."
        ]
    );
    // Read, it goes for good, and the recap's Monday is saved.
    let effects = visible(&mut held, Input::User(Intent::DismissDebrief), t + secs(9));
    assert_eq!(effects, [Effect::RecapSeen("2026-10-05".into())]);
    assert!(held.view().debrief.is_none());
    assert!(visible(&mut held, Input::User(Intent::DismissDebrief), t + secs(9)).is_empty());
    // A change of mind loses nothing held: it waits in the island quietly.
    visible(&mut held, recap_due("2026-10-12"), t + secs(10));
    visible(&mut held, Input::SetSpeech(speech::Speak::Now), t + secs(11));
    let recap = held.view().recap.expect("given back");
    assert!(!recap.speak && recap.monday == "2026-10-12");
}

#[test]
fn the_nights_debrief_is_told_once_on_return() {
    let secs = Duration::from_secs;
    let mut s = State::default();
    let t = Instant::now();
    let night = |day: &str| Input::Night {
        day: day.into(),
        text: " Finished M7; M8 is open. ".into(),
    };
    visible(&mut s, night("2026-12-02"), t);
    assert!(s.view().debrief.is_none(), "only on return");
    visible(&mut s, lock(true, &[]), t);
    visible(&mut s, lock(false, &[]), t + secs(60));
    let d = s.view().debrief.expect("told on return");
    assert_eq!(d.night.as_deref(), Some("Finished M7; M8 is open."));
    assert!(d.lines.is_empty());
    // Shown until read; read, its day is saved and the same night is not told again.
    let effects = visible(&mut s, Input::User(Intent::DismissDebrief), t + secs(61));
    assert_eq!(effects, [Effect::NightTold("2026-12-02".into())]);
    visible(&mut s, night("2026-12-02"), t + secs(62));
    visible(&mut s, lock(true, &[]), t + secs(63));
    visible(&mut s, lock(false, &[]), t + secs(64));
    assert!(s.view().debrief.is_none(), "never repeated");
    // A pause is away too; an empty night is nothing.
    visible(&mut s, night("2026-12-03"), t + secs(65));
    let empty = Input::Night {
        day: "2026-12-04".into(),
        text: "  ".into(),
    };
    visible(&mut s, empty, t + secs(65));
    visible(&mut s, Input::SetPresence(Presence::Paused), t + secs(66));
    visible(&mut s, Input::SetPresence(Presence::Island), t + secs(67));
    let d = s.view().debrief.expect("back from the pause");
    assert_eq!(d.night.as_deref(), Some("Finished M7; M8 is open."));
    // With *never*, the night stays in the Nest's memory only.
    let mut quiet = State::default();
    visible(&mut quiet, Input::SetSpeech(speech::Speak::Never), t);
    visible(&mut quiet, night("2026-12-02"), t);
    visible(&mut quiet, lock(true, &[]), t);
    visible(&mut quiet, lock(false, &[]), t + secs(1));
    assert!(quiet.view().debrief.is_none());
}

#[test]
fn a_card_says_its_risk_and_warns_outside_the_project() {
    let mut s = State::default();
    let t = Instant::now();
    let ask_in = |id: &str, tool: &str, target: &str, workdir: Option<&str>| {
        agent(
            "a",
            AgentEvent::PermissionRequested {
                request: RequestId(id.into()),
                tool: tool.into(),
                target: target.into(),
                ask: Ask {
                    workdir: workdir.map(Into::into),
                    ..Ask::default()
                },
            },
        )
    };
    // A session first seen mid-run has no known project folder: no warning, never a guess.
    visible(&mut s, ask_in("r0", "Read", "Read · /etc/hosts", None), t);
    let card = s.view().approval.expect("a card");
    assert_eq!((card.risk, card.outside), (Some(risk::Risk::Reads), None));
    visible(&mut s, decide("r0", Decision::Deny), t);
    s.sessions.clear();
    visible(&mut s, agent("a", AgentEvent::SessionStarted), t);
    visible(
        &mut s,
        ask_in("r1", "Bash", "Bash · rm -rf build", Some("/tmp/scratch")),
        t,
    );
    let card = s.view().approval.expect("a card");
    assert_eq!(card.risk, Some(risk::Risk::Destructive));
    assert_eq!(
        card.risk_line.as_deref(),
        Some("It can't be undone: it deletes or overwrites for good.")
    );
    assert_eq!(
        card.outside.as_deref(),
        Some("/tmp/scratch"),
        "the tool's own folder"
    );
    visible(&mut s, decide("r1", Decision::Deny), t);
    // Inside the project: a risk, no warning.
    visible(
        &mut s,
        ask_in("r2", "Edit", "Edit · /home/me/vults/src/a.rs", None),
        t,
    );
    let card = s.view().approval.expect("a card");
    assert_eq!(card.risk, Some(risk::Risk::Writes));
    assert_eq!(card.outside, None);
    visible(&mut s, decide("r2", Decision::Deny), t);
    // A file outside, through the agent's own folder.
    visible(&mut s, ask_in("r3", "Read", "Read · /etc/hosts", None), t);
    assert_eq!(
        s.view().approval.and_then(|c| c.outside).as_deref(),
        Some("/etc/hosts")
    );
    // The line informs only: nothing answered.
    assert_eq!(s.pending.len(), 1);
}
