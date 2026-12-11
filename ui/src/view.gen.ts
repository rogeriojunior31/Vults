// Generated from crates/core by `VULTS_REGEN=1 cargo test -p vults-core view_ts`. Do not edit.

export type AgentKind = "claude" | "codex" | "opencode" | "qwen" | "copilot" | "other";

export type Status = "idle" | "thinking" | "working" | "approval" | "question" | "finished" | "failed" | "ratelimited";

export type Attention = "quiet" | "info" | "done" | "failed" | "needs-you";

export type Activity = "read" | "search" | "edit" | "run" | "web" | "plan" | "subagent" | "think" | "work";

export type AlertLevel = "info" | "ok" | "warn" | "error";

export type Outfit = "auto" | "none" | "witch-hat" | "santa-hat" | "party-hat" | "bunny-ears" | "sunglasses" | "west-coast" | "fitted-cap" | "mountain-hat" | "headband" | "dreads" | "front-knot" | "durag" | "crown" | "bucket-hat" | "clock-chain" | "headphones" | "shutter-shades" | "chrome-chain" | "eye-patch" | "warrior-knight" | "warrior-pyromancer" | "warrior-hunter" | "warrior-cleric" | "warrior-sentinel" | "warrior-astromancer" | "warrior-colossus" | "warrior-juggernaut" | "warrior-headsman" | "warrior-warden" | "warrior-forgemaster" | "warrior-warchief" | "warrior-necromancer" | "warrior-lich" | "warrior-revenant" | "warrior-banshee" | "warrior-reaver" | "warrior-keeper" | "warrior-mobster" | "warrior-gunslinger" | "warrior-cardsharp" | "warrior-grenadier" | "warrior-kingpin" | "warrior-marksman" | "warrior-cyborg" | "warrior-hacker" | "warrior-engineer" | "warrior-pilot" | "warrior-ronin" | "warrior-savant" | `${"witch-hat" | "santa-hat" | "party-hat" | "bunny-ears" | "west-coast" | "fitted-cap" | "mountain-hat" | "headband" | "dreads" | "front-knot" | "durag" | "crown" | "bucket-hat" | "headphones"}+${"sunglasses" | "clock-chain" | "shutter-shades" | "chrome-chain" | "eye-patch"}`;

export type Returned = { tool: string, target: string, description: string | null, full: string | null,
/**
 * The folder it asked about: where to answer when no terminal can be raised.
 */
cwd: string | null,
/**
 * A question rather than a permission: there is no command to copy.
 */
question: boolean, };

export type ViewModel = { chat?: ChatView, sessions: Array<SessionView>, approval: ApprovalView | null,
/**
 * Every permission card waiting, in line order (deferred ones included): a surface can show
 * the line and answer any of them, each still by a click (ADR 0002). Questions are left out:
 * they are answered on their own card.
 */
waiting?: Array<ApprovalView>, alerts: Array<AlertView>,
/**
 * Actionable items, including deferred offers; surfaces only choose their presentation.
 */
inbox?: Array<AttentionItem>,
/**
 * The most any session wants the user.
 */
attention?: Attention,
/**
 * The cards that left the line lately and how, newest first: what became of a shown card.
 */
ended?: Array<EndedView>,
/**
 * Each switched-on connector's card, once it has polled.
 */
boards?: Array<BoardView>,
/**
 * What Zeca wears today (`crate::looks`), if anything.
 */
look?: Outfit | null,
/**
 * What every bird is drawn as: a bird of its species, or a drawn cast's figure.
 */
cast: Cast,
/**
 * The session the user put in front, if any.
 */
focus?: SessionRef | null,
/**
 * The session in front by [`State::front`]'s rule: the card's, the user's, the first.
 */
front?: SessionRef | null,
/**
 * Do not disturb: surfaces make no sound. Cards still show.
 */
dnd?: boolean,
/**
 * The screen is locked: surfaces rest (no animation, no timers).
 */
locked?: boolean,
/**
 * "While you were away", until dismissed.
 */
digest?: DigestView | null,
/**
 * Last week's recap, on Monday morning, until read.
 */
recap?: CardView | null,
/**
 * What Zeca kept for the user's return, in Quick's news, until read (K2).
 */
debrief?: DebriefView | null, };

export type ChatView = { greeting: string, caption: string, suggestions: Array<ChatSuggestion>, followups: Array<ChatFollowup>, };

export type ChatSuggestion = { id: string, text: string, session: SessionRef | null, };

export type ChatFollowup = "explain" | "next" | "flock";

export type AttentionItem = { level: Attention, source: AttentionSource, };

