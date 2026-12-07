//! *Check before done* (SPEC-2) for a hand-off: the author's answer checked by the specialist the
//! user chose, and fixed by the author, within the rounds and time of [`check_done`].

use vults_core::assignments::check_done::{self, CheckEnd, Verdict};
use vults_core::assignments::{AssignmentGuard, AssignmentMode, format_provenance_header};

use super::{Delegated, Runner, Specialist};

/// Who handed the work over, and how: the checker and the author's fixes run under the same guards.
pub(crate) struct Lineage<'a> {
    pub caller: &'a str,
    pub ancestors: &'a [String],
    pub depth: u8,
    pub mode: AssignmentMode,
}

/// *Check before done* (SPEC-2): `first` checked by the author's checker and fixed by the author
/// until it passes, [`check_done::MAX_ROUNDS`] or [`check_done::BUDGET`] run out, or the checker
/// cannot run. Returns the answer as it stands and how the check ended; no end when it is off.
pub(crate) async fn checked(
    runner: &dyn Runner,
    specialists: &[Specialist],
    author: &Specialist,
    task: &str,
    first: String,
    lineage: &Lineage<'_>,
) -> (String, Option<CheckEnd>) {
    let Some(id) = runner.checker(&author.id).filter(|id| *id != author.id) else {
        return (first, None);
    };
    let not_checked = |answer: String, reason: String| (answer, Some(CheckEnd::NotChecked(reason)));
    let Some(checker) = specialists.iter().find(|s| s.id == id) else {
        return not_checked(first, format!("its checker `{id}` is archived or gone."));
    };
    let by = checker.title.clone();
    if let Err(why) = runner.ready(&checker.id).await {
        return not_checked(first, format!("{by} could not run: {why}"));
    }
    if let Err(why) =
        AssignmentGuard::check_dispatch(lineage.caller, &checker.id, lineage.ancestors, lineage.depth)
    {
        return not_checked(first, format!("{by} could not take it: {why}"));
    }
    let start = runner.now();
    let mut answer = first;
    for round in 1..=check_done::MAX_ROUNDS {
        if runner.now().duration_since(start) > check_done::BUDGET {
            return not_checked(answer, "the 30 minutes for checks ran out.".into());
        }
        // The checker reads and judges; it never changes anything.
        let ask = check_done::check_prompt(&author.title, task, &answer);
        let ask = format_provenance_header(lineage.caller, AssignmentMode::Consult, &ask);
        let verdict = match runner.run(&checker.id, ask).await {
            Ok(Delegated::Answered(reply)) => check_done::parse_verdict(&reply),
            Ok(Delegated::Stopped) => return not_checked(answer, format!("the user stopped {by}'s check.")),
            Ok(Delegated::Failed(e)) | Err(e) => {
                return not_checked(answer, format!("{by} could not check it: {}", short(&e)));
            }
        };
        let issues = match verdict {
            Some(Verdict::Pass) => return (answer, Some(CheckEnd::Checked { by, rounds: round })),
            None => return not_checked(answer, format!("{by}'s reply gave no PASS or ISSUES verdict.")),
            Some(Verdict::Issues(issues)) if round == check_done::MAX_ROUNDS => {
                return not_checked(
                    answer,
                    format!("{by} still found problems after {round} rounds:\n{issues}"),
                );
            }
            Some(Verdict::Issues(issues)) => issues,
        };
        if runner.now().duration_since(start) > check_done::BUDGET {
            return not_checked(answer, "the 30 minutes for checks ran out.".into());
        }
        let fix = check_done::fix_prompt(&by, task, &answer, &issues);
        let fix = format_provenance_header(lineage.caller, lineage.mode, &fix);
        match runner.run(&author.id, fix).await {
            Ok(Delegated::Answered(next)) if !next.trim().is_empty() => answer = next,
            Ok(Delegated::Stopped) => {
                return not_checked(answer, format!("the user stopped {}'s fix.", author.title));
            }
            Ok(Delegated::Answered(_)) => {
                return not_checked(answer, format!("{} gave no answer to fix.", author.title));
            }
            Ok(Delegated::Failed(e)) | Err(e) => {
                let who = &author.title;
                return not_checked(
                    answer,
                    format!("{who} could not fix what {by} found: {}", short(&e)),
                );
            }
        }
    }
    unreachable!("the last round always returns")
}

