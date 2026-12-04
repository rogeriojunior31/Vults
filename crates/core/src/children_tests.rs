//! The session's children (`crate::children`): each rule against the leak it guards.

use super::*;

fn with_call(input: Input, call: &str) -> Input {
    let Input::Agent(mut u) = input else {
        unreachable!()
    };
    u.call_id = Some(call.into());
    Input::Agent(u)
}

fn started_as(kind: &str) -> AgentEvent {
    AgentEvent::SubagentStarted(SubagentInfo {
        kind: Some(kind.into()),
        ..SubagentInfo::default()
    })
}

fn stopped_as(kind: &str) -> AgentEvent {
    AgentEvent::SubagentStopped(SubagentInfo {
        kind: Some(kind.into()),
        ..SubagentInfo::default()
    })
}

fn edit_step(file: &str) -> AgentEvent {
    AgentEvent::ToolStarted(Step {
        activity: Activity::Edit,
        tool: "Edit".into(),
        detail: Some(file.into()),
    })
}

fn live(s: &State) -> u32 {
    s.sessions[&key("a")].subagents()
}

/// Claude Code's prompt-suggestion helper stops after the turn's Stop with an empty kind and no
/// start: it must not count out a real background subagent, nor finish the held session.
#[test]
fn the_helpers_stop_with_an_empty_kind_is_ignored() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(
        &mut s,
        with_call(agent("a", subagent_call("Agent")), "call-1"),
        now,
    );
    visible(&mut s, from_subagent("a", "bg", started_as("Explore")), now);
    visible(
        &mut s,
        with_call(agent("a", call_finished("Agent")), "call-1"),
        now,
    );
    visible(&mut s, agent("a", stopped("Started a background agent.")), now);
    visible(&mut s, from_subagent("a", "helper", stopped_as("")), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.held, live(&s)),
        (Status::Working, true, 1)
    );
    let view = s.view();
    let child = &view.sessions[0].children[0];
    assert_eq!(
        (child.key.as_str(), child.kind.as_deref()),
        ("bg", Some("Explore"))
    );
    assert!(
        child.background,
        "a child that outlived its call runs in the background"
    );
    // Its own stop finishes the session, with the main agent's last words.
    visible(&mut s, from_subagent("a", "bg", stopped_as("Explore")), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.held, live(&s)),
        (Status::Finished, false, 0)
    );
    assert_eq!(session.note.as_deref(), Some("Started a background agent."));
}

/// A stop for an id the session never heard of counts nothing out.
#[test]
fn a_stop_for_an_unknown_id_is_ignored() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, from_subagent("a", "one", started_as("Explore")), now);
    visible(&mut s, from_subagent("a", "ghost", stopped_as("Explore")), now);
    assert_eq!(live(&s), 1);
}

/// A child's steps are its own: the session's status, activity, step count and turn stay its
/// main agent's.
#[test]
fn a_childs_steps_leave_the_main_agent_alone() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, from_subagent("a", "one", started_as("Explore")), now);
    for file in ["a.rs", "b.rs", "c.rs"] {
        visible(&mut s, from_subagent("a", "one", edit_step(file)), now);
    }
    let session = &s.sessions[&key("a")];
    assert_eq!(session.status, Status::Working);
    assert_eq!(session.activity, Some(Activity::Subagent));
    assert_eq!(session.step_count, 1);
    assert_eq!(session.turn.as_ref().map(|t| t.steps), Some(1));
    let view = s.view();
    let child = &view.sessions[0].children[0];
    assert_eq!((child.steps, child.doing.as_deref()), (3, Some("Editing c.rs")));
}

/// A subagent's stop releases its own waiting cards, never the main agent's.
#[test]
fn a_childs_stop_releases_its_cards_only() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", requested_event("main")), now);
    visible(&mut s, from_subagent("a", "one", started_as("Explore")), now);
    visible(&mut s, from_subagent("a", "one", requested_event("sub")), now);
    let view = s.view();
    let card = view
        .waiting
        .iter()
        .find(|c| c.request == "sub")
        .expect("the subagent's card");
    assert_eq!(card.from_subagent.as_deref(), Some("Explore"));
    assert_eq!(
        view.waiting
            .iter()
            .find(|c| c.request == "main")
            .map(|c| c.from_subagent.clone()),
        Some(None)
    );
    let effects = visible(&mut s, from_subagent("a", "one", stopped_as("Explore")), now);
    assert_eq!(effects, vec![Effect::ReleasePermission(rid("sub"))]);
    assert_eq!(s.pending.len(), 1);
    assert_eq!(s.pending[0].request, rid("main"));
}

