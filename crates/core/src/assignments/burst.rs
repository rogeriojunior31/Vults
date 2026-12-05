//! *Burst* (SPEC-2): Zeca proposes splitting one piece of work into slices, each handed to a
//! different specialist at the same time. The card shows every slice whole and how much of the
//! answers comes back; nothing runs until the user allows it, and a denial with words is how the
//! user changes the plan. Each slice is an ordinary assignment, under the same guards.

/// Fewest slices: one is a plain hand-off.
pub const MIN_SLICES: usize = 2;
/// Most slices on one card: each is a specialist working at once.
pub const MAX_SLICES: usize = 6;
/// Bytes of all the answers together that come back to Zeca to combine.
pub const SYNTHESIS_BUDGET: usize = 24 * 1024;

/// One slice: which specialist, and its whole task.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Slice {
    pub profile: String,
    pub task: String,
}

/// Bytes of each answer Zeca reads: the budget shared evenly.
pub fn answer_budget(slices: usize) -> usize {
    SYNTHESIS_BUDGET / slices.max(1)
}

/// A plan Zeca may put on a card: between [`MIN_SLICES`] and [`MAX_SLICES`] slices, each for a
/// different specialist (one runs one task at a time), with a task of at most `max_task` chars.
pub fn validate(slices: &[Slice], max_task: usize) -> Result<(), String> {
    if !(MIN_SLICES..=MAX_SLICES).contains(&slices.len()) {
        return Err(format!(
            "A burst has {MIN_SLICES} to {MAX_SLICES} slices; for one task, hand it to one specialist."
        ));
    }
    for (i, slice) in slices.iter().enumerate() {
        if slice.task.trim().is_empty() {
            return Err(format!("Slice {} has no task.", i + 1));
        }
        if slice.task.chars().count() > max_task || slice.task.contains('\0') {
            return Err(format!(
                "A slice's task is at most {max_task} characters of text."
            ));
        }
        if slices[..i].iter().any(|s| s.profile == slice.profile) {
            return Err(format!(
                "`{}` has two slices. A specialist works on one task at a time: give each slice to a different one.",
                slice.profile
            ));
        }
    }
    Ok(())
}

/// The card's whole text: every slice numbered, with its specialist and its task.
pub fn card_text(slices: &[(String, String)]) -> String {
    slices
        .iter()
        .enumerate()
        .map(|(i, (title, task))| format!("{}. {title}\n{}", i + 1, task.trim()))
        .collect::<Vec<_>>()
        .join("\n\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn slice(profile: &str, task: &str) -> Slice {
        Slice {
            profile: profile.into(),
            task: task.into(),
        }
    }

    #[test]
    fn a_plan_has_two_to_six_slices_each_for_a_different_specialist() {
        assert!(validate(&[slice("a", "x"), slice("b", "y")], 100).is_ok());
        assert!(validate(&[slice("a", "x")], 100).unwrap_err().contains("2 to 6"));
        let seven: Vec<Slice> = (0..7).map(|i| slice(&format!("p{i}"), "x")).collect();
        assert!(validate(&seven, 100).is_err());
        assert!(
            validate(&[slice("a", "x"), slice("a", "y")], 100)
                .unwrap_err()
                .contains("one task at a time")
        );
        assert!(
            validate(&[slice("a", "x"), slice("b", "  ")], 100)
                .unwrap_err()
                .contains("Slice 2")
        );
        assert!(validate(&[slice("a", "x"), slice("b", &"y".repeat(101))], 100).is_err());
    }

    #[test]
    fn the_card_shows_every_slice_and_the_budget_is_shared() {
        let text = card_text(&[
            ("Reviewer".into(), " Review it. ".into()),
            ("Docs".into(), "Write it.".into()),
        ]);
        assert_eq!(text, "1. Reviewer\nReview it.\n\n2. Docs\nWrite it.");
        assert_eq!(answer_budget(4), SYNTHESIS_BUDGET / 4);
        assert_eq!(answer_budget(0), SYNTHESIS_BUDGET);
    }
}
