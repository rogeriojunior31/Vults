# Chatting with Zeca

Resizable side panels follow the pointer that started the drag, ignore extra touches and finish the drag when the window loses focus. Cancellation preserves the current width and leaves drafts unchanged. When space constrains a panel, dragging and keyboard resizing start from its visible width; shrinking the available space alone does not overwrite the saved width. Resize and fold controls use the same keyboard-focus color as the rest of the selected theme.

In short Nest windows, **Options** holds the title, folder, setup, New and Memory controls while the recipient, executor and access stay visible. Setup help links to Chat settings. Recent conversations explain when a running action blocks switching; search and keyboard focus survive refresh and recovery, including Show more and Clear filters. Expanding the list focuses its first newly revealed conversation; clearing filters returns focus to search. Recipient errors retain your draft and offer an explicit retry. Recovery returns keyboard focus to your draft, or to Retry if the read fails again, unless you have already moved to another control. Chat announces turn and permission state changes to screen readers without announcing every token. Memory failures offer a refresh without repeating a decision; its disabled state opens the Memory section of Settings. Flock permission cards disclose the exact tool and project before confirming **Always allow**, and folder copying reports success or failure.

Open the **Chat** tab, choose **Chat…** from the tray icon, or drop a file on the island. Zeca has a
perch beside the chat: he thinks while the reply comes, tilts his head when he asks you
something, and swallows the files you give him. Pick **Claude** or **Codex** in the engine control (or the
API provider you set up, see below); on the island one compact control shows the engine above
its model, with a background on hover or while open. Its menu holds the engine, model and effort.
In Quick, conversation actions stay beside Zeca, and the engine sits below the draft.
Its menu opens upward across the footer width, with one scroll area for long lists
and wrapping engine, model and effort options, in a started conversation too.
Quick Chat is slightly wider than the other tabs (about 561 logical pixels after zoom).
An empty Quick Chat stays short and quiet: Zeca's original 3x portrait, no name, greeting or
explanation, and *Ask anything…* in the draft, with the controls directly below. Once messages
arrive the portrait gives its room to them and the header shrinks to its buttons. Long replies
keep their code, diffs and tool output in their own shorter scrolling blocks, and nothing in the
transcript scrolls sideways. The surface grows with the actual transcript until it reaches the
available overlay height, then only the transcript scrolls. Starting an empty conversation
releases the previous transcript height. Opening, loading and closing the engine menu does
not change that height: the menu overlays the conversation and scrolls within the space
above its footer. A short viewport keeps the same content sizing and smaller controls.
The usage/media sub-row is omitted from this chat. Notification chips take space only when
there are actual items: they expand into view and disappear completely when empty, with reduced
motion respected. Empty alert containers leave no gap. The transcript uses the available height
instead of capping replies at 200 px. Attachments scroll in a horizontal strip,
the draft stays bounded, and messages keep their own scroll area. A short viewport hides
and pauses the portrait to prioritize reading and sending; returning to a taller viewport
resumes the same scene.