fn short(error: &str) -> String {
    error.chars().take(300).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::delegate::Ask;
    use serde_json::json;
    use std::sync::{Arc, Mutex};
    use vults_agents::driver::BoxFuture;
    use vults_chat::tools::Tool;
    use vults_core::i18n::Lang;

    /// Plays the author and its checker from scripts, and says who checks whom.
    struct Scripted {
        replies: Mutex<std::collections::VecDeque<Result<Delegated, String>>>,
        ran: Mutex<Vec<(String, String)>>,
        checker: Option<String>,
        ready: Result<(), String>,
        clock: Mutex<std::time::Instant>,
        tick: std::time::Duration,
    }

    impl Runner for Scripted {
        fn run<'a>(&'a self, profile: &'a str, task: String) -> BoxFuture<'a, Result<Delegated, String>> {
            self.ran.lock().unwrap().push((profile.to_owned(), task));
            *self.clock.lock().unwrap() += self.tick;
            let next = self
                .replies
                .lock()
                .unwrap()
                .pop_front()
                .expect("a scripted reply");
            Box::pin(async move { next })
        }
        fn lang(&self) -> Lang {
            Lang::En
        }
        fn checker(&self, _: &str) -> Option<String> {
            self.checker.clone()
        }
        fn ready<'a>(&'a self, _: &'a str) -> BoxFuture<'a, Result<(), String>> {
            let ready = self.ready.clone();
            Box::pin(async move { ready })
        }
        fn now(&self) -> std::time::Instant {
            *self.clock.lock().unwrap()
        }
    }

    fn scripted(checker: Option<&str>, replies: Vec<Result<Delegated, String>>) -> Scripted {
        Scripted {
            replies: Mutex::new(replies.into()),
            ran: Mutex::new(Vec::new()),
            checker: checker.map(str::to_owned),
            ready: Ok(()),
            clock: Mutex::new(std::time::Instant::now()),
            tick: std::time::Duration::from_secs(1),
        }
    }

    fn said(text: &str) -> Result<Delegated, String> {
        Ok(Delegated::Answered(text.into()))
    }

    fn specialists() -> Vec<Specialist> {
        [("reviewer", "Reviewer"), ("custom-3", "Docs")]
            .map(|(id, title)| Specialist {
                id: id.into(),
                title: title.into(),
                about: String::new(),
            })
            .to_vec()
    }

    async fn run_checked(runner: &Scripted) -> (String, Option<CheckEnd>) {
        let all = specialists();
        let lineage = Lineage {
            caller: "zeca",
            ancestors: &[],
            depth: 0,
            mode: AssignmentMode::Work,
        };
        checked(runner, &all, &all[1], "Write the notes.", "v1".into(), &lineage).await
    }

    #[tokio::test]
    async fn a_check_fixes_until_it_passes_and_says_so() {
        let runner = scripted(
            Some("reviewer"),
            vec![said("ISSUES\n- the date is wrong"), said("v2"), said("PASS")],
        );
        let (text, end) = run_checked(&runner).await;
        assert_eq!(text, "v2");
        assert_eq!(
            end.unwrap().footer(),
            "Checked by Reviewer: it passed check 2, after fixing what the earlier checks found."
        );
        let ran = runner.ran.lock().unwrap();
        let who: Vec<&str> = ran.iter().map(|(p, _)| p.as_str()).collect();
        assert_eq!(who, ["reviewer", "custom-3", "reviewer"]);
        // The checker only reads; the author's fix carries what was found, quoted.
        assert!(ran[0].1.starts_with("[From zeca · mode=consult]") && ran[0].1.contains("<answer_to_check"));
        assert!(ran[1].1.starts_with("[From zeca · mode=work]") && ran[1].1.contains("- the date is wrong"));
    }

    #[tokio::test]
    async fn no_check_runs_when_it_is_off_and_a_failed_check_is_never_a_pass() {
        let off = scripted(None, vec![]);
        assert_eq!(run_checked(&off).await, ("v1".into(), None));
        assert!(off.ran.lock().unwrap().is_empty());

        // The checker's engine is not there: no swap, the answer goes back marked.
        let mut away = scripted(Some("reviewer"), vec![]);
        away.ready = Err("Claude Code is not signed in here.".into());
        let (text, end) = run_checked(&away).await;
        assert_eq!(text, "v1");
        assert_eq!(
            end.unwrap().footer(),
            "Not checked: Reviewer could not run: Claude Code is not signed in here."
        );
        assert!(away.ran.lock().unwrap().is_empty());

        let gone = scripted(Some("custom-9"), vec![]);
        assert!(
            run_checked(&gone)
                .await
                .1
                .unwrap()
                .footer()
                .starts_with("Not checked: its checker `custom-9`")
        );

        let vague = scripted(Some("reviewer"), vec![said("Looks fine.")]);
        assert!(
            run_checked(&vague)
                .await
                .1
                .unwrap()
                .footer()
                .contains("no PASS or ISSUES verdict")
        );

        let broken = scripted(
            Some("reviewer"),
            vec![Ok(Delegated::Failed("Chat is busy.".into()))],
        );
        assert_eq!(
            run_checked(&broken).await.1.unwrap().footer(),
            "Not checked: Reviewer could not check it: Chat is busy."
        );

        // Itself as checker is the author's own model: never.
        let itself = scripted(Some("custom-3"), vec![]);
        assert_eq!(run_checked(&itself).await, ("v1".into(), None));
    }

    #[tokio::test]
    async fn a_check_stops_at_three_rounds_or_thirty_minutes() {
        let issues = || said("ISSUES\n- still wrong");
        let stubborn = scripted(
            Some("reviewer"),
            vec![issues(), said("v2"), issues(), said("v3"), issues()],
        );
        let (text, end) = run_checked(&stubborn).await;
        assert_eq!(text, "v3");
        let footer = end.unwrap().footer();
        assert!(
            footer.starts_with("Not checked: Reviewer still found problems after 3 rounds"),
            "{footer}"
        );
        assert!(footer.ends_with("- still wrong"));

        let mut slow = scripted(Some("reviewer"), vec![issues(), said("v2")]);
        slow.tick = check_done::BUDGET;
        let (text, end) = run_checked(&slow).await;
        assert_eq!(text, "v2");
        assert_eq!(
            end.unwrap().footer(),
            "Not checked: the 30 minutes for checks ran out."
        );
    }

    #[tokio::test]
    async fn the_card_says_who_checks_and_the_answer_carries_the_footer() {
        let runner = Arc::new(scripted(Some("reviewer"), vec![said("draft"), said("PASS")]));
        let tool = Ask::new(specialists(), runner.clone());
        let input = json!({ "profile": "custom-3", "task": "Write the notes." });
        let card = tool.approval(&input).unwrap().await.unwrap();
        assert!(
            card.description
                .ends_with("Reviewer checks the answer and Docs fixes what it finds, up to 3 rounds.")
        );
        let text = tool.call_approved(&input, &card.context).await.unwrap();
        assert!(text.contains("draft") && text.ends_with("Checked by Reviewer: it passed the first check."));
    }
}
