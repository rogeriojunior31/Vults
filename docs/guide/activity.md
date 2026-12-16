# Activity

Week compares its figures with the preceding calendar week, shows recorded turns by agent and
labels the year by month and weekday. A missing or zero comparison baseline is stated explicitly, and a week before with fewer than
five turns is too little to compare: no percentage is shown against it.
An unreadable history is an error with retry, never an empty dashboard. **History settings**
opens Settings; history retention and clearing stay there. The recap image has its own
**Hide project names** export option.

The Nest's **Activity → Week** shows what your agents did: a week's recap and the last year as a
grid. **Settings → Usage and budget** keeps the history and daily budget controls and an
**Open Activity in the Nest** button; the recap and calendar have one home in the Nest. Activity is counted on this computer,
from a local history that Vults keeps as your agents work.

The Nest groups Activity into six views, with the same navigation and summary style:

- **Week**: totals, time per day, the yearly grid and a recap to save. Select a day to read its
  exact duration; **How activity is counted** explains the counting rules.
- **Dictation**: measured words, estimated time saved, speed, daily bars and top applications.
  Week also shows dictated words for its selected calendar week, independent of agent history.
- **By project**: time per repository, worktrees, sessions, pull requests and project memory.
- **Cost**: today's cost against your budget, and what the agents used on your machines, by hour or
  day, by provider and by model ([Cost and a daily budget](#cost-and-a-daily-budget)).
- **Plans**: each plan's windows, when they reset, the pace and the banked resets ([Plans](#plans)).
- **Log**: the records, one at a time from its switch. **Agents**: finished turns grouped by
  project, with the result, agent, counts and duration. **Zeca**: his chat turns and their tool
  calls, with status, time and available token counts. **Answers and changes**: every card's answer
  and who gave it, and each commit, push and setup change, with its filters and search
  ([What was answered](approvals.md#what-was-answered)). **Settings → Approvals** keeps the rules and
  policies that answer without a card, and the last five answers.

History, like Audit, shows the latest 200 records. Their summaries describe the records loaded in
that view, and searching filters the list without changing those totals. Group headings show
the number of matching records. Navigation, search and resizing do not modify the stored history.

The island's compact **Week** preview uses the same summary style: the week and its dates at the
top, four totals and time by project (up to four projects), or a small daily chart when no project
is named. The arrows switch between the previous week and this week; **Open in the Nest** opens
the full Activity view. Hours in the top summary are rounded; hover that figure for the full
duration. An unread week shows a loading or error message instead of zero totals.

## Dictation statistics

Open **Activity → Dictation**, or **Dictation → Statistics**. Choose **Last 7 days**, **Last 30 days**
or **All time**. Local usage totals stay available after transcript erasure, expiry or **Do not keep**;
reusing a dictation does not count again. Empty periods show unknown figures, with explicit
loading, retry and stale-data feedback when a read fails.

Time saved is `max(0, words / 45 - audio seconds / 60)` minutes. Speed uses measured audio duration,
with zero below one second. Daily bars use local calendar dates; all-time figures include every
recorded day while the chart shows at most the latest 90 calendar days. Select a bar to read it.
The top eight applications are ordered by words, with an explicit unknown application when needed.

Migration 24 starts independent daily application totals. Older lifetime application totals are
preserved; a weekly/monthly breakdown missing those old measurements is labeled partial.
No transcript, session or window title is added to these usage aggregates. Retained stage timings
still follow transcript retention and appear in
[Settings > About > Dictation diagnostics](dictation.md#diagnostics). Usage totals and memory-only session
counters have separate lifetimes. **Dictation settings** opens that configuration page. Room/Full keep the selected statistics period.

![Dictation statistics with synthetic usage in the native app](../assets/dictation-statistics.png)

Native validation example with synthetic totals; these figures are not the reader's usage.

## Cost and a daily budget

**Activity → Cost** shows today's recorded spend against your daily budget and what the agents used;
plan windows are in [Plans](#plans).
Subscription costs are shown at API prices; they are not an extra charge to your plan.
Missing measurements stay unknown. Existing spend history remains readable.

![Activity, Cost: today's cost, then Usage on your machines over 30 days, stacked by provider (Claude Code, Codex, Antigravity, OpenCode, Grok Build), the token tiles, cost by type and the table by model](../assets/nest-activity-cost.png)

**Usage on this computer** (**Usage on your machines** once a WSL distro is on, with a choice of
all machines, this computer or one distro) is what Claude Code, Codex, OpenCode, Antigravity and Grok
Build used here, read every ten minutes from their own logs (`~/.claude/projects`, `~/.codex/sessions`),
databases (OpenCode's `opencode.db` in `~/.local/share/opencode`, one per Antigravity conversation in
`~/.gemini/antigravity-cli/conversations`, opened read-only) and Grok's `usage.json` beside each
session in `~/.grok/agent-host/sessions`, sessions Vults never watched included.
OpenCode's models show as `<provider>/<model>` and are priced by that provider; Antigravity's Gemini
models by Google, Grok's by xAI. Only the token counts are kept (90 days); what was said stays in the agents' files
and nothing leaves the computer. Choose **Cost** or **Tokens** and 24 hours (by hour) or 7, 30 or 90 days
(by day): the total, a chart, each provider's share, tiles for the tokens processed, cached and
fresh input, output and what the cache saved, the cost by type (input, cache reads, cache writes,
output), and a table by model with a bar for each model's share.
In **Cost** the chart stacks each provider's column in its color, so a column is the period's total;
in **Tokens** each provider is a smooth band stacked on the others, so the top edge is the total. Its scale
has round steps, and pointing at a column, or focusing the chart and using the arrow keys (Home and
End for the ends), reads out that hour or day with the exact value of each provider in it and the total; a screen
reader hears the column the keyboard picks.
Hovering a provider's name lights its part of every column. Days older than **Keep usage for** are
hatched and read *not kept*: unknown, not zero. In Cost, tokens with no price are a hatched stub
and the readout says how many. Changing the period keeps the last chart, dimmed, until the new one
is read. A table with the same figures is there for screen readers. Costs are API prices
for the same tokens, by kind (the one-hour cache write included), from the model prices in
**Settings → Usage and budget → Prices** (automatic, or your own prices there); a cost an agent reported wins. A model without a price says
*unpriced* and is never counted as free; with no prices at all the figures show tokens.

In **Settings → Usage and budget → Prices**, **Keep usage for** sets how long these counts stay
(30, 90, 180 or 365 days), and **Your prices** prices a model the catalog doesn't know, or
differently: like another model in the catalog (an alias), or by your own dollars per million
tokens for input and output (and, optionally, cache reads and writes). Your price wins over the
catalog's, and your own rates work with automatic prices off.

**Budget settings** opens **Settings → Usage and budget**, the only place to edit the daily budget.
Enter US dollars, from $0.01 to $10,000, or leave it empty for no budget. Saving disables the
controls until the write finishes; a failed write keeps your draft for another attempt.
At 80% Vults notifies you; once spent, it notifies you again and starts no new session until
tomorrow, including `/continue`. It never stops a running session or blocks an agent you started.
Zeca's Chat, summaries and sleep have their own limits and are not counted in this budget.

## Plans

**Activity → Plans** shows each plan Vults can read, one card per provider with its mark: Claude
Code's (with **Settings → Agents → Claude usage** on, or from a session's status line) and Codex's
(with **Settings → Agents → Codex usage** on), Antigravity's (**Antigravity usage**) and Grok
Build's (**Grok usage**). Each switch is in its agent's Status on **Settings → Agents**, off until
you turn it on. Vults asks the CLIs themselves, through the network
gate; for the windows it never reads a sign-in (Claude's banked resets, below, are the one
exception). Each card names the plan (Pro, Max, Plus…) when the CLI says it, and
how fresh its figures are: *Read 2 min ago*, *From the status line*, or *Stale* when the last read
failed or is over half an hour old. A stale card's bars are dimmed and leave out the pace and projection,
which an old read can't give. **Read again** asks the CLIs now (still behind their switches
and the gate). The times and the pace move every minute while the tab is open, without a new read.
With the Lab *Agents in WSL* on, the plans of each distro you turned on follow under their own
heading, read from the CLIs installed there ([Agents in WSL](wsl.md)).

![Activity, Plans: Claude Code's 5-hour, weekly and Fable windows, Codex's 30 days with a banked reset, Antigravity's Gemini and Claude & GPT windows, Grok Build's week, then the plans in a WSL distro](../assets/nest-activity-plans.png)

Each window (5 hours, a week, a model's own week, a monthly spend cap or credit limit) shows how
much is used, the exact reset time in your language (*Resets Thu 14:00 · in 2 d 3 h*), and the pace:
*Ahead of pace*, *On pace* or *Under pace*, compared with an even spend over the window. On the
bar, a tick marks where an even spend would be now and a hatched band where the window is heading
at this pace; when that reaches 100% before the reset, the card says when it runs out. From 70% a
window says *Warning*, from 90% *Near limit*. A window past its reset shows *—* until the next
read, never its old figure or zero. A card for a plan that is off says how to turn it on; an API
key sign-in says it has no plan limits. Above the cards, a line names the window nearest its limit
when it is at 70% or more, or runs out before its reset at this pace.

**Banked resets.** A reset clears a plan's current limits once. Codex reports how many your plan
has banked with its usage read. Claude Code does not report them, so Claude's count is read with
**Settings → Agents → Claude usage** on: Vults then reads
Claude Code's sign-in from its own file (`~/.claude/.credentials.json`) for each call and sends it
only to Anthropic, never storing or logging it ([Safety](../safety.md)). The count is read when the switch
turns on, on **Read again**, and at most every 30 minutes after.

While a reset is banked, the card offers **Use a reset**. Claude banks kinds apart, and offers each
on its own as Claude Code does: a **full** reset (the 5 hours and the week), a **weekly** one, a
**5-hour** one, and a **Fable** one, which gives back what Fable used of the week without resetting
the whole week. It asks first: the confirm says it spends
one reset and cannot be undone, and starts on **Cancel**. Codex's reset goes through the `codex`
you logged into; Claude's goes to Anthropic with Claude Code's sign-in. Each attempt goes through
the network gate (10 a day for each), is kept in the audit log with its outcome, and is followed by
a new read of the plan. The card then says, in one sentence, what happened: the limits were
cleared, there was nothing to reset, no reset was left, it was already used, or the provider did
not confirm or answer. An attempt that got no clear answer keeps its key, so trying again never
spends a second reset. **Open usage page** still opens the provider's own page in your browser
(claude.ai, or ChatGPT's usage settings); in Claude Code, `/usage` shows them too
([ADR 0007](../adr/0007-plan-resets.md)).

## What a turn is

A turn is what one prompt set going, until the agent stops. For each one Vults keeps when it ran,
the agent, the project's folder name and counts (steps, commands, lines changed, your answers).
Never a prompt, a reply, a command, a file name or a path, and nothing leaves this computer
([Safety](../safety.md)). A turn still running when Vults quits (an update, a restart) is kept,
ending at its last event.

## The week

The card shows one week, Monday to Sunday, by your local days: this week first, and **‹ ›** to go
through the weeks the history keeps (12).

![Activity's week: time with the flock, turns, lines changed and answers, the chart by day, turns by agent and Save as image](../assets/nest-activity.png)

- **Time with your agents**: turns running side by side count once.
- **Turns** and their steps, **lines** added and removed and the files they touched, **commands**,
  **answers** (allowed, denied, questions answered), and **turns failed**.
- Time per day as bars (turns side by side count once, as in the total), the agent and project with the most turns, the busiest day and the longest
  turn.

## Sharing the week

**Save as image…** under the week draws it as a picture (1080 × 1350), with Zeca on his wire.
**Hide project names** leaves the project out of it. The desktop's *Save as* dialog asks where (on
Windows it opens in your Pictures folder, wherever it lives), and nothing is uploaded.
The button shows **Saving image…** until drawing and saving finish, and repeated clicks cannot
start another export. The selected week and **Hide project names** choice are fixed for that
image. Success or failure appears on the same week only; switching weeks never shows an old
export result on the new period. Cancelling is silent, and a failed export can be retried.

## On Monday morning

From 08:00 on Monday, the island tells last week in one line (*Last week: 41 turns, 6 h 20 min
with your agents, most on site.*), once, if your agents had a turn that week. It shows as the line
after a screen lock does in each preset ([The island](island.md#while-you-were-away)), never in
*Paused*. **Open Activity** shows the whole week in the Nest; it and **×** both mark it read.

## The grid

The last year, a column per week and a row per day, Monday at the top. A day's shade follows its
time with your agents (turns side by side count once for the last 12 weeks), in four steps by the quartiles of your active days. Hover a day for its
turns and time.

The **GitHub** tab shows your GitHub contribution calendar instead, with GitHub's own levels and its
weeks from Sunday, as on your profile. It needs the GitHub connector on (**Settings → Repositories and issues**)
and is asked through `gh` once when the tab opens, then kept an hour in memory, never on disk.

## The history

- **Keep a history** is on from the start. Off, nothing new is kept and what is there stays.
- **Clear history…** asks once, then removes the turns and days, the audit log of your answers,
  the local trace of requests (Zeca's turns and every request made on your behalf), Zeca's saved
  conversations, his journal, the day summaries and their recall data, the memory proposals and
  the sleep's runs, the [deep memory](memory.md#deep-memory-labs)'s index of your agents' sessions and its items,
  saved dictation transcripts and the snapshot of the flock kept for Zeca's MCP
  server, in one go, leaving one line in the audit log: that you cleared it, and when.
  What stays: what Zeca remembers (his memory files, **Settings → Memory**), the
  policies you accepted, your paired phones, recorded agent costs, measured dictation totals and
  the user-maintained dictionary, replacements, snippets and per-app styles, content-free clean-up quota admissions, and
  the receipt of a GitHub merge, rerun, cancel or branch deletion GitHub may have carried out, so
  it is never sent twice ([Safety](../safety.md)). Tables from retired features stay untouched; their old cost rows
  remain readable in **Cost**.
- The history lives in one local database, `vults.sqlite` (each turn for 12 weeks, each day's
  totals for a year), in `~/.local/share/vults/` (`%LOCALAPPDATA%\Vults\` on Windows). See
  [Settings and files](../reference/settings.md).
