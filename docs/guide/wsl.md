# Agents in WSL

On Windows, Vults can also show the agents that run inside a WSL 2 distro: their sessions perch on
the island with the distro's name, their cards are answered from Windows, and Zeca's chat can work
in a distro's folder with the agents installed there. Each distro you turn on is one more
**machine** beside this computer.

This is a Lab, **Agents in WSL**, still being built: turn it on in **Settings → Labs**. With it off,
Vults never starts `wsl.exe`, not even to list your distros.

## How it works

Turning a distro on puts two small programs in it: `vults-wsl`, a bridge, and `vults-hook`, the
same hook relay a Linux computer runs. Vults starts the bridge through `wsl.exe` and talks to it
over that process's own input and output: a private stream, with no network port on either side.
Inside the distro, an agent's hook reaches the bridge on a socket only your Linux user can open,
and the bridge passes each event to the app and the answer back. The bridge never decides
anything: every answer is still made on Windows, by you or by a rule you made.

Git, file searches and the chat's CLIs run inside the distro, through the bridge, with the distro's
own tools and your login shell's `PATH` (so a CLI installed with mise or nvm is found).

## Turning a distro on

Open **Settings → Machines**. It lists **This computer**, always on, then each WSL distro Vults
found, with its state in a sentence.

- **Turn on** says what it copies before you click: `vults-wsl` and `vults-hook`, into
  `~/.vults/bin` inside the distro, nothing else. No agent's configuration is touched.
- From then on, Vults starts that distro with the app and keeps it running while Vults runs, so it
  uses memory. **Turn off** stops the bridge, so WSL can stop the distro again.
- After an update of Vults, the two programs in the distro are replaced when the bridge connects,
  without a new click: you gave your consent with the first one.
- Only WSL 2 distros can be turned on. A WSL 1 distro says so, with the command that converts it
  (`wsl --set-version <name> 2`).
- A distro is known by its name. One deleted and created again under the same name is the same
  machine, and what you saved for it answers there again. **Saved rules and choices → Forget this
  machine…** removes its *Always* rules, its policies and its project choices, and gives
  Connections back to this computer's `gh` if they used the distro's. The distro itself is not
  touched.

## Installing the hooks

