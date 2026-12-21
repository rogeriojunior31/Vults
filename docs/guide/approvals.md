# Approving from the island

When Claude Code, Codex, OpenCode, Qwen Code or Copilot CLI asks permission for a tool call, the island opens on a
card that shows exactly what **Allow** authorizes (Antigravity, Cursor, Factory Droid, Hermes Agent, Kimi Code and Grok Build are the exceptions,
[below](#agents-that-ask-in-their-own-prompt)):

- the agent's own words for it, when it gives them (*Run the test suite, then the linter*);
- the whole command, file or URL, not just the tool's name. A long command shows in full (up to four
  lines, then it scrolls);
- for an edit, the lines it adds and removes (**+12 −3**). Codex patches show their files and counts
  too.

A Codex turn whose approvals go to Codex's own automatic reviewer (`approvals_reviewer` set to
`auto_review` or `strict_auto_review`) shows no card: Codex decides those requests itself. Only a
turn its session file proves automatic skips the card; anything else shows it.

![A permission card: Codex asks to push the checkout branch, with the whole git push command, the working folder, what it does, Deny, Allow and Always allow](../assets/island-approval.png)

The card takes the whole width of the island until you answer or explicitly skip it. After an answer it says what happened for a
moment (**Allowed** in green, **Denied** in red) before the next thing shows.

**Skip for now** hides a permission or question card without answering it. The next card
comes forward; if all are skipped, Quick can fold again. The request keeps its original
hook deadline and its bird still shows that it needs you. Select that session or choose
**Show the card** to reopen it. The **Needs you** strip offers the same Skip action and
**Skip all** for its visible request cards; it folds when no unskipped items remain.
Skipping neither approves nor denies a call, creates no Always rule and does not release
the request to its terminal. On timeout, the normal terminal fallback still applies.

## Answering

- **Allow** and **Deny** answer the agent directly; it carries on at once.
- Under the command, one line says why it asks when there is more to it than "nothing allows it":
  *Destructive: no policy ever allows it*, or *Your policy asks first for this*.
- One more line says what could go wrong, read from the tool and its command by the same fixed
  rules the policies use, with no model: *It runs a command on this computer, which may change
  files.*, *It reaches the network, and what comes back can't be trusted.*, *It only reads; nothing
  changes.* A destructive card keeps its own orange line instead.
- When what it acts on lies outside the session's project folder (the folder its session started
  in), an orange line says so with the path: *Outside the project folder: /etc/hosts*. It compares
  the tool's own folder (Codex's `workdir`, Qwen Code's `directory`, OpenCode's `cwd`, else where
  the agent works) and, for a file tool, the file. Where either folder is unknown (a session Vults
  first saw mid-run, a relative path that climbs with `..`, a `~` path) there is no warning rather
  than a guess. Paths inside a shell command are not read. Neither line answers anything.
