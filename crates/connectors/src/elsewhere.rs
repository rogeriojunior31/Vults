//! Running a connector's CLI on another machine (docs/dev/wsl.md, G1 and G2): the user chooses
//! whether Connections use this computer's `gh` and its login, or a WSL distro's. This crate
//! knows no machine: the app gives it a [`Runner`], asked before each start, which either runs
//! the command where the user chose and gives back what it wrote, or says to run it here.
//!
//! Nothing else changes with the place: the same arguments, the same limits, the same gate
//! before the request, and never a token in the app's hands.

use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, RwLock};

use tokio::process::Command;

use crate::Error;

/// What a CLI run elsewhere wrote.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ran {
    pub success: bool,
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
    /// Its output was longer than the limit: what is here is its start.
    pub cut: bool,
}

/// What a [`Runner`] gives: what the CLI wrote there, or none to run it here.
pub type Answer<'a> = Pin<Box<dyn Future<Output = Option<Result<Ran, Error>>> + Send + 'a>>;

/// Where a connector's CLI runs when it is not this computer.
pub trait Runner: Send + Sync {
    /// Runs `command` (its program by name, its arguments, the variables it sets) with `input`
    /// on its standard input, keeping at most `limit` bytes of what it prints. `None`: it runs
    /// on this computer, as ever.
    fn run<'a>(&'a self, command: &'a Command, input: Option<&'a [u8]>, limit: usize) -> Answer<'a>;
}

static RUNNER: RwLock<Option<Arc<dyn Runner>>> = RwLock::new(None);

/// The runner every connector CLI is offered to from now on; none runs everything here.
pub fn set_runner(runner: Option<Arc<dyn Runner>>) {
    *RUNNER.write().unwrap_or_else(|e| e.into_inner()) = runner;
}

/// Offers `command` to the app's runner. `None` when it is to run on this computer.
pub(crate) async fn run(command: &Command, input: Option<&[u8]>, limit: usize) -> Option<Result<Ran, Error>> {
    let runner = RUNNER.read().unwrap_or_else(|e| e.into_inner()).clone()?;
    runner.run(command, input, limit).await
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
pub(crate) mod tests {
    use super::*;
    use std::sync::Mutex;

    /// The runner is one for the process: tests that set it take turns.
    pub(crate) static TURN: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

    /// What a runner was asked: the arguments, the input, the limit.
    pub(crate) type Asked = (Vec<String>, Option<Vec<u8>>, usize);

    /// Answers every `gh` with one canned answer and keeps what it was asked; anything else
    /// runs here.
    pub(crate) struct Canned {
        pub answer: Ran,
        pub asked: Mutex<Vec<Asked>>,
    }

    impl Runner for Canned {
        fn run<'a>(&'a self, command: &'a Command, input: Option<&'a [u8]>, limit: usize) -> Answer<'a> {
            Box::pin(async move {
                let command = command.as_std();
                if command.get_program() != "gh" {
                    return None;
                }
                let args = command
                    .get_args()
                    .map(|arg| arg.to_string_lossy().into_owned())
                    .collect();
                self.asked
                    .lock()
                    .unwrap()
                    .push((args, input.map(<[u8]>::to_vec), limit));
                Some(Ok(self.answer.clone()))
            })
        }
    }

    #[tokio::test]
    async fn the_board_and_the_calendar_are_asked_of_the_machine_the_user_chose() {
        use crate::Connector;
        let _turn = TURN.lock().await;
        let canned = Arc::new(Canned {
            answer: Ran {
                success: false,
                stdout: Vec::new(),
                stderr: b"gh: To get started with GitHub CLI, please run: gh auth login".to_vec(),
                cut: false,
            },
            asked: Mutex::new(Vec::new()),
        });
        set_runner(Some(canned.clone()));
        // What that machine's `gh` says is read as this computer's would be: not signed in.
        let board = crate::github::GitHub.poll().await;
        let calendar = crate::github::calendar().await;
        set_runner(None);
        assert!(matches!(board, Err(Error::Auth(_))), "{board:?}");
        assert!(matches!(calendar, Err(Error::Auth(_))), "{calendar:?}");
        let asked = canned.asked.lock().unwrap();
        assert_eq!(asked.len(), 2, "each ran there once, and nothing ran here");
        for (args, input, _) in asked.iter() {
            assert_eq!(args[..3], ["api", "graphql", "-f"]);
            assert!(args[3].starts_with("query="));
            assert!(input.is_none());
        }
    }

    #[tokio::test]
    async fn with_no_runner_everything_runs_here() {
        let _turn = TURN.lock().await;
        set_runner(None);
        assert!(run(&Command::new("gh"), None, 16).await.is_none());
    }
}