Once a distro is connected, its card lists **Agents in {name}**, the same cards as
**Settings → Agents**: each agent found in the distro, its state, and **Install hooks…**,
**Update hooks…** or **Remove hooks…**. Each install shows the diff of the agent's own
configuration inside the distro, writes it only when you click **Write the file**, and keeps a
dated backup beside it. Hooks of other tools stay, and Codex's trust is only read, never written
(trust our hooks in Codex's `/hooks`, inside the distro). An agent that is not on the distro's
`PATH` is listed under *Not found in this distro* and can still be installed.

**Settings → Agents** lists this computer's agents and then each distro turned on, and *What
each agent can do in {name}* shows each CLI's version there and the state of its hooks.

## The flock

A session from a distro perches like any other, with a small dot on the wire by its feet that tells
it from this computer's. Its card, its row in the Nest and the permission
card say *Runs in the WSL distro {name}*. Two sessions with the same id on Windows and in the
distro stay two. When an agent in the distro exits, its bird leaves; when the distro or its
bridge stops, all of its birds leave and their cards go back to the agents' terminals.

Project choices (mute, pin, hide, the bird) belong to the machine: muting a distro's project does
not mute a Windows one with the same name. A distro folder on a Windows drive (`/mnt/c/...`) is the
same project as that Windows folder.

## Approvals, rules and policies

Cards from a distro are answered as any other, from the island or a paired phone, whose card names
the distro. What answers for you belongs to one machine:

- An *Always* rule made on a distro's card answers only in that distro, never on Windows or in
  another distro. **Settings → Approvals** says *Answers only in the WSL distro {name}*.
- A policy asks where it holds once a distro is on. A distro's policy answers only for agents
  there; its folders are written as the distro names them, and `~` is the home folder there. The
  diff you accept names the machine.
- Paths are matched exactly. `/mnt/c/Proj` and `/mnt/c/proj` are two folders to a rule, even
  though the disk treats them as one: a different spelling shows a card instead of matching.
- Every answer is in the audit log with its machine.

## Chatting in a distro folder

Pick a folder inside a distro in the chat (Windows names it `\\wsl.localhost\<distro>\...`) and the
conversation's agent runs inside that distro: its own Claude Code, Codex or other engine, signed in
there, with its own models. The workspace bar says *This folder is in the WSL distro {name}: its
git and the chat's agents run there.*

- The engine menu lists the CLIs found in the distro. When one is missing or not signed in, the
  chat says so; **Sign in** opens a terminal of the distro.
- Files you attach are copied into the distro, in `~/.vults/inbox/`, a folder per conversation,
  before the turn. A copy that fails sends nothing.
- Cards, *Always in this chat*, your policies or full access work as on this computer, by the
  distro's folder, and each answer is audited with the machine.
- Zeca's tools (reading earlier parts of the conversation, the flock, memory) reach a distro's
  Claude Code, Codex and the ACP engines through the bridge. The chat's own Claude Code there can
  also ask you a text question, as it can on Windows; your reply is text and never answers a card.
- The `/` list offers the distro's Claude Code skills: yours in the distro's `~/.claude/skills` and
  the folder's `.claude/skills`.
- With titles by a model on, a conversation is named by the distro's Claude Code or Codex, the one
  it talks to.
- A project action runs in a terminal of the distro, after you saw its command.
- `/continue` picks among that distro's sessions and continues one there.
- **Clean setup** works there too. Claude Code reads none of your setup in the distro. Codex gets
  a home of its own inside the distro, in `~/.vults/codex/`, and the login of Codex on this
  computer is handed to it at the start of each conversation: only the access token and the
  account, over its standard input, held in its memory. It is never written, logged or put on a
  command line in the distro.
- A specialist whose project is a distro folder runs the distro's Claude Code or a clean Codex
  there, as above. Its tools reach it through the bridge, and each write still asks you first.
- With **Zeca hands tasks to specialists** on in **Settings → Labs**, Zeca's Claude Code or Codex in
  a distro folder is offered the hand-off beside his own tools, through the bridge. The card is on
  this computer, and the specialist runs where its own project is.

## Git, changes and worktrees

For a distro folder, every git step runs in the distro, with its own `git`, configuration and
credentials: the repository and branch on a session's card, the files a turn changed,
**Changes** (This conversation, Uncommitted, Branch), commit, push, worktrees, the `@` search and
the workspace bar. Nothing on Windows runs git against a distro's files.

**Open in** opens a distro folder in VS Code, VS Code Insiders, Cursor and Windsurf as a WSL
window (the editor may ask to install its WSL extension); other editors and the file manager open
it by its network path. A push needs a credential git can use without a prompt, such as a
credential helper. A key behind an `ssh-agent` you start in a terminal is not seen, and git says
why the push failed.

On the Nest's **Roosts** page, a distro repository whose `AGENTS.md` its `CLAUDE.md` does not import
offers to share it, as a repository on Windows does: you see the diff, and only your click writes
it, inside the distro, with a dated backup in the distro's `~/.vults/backups`.

## Usage and plans

Each machine has its own accounts. With **Codex usage** or **Claude usage** on in
**Settings → Agents**, Vults also asks the CLIs signed in inside each connected distro, and
**Activity → Plans** shows them on their own cards under *Plans in the WSL distro {name}*. An
agent signed in to the same account as on Windows is read and shown once, on this computer's
card: Vults tells the two apart by a hash of the account's id on each side, never the id itself.
The island's meters stay this computer's.

- **Use a reset** on a distro's card spends a reset of the account signed in there, and its
  confirmation says so.
- With **Claude usage** on, Vults reads the sign-in of the distro's Claude Code from its own file
  there at the moment of each call, for the banked resets. It crosses the private stream once, in
  memory, is never written or logged in the distro or on Windows, and goes only to Anthropic
  ([Safety](../safety.md)).
- Each machine has its own daily limit of these reads at the network gate.
- Cost counts the tokens of Claude Code and Codex sessions in the distro, read from their logs
  there: numbers only, never what was said. Once a distro has usage, Cost can show all machines,
  this computer, or one distro. A distro's turns are listed in Activity, the week's recap and
  Zeca's journal as *{project} · WSL distro {name}*, and a chat turn in a distro's folder shows
  that distro in **Activity → Log → Zeca**.

## Connections

A distro turned on has **GitHub CLI for Connections** on its card. On, Connections run the `gh`
installed in that distro, with its own login, while the distro is connected; off, they use this
computer's. One machine at a time. The network gate, its limits and its trace are the same either
way, and no token is read on either side. When the chosen distro is not connected, Connections say
so instead of using this computer's `gh`, which may be another login.

**GitLab CLI for Connections** does the same for GitLab's `glab`, chosen apart from `gh`: your
GitLab login may live in another place than your GitHub one.

## Local servers

A local server a distro session started (`npm run dev`) opens from its card when Windows can reach
it at `localhost`. Vults asks the distro whether the port still listens and tries it from Windows
first; when WSL does not forward it, the card says so in a sentence. Only this computer's own
`localhost` is ever opened.

## What does not work in a distro yet

- Bringing a distro session's terminal forward. Find its window yourself; its folder still opens
  from the card. A finish is never quiet because you are looking at that terminal.
- Cost of OpenCode and Antigravity, read from their databases; context and cost of OpenCode and
  Hermes Agent sessions (their cards show what their hooks report).
- A large repository on a mounted Windows drive (`/mnt/c`) is slow to read from the distro, and a
  read can fail by taking too long.

## Troubleshooting

Each distro's card in **Settings → Machines** says what is happening:

| It says | What to do |
|---|---|
| *Off. The distro is running* or *is stopped* | Nothing: Vults leaves it alone. **Turn on** to see its agents |
| *Copying the two programs into the distro…* | Wait a second |
| *Starting, attempt {n}…* | Wait. The first start can take a while when WSL has to boot the distro |
| *Connected as {user}. Build…* | It works. If no session arrives, install the agent's hooks below the card |
| *Another version ({build}) was found in the distro and is being replaced* | Wait: Vults is updating its two programs there |
| *Reconnecting, attempt {n}* | Vults tries again by itself, up to five times |
| *On, but the two programs are not in the distro yet* | They were removed. **Turn off**, then **Turn on** to copy them again |
| *The two programs could not be copied into the distro* | **Retry**. Check that the distro starts (`wsl -d <name>` in a terminal) and has space in its home |
| *The distro could not be started* | Open it with `wsl -d <name>` to see WSL's own error, then **Retry** |
| *Vults started in the distro but did not answer* | **Retry**. A distro whose start takes very long can need a second try |
| *Vults could not open the socket that agents reach it through* | Another copy of Vults may be answering in that distro. Close it, then **Retry** |
| *The distro still speaks another version, even after being replaced* | **Turn off** and **Turn on** the distro, then **Retry** |
| *The connection kept ending* | Check that the distro stays up (`wsl --list --running`), then **Retry** |
| *This distro no longer exists* | Its saved rules stay until **Forget this machine** |
| *WSL is not installed on this computer* | Install WSL 2, then **Refresh** |

A folder of a distro that cannot be asked says why in the chat, such as *This folder is in a WSL
distro that is not connected*. **Settings → About → Help** copies a report with a section per
distro turned on: its state, the versions of the two programs, git's version and each agent's
version and hooks, with your home written as `~`.

## Removing it

**Turn off** a distro to stop its bridge. To remove everything Vults put in it, first click
**Remove hooks…** for each agent on its card (each with its diff and backup), then delete
`~/.vults` inside the distro. Hooks left behind after Vults is gone print nothing and do not slow
the agent down. Uninstalling Vults on Windows does not reach into a distro.

Where each file lives is in [Settings and files](../reference/settings.md#in-a-wsl-distro), and the
stream between the app and the bridge in the [hook protocol](../reference/protocol.md#the-wsl-bridge).