- **Ctrl+Alt+Y** and **Ctrl+Alt+N** do the same from anywhere, without leaving your window
  ([shortcuts](island.md#getting-to-a-session)). The buttons show the keys actually bound. A
  shortcut only answers a card on screen; with nothing waiting, it does nothing.
- In the [Nest](nest.md), the card is answered where you are: while its window has the focus, the
  island stays aside and the session's card on **Flock** has the same buttons (and takes the same
  keys). Leave the Nest with a card waiting and the island comes up for it.
- In *Panel* mode the island is out of sight, so a card also shows as a desktop notification. Its
  **Open** brings the island up on the card; it has no Allow or Deny
  ([notifications](island.md#desktop-notifications)).
- While the app is *Paused* ([presence](island.md#presence-how-much-it-shows)) no card shows: the
  agent asks in its terminal at once, and neither *Always* rules nor [policies](#policies) answer.
- **Always allow** allows the request and every identical one from then on: the same agent, tool
  and exact command, file or URL, in the same project folder. `cargo test` does not cover
  `cargo test && rm -rf build`, nor the same command in another project. Those requests are answered
  without a card, and the step says *always allowed*; an identical request already waiting is
  answered too. **Settings → Approvals** lists every rule under **Always allowed**, and
  **Remove** takes one away. A command of more than one line, or over 300 characters, offers no
  **Always allow**: a rule would only see its start.
- A destructive command (`rm -rf`, a forced push) always asks: its card says so in orange, makes
  **Deny** the bright button, outlines **Allow** in red and offers no **Always allow**. No rule or
  policy ever answers it, even a rule saved before. Only a click allows it: in place of the key,
  **Allow** shows *click*, and the Allow shortcut (or **Y**) only flashes the button. **Deny**
  still takes its key. The same holds in Zeca's chat wherever **Deny** is the bright button.
- Only you answer: with a click or a shortcut now, or earlier with **Always allow** or a
  [policy](#policies) you accepted. No timer or default ever approves anything.

## Policies

A policy answers cards for you: you write it in **Settings → Approvals → Policies**, see it as a
diff against the one in place, and accept it with a click. One policy per project folder, plus one
for everywhere; a newer one replaces the older. **Revoke** asks once more, then turns it off at once, and its cards ask
again. Policy **allow** remains limited to Claude Code. Other agents now show their operation
folder when provided; widening automatic allows still requires separate per-agent verification.
For Codex, OpenCode, Qwen Code and Copilot CLI a policy can deny or ask. Agents whose permissions
get no card (Antigravity, Cursor, Factory Droid, Hermes Agent, Kimi Code, Grok Build) are not answered by one. Zeca's chat follows them only when you choose **Your policies** or **Full access**
for it ([Who answers Zeca's cards](chat.md#who-answers-zecas-cards)).

```
# Lines that start with # are notes.
project ~/Projects/site
agents claude codex
allow read
allow write
allow command git status
allow command git diff *
deny external
ask tool WebFetch
```

- `project` sets the folder it holds in (and below); without it, it holds everywhere. On Windows
  write it as `C:\Users\me\site`, `C:/Users/me/site` or `~/site`: case and slashes do not matter. `agents`
  limits it to some agents; without it, every built-in agent.
- `allow`, `deny` or `ask`, then a class (`read`, `read-external`, `write`, `external`), `command`
  and its words (a last `*` lets more words follow), or `tool` and a tool's exact name (a shell or
  an MCP tool only with `deny` or `ask`).
- A destructive action (`rm`, a forced push, a redirect over a file) always asks: no line can
  answer it. On Windows, PowerShell and cmd count too (`Remove-Item`, `del`, `rd /s`,
  `Set-Content`, `Stop-Process`), and a PowerShell command using variables, script blocks, .NET
  calls or redirections is read as destructive, since Vults can't follow that syntax.
- A deny beats an ask, and an ask beats an allow, across every policy that holds; a deny beats an
  older **Always allow** too. A `deny` or `ask` line covers whatever follows its words, `*` or not,
  and a command holding its first two words anywhere (`git --no-pager push`, or a bare `git push`,
  under `deny command git push origin main`) is never allowed. It names one program: `deny command
  curl` says nothing about `wget`. `deny tool Bash` stands for every agent's shell.
- An allow needs Vults to know what the action does: an MCP tool, an unknown tool or command, an
  interpreter, a build or a test (`cargo test` runs the project's code) always ask, and so do the
  git commands that run the repository's hooks (`commit`, `merge`, `rebase`, `pull`, `push`,
  `checkout`, `switch`, `cherry-pick`, `revert`, `am`, `worktree`, `clone`). So does a
  command with a shell symbol, quote, glob or tab, a long or multi-line command, and a card whose
  target is cut. **Always allow** still covers one exact command.
- An allow reaches only the session's folder: the one Vults saw it start in, never `/`, the top of a drive (`C:\`) or your
  home folder, and nothing once the agent moved out of it (a session Vults first saw later, after a
  restart, gets no allow). A path outside it, one that climbs (`..`), several paths in one target,
  or a write under `.git` asks. An allowed command's words name no absolute path, URL, `@file`,
  `..`, `.git` or option glued to a path, so a fetch with a URL always asks.
- A broad line covers all its class: `allow external` covers `git push`, `gh pr merge`,
  `gh workflow run`, `gh gist create` and other actions beyond this computer Vults knows, including
  ones that send a file from the folder out; `allow write` covers every known write that can be
  undone. Prefer `command` lines.
- An answer by a policy shows no card; the step says *allowed by your policy*, and the audit log
  names the policy's consent ([Safety](../safety.md)).
- Editing a policy so it names another folder revokes the one you edited when you accept; the
  review says so.
- What it can't see: links. A symlink inside the folder that leads outside it reads as inside. And
  `allow write` lets the agent change files that run later, when you or a tool run them (a
  `Makefile`, `.envrc`, `package.json`'s scripts). A
  policy is a row in your local database: another program running as you could add one, as it could
  change any of your files.

## What was answered

**Settings → Approvals** opens on **Zeca's cards**: who answers them, **Asks first**, **Accept
edits**, **Your policies** or **Full access** ([Who answers Zeca's cards](chat.md#who-answers-zecas-cards)),
with a warning while full access is on. Then **What answers without a card**: **Always allowed**
and **Policies**, each behind one line that opens (open when it holds something). Below them are
the last five answers, by day, and the way to all of them.

![Settings, Approvals: who answers Zeca's cards, with Asks first chosen, then Always allowed, Policies and the latest answers](../assets/settings-approvals.png)

The whole log is **Activity → Log → Answers and changes**, grouped by day, newest first. It
keeps three things, and the figures on top count each and filter the list to it: **Answers** (every
card's answer: ✓ allowed, ✗ denied, or a question answered), **Back to the terminal** (a card sent
there or nobody answered in time) and **Setup changes** (hooks installed or removed, an outside
change to an agent's config). Each row leads with the command as it was asked, then who decided
(you, your phone, an Always rule, a policy, the chat's full access, or Vults itself), the agent and
the project; **As recorded** shows the stored text when it was shortened, such as a PowerShell
launcher around the command.


## More than one at a time

Requests wait in line, each for its own agent. The card shows the first one with **3 requests waiting**, under
a dot per session in its agent's color. Answer one and the next comes up.

To answer one further back first, click **Open** on its notification (in *Panel*) or its bird in
the corner widget: its card comes to the front, keeping its own deadline. Muted and hidden projects
([per project](island.md#per-project-mute-pin-hide)) still get their cards and sounds.

In the Nest, when two or more permissions wait, **Waiting for you** sits above the sessions on
**Flock**: one row per request with its project, command, folder (or why it is destructive) and
its clock. The row in front is where you answer it: it opens to the whole command, its folder or
why it is destructive, and **Deny**, **Allow**, **Always allow** and **Later**, while the card
beside it keeps the session's context. Click another row, or press **J** and **K**, to bring that
request to the front; the global keys answer the one in front. In a narrow window the card answers
instead, since the line is not beside it. **Answer several** ticks plain requests, and
**Allow selected** allows just those; the rest keep waiting. Obvious reads (a call the rules say
only reads, inside its project) start ticked, so one click on **Allow selected** answers them; you
can untick any. A destructive request or one whose
command was cut has no tick: it is answered on its own, where the whole of it shows.

A question half answered starts over when another card comes in front of it. A card whose agent
moved on is not brought forward, but a subagent working in parallel does not take a card away. When
one agent asks for two calls at once, answering the first leaves the second waiting.

## When nobody answers

A request waits as long as its agent does (a little under two minutes); meanwhile the terminal says
*Waiting for your answer in Vults*. The card shows how long is left from the start, *Goes back to
the terminal in 1:12* over a thin bar, quiet at first, amber in the last 30 seconds and red in the
last ten; then the terminal asks as if Vults were not there. If you answer in the terminal instead,
the card says so and goes away.

The Nest counts to the same moment as the island, however late it opened: a card on **Flock** and
its row in **Waiting for you** show the same clock. A request that goes back unanswered is kept
until the session's next step or the end of its turn, wherever you look and however late you open
it: **Flock** says *No answer in time: storefront asks in its terminal now.*, with **Open terminal**
when it can be brought up, until you dismiss it; the session reads *Asking in its terminal*, its
bird wears a small terminal, and Quick's **Now** lists *storefront asks in its terminal*. Its card
keeps the request, *Request that went back to the terminal*, with the command it asks there; when
Vults cannot bring that terminal up, the card names the folder it runs in, with **Copy folder**.

While it waits, a card climbs a ladder, so a card you missed reaches you:

1. It opens the island, with its sound (in *Panel*, with a desktop notification too, if
   notifications are on).
2. Its sound plays again at 45, 75 and 105 seconds.

**Do not disturb** (**Settings → General**, for 30 minutes, 1 hour or 4 hours) silences the sounds
and notifications of everything at rest, and this ladder's reminders, until it ends by the clock (a
suspend does not stretch it). A moon in the island's header says it is on; a click on it ends it. A
card still opens the island with its sound (and in *Panel* its notification): nothing hides a card an
agent is waiting on.

If the app is closed or not responding, the hook answers nothing within milliseconds and every agent
asks in its terminal as usual.

<a id="auto-mode-and-questions"></a>

## A plan

When Claude Code finishes planning, its card shows the whole plan. **Allow** starts it with the
session asking as before; **Allow and accept edits** starts it and lets that session edit files
without asking until it ends, the choice Claude Code's own terminal offers. Its commands still come
as cards, destructive ones included, and the audit log keeps the choice as its own line
. **Deny** keeps it planning. **Change plan…** opens a box
for what to change: **Send to Claude** (or Ctrl+Enter) turns the plan down with your words, and
Claude reads them and plans again, as with its own terminal's "tell Claude what to change". The
audit log records that you sent it back, never what you wrote.

## Claude Code's auto mode

In auto mode the classifier clears most requests in a blink, so the island only shows a card, plays
a sound or opens for a request still waiting after a moment. The same goes for "finished": only a
session that stays done is news.

## Questions

When Claude Code or OpenCode asks you something with choices (Claude Code's `AskUserQuestion` tool,
OpenCode's `question` tool), the island opens on a question card:

![A question card: the Theme question, 1 of 2, with three choices, Other… and Reply in the terminal](../assets/island-question.png)

- One question at a time, with its tag (**Theme**) and **1 of 2** when it asks several.
- A click on a choice answers it. When several may be picked, tick them and press **Next** (or
  **Send** on the last one).
- **Other…** opens a field for your own words; **Enter** sends it, **Escape** goes back.
- **Reply in the terminal** puts the question back in the agent's terminal. Until then, or until the
  card runs out of time, Claude Code waits for the island.
- **Ctrl+Alt+Y** and **Ctrl+Alt+N** never answer a question.

This needs Claude Code 2.1.85 or later and hooks installed by this version. Older hooks show
**Update available** in **Settings → Agents**; until you update them, the island shows the question
and takes you to the terminal, as it does for Qwen Code.

## OpenCode

OpenCode's permissions and [questions](#questions) get a card through the plugin **Settings →
Agents → OpenCode** writes (checked with OpenCode 1.18.35 and 2.0.26). OpenCode's own prompt stays
up meanwhile: answer on the island or in OpenCode, and the first answer wins; the card goes away
when you answer in OpenCode.

- **Allow** is OpenCode's *Allow once*; **Deny** its *Reject*. **Always allow** is a Vults rule:
  OpenCode's own *Always*, which would change its settings, is never used.
- Some questions stay in OpenCode's prompt: all of them in OpenCode 2, which lets no plugin answer
  them, and in OpenCode 1 those with more than four choices or more than four at once. The island
  shows that one waits there.
- With no click in time, the app closed or an outdated plugin (**Update plugin…** in **Settings →
  Agents**), OpenCode simply waits in its own prompt.

## Qwen Code

Qwen Code's permissions get a card through the hooks **Settings → Agents → Qwen Code** installs
(checked with Qwen Code 0.25.0). Qwen reads the same answer as Claude Code, so **Allow**, **Deny**
and **Always allow** work as they do there.

- While the card is up, Qwen shows only its spinner; with no click in time, or the app closed, it
  asks in its own prompt.
- Its questions (`ask_user_question`) stay in its terminal: Qwen takes no hook answer to them. The
  island shows that it waits there.
- Cards come up in Qwen's *default* approval mode (**Shift+Tab** in Qwen, or
  `qwen --approval-mode default`); a new install starts in *auto*, where its own classifier decides. In *yolo* Qwen approves
  everything, so no card comes up.

## Copilot CLI

Copilot CLI's permissions get a card through the hooks file **Settings → Agents → Copilot CLI**
writes, `~/.copilot/hooks/vults.json` (checked with Copilot CLI 1.0.96). Copilot reads every file in
that folder, so the one Vults writes holds only its own hooks; a file there that Vults did not write
is never touched.

- **Allow** and **Deny** answer that one call; **Always allow** is a Vults rule.
- An edit's card shows the lines it adds and removes; a new file shows as a write.
- With no click in time, or the app closed, Copilot asks in its own prompt.
- It has no question tool, so no question comes to the island.
- A failed command shows as a failure; what a tool printed never leaves the hook.

<a id="antigravity"></a>
<a id="cursor"></a>
<a id="factory-droid"></a>
<a id="kimi-code"></a>

## Agents that ask in their own prompt

Antigravity, Cursor, Factory Droid, Hermes Agent, Kimi Code and Grok Build ask their permissions in their own terminal or
prompt, and the island never answers them: their birds show the steps. The one exception is
Antigravity's shell commands, once its **Approve commands from the island** switch is on
([Antigravity](other-agents.md#antigravity)). [What each agent can do](other-agents.md#what-each-agent-can-do)
sums them up, and each one's section there says why it has no card.