export type AttentionSource = { "kind": "request", request: string, session: SessionRef, tool: string, target: string, description: string | null, question: boolean, skipped: boolean, } | { "kind": "session", session: SessionRef, } | { "kind": "connection", connector: string, item: string, } | { "kind": "alert", key: string, } | { "kind": "chat", count: number, } | { "kind": "memory", count: number | null, };

export type TimeKind = "execution" | "model-response";

export type CostSource = "agent" | "agent-estimate" | "catalog";

export type MetricInfo = { model: string | null, provider: string | null, price_provider: string | null, time_kind: TimeKind | null, cost_source: CostSource | null, input_tokens: number | null, output_tokens: number | null, cached_tokens: number | null, cache_write_tokens: number | null, premium_requests: number | null, service_credits: number | null,
/**
 * Prompts the user sent in the session, from its transcript.
 */
turns: number | null, };

export type SessionView = { id: string,
/**
 * Where its agent runs: `local`, or `wsl:<distro name>`. Part of its key, with `agent` and
 * `id`: a command that names the session sends it back.
 */
machine: string,
/**
 * The machine's name for people (a WSL distro's), when it is not this computer.
 */
machine_name?: string | null, agent: AgentKind,
/**
 * Another tool's name (`AgentKind::Other`), taken from its session id: `<name>/<id>`.
 */
agent_name?: string | null, project: string,
/**
 * The agent's own name for the session, shown beside its project.
 */
title?: string | null,
/**
 * The user's own name for the session, shown before every other.
 */
named?: string | null,
/**
 * The project folder, where the chat works when this session is in front.
 */
cwd: string | null, status: Status,
/**
 * None while busy; false during the first 30 seconds of rest, then true until work returns.
 */
rested?: boolean | null,
/**
 * What the status asks of the user.
 */
attention: Attention,
/**
 * The first card in line is this session's and its status waits on it: the island shows it.
 */
card: boolean,
/**
 * A card of this session waits, first in line or behind another.
 */
waiting?: boolean,
/**
 * The next card this session can show; deferred cards keep their request id.
 */
request?: string | null,
/**
 * All of this session's waiting cards were explicitly deferred.
 */
skipped?: boolean,
/**
 * *Open terminal* can bring it forward (`platform::jump`): its multiplexer's pane, or on KDE
 * its window. Elsewhere a quick action offers its folder instead (ADR 0006).
 */
raise?: boolean,
/**
 * Its project is muted: no sound for it here, no desktop notification.
 */
muted?: boolean,
/**
 * Its terminal was in front when its turn ended (FF3): the finish needs no sound or reveal.
 * Never set while it holds a card, so a card always sounds and opens.
 */
watched?: boolean,
/**
 * Its project is pinned: it comes first on the wire.
 */
pinned?: boolean,
/**
 * Working with no news for a while: its bird is flagged (`crate::silence`).
 */
silent?: Silence | null, activity: Activity | null, step: string | null,
/**
 * The latest steps, oldest first, for the island's step ticker.
 */
steps: Array<string>,
/**
 * What each finished edit of `steps` changed; its full diff is [`State::diff`] by number.
 */
diffs?: Array<DiffSummary | null>,
/**
 * The finished edits the session keeps, oldest first, past the ticker's steps (the Nest's Changes).
 */
changes?: Array<ChangeView>,
/**
 * Every file it changed so far, the latest last (at most 200).
 */
touched?: Array<TouchedView>,
/**
 * When each of `steps` started, in Unix seconds; none before the app said the time.
 */
step_at?: Array<number | null>,
/**
 * How many steps the session has taken so far.
 */
step_count: number,
/**
 * A request that went back to its terminal: the agent asks there until it moves on.
 */
returned?: Returned | null, subagents: number, children: Array<ChildView>,
/**
 * What it has cost so far at API prices, when its agent says: a subscription is not charged it.
 */
cost_usd?: number | null, cost_estimated?: boolean, metric_info?: MetricInfo, cost_age_secs?: number | null, elapsed_age_secs?: number | null, context_age_secs?: number | null, price_checked_at?: number | null,
/**
 * Monotonic ages: telemetry never pretends to be an activity event.
 */
event_age_secs?: number, metrics_age_secs?: number | null, metrics_checked_age_secs?: number | null, metrics_failed?: boolean, cost_failed?: boolean,
/**
 * Running time in the CLI's last report, including resumed runs; not app uptime.
 */
elapsed_ms?: number | null,
/**
 * Current context occupancy in the CLI's last report; unknown is never zero.
 */
context_percent?: number | null,
/**
 * Tokens in the CLI's last context report, including cache; not cumulative usage.
 */
context_tokens?: number | null,
/**
 * Its numbers over its life (`trace`), for the Flock's chart.
 */
trace: Array<Sample>,
/**
 * The question, the last reply or the error that goes with the status.
 */
note: string | null,
/**
 * The editor whose terminal the session runs in ("Cursor", "VS Code").
 */
editor: string | null,
/**
 * Its bird's species by the renderer's id (`crate::flock`, `species.ts`); Zeca keeps his own.
 */
species: string,
/**
 * The user chose its project's species (it is not the pool's draw).
 */
bird_chosen: boolean,
/**
 * Its roost's key and name, from the folder's repository; none outside one.
 */
roost_key?: string | null, roost?: string | null,
/**
 * The branch its folder has checked out.
 */
branch?: string | null,
/**
 * Local servers its tool output named, the latest first, to open from its card (B2).
 */
servers: Array<string>,
/**
 * A specialist conversation's run (`crate::specialist`): its profile, named and dressed as
 * the profile is. Its `species` is the profile's too.
 */
specialist?: SpecialistView | null, };

