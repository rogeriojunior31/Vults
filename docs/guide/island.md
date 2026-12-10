# The island

The island hangs from the top edge of your screen. On KDE Plasma, Hyprland, Sway and other compositors
with layer-shell it sits above every window like a panel; on GNOME it is a regular always-on-top window.
On X11 it shows on every workspace. It takes the keyboard only while you type in the chat, or after
**Ctrl+Alt+Space** ([below](#getting-to-a-session)).

With more than one screen, the desktop picks one (usually the focused screen at start). To pin the
island to a screen, choose it in **Settings → Island → Screen**. If that screen goes away, the
island moves to another one and comes back when it returns.

The Windows preview uses a normal desktop window, at the top of the screen or
[on the taskbar](#on-the-windows-taskbar). Desktop notification setup is described
[below](#desktop-notifications).

The bird canvases rebuild their bitmap and sprite caches when the display scale changes.
Their layout size and selected session stay the same, including when animation is paused.

## The flock

Each agent session is one bird, a vulture. A project is a species: all its sessions share it, and it
keeps it every time the app starts. A small band at the base of each neck shows the agent: orange for
Claude Code, teal for Codex, pink for OpenCode, indigo for Qwen Code, blue for Copilot CLI, gold for
Antigravity, silver for Cursor, lime for Factory Droid, cyan for Kimi Code, red for Hermes Agent, white
for Grok Build, and
violet for any other tool (Pi…).

**Zeca** is not a session: he sits on the wire when nothing runs, and he is the one you talk to in the
chat. The session in front (the one that needs you, the one you clicked, or else the first to arrive)
takes his spot. Every other session is a **vult**.

![The flock of the whole world: a Himalayan griffon in front, then an Andean condor, a cinereous vulture, a lappet-faced vulture and a griffon vulture](../assets/island-flock.png)

The birds act out what their sessions do: they read, search with quick turns of the head, peck the
wire while editing, tug at it while a build or test runs (a shell command counts as what it does: a
`cat` reads, a `grep` searches, a `sed -i` edits), and spread their wings when a permission waits (with a mark over the head; at dawn the resting
birds warm up side-on with one wing half raised, never facing you, so they never look like a card). New sessions fly in; ended ones fly off: a
session leaves when its process exits, and one whose process Vults never saw running (none given, or
one it cannot look up) leaves after a day with no event; its next event brings it back. Reduced
motion keeps them on their perches. A bird takes to the sky only after a long rest, never for a
step. **Settings → Flock** picks the Type, the species pool and the rare visitors; **Settings →
Zeca**, his Type, species and look. [Animations](../contributing/animations.md) lists every clip.

### Vults Warriors

**Settings → Flock → Type** draws the flock as vultures or as the **Vults Warriors**: twenty-five
figures, one per species, in five eras: the Alphas, the brutes of Era II (they stand taller), the
dead, the gangsters and the techs. Each one acts out every step the birds do, with a scene of its
own when the agent plans, sends out a subagent or goes to the web. Most also show what a bird
cannot: they shoulder a load when the session's context is over 85% full, wait out a usage limit
awake instead of asleep, and yawn before they doze. After a long rest it turns into
its own bird to fly, and lands back as itself. Every session is its species' warrior; Zeca stays
a vulture (a black vulture by default), whatever the Flock's Type, until **Settings → Zeca → Type** (or the first-run setup)
picks him a warrior from a grid of them. A specialist or a scheduled task picks its Type and character in its
editor. On the Flock and Zeca pages the figures move, and greet the pointer resting on them.

### Zeca's seasonal looks

Zeca dresses for the season: a witch hat in October, a Santa hat in December, a party hat at New
Year, bunny ears at Easter, by your computer's date. **Settings → Zeca → Look** (with Zeca drawn
beside it: in the look you pick, in his own feathers on Auto) keeps one look all year, or none, and adds sunglasses and fourteen outfits with no season. **Right-click Zeca** on the
island to pick one in place: he wears whatever the pointer rests on, a click keeps it, Escape leaves
him as he was. Only Zeca wears them.

![Settings, Zeca: Zeca on or off, what he wears, when he speaks unasked, and the vultures of the Americas to choose his species](../assets/settings-zeca.png)

![Settings, Flock: where the flock's species come from, rare visitors, and the twenty-one species of the whole world](../assets/settings-flock.png)

![Zeca's looks: the four seasonal ones, sunglasses, and the fourteen outfits with hats, shades, grills and chains](../assets/zeca-looks.png)

### Without Zeca

Zeca is optional. **Settings → Zeca → Zeca** turns him off; the flock keeps working: sessions on the
wire, permission and question cards, the Allow / Deny shortcuts, notifications, connectors and the
presets. What goes with him:

- The chat, its tab, files dropped on the island, the Nest's Chat, the tray's *Chat…*, the
  Chat microphone. Independent [dictation](dictation.md#dictate-into-any-app) and its
  shortcut stay available. The usage meters stay: they read your agents' subscriptions.
- His hello at start-up.
- His place on the wire: the session in front sits there as its own bird, and with nobody running
  the pill reads *Nothing running*.

Turn him back on in the same place; no restart either way.

## Compact, open and hidden

![The compact island: Zeca with the session in front, and vults with their badges](../assets/island-compact-flock.png)

![Mini: the flock alone in the pill, five sessions, a finished one with a green dot and a failed one with a red square](../assets/island-mini.png)

**Compact** (the presentation menu's **Mini**), the island is a small pill with no text, only the flock:
Zeca on the left with the session in front, up to eight vults spread along the wire, and under it a
hairline per plan showing its usage, in the usage meters' colors (amber from 70%, red from 90%).
For sessions, colors mean the
same everywhere: amber for a permission, cyan for a question, green for recent rest, red when it failed. A
vult in one of those states wears a badge of that color, and of its own shape, so no state rests on
color alone: a triangle for a permission, a diamond for a question, a circle for recent rest, a square
when it failed, a hollow amber ring when it sleeps at its plan's usage limit. While someone needs you the pill's edge pulses amber; when a session failed (and
nobody needs you) it stays red; a cyan dot at its corner says a connector has news. With more birds than fit, rest the pointer on the amber *+N* to read who
waits for you behind it. Rest the pointer on a vult and it reacts as its species would (a turkey vulture starts, a griffon
shows off, a condor takes no notice; one in the air comes down); leave it there and it preens (a
condor nods off); one asleep wakes up. Zeca and the session in front notice you the same way. The
open island and the Nest's flock do too, and there the keyboard's focus counts as the pointer. A
touch only opens the session. **Click** it to open the island on its session (in front there, it notices you), **right-click** it (or,
on the open island, focus it and press the menu key or Shift+F10) for its quick actions. Connector
news waits in the open island.

An idle or successfully finished session keeps its green circle for 30 seconds. Then the mark goes
and its bird dozes off on the wire, so a sleeping bird is one with nothing to do. By day, after about
four minutes at rest, it flies two laps of the island's sky and comes back to sleep, then again
every 8 to 12 minutes while it rests. Opening Quick or returning from the Nest keeps
that deadline. Work, a permission or a question brings the bird back down. At dawn, dusk and night,
with reduced motion or paused animation, birds stay perched; idle birds also stay on the wire while
music plays. The finished reply remains available after the green mark goes.

**Click** anywhere else on the pill to open the island. It folds back 15 seconds after the pointer leaves (a thin line
at the bottom counts down; coming back cancels it); **double-click** the top of the open island to fold
it at once (not while a card waits). The presentation menu at the top right
(it names the size in use, such as **Quick**) changes how much you see, keeping what you were looking
at: **Mini** folds it to the pill at once, **Quick** is the island, **Room** opens the [Nest](nest.md)
on what the island shows (the flock, the chat, your connections or this week; Settings from the
gear), and **Full** opens it on the whole screen. Each one says what it is in the menu, and
**Sounds** turns the sounds on or off. While
a card waits, it takes the flock's place. **Settings → General →
Fold the island** sets the wait.

With **Settings → Island → Open on hover** on, resting the pointer on the pill opens it without a
click. Opened that way, it folds as soon as the pointer leaves, unless you clicked in it. Off by
default, and not in *Panel*.

Two things keep it open until you are done:

- **A permission card.** It opens the island by itself and stays until you answer or choose
  **Skip for now**. A skipped request keeps its badge and deadline; select its session to reopen it. Nothing else
  opens it by itself: a session that finishes, fails or asks something plays its sound and gets its
  badge.
- **The chat.** The island never folds while you type.

With nobody on the wire for a minute, the island **hides**. Move the pointer to the middle of the top
edge of the screen to bring it back.

**Settings > Island > Mini and Quick width**, also available in Quick's gear
under **General**, offers 560, 680 or 760 logical pixels. Both controls edit the same preference;
a change in one is reflected in the other. The flock wire, bird positions, labels and
session targets follow the measured content width together, keeping the sprites at their original scale.
The choice is shared by Mini and every Quick tab and restored on restart. **Default** restores
Mini's original width and Quick's per-tab widths. A smaller screen limits the visible width without
replacing your saved choice. Room and Full keep their own sizes. If saving fails, choose the width
again to retry; the previously saved choice stays active.

Mini stays 38 logical pixels high at every width, keeping the resting bar slim. With a selected
width, Quick grows with its content up to 600 logical pixels, including zoom and inline dictation
feedback. Smaller screens reduce those limits. Mini's birds keep their original scale and animation;
**Default** restores Quick's earlier height too. Long content keeps its existing scrolling controls.

When more sessions are running than Mini can show, a list icon opens **Room > Flock** to reach them
all. Tab to the icon and press Enter or Space; its accessible name and tooltip include the number
of additional sessions. It turns amber when one needs attention. The icon has its own space, so it
does not cover a bird. Quick keeps its existing **+N** route to the same Flock page.

Quick's inline settings selectors support Arrow Up/Down and Home/End. Enter or Space confirms a
choice; Escape closes the list before folding the island, and Tab leaves it without applying a
choice. Width changes and failed saves keep keyboard focus on the selector and retain its reading
position. A failed width save is announced and leaves the saved choice active.

## Presence: how much it shows

**Settings → Island → Presence**, or the tray's menu (Linux), picks one of four presets, at once.

| Preset | At rest | A card that needs you |
|---|---|---|
| *Island* (the default) | The flock at the top of the screen | Opens the island, with its sound |
| *Panel* | Nothing at the top; Zeca in the tray | Opens the island by the panel, with its sound |
| *Quiet* | Nothing, and no sound for finished or failed sessions or connector news. The top edge still brings the island back | Opens the island at the top, with its sound |
| *Paused* | A pill that says *Paused* | None: the agent asks in its terminal, as if the app were closed |

Nothing hides or quiets a card an agent waits on: not a preset (except *Paused*), not muting or
hiding a project, not Do not disturb. The card opens the island and waits for your click.

*Paused* is for no interruptions at all: permissions and questions, including cards already waiting,
go to the agent's terminal, and your *Always* rules answer nothing. Connectors stop checking, and no
desktop notifications show. Pick another preset to come back.

### In the panel

Nothing is drawn at the top of the screen. Zeca sits in the panel's tray and shows the flock's
state: perched, working, wings open with an amber mark (something waits for you), green sparkles
(done), a red mark (failed).

- **Click** him and the island opens in the panel's corner. It folds once the pointer leaves, with
  **Mini** or Escape, and when you open Settings.
- **Right-click** him for the menu: *Chat…* (with Zeca on), *Nest…* (with Zeca off too), *Set up
  agents…*, the four presets (Linux), *Quit*.
- A card opens the island by the panel, and Zeca calls for attention in the tray until you answer.
  Allow and Deny are always clicks on the card.
- Connector news plays its sound but does not open the island: click Zeca to read it.

On KDE Plasma the island opens beside the panel that holds the tray; elsewhere at the bottom right.
The tray needs a panel that shows StatusNotifierItems (Plasma does; on GNOME, the AppIndicator
extension, where a left click may open the menu instead). Without a tray, start Vults again to
open its settings.

In the other presets Zeca is in the tray too, with the same states and menu, and a click opens the
island at the top.

### On the Windows taskbar

At the top of the screen the island covers what is under it, such as a browser's tabs. On Windows,
**Settings → Island → Island position** puts it on the taskbar instead, which already keeps its strip
of the screen:

- **Taskbar, in the middle**: in the middle of the free stretch between the app buttons and the
  status icons. As more apps open, it moves along.
- **Taskbar, beside the status icons**: just before the tray and clock (and any widget another app
  put beside them), and it opens toward the middle.

The pill sits in the middle of the taskbar's height and opens away from it: upward when the taskbar
is at the bottom, downward when it is at the top. When the taskbar moves, changes size or Explorer
restarts, the island follows within two seconds. A click on the taskbar brings the taskbar to the
front; the island comes back above it at once. A game or video in full screen hides it with the
taskbar. A taskbar on the left or right side keeps the island at the top of the screen. Windows 11
lets no app inside the taskbar itself, so the island is its own window laid over it.

## The corner widget

**Settings → Island → Corner widget** puts a small window in a corner you pick; it is off until you
pick one. It works with every preset. It shows up to three birds (the session in front, then the ones
that want you most) and how many sessions need you or are working. An amber rim means someone needs
you.

**Click** it to open the island, on the card when one waits. Click a bird to put its session in front
first; if that bird's card waits behind another, it comes first. The widget never answers a card.

It stays clear of panels and under full-screen windows. Without layer-shell it is an always-on-top
window. It costs about 40 MiB of memory while it is on.

## Desktop notifications

Only in *Panel*, where the island is out of sight, Vults also uses your desktop's notifications (any
Linux desktop with a notification server, or Windows with the NSIS build installed). At the top of the screen the island already shows it all,
so you are never told twice; *Paused* shows none.

They say when a session **finished** (with the first line of its reply), **failed** (with the error),
**needs you** (a card waits), or [**has gone quiet**](#a-quiet-bird). Each session has at most one,
titled with its project; it goes away once the card is answered, the session works again, or it
leaves when its session closes; finishing a response or staying silent does not remove it. What happened while they were off is not raised later.

**Open** (or a click) brings up the island with that session in front. A notification never has Allow
or Deny. Turn them off in **Settings → Sound and notifications → Notifications**.

On Windows, install the NSIS package with its Start menu shortcut so Windows can identify Vults.
An unregistered development executable may not display notifications. Windows notification settings
and Do not disturb can suppress delivery. Clicking opens the session while Vults is running;
closing Vults removes its notifications. Notification text is plain text, and Windows toasts are
silent because Vults already owns the sound policy.

## The open island

![The open island at rest: the flock, every session named, and a chip for each one that needs a look](../assets/island-busy-flock.png)

Open, the island's header has its mark and name, the search (the palette, as **Ctrl+K**) and the
presentation menu (size and sounds). Under it, its tabs are:

- **Flock**, with how many sessions need you;
- **Chat**, Zeca's compact conversation, with its engine, folder, attachments and microphone;
- **Now**, one inbox for pending cards (including skipped cards), failed or quiet sessions,
  actionable connector rows, Chat requests and memory proposals. Each row opens its own card
  or detail; opening never answers a request, sends a message, accepts a proposal or merges;
- **Settings** (the gear): **Presence** and **Fold the island** here, with the other settings
  available in the Nest.

Now keeps each request separate, even when one session has several. Its count highlights
requests and failures. **Seen** and **Mark all seen** hide quiet connection news until it changes;
failures and requests remain. The marks stay on this computer and change nothing on GitHub.
An empty inbox says **Nothing needs your attention**. With Zeca off, the independent flock
and connections remain; his Chat and Memory items disappear.

A pending card stays in front until answered or explicitly skipped. Then Now can open and
bring any deferred card back by its request. Cards keep their original deadline and question draft.
**Activity** and **Connections** at the bottom of Now open the full views in the
[Nest](nest.md). Returning from those views to Quick opens Now; Chat returns to Chat.
The chips of sessions that need you stay under the tabs over Chat and Settings.
The song takes a line under the tabs, and a plan joins it only when a window passes 80% used. Every plan window is listed under **Plans** in **Now**, and in the Nest.
Below, the island's whole width (about 500 px on screen, the presentation menu's **Quick**):

- **at rest, the flock**: every session's vult on one wire, twice its size, its project's name under
  it (boxed for the one in front) and `!` when it needs you (up to six; past that, five stay and
  **+N** takes the last place, opening the Nest's Flock, amber when one of them needs you), with its
  badge; rest the pointer on one for its project, agent and what it is doing. Under the wire, a chip
  for each session that wants a look: a card or a question, a failure, a bird gone quiet;
- **a session**, once you click its vult or its chip: **‹ Flock** goes back, and a dot per session,
  in its agent's color, opens another. A permission card opens here by itself and keeps its session
  in front until you answer. On the left Zeca, large, with a glow and a mark in the color of the
  session's state (an amber `!` for a permission, a cyan `?`, green sparkles when done, a red `#`
  when it failed, sweat at a usage limit); beside him the project, its agent and its state, and under
  both the session's card.

| Session | Card |
|---|---|
| Working | Its project, the agent, steps so far, running subagents (with what each one does now, under the steps) and, for Claude Code, *≈$1.37*: what its tokens would cost at API prices (a subscription is not charged it), then the step just done and the current one |
| Idle | *Waiting for the next prompt*, and the last step |
| Needs permission | The exact command, file or URL, with **Deny** and **Allow** ([Approvals](approvals.md)) |
| Has a question | For a question the island can't answer (Qwen Code, OpenCode 2): the question, and **Open terminal**. Claude Code's and OpenCode 1's questions get a [card](approvals.md#questions) |
| Finished | The first paragraph of the agent's last reply, **OK** and **Open terminal** |
| Failed | The error, **OK** and **Open terminal** |

A step reads like *Editing main.rs*, *Running cargo build* or, for an MCP tool, *Calling github ·
list_prs*.

A session whose agent stops while its subagents still work (Claude Code's background agents, for
one) stays *Working*, delegating, and finishes with the agent's last reply when the last subagent
ends; after 30 minutes with no event at all it finishes anyway. OpenCode's subagents, child
sessions, are counted on their parent rather than shown as birds of their own, and so are
Antigravity's. A subagent's steps never take over its session's status, steps or turn: each one has a
line of its own (*Explore · Reading main.rs*), and one silent for 30 minutes is no longer counted. A
card a subagent asks for says which one, and its stop withdraws its waiting cards to the terminal.

A finished edit shows the lines it added and removed (*Editing main.rs* **+4 −2**). Click them to see
the diff in place of the card, with line numbers when the agent sends them (Claude Code does;
Codex's diffs have none). **×** or **Esc** goes back. Diffs are kept for the
session's last 32 edits, up to 400 lines each; a longer one says it stops short.

![A finished edit's diff in place of the card: ticker.ts +4 −2, with line numbers](../assets/island-live-diff.png)

**OK** says you have seen it: the session shows as idle. For a successful completion, the original
rest deadline still holds. With nobody on the wire,
the card offers **Ask Zeca**, with no bird of its own: Zeca is met in his chat.

Zeca notices you: he looks toward the pointer, preens if you rest it on him, and startles at a click.
The island starts quietly, with no hello.

## Now playing

Turn on **Settings → Sound and notifications → Now playing** and the island shows the song your player is playing
(any player that speaks MPRIS: Spotify, a browser tab, mpv). The compact island shows it when nothing
runs; the open island shows it in the top bar, with previous, play/pause and next on hover. While
it plays, Zeca dances and the flock's idle birds court on the wire instead of soaring.

## Subscription usage

![The top bar with plan usage and the song playing](../assets/island-usage-music.png)

The open island's top bar shows how much of your plans' limits you have used, next to each agent's
dot: *7d 12%* is 12% of the weekly window. It turns amber at 70% and red at 90%; hover to see when it
resets. No token of yours is read: each number comes from the CLI you logged into.
The chat's usage hint and **Nest → Records** also say each window's pace: *Ahead of pace* when more
than 5 points of it are used beyond the share of time gone, *Under pace* when 5 below, else *On pace*.
Tokens read as 950, 1.25K, 12.5K or 1.2M. Beside the 5-hour and weekly windows, Records lists what
the same answers also carry: a model's own weekly allowance (*Opus, weekly*), Claude's *Monthly spend*
when extra usage is on, a Free or Go plan's monthly Codex window and Codex's *Monthly credit limit*. When Codex has banked
resets of its limit, Records says how many are left and when the next expires; Vults only shows them.

- **Codex**: with **Settings → Agents → Codex usage** on, asked every 5 minutes, read-only, never
  while the screen is locked. It reaches OpenAI through your codex, so it is off on a new install.
- **Antigravity**: with **Settings → Agents → Antigravity usage** on, `agy usage` is asked every few
  minutes, never while the screen is locked. It reaches Google through your agy, so it is off on a new
  install; an update keeps it on where agy was installed, as earlier versions read it.
- **Grok Build**: with **Settings → Agents → Grok usage** on, `grok usage` is asked every few minutes,
  never while the screen is locked, for the plan's weekly limit. Grok asks its own service, so it is
  off until you turn it on.
- **Claude Code** (Pro or Max): it reports usage only to a status line, so installing the hooks adds
  one of ours, which runs yours if you have one ([how](../reference/settings.md#agent-configs-vults-edits)).
  The numbers arrive after a session's first reply.

## A new version

Once, the open island asks: *May Vults look at its releases on GitHub?* With **Yes, once a day**,
Vults reads the public list of its releases about 30 seconds after it starts and then at most once a
day. With **No**, or in **Settings → General → Updates**, it never looks. Left unanswered, the
question comes back the next day. Approvals, questions and a session that needs you always come
first: the question and the notice wait for them.

When a newer version is out, a dot lights on the compact island and the open island shows *Vults
0.2.0 is available* with the first line of its notes. **Open release page** opens it on GitHub;
**Later** hides that version for a day, and a newer one shows at once. Nothing is downloaded or
installed. Packages your distribution updates (the AUR) have no update notice at all.

## Getting to a session

Click a vult in the flock to open that session; it stays in front until you pick another or it
leaves. A waiting card still comes first. With the keyboard (**Ctrl+Alt+Space**), **↑** and **↓**
move between sessions: at rest the boxed name moves, in a session the next one opens.

A Claude Code session's card shows its title beside the project: the name you gave it with
`/rename`, or else the one Claude Code gave it. Two sessions in the same folder are told apart by
it, in the card, the Nest's Flock search and the chat's session mentions.

![A session opened from the flock: Flock to go back, a dot per session, its card and Open in Cursor](../assets/island-session.png)

**Open terminal** on its card brings its terminal forward:

- a herdr, tmux, kitty or wezterm pane, on any desktop (kitty needs `listen_on unix:/tmp/kitty` and
  `allow_remote_control socket-only` in `kitty.conf`);
- the terminal window itself, on KDE Plasma (Wayland or X11) and in any X11 session, on its own
  workspace and unminimized (of several windows, the one titled after the session's folder first);
- on GNOME, Hyprland or Sway under Wayland, only a terminal running through XWayland.

WezTerm pane navigation requires both `WEZTERM_PANE` and `WEZTERM_UNIX_SOCKET` from the hook.
Vults uses only that same-user local socket, skips Lua configuration and never starts or discovers
another server. An older session without the socket can still raise its window on supported
desktops; otherwise **Open terminal** is unavailable until a hook event supplies the metadata.
This is navigation only: direct WezTerm [dictation](dictation.md#where-the-text-goes) stays
on the clipboard.

When there is nothing to bring forward, the card says so. A session started in VS Code's or Cursor's
terminal carries a **VS Code** or **Cursor** tag, and its button raises that editor instead, on KDE
and in X11 sessions. Claude Desktop runs a Claude Code of its own for each conversation, so each
conversation is a session in the flock, under its own name: **Claude Desktop**, with Claude's mark
and a color of its own, in the flock, the cards, Activity and the week's turns. Its permissions,
questions and plans work as Claude Code's do, and its button, **Open in Claude Desktop**, opens
that very conversation in the app. One opened with no folder is named *Claude Desktop*
rather than after the app's scratch folder.

Global shortcuts work from any window:

- **Ctrl+Alt+Y** / **Ctrl+Alt+N** allow or deny the permission on screen
  ([Approvals](approvals.md)).
- **Ctrl+Alt+J** / **Ctrl+Alt+K** put the next or previous session in front. A waiting card stays in
  front; the keys choose who comes after it.
- **Ctrl+Alt+V**, held, starts [independent dictation](dictation.md#dictate-into-any-app)
  in any focused app, including Vults. It never opens Chat; use its microphone button for draft input. **Ctrl+Alt+X** cancels voice;
  **Ctrl+Alt+B** copies the last dictation again.
- **Ctrl+Alt+Z**, held for at least 300 ms, speaks a [local voice command](voice.md#voice-commands)
  for Vults, including with Zeca off. It never types into another app or answers a card.
- **Ctrl+Alt+1**, **Ctrl+Alt+2** and **Ctrl+Alt+3** switch to Mini, Quick and Room.
- **Ctrl+K**, in the open island or the Nest, opens the [palette](nest.md).
- **Ctrl+Alt+Space** opens the island and hands it the keyboard until it folds:
  - **↑ ↓** (or **K J**) change the session in front; **Enter** opens its terminal; **M** opens its
    quick actions; **C** opens the chat.
  - **Y** or **N** answer a permission; **1** to **9** pick a question's choice.
  - **Esc** folds the island and gives the keys back. On Wayland it is the way back to your terminal.

Opened with a click, the island takes no keys. The shortcuts go through the desktop portal: KDE asks
once, and **System Settings → Shortcuts** changes the keys (worth it if your editor uses Ctrl+Alt+J
or K, as JetBrains IDEs do). **Settings → Keyboard shortcuts** lists them.

### Quick actions

**Right-click** a vult in the pill or the flock, or a session's card (away from Zeca) for
that session's quick actions:

- **Open terminal**, as above. Where the desktop can't, it is greyed out and offers the folder.
- **Open folder**: in VS Code when `code` is on your `PATH`, else in your file manager. Only an
  existing folder, by its full path, is opened, with no shell.
- **Activity**: the session's last eight steps, each finished edit with its diff.
- **View the last diff**, and **Open its file in VS Code** at the first changed line (or show it in
  the folder; a file is never run or opened with whatever handles its type).
- **Keep in front**, or *Let the flock choose*.
- **Mute**, **Pin** or **Hide this project**, and **This project's bird…** ([below](#per-project-mute-pin-hide)).

The menu never has Allow or Deny, and does not open over a waiting card. To reach a card waiting
behind another, see [More than one at a time](approvals.md#more-than-one-at-a-time).

### While you were away

While the screen is locked (a desktop that says so through `org.freedesktop.ScreenSaver`, as Plasma
and GNOME do), the island rests (no animation) and connectors stop checking. Agents and
cards go on as usual.

![Now on the island: a request that went back to its terminal and a failed session, each a click away](../assets/island-now.png)

When you unlock, or leave *Paused*, a line says what happened meanwhile: *While you were away: 2
finished, 1 failed, 1 waits for you for 12 min.* In *Island* it opens the island once; it stays until
you dismiss it with **×**. Hidden and muted projects are left out.

### When Zeca speaks unasked

Some news comes forward on its own: the line above, last week's recap on Monday morning, and a
connection's alert. **Settings → Zeca → Speaking → When Zeca speaks unasked** decides when:

- **Now** (the default): it opens the island as it happens, at most **4 times an hour**. Past that,
  and while a full-screen app is in front (a game, a video, a presentation), it waits in the island
  without opening it or playing a sound. Windows says when an app is full screen; on Linux the
  compositor does not tell other apps, so there nothing counts as full screen.
- **On your return**: the away line and the recap are kept and told together when you come back
  (you unlock the screen, or leave *Paused*). A connection's alert still waits in the island,
  without opening it.
- **Never**: nothing opens the island by itself; the news waits there for when you open it.

A permission or question card is never held: it opens the island with its sound whatever you chose,
with the hour's four spent or in full screen.

When you come back, what was kept shows once at the top of Quick under *While you were away*,
with the debrief Zeca's sleep wrote last night ([Zeca's memory](memory.md#what-he-does-on-his-own)),
marked as his reading. It does not open the island: it waits for you to open Quick. **×**
dismisses it, and folding Quick after it showed reads it too; it never comes back, not even after a
restart. With **Never**, the night's debrief stays in the Nest's **Memory** only.

### A quiet bird

A session that is working and sends nothing for **5 minutes** may be stuck (a command waiting for
input, a hung tool). Its bird gets a grey badge: *No news for 5 min*. At **15 minutes** the badge turns
amber, one alert plays, and in *Panel* a notification says so. Long thinking is not flagged; any news
clears it.

The card offers three answers, and none touches the agent:

- **Snooze**: gone for 15 minutes, then back if still quiet.
- **Keep going**: it is fine; the grey flag comes back only after 30 minutes, the amber one 10
  minutes later.
- **Dismiss**: no flag again until its next prompt.

Each answer changes only its silence watch. An open session stays in the flock and can fly or rest, including after the flag returns. Finishing a response and inactivity do not close it. An explicit session-end signal, or a confirmed exit of a previously observed local owner on Linux, removes it; unknown liveness keeps it visible.

### Per project: mute, pin, hide

These choices belong to the project (its folder): every session in it follows them, now and later.

- **Mute**: no sounds or notifications when its sessions finish or fail.
- **Pin**: its sessions come first on the wire, in the pill and in the flock.
- **Hide**: its sessions stay off the island, the tray and the corner widget.
- **This project's bird…**: picks the species for all its sessions; **Automatic** gives it back to
  the flock's draw.

**Settings → Projects** lists them, and is the way back for a hidden project.

## Sounds

Short 8-bit blips when a session needs you, finishes or fails, and for connector news; softer ones
when the island opens or folds and when Zeca reacts to you. The speaker button on the island, or
**Settings → Sound and notifications → Sounds**, turns them off; **Volume** sets how loud. A card that keeps waiting
sounds again, and **Do not disturb** silences sounds and notifications for a while: see
[When nobody answers](approvals.md#when-nobody-answers).

When a session finishes or fails while you are looking at its terminal, you saw it end: it makes
no sound and the island stays put; its bird still lands. Vults reads the active window once, as the
turn ends, and only a terminal it can tie to that one session counts (a shared terminal server or
a multiplexer does not). A card always sounds and opens. **Settings → Sound and notifications → Stay quiet when I am
looking** turns this off. Where the desktop does not say which window is active (GNOME on
Wayland), and on Windows, where a terminal window cannot yet be tied to one session, every finish
sounds as before.
