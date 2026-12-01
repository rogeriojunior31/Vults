// A worktree per conversation (section 4, step 8): the app's sentences about one, shared by the
// chat (making it) and Recent (removing it with its conversation).
import { tk } from "./i18n";

/** Said word for word by the app when a turn would start in a checkout another turn works in. */
export const SHARED_CHECKOUT = tk("Another conversation is working in this checkout. Wait for its reply to end, or continue in a new worktree.");

// The app's own reasons (crates/workspace/src/git.rs, app/src/worktree.rs), known so they read in the user's language.
export const WORKTREE_SAID = [
  tk("This folder is not in a git repository."),
  tk("This repository has no commit yet: commit once before making a worktree."),
  tk("This repository has no folder beside it for a worktree."),
  tk("No free name for a worktree beside this one."),
  tk("That is not a branch Vults makes for a worktree."),
  tk("A worktree goes in a new folder beside the repository's."),
  tk("That folder exists already: look again for another name."),
  tk("That branch exists already: look again for another name."),
  tk("That worktree is gone already."),
  tk("That folder is not a git worktree."),
  tk("Only a linked worktree is removed, never the main checkout."),
  tk("The worktree has uncommitted changes, so it stays. Commit or discard them first."),
  tk("The worktree holds ignored files, such as a .env or build output, so it stays. Remove them first, or remove the worktree from a terminal."),
  tk("Another conversation still works in that worktree, so it stays."),
  tk("Vults could not tell whether the worktree is clean, so it stays."),
  tk("Worktrees are made from the island or Nest."),
  tk("The conversation has no project folder."),
  tk("The repository could not be read."),
  tk("Vults did not make that worktree, so it never removes it."),
  tk("A conversation is working in that worktree: wait for its reply to end."),
  tk("git could not be started."),
  tk("git took too long and was stopped."),
];