export type ChildView = {
/**
 * Stable while it lives: its id, else its spawn call's, else its place.
 */
key: string, kind: string | null, label: string | null, state: ChildState,
/**
 * Its latest step as read (*Reading main.rs*), or its last words once it ended.
 */
doing: string | null, steps: number, background?: boolean,
/**
 * When it started, in Unix seconds; none before the app said the time.
 */
since: number | null, };

export type Sample = {
/**
 * Seconds since Vults first saw the session (the core reads no wall clock), or, in a
 * history read back, since the session's first reply.
 */
secs: number, cost_usd?: number | null, context_percent?: number | null,
/**
 * Input and output tokens so far (input counts its cached part).
 */
tokens?: number | null, steps: number, };

export type ChildState = "spawning" | "running" | "waiting" | "done" | "failed" | "stopped";

export type SpecialistView = { profile: string, name: string, look: Outfit, };

export type DiffSummary = { step: number, added: number, removed: number, files: number, };

export type ChangeView = { text: string, step: number, added: number, removed: number, files: number, };

export type TouchedView = { path: string, added: number, removed: number, edits: number,
/**
 * The step whose kept diff shows its latest edit; none once that diff is gone.
 */
step?: number | null,
/**
 * Its place in that diff's files, for opening it.
 */
file?: number | null,
/**
 * Seen changed in its folder, never in an edit the agent told of: a command wrote it.
 */
outside?: boolean, };

export type ApprovalView = { request: string,
/**
 * The operation folder shown on this card and included in its signed binding.
 */
cwd?: string | null, agent: AgentKind,
/**
 * The session that asked, to put it in front.
 */
session: string,
/**
 * That session's machine: with `agent` and `session`, its key.
 */
machine: string,
/**
 * The machine's name for people (a WSL distro's), when it is not this computer.
 */
machine_name?: string | null, project: string, tool: string, target: string,
/**
 * The agent's own words for the action ("Run the test suite").
 */
description: string | null,
/**
 * The whole command, when `target` had to cut it.
 */
full: string | null,
/**
 * `target` is only the start of the call: no Always for it.
 */
cut: boolean,
/**
 * Lines an edit adds and removes; both 0 when it is not an edit.
 */
added: number, removed: number, diff?: Diff | null,
/**
 * A question card's questions, in order; empty for a permission.
 */
questions: Array<Question>,
/**
 * How many permissions and questions wait, this one included.
 */
queue: number,
/**
 * A subagent asked, not the main agent: its kind or label (empty when it gave none).
 */
from_subagent?: string | null,
/**
 * Why it asks, when there is more to say: destructive, or a policy asks first.
 */
why?: AskWhy | null,
/**
 * The worst the call can do, by the policies' fixed rules (K3); none for a question or a plan.
 */
risk?: Risk | null,
/**
 * That risk as one whole sentence for the card.
 */
risk_line?: string | null,
/**
 * What it acts on outside the session's project folder, when both are known; never a guess.
 */
outside?: string | null,
/**
 * The reminders it has earned by waiting (the attention ladder): one more sound each.
 */
reminders?: number,
/**
 * When it goes back to its terminal, in Unix seconds (the hook's deadline less a grace), so
 * every surface counts down to the same moment however late it opened. None until the app has
 * told the core the wall clock.
 */
expires_at?: number, };

export type EndedView = { request: string, agent: AgentKind, session: string,
/**
 * The session's machine: with `agent` and `session`, its key.
 */
machine: string, outcome: Outcome, };

export type SessionRef = { agent: AgentKind, id: string, machine: string, };

export type Outcome = "allowed" | "denied" | "answered" | "released" | "terminal" | "expired" | "rule";

export type Cast = string;

export type Silence = "quiet" | "loud";

export type AskWhy = "destructive" | "policy";

export type Risk = "destructive" | "external" | "opaque" | "network" | "spend" | "writes" | "runs" | "unknown" | "reads";