/// A spawn call's end retires its child only while nothing claimed it.
#[test]
fn a_spawn_calls_end_retires_only_an_unclaimed_child() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, with_call(agent("a", subagent_call("Agent")), "c1"), now);
    visible(&mut s, with_call(agent("a", subagent_call("Agent")), "c2"), now);
    assert_eq!(live(&s), 2);
    // The start names its call: it claims c2, not the older c1.
    visible(
        &mut s,
        with_call(from_subagent("a", "two", started_as("Plan")), "c2"),
        now,
    );
    visible(&mut s, with_call(agent("a", call_finished("Agent")), "c1"), now);
    assert_eq!(live(&s), 1);
    visible(&mut s, with_call(agent("a", call_finished("Agent")), "c2"), now);
    assert_eq!(live(&s), 1, "a claimed child outlives its call");
}

/// A new prompt drops spawns nothing ever claimed, and old news of ended children.
#[test]
fn a_new_prompt_drops_unclaimed_spawns() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, from_subagent("a", "one", started_as("Explore")), now);
    assert_eq!(live(&s), 2);
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    assert_eq!(live(&s), 1);
    assert_eq!(s.sessions[&key("a")].children[0].id.as_deref(), Some("one"));
}

/// Each child goes silent on its own: one that stopped talking is counted out, the other runs on.
#[test]
fn a_silent_child_is_counted_out_alone() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, from_subagent("a", "old", started_as("Explore")), now);
    let later = now + children::CHILD_SILENT / 2;
    visible(&mut s, from_subagent("a", "new", started_as("Explore")), later);
    visible(&mut s, Input::Tick, now + children::CHILD_SILENT);
    let session = &s.sessions[&key("a")];
    let states: Vec<_> = session
        .children
        .iter()
        .map(|c| (c.id.as_deref(), c.state))
        .collect();
    assert_eq!(
        states,
        [
            (Some("old"), ChildState::Stopped),
            (Some("new"), ChildState::Running)
        ]
    );
}

/// A child heard while its main agent rests makes the session delegate; its stop finishes it.
#[test]
fn a_child_of_an_idle_session_shows_it_delegating() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", stopped("Done.")), now);
    visible(&mut s, from_subagent("a", "late", edit_step("a.rs")), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.activity, session.held),
        (Status::Working, Some(Activity::Subagent), true)
    );
    visible(
        &mut s,
        from_subagent("a", "late", AgentEvent::Stopped { message: None }),
        now,
    );
    assert_eq!(s.sessions[&key("a")].status, Status::Finished);
}

/// The agent's own records reconcile the children: one they stop listing is counted out after a
/// grace, one only they know is added; the agent's title names the session.
#[test]
fn the_agents_records_reconcile_children_and_title_the_session() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, from_subagent("a", "gone", started_as("Explore")), now);
    let report = |alive: &[&str], title: &str| Input::SessionMetrics {
        session: key("a"),
        info: crate::metrics::MetricInfo {
            title: Some(title.into()),
            alive: Some(alive.iter().map(|id| (*id).to_string()).collect()),
            ..Default::default()
        },
        partial: true,
        reset_context: false,
        cost_usd: None,
        cost_estimated: false,
        price_checked_at: None,
        elapsed_ms: None,
        context_percent: None,
        context_tokens: None,
    };
    visible(&mut s, report(&["fresh"], "Fix the parser"), now);
    assert_eq!(live(&s), 2, "the records may lag: a child heard just now stays");
    visible(
        &mut s,
        report(&["fresh"], "Another"),
        now + Duration::from_secs(120),
    );
    let session = &s.sessions[&key("a")];
    let ids: Vec<_> = session
        .children
        .iter()
        .filter(|c| c.state.live())
        .map(|c| c.id.as_deref())
        .collect();
    assert_eq!(ids, [Some("fresh")]);
    assert_eq!(session.title.as_deref(), Some("Fix the parser"));
    assert_eq!(session.metric_info.title, None);
}

