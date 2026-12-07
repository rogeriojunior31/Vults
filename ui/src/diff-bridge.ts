// Tauri command wrappers for Diff Viewer v2, branch guard, and project-override summary.
// Kept separate from ui/src/bridge.ts to stay strictly under the file-size ratchet.
import { invoke } from "@tauri-apps/api/core";
import type { Diff } from "./view.gen";

export type CommitSummary = {
  sha: string;
  shortSha: string;
  subject: string;
  author: string;
  timestamp: number;
};

export type DiffSourceV2 = "uncommitted" | "branch" | { commit: string };

export type DiffV2 = {
  diff: Diff;
  mark: string | null;
  base: string | null;
  ahead: number | null;
  commit: CommitSummary | null;
};

export type DefaultBranchInfo = {
  defaultBranch: string | null;
  isDefault: boolean;
};

export type ProjectOverrideSummary = {
  engine: string[];
  model: string[];
  instructions: string[];
};

export const DiffBridge = {
  workspaceCommits: (folder: string | null, limit = 20) =>
    invoke<CommitSummary[]>("workspace_commits", { folder, limit }),
  workspaceDiffV2: (folder: string | null, source: DiffSourceV2, ignoreWhitespace = false) =>
    invoke<DiffV2 | null>("workspace_diff_v2", { folder, source, ignoreWhitespace }),
  workspaceDefaultBranch: (folder: string | null, branch: string) =>
    invoke<DefaultBranchInfo>("workspace_default_branch", { folder, branch }),
  workspaceCreateBranch: (folder: string, branch: string) =>
    invoke<string>("workspace_create_branch", { folder, branch }),
  projectOverrideSummary: () =>
    invoke<ProjectOverrideSummary>("project_override_summary"),
};
