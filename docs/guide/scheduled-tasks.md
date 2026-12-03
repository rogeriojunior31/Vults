# Scheduled tasks

A scheduled task is a prompt one of your specialists runs on a schedule, with no window open: a
daily review at 18:00, a check every six hours. While it works, the specialist's bird is on the
island like any session. It is a Lab: turn on **Scheduled tasks** in **Settings → Labs** first.

## Making one

**Settings → Chat & voice → Scheduled tasks** lists your tasks and has a short form:

- **Name**: what the task is called in the list.
- **Specialist**: who runs it, with its own engine, model, project and access.
- **Prompt**: what the specialist is asked each time, as if you sent it from its window.
- **Folder**: where it works; empty is the specialist's own project.
- **When**: **Every day** or **Weekdays** at a time, or **Every N hours** (1 to 24).

Times are your computer's local time. A time the clocks skip when summer time starts runs just
after the jump; a time they pass twice when it ends runs once. Every N hours counts hours as they
pass, from when you made the task.

Each task's row shows its specialist, when it runs, its next run, how its last run ended, a switch
to pause it, **Run now** and **Delete** (asked first; its conversations stay).

## When it runs

Tasks start on their own only with **Scheduled runs** on, in the same place. Each run calls the
specialist's engine on your behalf, so it goes through the app's
[network gate](../safety.md#every-request-vults-makes): at most 48 runs a day, each kept in the
local trace. Off, tasks run only with **Run now**, which is your click.

- One run at a time per specialist: a task whose specialist is busy waits for it.
- A run found more than 10 minutes late, because the computer was asleep or off, is **missed**:
  kept in its history, not run late. However long the computer slept, that is one missed run, and
  the next is planned from then.
- A run Vults was closed during ends as failed the next time Vults starts.

## What a run may do without you

Nobody is at the window during a scheduled run, so it answers less than you would:

- It has the access its specialist has, never more. A specialist with **Full access** runs with
  **Your policies** instead, unless that task was given full access too (on a diff you clicked).
- What your accepted [policies](approvals.md#policies) allow runs; what they deny is refused.
- Anything else waits for you as a card in the specialist's conversation, and the run pauses. A
  destructive call (`rm -rf`, a forced push) and an agent's question always wait, even with full
  access.
- A card nobody answers within 15 minutes is refused, the run stops and its result says so. Nothing
  ever answers a card yes for you.

Every answer is in the audit log; a card whose time ran out is kept as the app's.

## What is not here yet

The vulture you dress for a task, notifications when a run needs you or ends, the **Scheduled**
mark on its conversation, *continue the last conversation*, the card's wait per task and giving a
task full access are still to come (the roadmap's S8 to S11).
