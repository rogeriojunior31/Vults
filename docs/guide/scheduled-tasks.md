# Scheduled tasks

A scheduled task is a prompt Zeca or one of your specialists runs on a schedule, with no window
open: a daily review at 18:00, a check every six hours, or a one-time run. While a specialist's
task works, its bird flies onto the island with the look you chose for the task, works as any
session does, and leaves when it is done. Scheduled tasks have their own page, **Settings →
Scheduled tasks**.

![Settings, Scheduled tasks: the Scheduled runs switch, New scheduled task, and with no task yet three templates: Morning PR brief, Midday test check and End-of-day wrap-up](../assets/settings-tasks.png)

## Making one

Open **Settings → Scheduled tasks**, or **Specialists → Scheduled tasks** in the Room (the clock
button beside **Create specialist** at the top of the list, showing the task count), and choose
**New scheduled task**. With no task yet, three templates start one in a click (**Morning PR
brief**, **Midday test check**, **End-of-day wrap-up**). The editor asks:

1. **What**: the task's title, prompt, and an optional folder (empty uses the runner's own project).
2. **When**: **Once**, **Every day**, **Weekdays**, **Every week on…**, or **Every N hours** (1 to 24).
3. **Who does it**: Zeca, or any specialist profile, showing its engine and access level.
4. **The vulture**: **Vults** (a species and an accessory) or **Vults Warriors** (one of the eight
   Warriors), with a live animated preview. It starts as the
   specialist's own bird; changing it overrides only this task. Zeca keeps his own bird.
5. **Each run**: **A new conversation** (default) or **Continue the last one**.
6. **If it needs you**: how long a card waits before the run stops (1 to 1440 minutes, 15 by
   default), and—only when the specialist already has **Full access**—an opt-in diff to allow full
   access for this task.

Times are your computer's local time. A time the clocks skip when summer time starts runs just
after the jump; a time they pass twice when it ends runs once. Every N hours counts hours as they
pass, from when you created or last edited the task.

Each task row shows its vulture, specialist, schedule, next run in words (*Today at 18:00*,
*Every Monday at 09:00*), last result, a pause switch, **Run now**, **Edit**, expandable **Last
runs** history (with **Open conversation**), and **Delete** (asked first; its conversations stay).

## Scheduled conversations

Each conversation created or continued by a task carries a **Scheduled** clock badge in the
specialist conversation list and a banner on its first message (*Sent by "{name}", {schedule}*)
with an **Edit task** button that jumps straight to that task in the editor. You can reply to a
scheduled conversation like any other.

## When it runs

Tasks start on their own only with **Scheduled runs** on in **Settings → Scheduled tasks**. Each
run calls Zeca's or the specialist's engine on your behalf, so it goes through the app's
[network gate](../safety.md#every-request-vults-makes): at most 48 runs a day, each kept in the
local trace. Off, tasks run only with **Run now**, which is your click.

- One run at a time per specialist: a task whose specialist is busy waits for it. Zeca runs each
  task in a conversation of its own, beside the one you have open, which it never touches.
- A run that takes longer than 3 hours is stopped and recorded as timed out.
- A run found more than 10 minutes late, because the computer was asleep or off, is **missed**:
  kept in its history, not run late. However long the computer slept, that is one missed run, and
  the next is planned from then.
- A run Vults was closed during ends as failed the next time Vults starts.

## What a run may do without you

Nobody is at the window during a scheduled run, so it answers less than you would:

- It has the access of who runs it, never more: Zeca's is the chat's (**Settings → Approvals → Zeca's cards**),
  a specialist's its own. One with **Full access** runs with
  **Your policies** instead, unless you explicitly allowed full access for that task by reviewing
  its diff and clicking **Confirm full access**. Giving a task full access never raises a
  runner that has less.
- What your accepted [policies](approvals.md#policies) allow runs; what they deny is refused.
- Anything else waits for you as a card in the specialist's conversation, and the run pauses. A
  destructive call (`rm -rf`, a forced push) and an agent's question always wait, even with full
  access.
- A card nobody answers within its deadline (15 minutes by default) is refused, the run stops and
  its result says so. Nothing ever answers a card yes for you.

Every answer and every change to a task's full access is kept in the audit log; a card whose time
ran out is kept as the app's.