export type DigestView = { seq: number,
/**
 * The whole sentence ("While you were away: 2 finished, 1 failed.").
 */
text: string, finished: number, failed: number, waiting: number,
/**
 * It may open the island by itself (Settings → Zeca, *When Zeca speaks unasked*).
 */
speak: boolean, };

export type WeekView = {
/**
 * Its Monday and Sunday (`2026-10-05`, `2026-10-11`).
 */
monday: string, sunday: string,
/**
 * Time with an agent at work: overlapping turns count once.
 */
active_secs: number, turns: number, steps: number, commands: number, files: number, added: number, removed: number, allowed: number, denied: number, answered: number, questions: number, failed: number,
/**
 * The agent and the project with the most turns; none in an empty week.
 */
top_agent: AgentKind | null,
/**
 * When `top_agent` is `AgentKind::Other`, the tool's own name (e.g. `"antigravity"`).
 */
top_agent_name?: string | null,
/**
 * Recorded turns by agent in this week.
 */
agents: Array<AgentTurns>, top_project: string | null,
/**
 * The day with the most active time.
 */
busiest_day: string | null, longest_secs: number,
/**
 * Active time per day, Monday first.
 */
days: Array<number>,
/**
 * Active time per project, the most first (overlapping turns in a project count once).
 */
projects: Array<ProjectWeek>,
/**
 * The week in one sentence.
 */
headline: string, };

export type AgentTurns = { agent: AgentKind, agent_name?: string | null, turns: number, };

export type ProjectWeek = { name: string, secs: number, turns: number, };

export type GridDay = { day: string, turns: number, secs: number,
/**
 * 0 for no turn, then 1 to 4 by the quartiles of the year's active days (as GitHub's).
 */
level: number, };

export type CardView = { seq: number, monday: string,
/**
 * "Last week: 41 turns, 6 h 20 min with your agents, most on site."
 */
text: string,
/**
 * It may open the island by itself (Settings → Zeca, *When Zeca speaks unasked*).
 */
speak: boolean, };

export type DebriefView = { seq: number,
/**
 * The held news, each a whole sentence ("While you were away: 2 finished.").
 */
lines: Array<string>,
/**
 * Last night's debrief: a model's reading of the days' summaries, in the user's language.
 */
night?: string | null, };

export type Question = { question: string,
/**
 * A short tag for it ("Color").
 */
header: string, options: Array<Choice>,
/**
 * Several choices may be picked.
 */
multi: boolean, };

export type Choice = { label: string, description: string | null, };

export type AlertView = { key: string,
/**
 * New each time the news arrives: the island sounds an alert once per `seq`.
 */
seq: number, connector: string, level: AlertLevel, title: string, detail: string,
/**
 * The alert opens something when clicked.
 */
link: boolean,
/**
 * It may open the island by itself (Settings → Zeca, *When Zeca speaks unasked*).
 */
speak?: boolean, };

export type BoardView = { connector: string, rows: Array<RowView>, };

export type RowView = { item: string, group: Group, name: string, title: string, checks: Checks | null, review: Verdict | null,
/**
 * The row opens something when clicked.
 */
link: boolean,
/**
 * The user's own pull request, approved and green: the card offers to merge it.
 */
merge: boolean, facts: Facts, };

export type Group = "yours" | "to-review" | "branches" | "releases";

export type Checks = "passing" | "failing" | "running";

export type Verdict = "approved" | "changes";

export type Facts = {
/**
 * `owner/repo`, for the repository filter.
 */
repo: string | null, branch: string | null, diff: RowDiff | null, author: string | null, reviewers: Array<Reviewer>,
/**
 * When it last changed, in Unix seconds.
 */
updated: number | null, runs: Array<CheckRun>, release: Release | null,
/**
 * Text the user can copy into a terminal; Vults never runs it.
 */
command: string | null, };

export type RowDiff = { added: number, removed: number, files: number, };

export type Reviewer = { login: string, said: Said, };

export type Said = "approved" | "changes" | "commented" | "waiting";

export type CheckRun = { name: string, state: CheckState, };

export type CheckState = "passed" | "failed" | "running" | "waiting" | "skipped";

export type Release = "latest" | "prerelease" | "draft";

export type Diff = { files: Array<FileDiff>,
/**
 * The patch was longer than what reached us: the card says it stops short.
 */
cut: boolean, };

export type FileDiff = { path: string, added: number, removed: number, hunks: Array<Hunk>, };

export type Hunk = {
/**
 * The hunk's first line in the old and the new file, when the agent said.
 */
old_start: number | null, new_start: number | null,
/**
 * Each line behind its mark: `+`, `-` or a space.
 */
lines: Array<string>, };