/// Claude Code's background agent: the main agent stops while it works. The session keeps
/// delegating, then finishes with the main agent's words when the subagent ends.
#[test]
fn a_stop_with_a_subagent_running_holds_the_session_until_it_ends() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", AgentEvent::PromptSubmitted), now);
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", sub_start()), now);
    // The launch returns at once: the call's end is not the subagent's.
    visible(&mut s, agent("a", call_finished("Agent")), now);
    visible(&mut s, agent("a", stopped("Started a background agent.")), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.subagents(), session.held),
        (Status::Working, 1, true)
    );
    assert_eq!(session.activity, Some(Activity::Subagent));
    visible(&mut s, from_subagent("a", "sub-1", read_step()), now);
    assert_eq!(s.sessions[&key("a")].status, Status::Working);
    visible(&mut s, from_subagent("a", "sub-1", sub_stop()), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.subagents(), session.held),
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
    assert_eq!(s.sessions[&key("a")].subagents(), 1);
    visible(&mut s, agent("a", sub_stop()), now);
    visible(&mut s, agent("a", call_finished("Task")), now);
    assert_eq!(s.sessions[&key("a")].subagents(), 0);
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
    assert_eq!(s.sessions[&key("a")].subagents(), 0);
    visible(&mut s, agent("a", stopped("Done.")), now);
    assert_eq!(s.sessions[&key("a")].status, Status::Finished);
}

/// Claude's start for a call it announced is the same subagent, not a second one.
#[test]
fn a_subagent_start_claims_the_call_that_launched_it() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", sub_start()), now);
    assert_eq!(s.sessions[&key("a")].subagents(), 1);
    visible(&mut s, agent("a", sub_stop()), now);
    visible(&mut s, agent("a", call_finished("Agent")), now);
    assert_eq!(s.sessions[&key("a")].subagents(), 0);
}

/// A subagent's stop that never comes does not keep the bird working: after the hold's silence
/// limit the session finishes.
#[test]
fn a_held_session_finishes_after_a_long_silence() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", sub_start()), now);
    visible(&mut s, agent("a", stopped("Waiting on a subagent.")), now);
    visible(&mut s, Input::Tick, now + HELD_SILENT / 2);
    assert_eq!(s.sessions[&key("a")].status, Status::Working);
    visible(&mut s, Input::Tick, now + HELD_SILENT);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.subagents(), session.held),
        (Status::Finished, 0, false)
    );
}

/// A failed turn is not held: its subagents are counted out with it.
#[test]
fn a_failed_stop_is_never_held() {
    let mut s = State::default();
    let now = Instant::now();
    visible(&mut s, agent("a", subagent_call("Agent")), now);
    visible(&mut s, agent("a", sub_start()), now);
    visible(&mut s, agent("a", AgentEvent::StopFailed { error: None }), now);
    let session = &s.sessions[&key("a")];
    assert_eq!(
        (session.status, session.subagents(), session.held),
        (Status::Failed, 0, false)
    );
}

/// While it delegates, the island says what each subagent does; a subagent's stop ends its line.
#[test]
fn each_running_subagent_shows_its_latest_step() {
    let mut s = State::default();
    let now = Instant::now();
    for id in ["one", "two"] {
        visible(&mut s, agent("a", subagent_call("Agent")), now);
        visible(&mut s, from_subagent("a", id, sub_start()), now);
        visible(&mut s, from_subagent("a", id, read_step()), now);
    }
    let live = |s: &State| -> Vec<(String, Option<String>)> {
        let view = s.view();
        let live = view.sessions[0].children.iter().filter(|c| c.state.live());
        live.map(|c| (c.key.clone(), c.doing.clone())).collect()
    };
    let reading = Some("Reading main.rs".to_string());
    assert_eq!(
        live(&s),
        [("one".into(), reading.clone()), ("two".into(), reading.clone())]
    );
    visible(&mut s, from_subagent("a", "one", sub_stop()), now);
    assert_eq!(live(&s), [("two".into(), reading)]);
    visible(&mut s, from_subagent("a", "two", sub_stop()), now);
    assert!(live(&s).is_empty());
}
