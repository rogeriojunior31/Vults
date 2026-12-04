//! What the CLI is sent: the inline system prompt, the dropped files, a slash command.

use std::path::{Path, PathBuf};

use crate::{PERSONA, Turn, file_dirs, is_image, prompt};

#[test]
fn prompts() {
    let turn = Turn {
        text: "what is this?".into(),
        files: vec![PathBuf::from("/inbox/a.rs")],
        ..Turn::default()
    };
    let first = prompt(&turn, Some(PERSONA));
    assert!(first.starts_with(PERSONA));
    assert!(first.contains("\"/inbox/a.rs\""));
    assert!(first.ends_with("what is this?"));
    assert_eq!(
        prompt(
            &Turn {
                text: "hi".into(),
                ..Turn::default()
            },
            None
        ),
        "hi"
    );
    assert_eq!(file_dirs(&turn), vec![PathBuf::from("/inbox")]);
    assert!(is_image(Path::new("x.PNG")));
}

#[test]
fn a_slash_command_starts_the_message_or_it_never_runs() {
    let command = Turn {
        text: "/compact keep the plan".into(),
        context: Some("<today>Friday</today>".into()),
        ..Turn::default()
    };
    assert_eq!(prompt(&command, None), "/compact keep the plan");
    // The first turn's inline system prompt still arrives, after the command.
    let first = prompt(&command, Some(PERSONA));
    assert!(first.starts_with("/compact keep the plan\n\n"));
    assert!(first.ends_with(PERSONA));
    // With files dropped it is a message about them, as before.
    let with_file = Turn {
        files: vec![PathBuf::from("/inbox/a.rs")],
        ..command
    };
    assert!(prompt(&with_file, None).starts_with("<today>"));
}