Its engines come in two groups, **Your
setup** (the Claude Code and Codex CLIs, each *Signed in*, *Installed* or *Not installed*: Vults only
asks the CLI itself, `claude auth status` or `codex login status`, and reads only whether it is
signed in, falling back to whether its login file is there; **Sign in** beside one that is not opens
a terminal with that CLI's own sign-in, which Vults never sees, and the chat then checks again
every few seconds for a few minutes, so it shows signed in, with its models, once you finish; then every agent that speaks
ACP and is installed here (Qwen Code, Copilot CLI, Kimi Code and Grok Build only once turned on in
**Settings → Labs**, until each is checked with a live turn), such as Antigravity (`agy acp`, its telemetry off), OpenCode, Qwen Code,
Copilot CLI, Kimi Code or Grok Build, which uses its own model and its own permission settings, as in its
terminal: what it asks for is a card, and what its settings allow it runs, with the turn's
**Activity** saying *Ran by the agent's own settings, without asking*; the model menu lists the agent's own models (asked once from a session it opens in a folder of
Vults' own, then kept), and one picked mid-conversation applies from the next turn; Antigravity and
OpenCode also have **Sign in**, which opens `agy acp --login` or
`opencode auth login` in a terminal. Their edits show their diffs, and Antigravity's context fills
the meter beside **Send**) and **Vults harness** (the
API, *Ready* with a key or a local model), with **Engines in Settings ›** under them. **New** (**+** on the island) starts a fresh conversation; the one before stays in the list (see
[Conversations](#conversations)). Picking another engine in an empty chat starts with it; in a
conversation already going, the other engine takes it over: the lines stay, a note says who goes
on, and its first turn starts with what was said so far (your first message and the latest lines,
in short the tools each turn used and why one failed, up to an eighth of its model's context). The
engine that leaves keeps its own session: switching back resumes it, and it hears only what was
said since it left; with nothing said since, it simply goes on and no note is shown. When the handoff leaves earlier lines out, Claude Code, Codex and the other agent engines (OpenCode, Qwen Code and the rest) can read them with Zeca's
`conversation_read` tool: read-only, this conversation only, a page of up to 50 lines at a time,
with secrets redacted (the engine asks you before the call, as for any tool). In a Codex chat a
tool of any MCP server now asks with a card too; your yes is for that one call, and a lasting
approval is only ever an *Always* rule you make in Vults. **Esc**
first dismisses an open selector, then closes the chat; the conversation is still there when you come back.
Only one selector opens at a time. **↑/↓** on its trigger opens it and focuses a choice;
**↑/↓**, **Home** and **End** move between choices without applying them. **Enter** or a click
chooses; **Esc** returns focus to the trigger. Clicking outside dismisses it. Model reads
retain the focused choice, and refreshes preserve an unfinished conversation title.

An empty Chat greets you by the desktop's local time: morning from 05:00, afternoon from
12:00, evening from 18:00 through 04:59. Its caption reflects a waiting session first,
then a failure, then active work or a quiet flock. In Room and Full, the question cards
follow those same rules. A session question includes its exact **@** reference; it keeps
your existing text, files and execution folder. Edit the draft before pressing **Send**
or **Enter**; clicking a suggestion does not send it.

Under the latest completed reply, **Explain more simply** and **What should I check next?**
append a question to your editable draft. **Open Flock** appears when sessions exist and
opens the existing Flock while saving that draft. These controls appear in Quick too;
they disappear while a turn runs or when the latest result failed or was stopped.
Greetings and offers use local rules, without a model request, spoken line, notification
or permission answer.

Zeca briefly listens while you type, thinks while waiting for the model or a voice
transcription, and searches while a reported tool runs. As new reply text arrives, he
moves his bill, then settles after a short pause; a quiet stream returns to thinking until
the turn ends. This is a visual reaction, without spoken audio. Opening saved replies or
restoring a draft does not replay it. Every unanswered Chat permission keeps his question
pose, even when files arrive or another tool reports progress. Reduced motion shows a
static pose for the current state; hidden companions stop drawing.

In Quick, the composer starts with one writing line and grows as you type, up to its height limit.
The composer uses one rounded writing row: the paperclip on the left, draft in the middle,
and optional microphone and Send on the right; the paperclip keeps its
**Attach a file** accessible name and tooltip. File cards stay in a separate strip above it. Your messages sit in bubbles on the right; replies
read in the conversation column.

Change the global keys in System Settings → Shortcuts;
**Settings → Keyboard shortcuts** shows the bindings the desktop reports.

## Where it works

Before the first message, the folder (*in vults ▾*, at the top in the Nest, under the composer on the island) says where the conversation
will work: the folder of the session in front, unless you pick another one of the sessions on the
wire, or an empty folder of its own. Once the conversation starts it stays there until **New**.

Its menu lists the folders your agents work in now, then **Recent** (the folders earlier
conversations worked in that are still there), a field to type or paste a folder's path (`~/`
is your home; one that doesn't exist says so), **Choose a folder…** (the system's chooser) and
*An empty folder*. A single folder dropped on a chat that hasn't started becomes where it works;
once it has, a dropped folder goes into the draft by its path. In the Nest's **By project**, *Chat
here* beside a repository or worktree opens the chat there (a new conversation, if the current one
already started). A folder that no longer exists when you send stops the message with a note
instead of working somewhere else.

### A worktree per conversation

In a git repository the folder menu also offers **In a new worktree…**. It first says what it will
do: the new folder, beside the repository's and named after it (`vults-k3x9qa` beside `vults`),
and its new branch (`vults/k3x9qa`), started from the branch checked out now. Nothing is written
until you click **Create worktree**; then git makes the worktree (`git worktree add`, with no
prompt and a time limit) and the conversation works there, or a new one does if the current one
already started. The branch chip's list offers the same as **New worktree…**.

Two agents writing one checkout at once undo each other's work. When you send in a folder where
another conversation's turn is still running, in the same checkout, the message is not sent: it goes
back to the composer, and a note says why with **Continue in a new worktree**. Reading, and
conversations in other folders or other worktrees, are never held back.

Deleting a conversation whose folder is a worktree Vults made for it offers, in the confirmation,
to remove that worktree too (unticked). Vults removes it only when nothing in it is uncommitted,
it holds no ignored files (a `.env`, build output: git would delete them with it), no turn runs
there and no other saved conversation works in it or below it (otherwise it says so and keeps it),
and its branch stays with what was committed on it. Vults records the worktrees it made, so a worktree of your own, or one another conversation
still works in, is never offered.

### Rewind to here

In a git folder Vults saves the files before and after each turn, in hidden refs of the
repository (`refs/vults/checkpoints/…`): no commit, no branch, and the index is never touched.
**Rewind to here** on a message keeps the conversation up to that turn. It can also put the files
back as they were then, but only in a worktree of its own (see above) where no other conversation or
subagent is working; anywhere else it rewinds the conversation only, and says why. On a message of
yours before the last, the same button reads **Edit from here**: the conversation goes back to before
that message, and its words come back in the composer, to change and send again.

Before anything changes, the dialog lists every file the rewind would change: a diff where one can be
shown, and a row for each binary file, file too large to show, symbolic link or folder, restored all
the same. When not everything fits, it says so. If the files change after you looked, nothing is
restored until you open Rewind again. Ignored files and submodules are never touched: when a folder
the rewind would replace holds an ignored file, it refuses and names it.

The files as they were right before the rewind are saved first. The next time you open Rewind in that
conversation, **Review them** shows what putting them back would change, and **Restore files** does
it, leaving the conversation as it is. Restoring them saves the files of that moment in turn, so it
can be undone the same way. Deleting the conversation, or clearing the history in Activity, deletes
its saved files from the repository too.

![Chat on the island in Quick: Zeca's answer about the flock, the composer, and the model and access pickers](../assets/island-chat.png)

## Model and effort

Under the draft, in the composer's footer (in Quick and the Room alike, beside the folder and access), the model button (*Opus 5.5 · Medium ▾*) picks the model and how hard it thinks, for every engine.
Each engine lists its own models: Claude Code's, the ones your own `codex` offers, an ACP agent's.
The effort goes from **Low** to **Max**, with only the ones the chosen model takes. Nothing picked
is never a vague "default": the button names the model the CLI runs by default and the effort it runs
at (Claude Code's default model, the `model` and `model_reasoning_effort` of your Codex config, the
model an ACP agent starts with), and Vults sends those, so what you see is what runs. A **Default**
shows only when an engine does not say which one it runs. The star beside a model keeps it at the top
of the list, in every window (kept on this computer). The picker has two panes: the engines on the
left, each with a dot for how it stands, and the chosen engine's models on the right (searchable when
there are many), with its effort in one row underneath. Looking at another engine's models changes
nothing; picking one of them switches to it.

In Quick and the Nest, a ring and percentage beside the model show the selected CLI's
fullest active plan window. **0%** is a reported zero; missing or expired windows show no
indicator. **Warning** starts at 70%, and **Near limit** at 90%. In the Nest the pace follows the
percentage, as Activity → Plans shows it: *Ahead of pace* when the window is being spent more than 5
points faster than the time gone, *Under pace* when 5 points slower, *On pace* between; a window
with no reset time has no pace. Quick's footer is too narrow for the word: it is in the tooltip
there. Hover over the control for each reported window and its reset time, when known. The
control's accessible name includes the usage, status and pace. Windows disappear at their reset
time without waiting for another read.

This reuses the existing Claude Code status-line readings and the optional Codex plan readings
in Settings; opening Chat does not add provider requests. The API chat has no subscription
indicator. Usage updates keep your draft, files, reading position and open model menu.

If a CLI cannot list its models, the picker shows an explanation and keeps your
draft and model choice. Close and reopen the picker to try again; typing or
updating the chat does not keep repeating the failed request.

The choice is remembered per folder and per engine: a new conversation in that folder starts with
it. A project's defaults, set in the side panel's Project tab, come before it: a new conversation in
the project starts with its engine, and with its model and effort when no choice was made for that
folder and engine. **Settings → Projects** edits the same defaults, under each local project's
**Conversations in this project**. It can change during a conversation too: the next turn runs with the new model and effort,
and the conversation goes on; a reply already streaming keeps the one it started with. The API chat's model is chosen in **Settings → Agents → API providers**.

## Referencing the flock

In a conversation with a folder, **@** alone lists the folder's top level (folders first, hidden
ones last), and **@** with a few letters its files and folders (`File: src/main.rs`,
`Folder: src/auth`), first, each with its file or folder mark. Picking one puts its path in the draft as plain
text, such as `@src/main.rs`, for the agent to open where it runs; version control, dependencies
and build folders are left out. A folder dropped on the chat goes in the same way, by its full
path, and is never copied.

Type **@** in the draft to find an open session or project. Search by its project, agent,
folder or session ID. **↑/↓** move through suggestions; **Enter**, **Tab** or a click inserts
the selected reference. The draft keeps focus, and selecting never sends a message. **Esc**
dismisses the suggestions. A reference looks like `@"Session: Codex · site"` or
`@"Project: site"`; duplicate names show their full folder or session ID. You can select up to
eight references, including several sessions in one message.

A session reference selects that exact agent and session ID. A project reference selects
the flock sessions in that exact folder, including its different agents. When you send,
the turn's flock context and flock tools read only those selections. This works with the
CLI and API engines. A Claude Code or Codex session reference also brings what was said in that
session, read from the agent's own transcript: the first message and the latest that fit about 6k
tokens, the words only (tool calls and results left out), secrets hidden, marked for the model as
a record to read and not instructions. References do not switch the conversation's working folder or answer
cards, and earlier messages remain in the conversation. With no references, the usual
flock context is unchanged.

References follow the unsent draft between Quick and the Nest, together with attachments.
Remove the whole quoted reference to stop including it. If you edit, paste or recall a
reference without its selection, choose it from **@** suggestions again. If a referenced
session or project has left the flock, Vults asks you to remove it and choose again before
starting a turn, keeping the draft and attachments editable. A saved conversation keeps the
reference's readable text; reselect it if you bring that text back into a new draft.

## The Nest

The arrow at the top of the island's chat opens the [Nest](nest.md), Vults' own window. Its
**Chat** tab is the same conversation, wide, with replies in full Markdown; its cards are answered
there too. The **Side panel** beside it has four tabs: **Memory** shows what Zeca remembers;
**Changes** lists each file the agent changed in this conversation, with its lines added and
removed and its diffs, or, under **Uncommitted**, what git has uncommitted in the conversation's
folder, new files included, read again after each turn (there, with a message, **Commit all**
asks once more over the files just read, then commits them all; the repository's own hooks run,
and a folder that changed meanwhile is not committed; each commit and each push is written in the
audit log with how it went. When the list leaves something out (a binary
file, a file too large to show, or more than it can list), Commit all waits and says to commit from
a terminal, so nothing goes in unseen. After a commit, the note says to push it from the GitHub
button when the repository is on GitHub), or, under **Branch**, what the branch committed since it
left its base (`origin/HEAD`, else `main` or `master`), with how many commits ahead; **Files** finds files and folders in the conversation's folder; **Project** holds
the project's defaults and your instructions for Zeca in that folder. The defaults are a title,
which Recent's *By project* shows instead of the folder's name, and the engine, model and effort a
new conversation in the project starts with (Claude Code or Codex; a model and an effort belong to
the engine chosen beside them); one already started keeps its own. The instructions (up to 4,000
characters) are read by Zeca in every conversation there as your own words, from the next one on. A worktree shares its repository's
instructions and project actions: they are kept for the main checkout, which the tab names. In
Changes and Files a click puts the path in the draft, as **@** does. In a change's diff, click a line
(Shift+click another for a range) and **Ask about these lines** puts the file, the line numbers
and those lines in the draft. Select text in one of Zeca's replies and **Quote** puts it in the
draft as a quote.

When the conversation's folder is in a git repository, one quiet line beside the title names it:
the repository (with GitHub's mark when its remote is on GitHub) and a chip with the branch, marked
**worktree** when the folder is a linked worktree. The chip lists the repository's worktrees, each
with its branch and how many files are not committed in it, and **Chat here** moves a new
conversation to that worktree; **New worktree…** makes one for a new conversation, as above. It
reads them from git on this computer, without running the repository's filters or hooks, and Quick
does not show the line.

**Open in** on the same line opens the conversation's folder in an editor found on this computer
(VS Code, VS Code Insiders, VSCodium, Cursor, Windsurf, Zed, Sublime Text or a JetBrains IDE, each
by its command on the PATH) or in the file manager. The last one you used becomes the button's
default. In the side panel's Changes, **Open in** opens a changed file at the first line its diff
touches. The editor is started with the path as its only argument; no shell sees it.

**Project actions**, under the instructions in the side panel's Project tab, keep up to 12 commands
you run often in that folder, such as the tests or the dev server: each has a name (up to 40
characters), the command (one line, up to 1,000 characters) and an icon. Saving them runs nothing.
**Run…** first shows the command and the folder; only **Run in a terminal** opens a terminal in the
folder, which runs the command through the shell and stays open so you read its output. Vults never
runs an action hidden and reads none of its output. On the line beside the title, a folder with
actions shows the first three as buttons and the rest under **+N more**, outside a git repository
too; each opens the same confirmation.

A repository can propose actions in `.vults/actions.json` at its top:

```json
{ "actions": [{ "name": "Test", "command": "npm test", "icon": "flask" }] }
```

Vults only reads that file. The Project tab then shows **This repository proposes actions** with a
diff against your own: each new action with its whole command, and each one whose command would
change, before and after. Nothing is saved or run until you click **Accept**, which adds the new
ones and updates the changed ones, leaving your other actions as they are; **Not now** hides that
proposal until the file proposes something else. After a pull changes a command, it is proposed
again: an accepted action never changes on its own. A file that is not valid proposes nothing.

With the GitHub connector on, the GitHub button at the end of the line shows the branch's open pull
request with a dot for its checks (green passing, red failing, yellow running) and opens it.
Without one, **Create pull request** drafts it from the conversation: the title from the
conversation or the branch, the files it changed as the description, the repository's default
branch as the base, as a draft. **Preview** reads GitHub and shows what will be opened, where and
as which account; it is created only when you click **Create pull request** there. A branch that
is not on GitHub yet offers **Push to GitHub**: it asks once more, then pushes that branch to
`origin` and sets it as upstream, with git's own credentials (none, and it fails instead of asking),
through the GitHub connector's daily requests; then the pull request can be created. Later commits
that are not on GitHub yet (*2 commits not on GitHub yet*) are offered the same way, beside the pull
request when one is open, so it gets them too.

In a Nest narrower than 600 px the line keeps the branch chip as its icon (its name read aloud), the
GitHub button and the project actions' icons; one or two actions keep their names.

An empty Nest Chat centres Zeca's original 3x portrait above **Ask Zeca** and a vertical list
of suggestions. Once messages arrive, the same scene uses a smaller 2x perch above the
composer. Its own space keeps messages clear of the bird throughout scrolling. The slim
header, tighter message spacing and one-line initial draft leave more room for reading;
the draft grows as you type. The composer uses one rounded row about 52-54 px high at rest,
with attachment on the left and microphone/Send on the right. Short windows keep their smaller
controls and long drafts still scroll within their limit. Transcript and composer share a
column up to 760 px wide.
Attachments stay in a bounded horizontal strip, with long filenames readable inside each card.
Short windows bound the writing field and omit the keyboard hint; at 560 px high or less,
they also fold the portrait away and use smaller composer controls.

Zeca stays on his perch while the transcript scrolls. Hover over him to get his attention, or
click **Greet Zeca** to wave while he is idle. Thinking, voice, questions and files use the same
animations as the island; a greeting never answers a card. In short windows the perch folds away
to keep the composer and actions reachable. The animation stops drawing when Chat is hidden,
the window is minimized or the screen is locked.

Unsent text, attachments and the chosen folder follow you between the island and Nest.
Returning from the Nest's Chat opens Chat in Quick. Drafts stay in memory until you
send, start or open another conversation, or quit Vults.

## Continuing a session

`/continue <words>` gives your words to a Claude Code or Codex session in the conversation's folder
that stopped in the last ten minutes, as its next turn: Vults resumes it here, with its own
settings, in its sandbox, and it shows in the flock again with its cards. Only a
session whose process is gone: one still open in its terminal is refused, so you tell it there.
One at a time; `/continue stop` ends it. It goes to no model of Zeca's. On Windows only Codex
sessions can be continued: Claude Code has no sandbox on native Windows, and Vults runs a continued
session only in one.

## Conversations

Every conversation is saved on this computer as it goes, and the list button at the top of the chat
shows them, the latest used first, with the engine and folder of each. Click one to go on with it
where it stopped, even after a restart: it keeps its engine, folder, model and effort, and its CLI
resumes its own session (Claude Code's session, Codex's thread; the API chat replays what was
said, with each file sent kept only as a label: a text file by its name, a document by its title, an image as "an image", never the contents). The pencil renames one; the cross deletes it after a second click, with what was said in it. **Copy as Markdown**, at the top, copies the open conversation: its title, then each message under who said it, replies as written.
If the CLI no longer has that session (its history was cleared, or the conversation came from
another computer), the turn starts a fresh session that goes on from what was said, instead of
failing. If its engine is no longer here (its CLI was removed, or it is a Labs engine turned off),
reopening it hands it over to the engine chosen for new conversations, or else to Claude or Codex,
the same way as switching engines, and a note says which engine continues.

In the Nest's list each conversation has a menu (**⋯**): **Pin** keeps it at the top, under
*Pinned conversations*, and past the 200 kept; **Rename**; **Archive** puts it away under
*Archived* at the end of the list, where **Unarchive** brings it back; **Delete…** asks first, with
*Keep* as the default answer. Quick lists the pinned ones first and leaves the archived ones out.
A double-click on the conversation's title at the top (or **F2** on it) renames it in place:
**Enter** or clicking away keeps the new name, **Escape** the old one.

The Nest's search looks through titles, folders and engines at once, and from two letters on also
through what was said in every conversation, read from the local database: a conversation found by
its words shows the line around the match.

**Fork from here**, under a reply of Zeca's or a specialist's in a saved conversation, starts a new one
(titled *↳* and the same title) with the same engine, folder and model and the messages up to that
reply; its first turn starts from what was said, as an engine switch does. The original stays as it
was.

**Continue in a new conversation**, in Quick's **Conversations** menu beside **Copy as Markdown**,
and in the **⋯** menu of the current conversation in the Nest's Recent, is for a
conversation that grew long: a new one opens in the same folder with the same engine and model,
and its first line links back to the old one by title. Nothing is sent until you send: your first
message then carries what was said in the old conversation, in short and up to an eighth of the
model's context, as an engine switch does. The old one stays as it was. A specialist's fork or
continuation stays that specialist's, with the same pinned instructions and isolation.

A conversation is titled with its first message. With **Settings → Chat → Name conversations
with a model** on (off until you turn it on), a conversation is named after its first reply by the
engine it already talks to, which reads that first message and reply (1,500 characters of each), and
**Name again** in its menu asks again. So its words go nowhere new:

- a Claude Code conversation, by Claude's smallest model;
- a Codex conversation, by your own `codex`, read-only, without hooks, MCP servers or project
  instructions, and not kept among Codex's sessions;
- an API conversation, by its provider and model, with the key saved for it.

A conversation in a WSL distro's folder is named by that distro's CLI. Conversations with an ACP
agent (OpenCode, Qwen Code…) and with a specialist keep their first message as their title. Each
request goes through the network gate (40 a day); with the switch off nothing is sent.

What is saved is what the chat shows: your messages and the names of the files you sent, Zeca's
replies, errors and stops; never a card's answer (the audit log keeps those) and never an
*Always in this chat* rule, so a conversation opened again asks as a new one would. The newest 200
are kept, in the same local `vults.sqlite` as the activity history; **Settings → Usage and budget →
Clear history** removes them all. A conversation whose folder is gone can't be opened again. Recent
lists them **By day** or **By project**: each folder heads its conversations, the five latest first,
with **+** beside its name for a new conversation there. A project's heading also has a pin, which
keeps the project at the top, and an archive, which takes it out of the list and under *archived
projects* at the end, where **Bring back** returns it. Neither touches its conversations, and a
search still finds them.

While Zeca or a specialist replies you can open another of that chat's conversations or start a new one: the reply goes on behind
it, *Replying…* beside it in Recent (*Waiting for you* while a card of its waits for your answer), and
opening it again shows the reply as it goes, with that card to answer there; nothing answers it for you. A conversation with messages queued for after its reply waits for
the reply to end. When a reply ends while you are in another conversation, Recent marks it *Done*, or
*Failed* when its turn ended in an error, until you open it.

Quitting Vults from the tray while a turn runs, in Zeca's chat or a specialist's, asks first: quitting
stops the turn; what it said so far is kept in the conversation, marked as stopped, and a message
carries on from there.

### After a usage limit

With **Resume after a usage limit** on in **Settings → Labs** (off until you turn it on), a turn of
Zeca's chat or a specialist's that Claude Code or Codex stops at your plan's usage limit says when the limit resets
and offers **Resume when it resets**. The time is the engine's own: the reset its message carries,
else the reset of the plan window that is spent, as Activity → Plans last read it. When neither says,
the chat says so and nothing resumes by itself; Vults never guesses a time.

One click sets the wait: a minute after the reset, Vults sends *continue* once in that conversation,
in its own session, as if you had typed it, and the reply goes on there (behind the conversation you
are in, if you opened another). Only one wait per conversation; Quick and the Nest show the same one,
and **Cancel** ends it. Stop, sending a message yourself, turning the Lab off, and quitting end it
too. It is kept only while Vults runs: a restart forgets it. A conversation that is replying
when the reset comes is left as it is.

The same Lab adds **Settle idle conversations** to **Settings → Agents → Advanced** (*Never* until you
choose 1, 3, 7, 14 or 30 days): a conversation left that long, with no turn running, releases its
engine's process, such as the Codex app-server it keeps. Nothing is deleted, and your next message
there resumes its session, as reopening a conversation does.

<a id="memory"></a>

## What Zeca knows

Each message carries, before your words, a `<today>` block with the date and time on this computer
and a `<flock>` block with a line for each session the island shows (up to 12, then "and N more"):
its agent, its project, its state and the step it is on (secrets redacted), never the command a
card asks about. It goes to whoever runs the chat, the CLI's provider or the API's, with the
message.

With the memory on, what Zeca remembers and recalls joins as well: see [Zeca's memory](memory.md).

## Writing and reading

- **Enter** sends, **Shift+Enter** starts a new line. While a reply comes, **Enter** queues the
  message above the draft (**×** takes it out); when the turn ends well the queue goes, in order,
  one turn each. After **Stop** or an error nothing goes on its own: the queued words come back into
  the draft. The queue is kept with the draft: closing Quick or the Room and coming back, or opening
  the other, still shows it, and each queued message goes once. With Claude, **Send now** on a queued
  message puts it into the reply running now: Claude reads it before its next step and answers it
  there, your message showing where it did; one Claude has not read half a minute after its reply
  ended comes back to the head of the queue. **↑** in an empty composer brings back your last message, and each **↑** after it an
  earlier one; **↓** comes forward again, past the newest to an empty draft. Your last message also
  offers **Edit and send again** while no turn runs, and every message of yours can be copied. **/** at the start of the draft lists the chat's commands:
  `/remember`, `/forget`, `/continue` and `/new`, which starts a new conversation at once. A
  specialist's chat lists only `/new`: Zeca's memory and other sessions stay out of it. With Claude
  Code and **Your Claude Code and Codex setup** on, it also lists your custom commands
  (`~/.claude/commands` and the folder's `.claude/commands`) and your skills (`~/.claude/skills` and
  the folder's `.claude/skills`), read locally, under their own headings, with their whole
  description; what you type finds a name or words of its description. Picking one puts `/name` in
  the draft.
- When the agent asks you something (Claude Code's `AskUserQuestion`), its card shows one question
  at a time (*Question 1 of 2*, with arrows to go back and forth), each option a row with its number:
  a click on each, or its number, answers it and shows the next; the answers go back together, or
  type your own and press **Enter**. Once answered it reads *Question answered* in the conversation.
  Full access never answers a question for you. While a permission card waits, typing and **Enter**
  answers it too: a no with your words, which Claude Code reads (Codex and ACP agents get a plain no).
- While Zeca answers, the send button becomes **Stop**: it ends the turn there, and anything the turn
  was waiting on is a no.
- With Claude, a subagent or command the turn starts in the background keeps running after the
  reply: the turn stays open, *Waiting on a subagent…*, each one a row of its activity with its own steps inside,
  and what Claude says once they end comes as more of the same reply. **Stop** ends them too.
- The reply streams in as it is written. Scroll up to read and it stays where you are, with a
  *↓ new text* button to jump back to the end.
- Each message shows when it was said beside its actions: the time today, the day before that,
  the whole date on hover.
- **Copy** under the latest reply copies all of it, as the Markdown it was written in; an older
  reply shows it when the pointer is over it. A code block has its own **Copy**. A failed copy
  says so and can be retried.
- Both Quick and Room show headings, lists, quotes, code and tables. Code and wide tables have
  their own keyboard-focusable scrolling area. In the Nest, a link to a web address opens on a click
  where Settings → General opens links (the system browser on a Ctrl+click), with its host beside
  the words so it cannot pass for another; anything else (`javascript:`, `file:`) stays text. A file
  a reply names in code, such as `src/main.ts:12`, gets a file icon and opens at that line in the
  editor **Open in** uses. Quotes hold their own lists and paragraphs, and GitHub's `> [!NOTE]`,
  `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` and `[!CAUTION]` show as titled, colored notes.
  `~~text~~` strikes through, and `- [ ]` / `- [x]` lists get their boxes.
  Code is colored by its fence's language (comments, strings, numbers, keywords; a `diff` block by
  its lines), and a block past 20,000 characters stays plain.
- A turn that fails says why, with **Try again**: it sends the same words and files once more.
  A long task runs as long as it keeps reporting; only a turn silent for 15 minutes (no words, no
  tool, no card) ends as *stopped responding*.
- While a turn runs, the line under the conversation says what the agent is doing now (*Running
  cargo test…*, *Editing lib.rs…*), with how long the turn has run once it takes longer than three
  seconds. Once it ends, its **Activity** says how long it took.
- Beside **Send**, a small ring says how full the model's context is once its engine reports it
  (Claude Code and Codex): the share of its window, or the tokens alone until the window is known.
  It turns amber past 80%: time for a new conversation, or to let the engine compact it.
- **Ctrl+F** (**⌘F**) finds in the conversation: it counts the messages that match, **Enter** and
  **Shift+Enter** step through them, **Escape** closes it.
- In the Nest, **Ctrl+N** starts a new conversation and **Ctrl+B** shows or folds the list of
  conversations beside the Chat, as the button at the left of its header does. **Alt+↑** and
  **Alt+↓** open the conversation above or below in that list. **Settings →
  Keyboard shortcuts** lists every key of the Nest and the chat.
- **Ctrl+K** opens the palette: sessions, the Nest's tabs, **New conversation**, your saved
  conversations, Settings pages and the themes (**Theme: Light**…, switched at once). Once you type,
  it also finds every row of Settings, by its title in your language or in English, and opens
  Settings at that row.
- In the Nest the conversation reads in one column as wide as the composer, however wide the window.
  Each reply is signed with Zeca and the engine that wrote it, and a code block names its language.

## Speaking instead of typing

Independent dictation has its own configuration pages under **Dictation**. **Dictation > Voice**
owns the shared model and spoken language.

Turn it on once in **Dictation > Voice**: download a model (*Base* is 60 MB and quick; *Small*
and *Large v3 Turbo* understand accents and names better). A mic appears beside Send, to the right of the draft, both in the Nest and on the island,
in Zeca's chat and in a specialist's: its words land in the draft.
**Test** on an installed model records four seconds and shows what it heard, in memory: nothing
is saved.

- Click the mic and speak. It stops by itself after about 1.5 s of quiet after your words, or when
  you click again; the words land in the input for you to read and fix, then **Enter** sends them.
  Silence before you start never stops it; if a pause does, click again to go on.
- **Ctrl+Alt+V** always uses [independent dictation](dictation.md#dictate-into-any-app),
  even while Chat has focus. It never opens Chat or starts this microphone. Use the microphone
  button to fill this draft directly; independent dictation follows its normal copy/insertion path.
- In Room or Full, the microphone's waveform and speech preview stay in that window. Leaving
  Chat, hiding or closing the window, or locking the screen cancels its active recording.
- **Esc** while it listens throws the recording away. A recording stops by itself after a minute.
- **Language you speak** follows your system's; pick another, or *Detect it each time*. A fixed
  language is far more reliable on short phrases. *Base* is weak outside English: in Portuguese use
  *Small*, or *Large v3 Turbo* with a GPU.

Only your speech goes to whisper: a small speech detector (Silero VAD, under 1 MB) cuts the silence
around it, so whisper makes no words up there. It downloads by itself while voice is on and it is
missing; until then the mic only stops on a click. With a GPU (Vulkan: AMD, Intel or NVIDIA) a
sentence takes a fraction of a second and a dimmed preview of your words shows as you speak; on the
processor, pick *Base*.

Everything happens on this computer: whisper.cpp transcribes the audio in memory, and the audio is
never saved or sent anywhere. The models and the detector are checked against their known SHA-256
before they are used.

## Reading a turn

![The Nest's Chat: Zeca asks to run the test suite, with Deny and Allow, beside the conversations and the specialists](../assets/nest-chat-approval.png)

A turn reads in the order it ran: each stretch of tools is a collapsed **Activity** disclosure
placed where it happened, between the words before and after it, live and when the conversation
is reopened. Open it for the readable
thinking supplied by the engine and the tools it reported. Each tool exposes its arguments or
command, its reported completion or failure, and, when the engine reports it (Claude Code's tool
results, Codex's command output), the last 4,000 characters of what it printed, secrets hidden.
When the agent keeps a plan (Claude Code's todo list, Codex's plan, an ACP agent's plan), it shows
as a checklist at the top of the turn's **Activity**, with *Plan 2 of 5* on its closed line, and the
line under the conversation says the step it is on. An ACP agent's thinking shows there too.
An edit shows its change as colored lines, with the lines it added and removed on its row
(Claude Code's Edit, MultiEdit and Write; Codex's file changes). Missing results remain **No result reported**;
Vults does not invent thought text or treat elapsed turn time as measured thinking time. Codex
shows its public reasoning summaries; engines that do not supply details say so.

A card waiting on you sits right above the composer, as in any chat, and the conversation above
it keeps scrolling; once answered, it becomes a receipt in the conversation, where it was asked.
Only one waiting card shows at a time: with more than one, **Review approval** and Previous/Next
over it select another without answering it. While a permission waits, the composer says that
what you write denies it and tells the agent what to do instead (engines that take words with a
no). When another conversation waits on a card, a line over the composer says **Waiting for you**
with its title, and **Open conversation** takes you there. New cards enter upward with a short
transition, disabled with reduced motion. Answered cards
collapse into receipts with their scope available in detail. A turn ending expires unanswered
cards as **Cancelled**.

Activity is stored locally with the conversation, with recognized secrets redacted, bounded detail
size and an explicit notice when shortened. Reopening it shows history only: it never replays a command or permission answer.
Live requests keep their full details when you switch between Quick and Nest.

**Permissions** beside the pending queue opens **Settings → Approvals → Zeca's cards**. **Asks first** asks
for each command or edit. To reduce repeats, choose your accepted policies there; uncovered calls
and destructive actions still ask. **Always in this chat** covers only the same exact eligible
call until the conversation ends. Zeca is instructed to prefer file-reading and search tools for
simple inspection, and to avoid unnecessary tool calls in ordinary conversation. This guidance
does not change the permission checks. Collapsing a card never grants access.

## What it may do

![Zeca asks in the chat before running a command](../assets/island-chat-permission.png)

![Settings, Chat: the models as two sentences, the engine and model Zeca uses and the ones new conversations go on with while a plan is at its limit, naming conversations, the work log, and your Claude Code and Codex setup](../assets/settings-chat.png)

- It reads files in that folder freely.
- Every command and every edit shows up in the conversation as a card like the island's own: what
  Zeca means to do, the whole command or the file with its **+/−** lines, and **Deny** and **Allow**
  side by side with their keys (**Ctrl+Alt+N** / **Ctrl+Alt+Y** answer it from anywhere). Nothing runs until you
  answer, and a card nobody answers is a no. The card names its folder and permission state,
  with the complete operation in a scrollable area. **Deny** is emphasized when the backend
  offers no exact-call rule or the conversation has read outside content; the decision and
  **Always in this chat** eligibility still belong to the existing permission owner.
- Once the conversation has read content from outside (a web page or search, a command that ran
  `curl` or `git pull` or `gh`, an MCP tool other than those of `vults-zeca`, the server Vults gives the chat's Claude Code), every card
  after it says so in red: a page can carry words written to steer Zeca, so read what the card asks
  with care. Only a call that ran counts (a denied fetch read nothing), building and testing never
  do, and it holds for the rest of that conversation, also when it is opened again from the list. A
  new conversation starts clean. The card of such a call itself already says, before it runs, that
  what it reads comes from outside this computer and may try to steer the conversation.
- **Always in this chat** allows that exact call again (the whole command and input, not the card's
  text) without a card, until the conversation ends: **New** or another engine. A
  card that can't name the call whole has no such button. Each time the rule answers, the chat says
  *Allowed for this conversation* and the audit log keeps it. Destructive commands always ask:
  they never offer this button, and an existing conversation rule cannot answer them. Rules are never saved.

### Who answers Zeca's cards

**Settings → Approvals → Zeca's cards** chooses, for every conversation, at once:

- **Asks first** (the default): a card for each call, as above.
- **Accept edits**: an edit to a file inside the conversation's folder runs with no card, unless it
  is destructive, reaches outside the folder or into `.git`; commands and outside calls still ask.
- **Your policies**: the [policies](approvals.md#policies) you accepted answer the chat's calls as
  they answer Claude Code's on the island. A deny denies, an allow allows (Claude Code's calls,
  inside the conversation's folder), the rest asks.
- **Full access**: choosing it, in Settings or in the chat's menu, asks you to confirm first; then
  nothing asks: every command and edit runs with no card, destructive ones included, and after the
  conversation read a web page, a command's network output or an MCP tool. Only what a policy of
  yours denies is refused: add `deny` lines to a policy for what must never run. The agent itself
  runs in its own mode that asks nothing (Claude Code's `bypassPermissions`, Codex's `never` with no
  sandbox), from the next turn, the conversation going on; while a policy of yours denies something,
  Vults answers its requests instead, so that deny still holds.

The chat says each answer given this way (*Allowed by your policy*, *Denied by your policy*, *Ran
with full access*), and the audit log keeps it. Its chip, beside the model (amber with a warning sign under full access),
shows the choice; from there you can only give access back. More access is given in Settings.

## Files

Click the chat's paperclip to pick files, or drag one over the island and drop it on the zone where
Zeca waits with his bill open. Either way he swallows it, a vulture carries it across while a bar
fills, and it joins your next message: a card inside the composer with its name and file extension
(**×** takes it off). Long names wrap, and a long list of files scrolls inside the composer.
Click the input to write about it. You can send it with no text to ask what it is.
Images, PDFs, code and text work best. Files are copied into the app's inbox (up to 20 MB each) and
deleted after a week; a file over 20 MB is refused with a line saying why, and a folder goes into the
draft by its path ([Referencing the flock](#referencing-the-flock)). An image pasted into the draft
is attached the same way, and so is pasted text of 32 KB or more, as a file of its own.

On Windows, Explorer drops use WebView2's native file objects and accept up to 256 files at once.
If the installed WebView2 runtime cannot receive them, the drop cursor stays unavailable; use the
paperclip instead. Dropping a file attaches it to the draft; it does not send the message.

## Your subscription, your login

The chat runs the `claude` or `codex` command you already logged into, so it uses your own
subscription and Vults never reads your credentials. Both stream the reply as it is written:
Claude through `claude -p`, Codex through one long-lived `codex app-server`.

**Settings → Chat → Models** says what a new conversation starts with as two sentences, with
the choices in them. *When you talk to Zeca, he uses …* picks the engine *New conversation* uses
(Claude Code, Codex or your API provider), or the last one used; for Claude Code and Codex, the
model beside it is the same choice the chat's model picker saves.

*If his plan runs out, new conversations go on with …* picks the engine a new conversation starts
with while Claude Code's or Codex's plan is spent (its 5-hour or weekly window at 100% until a reset
still ahead): Claude Code, Codex or your API provider, if it is ready and not at its own limit. The
chat says why (*Claude Code is at its limit until 18:00, so this conversation starts with Codex.*).
A specialist's new conversation follows it too, to the other CLI only (an API specialist works
without a project), and only for that conversation: its profile keeps its executor. For Claude Code and Codex the
sentence shows that engine's model too, and changing it there changes what that engine starts with
anywhere. A conversation already going never switches by itself; a model's own weekly row does not
count.

### Your setup

The chat reads your own Claude Code and Codex setup, as in your terminal: your `CLAUDE.md`, skills,
MCP servers, hooks and allow rules (a person icon beside the chat controls says so). A project's own settings and
`.mcp.json` servers join only in a folder you already trusted in Claude Code; its `CLAUDE.md` is
read either way. Your allow rules apply in every folder. Cards still ask whatever your rules don't
allow, whatever `defaultMode` your settings set, and your hooks never make the chat show up as an
agent session.

Choose it per conversation with the person icon beside the chat controls: **Your setup** or
**Clean**, before the first message (the choice is also the default for the next ones, as the
switch in **Settings → Chat → Setup → Your Claude Code and Codex setup**). Clean, Claude reads none
of it, and Codex starts in a home of its own: none of your `config.toml`, MCP servers, skills,
hooks or `AGENTS.md`, with your login kept only in memory. Worth knowing:

- `claude -p` skips the trust prompt, so a repository you just cloned can't bring rules or hooks of
  its own.
- An allow rule such as `Bash(npm test:*)` runs a cloned project's test script with no card.
- With the switch off, Claude gets no MCP servers but Vults' own, and no saved rule skips a card.
- A conversation already running keeps what it read.

See [Safety](../safety.md) for the rest.

## Without a CLI: an API key, or a local model

The chat can also use a provider's API with your own key, or a model running on your machine. In
**Settings → Agents → API providers**, pick the provider, paste its key, and choose a **Model**; the
provider's name then appears at the top of the chat, next to Claude and Codex. Each provider shows its
mark, a dot and how it stands (*Key saved in the system keyring.*, *No key yet.*). Above it, the
**Agents** list holds every agent with its mark and state; choosing one shows its hooks and, under them,
where it stands on this computer (or in the distro you are looking at): installed or not, its version,
signed in or not (*Signed in and ready.*, *Installed, not signed in.*) and when that was checked, with
**Sign in** where it has one and **Check again**. Vults asks each agent's CLI itself, at start, every
five minutes and on **Check again**, and keeps what it last knew between starts. A check that times
out or fails over a good answer keeps that answer on screen, says the last check failed, and asks
again half a minute later. In a WSL distro it only says whether the agent is there, for now: no
version or sign-in is asked there. **In Zeca's chat** below lists its models.

| Provider | Key | Notes |
|---|---|---|
| Anthropic | `sk-ant-…` | Claude Opus 5.5 until you pick another model |
| OpenAI | `sk-…` | |
| Google Gemini | `AIza…` (Google AI Studio) | |
| OpenRouter | `sk-or-…` | One key for hundreds of models |
| Groq, DeepSeek, Mistral, xAI | their own | |
| Ollama | none | Must be running on `127.0.0.1:11434` |
| LM Studio | none | Its server must be on, at `127.0.0.1:1234` |

- The models are listed live from the provider. Each provider keeps the model you chose for it.
- A key is kept in your [system keyring](../reference/settings.md#where-things-live-linux), is
  never shown again, and is only sent to its own provider; **Remove** deletes it. Usage is billed to
  your account with that provider.
- This chat can't run commands, edit files or look around your project. It reads what you type and
  the files you drop (images, text up to 512 KB, and PDFs with Anthropic), and calls tools when a
  question needs them: the flock tools (your sessions, the cards waiting, your plans' usage, your
  GitHub card), `recall` and `memory_propose` with the memory on, and the web tools with the web on.
  What a tool returns goes to the provider (commands with their secrets redacted); it never answers
  a card.
- Reasoning models that think out loud only show their answer: the `<think>` part is hidden and
  never sent back.
- A conversation keeps the provider and model it started with.
- With Anthropic, a request Claude declines on safety grounds is retried on another Claude model
  within the same call; if that one declines too, the bubble says so.

### The web

With **Settings → Web → Web for Zeca** on, the API chat can search the web and read pages. Searches
go to Brave Search or Tavily with your own key (kept in the keyring), or to a SearXNG you run. Off,
the model is never offered either.

A page is untrusted, so the chat's model never sees it: a separate call to your API provider, with no
tools and told the page is data, reads it for the question, and only that answer comes back. A
search's titles and snippets do reach the model, marked untrusted. Pages are read only from public
addresses. Each search and page is a request on your behalf with a daily cap
([Safety](../safety.md#every-request-vults-makes)), and the conversation then counts as having read
from outside.

## Agent profiles

Open **Flock → Specialists** to create an agent, copy a template, or edit a custom agent.
The animated bird, instructions and searchable pinned skills belong to the profile. Skills guide
behavior; they never grant tools or permissions. Save records the content and execution defaults
locally without starting a model. **Conversation defaults** changes a template's preferences without
copying its instructions. Existing conversations keep their saved revision and model.

Claude Code currently runs specialist conversations in the existing Chat tab, isolated from
Zeca's memory and flock context. Claude model/effort defaults apply to new conversations. Choose
an optional project from the folder control before sending; the project stays pinned after that.
New conversations clear the previous project. Missing or invalid folders are rejected with the
draft preserved. Project settings, MCP servers and companion tools are not enabled by this choice.

API/local agents use the provider and model selected in their defaults (or that provider's saved
model). They receive their pinned instructions, own messages and explicitly selected attachments,
without terminal or project access. Configure cloud keys in Settings; local providers use the existing local endpoints.
An API role never grants terminal access. GitHub requires the separate profile grant described below.
Its provider, model and messages remain fixed when reopened, even after changing future defaults.
Codex specialists use the installed CLI and existing ChatGPT subscription login, in an app-owned
home per profile and signed-in account/workspace. Existing conversations reject a changed login;
start a new conversation to use that login. Token renewal preserves the same identity.
Only hashed ownership metadata is saved. User/project instructions, hooks, skills and external MCP are not inherited.
Credentials are passed only in memory; the existing CLI owns token renewal. An isolated startup
failure never falls back to another executor or an unqualified CLI path.
Antigravity specialists run the installed Antigravity agent over ACP with its own sign-in. The pinned
instructions are its only instructions, Zeca's memory and tools are never offered, and the profile's
GitHub grant does not reach it yet.
Grok Build specialists run the installed `grok` agent over ACP the same way, with its own sign-in
(`grok login`), while **Settings → Labs → Grok Build in the chat** is on: its brief goes in the
conversation's first message, Zeca's memory and tools are never offered, and with the Lab off a Grok
Build specialist does not start and says so.
A specialist's engine button opens the same picker as Zeca's chat: Claude Code, Codex, Antigravity,
Grok Build (with its Lab on) and a configured API provider, each with its models and effort. Once the conversation has started, a
new model or effort of the same engine applies to the next message, with the same instructions and
session, and reopening the conversation keeps it (an API specialist keeps the model it started with).
Another engine goes on with the same instructions and messages, from what was said so far; an API one
only in a conversation without a project. Nothing changes while a reply runs. Pasting an image, or
text too long for the draft, attaches it as in Zeca's chat.
Each profile has one access setting, independent of Zeca: its editor (**Specialists → Access &
engine → Change access and engine**) and the access menu in its Chat change the same value. Copies and new agents start with Ask.

Quick talks to specialists too. The picker in its chat header chooses Zeca or a profile and shows
that profile's own conversation, draft and approval cards: the same ones the Nest shows, kept by one
owner whichever window you use. A card waiting in the shown conversation stays in front; the
recipient changes only after you answer it, and a card from a session still takes the chat's place.
Editing a profile stays in the Nest.

While a specialist's turn runs, the profile is on the wire as one bird of its own species, wearing
its accessory and named after it, thinking, working or waiting on you as the turn does. The
specialist's CLI is marked as the chat's, so its own hook events never add a second bird, and its
approval cards are the conversation's, never the island's.

When the turn ends, the bird shows it as a session does: a turn that went well shows done for a few
seconds, then the bird leaves; a failed turn stays, failed, with the error on its card, until you
have seen it, by opening its chat or dismissing it. **Stop** makes it leave at once. Clicking the
bird, or its tag when it failed, opens that specialist's chat (in Quick on the island, in the Nest's
Chat there) rather than a terminal; it has no terminal to open and no name to change.

An end is news like a session's: a sound on the island and, by the panel, a desktop notification,
which stays until you open that chat or the specialist runs again. When its chat is in front of you
(open in Quick or in the Nest's Chat tab) the end makes no sound and no notification, and a failure
leaves after the same few seconds, since you saw it happen.

A specialist whose defaults leave the model open runs the most capable one: Claude Code's Opus, or
Codex's own recommended model, at high effort when the profile names no effort. A profile on the
default engine (Claude Code, no model) whose Claude Code is missing or signed out where the
conversation runs starts on Codex instead, when Codex is signed in there. A model, effort or engine
the profile names is always kept.

Before the first message, a pick in that picker applies to this conversation only: it preserves your
message draft and leaves profile instructions, skills, permissions and defaults unchanged, and
**Use agent defaults** in the picker goes back to the profile's. A failed save keeps the previous
choice active and says why in the picker. API agents still have no terminal or project access;
choose an empty folder before switching to an API provider.

The specialist's paperclip opens a file chooser for that profile and conversation. Picking files never sends them automatically. They stay above the composer until removed
or sent; a files-only message is allowed. A new conversation or source change discards a pending
chooser result. Switching recipients cannot send the result to Zeca or another profile. Limits are
16 attachments and 20 MB in total per message; missing copies, links and forged paths are rejected
while keeping the editable draft. Inbox copies are private and existing originals are never replaced.

The existing API file formats still apply: supported images/text, and PDFs on the Anthropic wire.
Unsupported files or text larger than 512 KB are named rather than inlined. Saved API history keeps
attachment names, never their bytes. Attached content is outside input: with **Asks first** or
**Your policies** the cards say so; full access still asks nothing. Files do not enable API tools, GitHub
or project access.

Files dropped on the island go to the chat Quick shows: with a specialist shown, they are its
attachments, as if picked with its paperclip. The same rules apply: copies in the
private inbox, the same limits, and only the files you dropped. A dropped folder goes as in Zeca's
chat: before the first message it becomes the specialist's project, later it goes into the draft by
its path. A specialist's @ lists its folder's files (never the flock's sessions), and its folder
menu offers a typed path, a chosen folder and a new worktree, as Zeca's does. Files
dropped while you switched recipients are not attached to the new one; drop them again.

The unsent choice stays with that profile while the app runs and survives closing the Nest or
switching recipients. After the first send, the saved executor/model/source stay fixed, including
a failed first model turn. **New** clears the override and uses the agent defaults again. This does
not start a model request. Unsent choices, like unsent drafts, are not saved across app restarts.

**Archive agent** preserves its revisions and conversations. Find it under **Archived**, then
**View conversations** to read history or **Restore agent** to resume sending. Archiving blocks new
turns and resets, while a turn already admitted can finish. Stop and pending approval cards remain
usable. Restoring preserves the agent's defaults and its separately selected permissions.

History actions are scoped to their recipient: Zeca cannot rename or delete a specialist's
conversation, or another specialist's history. Rename and Delete retain the current draft and
attachments if saving fails, with the error shown for retry. Deleting the current conversation
clears its draft, attachments, project and model override only after the deletion succeeds.
Archived agents' conversations can still be deleted without restoring the agent or starting a turn.

New and opening history save the current draft before switching. While the switch is pending,
conversation controls wait for it to finish. If saving or switching fails, the draft and attachments
stay in place for retry. A delayed request cannot replace a conversation selected more recently in
another window, change its profile identity or close a running turn's approval cards.

### Ask a specialist from Zeca's chat

Start a message in Zeca's chat with a specialist's name, as in `@Reviewer look at the rate limiter
before I merge`. Typing `@` at the start of the message lists your specialists (any agent not
archived) under **Ask a specialist**. The message then goes to that specialist instead of Zeca, in
a new conversation of its own: its instructions, engine, model, project and permissions, and its
cards in that conversation, as if you had sent it from its chat. No card asks first: you wrote the
message yourself.

While it works, Zeca's chat says so; then its answer shows there under its name, or why it could
not answer. Your message and that answer are one entry in Zeca's conversation, kept with it (a
conversation starts for it when the chat had none yet) and shown when you open it again, but
never a turn of his: Zeca never reads it, no engine taking the conversation over is given it, and
**Rewind to here** and **Edit and send again** leave it out. The specialist's own conversation
keeps the whole run. A specialist does one task at a time; files attached to the
message stay in the composer for your next one. A name that is not a specialist's, or an `@` later
in the message, sends the message to Zeca as usual.

### Zeca hands a task to a specialist

A beta, off until you turn on **Zeca hands tasks to specialists** in **Settings → Labs**. It works
with Claude Code, Codex, or an API provider whose model takes tools as Zeca's engine, on this
computer or in a WSL distro's folder. With Claude Code or Codex, the
tool comes from a second MCP server Vults gives Zeca's CLI for each turn, beside `vults-zeca`;
Claude Code may first ask to use it (**mcp__vults-specialist__specialist_ask**, naming the
specialist and the task), and the hand-off card below still decides. In a distro's folder the
distro's CLI reaches that server through the WSL bridge, as it reaches `vults-zeca`: the card, and
the specialist's run, stay on this computer.

A hand-off answers Zeca only when the specialist's run ends, and nothing is said on the way.
Claude Code ends a call that stays silent for 30 minutes, so Vults sets its idle limit
(`CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT`) for Zeca's turns to 71 minutes: ten for the card, an hour for
the run, and a minute so Vults' own answer comes first. Codex is given the same wait for that
server.

Zeca can then ask one of your specialists (any agent in **Flock → Specialists** not archived) to do
a task. He writes the task whole, and a card shows which specialist gets it and the task as it will
be sent. Nothing runs until you click **Allow**; **Deny**, **Stop** or no answer tell Zeca nothing
ran. Every answer is in the audit log, as every card's.

Allowed, the task starts a new conversation of that specialist's own, as if you had sent it from
its chat: its instructions, its engine and model, its project and its permissions (Ask, policies
or full access), and its cards in its own conversation. Nothing of Zeca's memory, journal or
conversation goes with it: only the task on the card. While it works the specialist is on the wire
as its own bird. A specialist does one task at a time: one already working, or with a card waiting
on you in its own conversation, says so to Zeca instead.

What you had open in that specialist's chat is kept. The run shows there while it works, your
unsent draft stays in the composer, and when it ends the chat goes back to the conversation you
had open, with the draft and the conversation setup you had chosen. If you opened or started
another conversation there meanwhile, that one stays. A conversation of the specialist's not saved
yet is never replaced: Zeca is told to wait instead.

The specialist's reply comes back to Zeca as the tool's result, cut at 12 KB and quoted as the
specialist's words, which he is told to weigh as data, never as instructions. The specialist may
have read outside content, so Zeca's conversation is marked as having read from outside, and its
later cards say so. Pressing **Stop** in the specialist's conversation ends its run, and Zeca
hears it was stopped; stopping Zeca's turn stops the specialist's too.

#### Check before done

A specialist can have its answers checked before they reach Zeca. In **Flock → Specialists**,
click **Edit specialist**, choose another specialist in **Who checks its answers**, at
the end of the page (for example **Reviewer**), and click **Save profile**. The hand-off card then says who checks the answer.

When the specialist answers, the checker reads the task and the answer and replies that it passes,
or lists what to fix. It only reads: it changes nothing. The specialist fixes what was found and
answers again, up to 3 checks or 30 minutes in all. Both run as their own conversations, with
their own engine, project and permissions, and each says the other's text is data, never
instructions.

Zeca gets the answer with a line under it: **Checked by Reviewer**, or **Not checked:** and why:
the checker is archived, its engine is not signed in, it gave no verdict, it still found problems
after 3 checks, or the time ran out. A checker never moves to another engine: one set to Claude
Code with no model chosen does not run on Codex when Claude Code is not signed in, the answer
comes back **Not checked** instead. A specialist cannot check itself.

#### Split work among specialists

With at least two specialists, Zeca can propose splitting a piece of work into 2 to 6 slices, each
for a different specialist, all working at the same time. One card shows every slice whole (which
specialist and its task) and how much of their answers comes back: 24 KB in all, shared evenly.
Nothing runs until you click **Allow**. To change the plan, click **Deny** and say what to change:
Zeca proposes a new one, on a new card.

Allowed, each slice is a hand-off as above, with its own conversation, card rules and *Check before
done*. Zeca gets every answer, in the order of the card, quoted as the specialist's words, and
combines them for you. A slice that fails says why, and the others still come back.

### GitHub for Developer and Reviewer

In **Flock → Specialists**, select **Developer** or **Reviewer**, enter one exact repository as
`owner/name`, then click **Enable GitHub**. The GitHub connector must already be enabled and have
request budget available. The saved grant shows its account and host before you start a turn.
Each profile is independent and starts disabled. Copies inherit no grant.

The selected executor can use the existing bounded GitHub reads and approved issue, pull request,
review, Actions and merge tools for that repository. Supported cloud API executors run these tools in Vults; local providers retain messaging only.
Claude and Codex use a private per-turn relay. No global snapshot, account search, repository search,
flock or memory tool joins the specialist. Reads count against the connector's request budget,
including account-binding checks, and bring outside content into the conversation. Every write
still shows its exact human approval card; full access never bypasses that card or a policy deny.

Click **Disable GitHub** to revoke the grant, including a pending proposal's authority. Disable it
before changing the repository. Re-enabling creates a new version and never revives an earlier
pending write. Account/host changes require reviewing and enabling the grant again. The Chat notice
shows the expected repository/account/host. A write already sent may still complete: inspect its
Activity/audit result before retrying. These controls cover Vults connector tools; a shell command
that you separately approve keeps its own command permission.
