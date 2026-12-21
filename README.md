<div align="center">

<img src="docs/assets/zeca.png" width="128" height="128" alt="Zeca, an 8-bit black vulture" />

# Vults

**Your AI headquarters on the desktop. Watch your agents, talk with them, and measure what they use.**

[![CI](https://github.com/rogeriojunior31/Vults/actions/workflows/ci.yml/badge.svg)](https://github.com/rogeriojunior31/Vults/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/rogeriojunior31/Vults?label=download&color=f2984a)](https://github.com/rogeriojunior31/Vults/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Linux](https://img.shields.io/badge/Linux-KDE%20%7C%20GNOME%20%7C%20Hyprland%20%7C%20Sway-informational?logo=linux)
![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011%20(preview)-0078D6?logo=windows)
![Built with Rust](https://img.shields.io/badge/built%20with-Rust%20%2B%20Tauri-orange?logo=rust)

**English** · [Português (Brasil)](README.pt-br.md) <!-- check-english:allow (language name) -->

[Download](https://github.com/rogeriojunior31/Vults/releases/latest) · [Documentation](https://rogeriojunior31.github.io/en/docs/vults/) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

<img src="docs/assets/island-tour.gif" alt="The bar at the top of the screen opens into Quick: four agents as vultures on the wire, then Codex asks to push the checkout branch, the card shows the whole command, Allow is clicked and the island folds back into the bar" width="560" />

</div>

---

## What is Vults?

Vults is your AI headquarters: one free, open-source place on your desktop for every coding agent you
run. It sits at the top of your screen as a bar, opens into Quick when you need it, and becomes the
Nest, a full window, when you want the whole picture. With it you:

- **Watch your agents.** Each Claude Code, Codex, OpenCode, Qwen Code, Copilot CLI, Cursor,
  Antigravity, Factory Droid, Kimi Code, Grok Build or Hermes session becomes an animated 8-bit vulture. You see
  who is working, who finished, who failed and who needs you, without switching terminals.
- **Answer what they ask.** A permission card shows exactly what **Allow** authorizes:
  the whole command, the file, the plan. You answer with a click or a key, and every answer is kept
  in an audit trail.
- **Talk with them.** **Zeca**, the black vulture, is a chat through the Claude Code or Codex login
  you already have, an API key or a local model. He knows your flock and your GitHub work, hands
  tasks to your specialists (a Developer, a Reviewer, a Researcher, or your own) and, if you let him,
  remembers.
- **Measure your use.** Time, turns, lines changed and answers per day, agent and project; what each
  agent costs at API prices against a daily budget; and each plan's windows, when they reset and
  whether you are ahead of pace.
- **Speak instead of typing.** Hold a key and speak: local speech-to-text types into the app you are in, or copies
  the text. Voice commands, meetings and a voice conversation with Zeca are there when you want them.

> [!IMPORTANT]
> Vults never answers for you. A permission is answered by your click, a signed answer from your
> paired phone, an exact *Always* rule you made, or a policy you wrote and accepted. Destructive
> commands always ask. If anything fails, the agent asks in its own terminal as if Vults were not
> there.

> [!NOTE]
> Vults speaks **English**, **Brazilian Portuguese**, **Spanish** and **Simplified Chinese**. It
> follows your desktop's language; pick one in **Settings → Appearance → Language**.

## The bar, Quick and the Nest

Vults has three sizes, and you move between them with a click, a key or the size menu.

| | |
|---|---|
| <img src="docs/assets/island-mini.png" alt="Mini, the bar at the top of the screen: four vultures on the wire, one per session, a green dot on the one that finished, and the Claude Code and Codex plan meters under them" width="420" /> | **The bar (Mini)**<br>A thin strip at the top of the screen with a bird per session. It shows who works, who finished and who failed, and the plan meters underneath fill as your Claude Code and Codex windows run out. It never takes the mouse outside its own shape. |
| <img src="docs/assets/island-quick.png" alt="Quick: the bar opened into a panel with the Flock, Chat and Now tabs, and four sessions on the wire with their project names" width="420" /> | **Quick**<br>Click the bar and it opens just below: the flock on its wire with each project's name, a chat with Zeca, and **Now**, what happened while you were away. A permission card opens it on its own, and it folds back when the pointer leaves. |
| <img src="docs/assets/nest-flock.png" alt="The Nest's Flock: five sessions as vultures on the wire, the session list with its filters, and the selected session's running time, cost, context and recent steps" width="420" /> | **The Nest**<br>The whole window, in **Room** or **Full**: Flock with every session's steps, changes and cost, the Chat with Zeca and your specialists, Dictation, Connections and Activity. [Guide](docs/guide/nest.md) |

<div align="center">
<img src="docs/assets/nest-tour.gif" alt="A tour of the Nest: Flock with the sessions and their metrics, Chat with Zeca and the specialists, GitHub's inbox in Connections, and the week in Activity" width="900" />
</div>

## Features

| | |
|---|---|
| <img src="docs/assets/island-approval.png" alt="A permission card: Codex asks to push the checkout branch to GitHub, with the whole git push command, the working folder, what it does, Deny, Allow, Always allow and the time left" width="420" /> | **Permission cards**<br>When an agent asks to run a tool, the island opens on a card with the agent's own words, the whole command, file or URL, the lines an edit adds and removes, the folder it works in, and how long until it goes back to the terminal. **Deny**, **Allow** or **Always allow** this exact call, with the mouse or with a key. A card ignores clicks in its first moments, so a stray click never lands on Allow. [Guide](docs/guide/approvals.md) |
| <img src="docs/assets/island-session.png" alt="One session open on the island: api-server, adding rate limiting to the login endpoint, Claude Code, 14 steps, about 1.84 dollars, editing limiter.rs, with Open terminal" width="420" /> | **A session up close**<br>Pick a bird to see its project, the title Claude Code gave the session (or your `/rename`), its agent, steps and cost, what it is doing now, and **Open terminal** to bring its terminal, pane or editor forward. [Guide](docs/guide/island.md#getting-to-a-session) |
| <img src="docs/assets/nest-chat.png" alt="The Nest's Chat: Zeca sums up what the flock is doing and hands a review to the Reviewer, with his conversations and the Developer, Reviewer and Researcher specialists on the left" width="420" /> | **Chat with Zeca**<br>A chat through the Claude Code or Codex you already use, an API or a local model. Markdown, files, saved conversations, `@` references to your sessions and an access choice for what Zeca may do on his own. Your specialists sit beside him in the same Chat: each gives Claude Code or Codex a role, a look and pinned skills, and Zeca can hand them work. [Guide](docs/guide/chat.md) |
| <img src="docs/assets/nest-dictation.png" alt="Dictation history: hold Ctrl+Alt+Space, speak and release, then today's dictations with the app each went to" width="420" /> | **Dictation**<br>Hold the key, speak, release: local whisper.cpp transcription goes into the app you are in or onto the clipboard. A dictionary, snippets, spoken code, per-app styles, a searchable history and statistics. Voice commands and meeting notes live here too. [Guide](docs/guide/dictation.md) |
| <img src="docs/assets/nest-connections.png" alt="Connections: GitHub's inbox with two pull requests to review and two of yours, one with a failing check, and the selected one's checks" width="420" /> | **Connections**<br>Your GitHub pull requests, reviews and checks through the `gh` you are logged into, plus read-only GitLab and Gitea. News lands on the island; Zeca and specialists can read it when you say so, and any write asks first. [Guide](docs/guide/connectors.md) |
| <img src="docs/assets/nest-activity.png" alt="Activity: this week's dictated words, time with the agents, turns, lines changed and answers, a day-by-day chart, turns by agent and a shareable recap" width="420" /> | **Activity**<br>Your week with the flock: time, turns, lines changed and answers, per day and per agent, and a recap you can save as an image, with project names hidden if you like. **Cost** shows what Claude Code, Codex, OpenCode, Antigravity and Grok Build used at API prices, and **Plans** each plan's windows and when they reset. [Guide](docs/guide/activity.md) |
| <img src="docs/assets/nest-activity-plans.png" alt="Activity, Plans: Claude Code and Codex, each window's use, when it resets and how it compares with an even pace" width="420" /> | **Plans and cost**<br>Each plan's windows as its CLI reports them, with the pace and the banked resets, and what the agents cost on your machines against a daily budget. [Guide](docs/guide/activity.md#plans) |
| <img src="docs/assets/settings-general.png" alt="Settings, General: Quick settings (Play sounds, Do not disturb, Presence, Fold the island), then Startup" width="420" /> | **Settings**<br>Quick settings first, then pages for the appearance (Dark, Light and the three SP Night views of the city at night), the island, sounds and notifications, keys, Zeca and the flock, agents with a diff and a dated backup, the chat, approvals, scheduled tasks, projects and repositories, usage and budget. [Reference](docs/reference/settings.md) |

### And also

- **Now:** what happened while you were away, in one list: requests that went back to the terminal,
  sessions that failed or finished, with a click to each.
- **Agent questions:** an agent can ask you a question in text (`ask_user`) and wait for your typed
  or dictated answer, never taken as a permission.
- **Live diffs:** a finished edit shows its lines on the session, and the Nest lists every file a
  session changed, with its counts.
- **Policies:** rules you write for a project or everywhere, shown as a diff before you accept them;
  a deny always beats an allow, and PowerShell and cmd count as shells too.
- **Memory:** an optional local journal of your days, with facts Zeca proposes and you accept in the
  Nest.
- **Phone (preview):** answer cards from a paired phone, signed by its key, through a relay.
- **Private by design:** no telemetry, secrets only in the OS keyring, and every request the app
  makes on its own behind its own switch, budget and local trace.

## Download and install

### Linux

Download the `.deb` or `.rpm` from the [latest release](https://github.com/rogeriojunior31/Vults/releases/latest)
and check it with `sha256sum -c SHA256SUMS --ignore-missing`. KDE Plasma, Hyprland, Sway and other
layer-shell compositors show the island at the screen's edge; GNOME uses an always-on-top window.
Arch source packages are in `packaging/aur/`.

### Windows (preview)

1. Download **`Vults_<version>_x64-setup.exe`** from the [latest release](https://github.com/rogeriojunior31/Vults/releases/latest).
2. Choose **Install just for me** (no administrator needed) or **Install for anyone using this
   computer**. Each user keeps their own settings and history either way.
3. Vults opens on the island and lives in the tray. **Settings → General → Start with the desktop**
   opens it when you sign in.

> [!WARNING]
> The installer is not code-signed yet, so Windows SmartScreen may say *"Windows protected your
> PC"*. Click **More info** and then **Run anyway**.

Meetings and the voice conversation with Zeca are still Linux-only. See
[Getting started](docs/getting-started.md) for dependencies, verification and silent installs.

## Getting started

<img src="docs/assets/settings-agents.png" alt="Settings, Agents: each agent on this computer or in a WSL distro with its state, and Claude Code picked, with the file Vults changes, Reinstall hooks, its status and the Claude usage switch" width="700" />

1. **Connect an agent.** Open **Settings → Agents** (or **Set up agents…** from the tray), pick
   **Install hooks…**, read the diff and write it. Vults keeps a dated backup and leaves other tools'
   hooks alone. Codex also asks you to trust the new hooks once in its own CLI.
2. **Work as usual.** Start your agent in any terminal or editor. Its bird lands on the wire; click
   it to see the session, and answer its cards as they come.
3. **Turn on only what you need.** A voice model under **Dictation**, a chat provider under
   **Settings → Agents**, a repository under **Settings → Repositories and issues**. Everything that reaches the
   network is off until you turn it on.

### Shortcuts

| Action | Linux | Windows |
|---|---|---|
| Open the island with the keyboard | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> |
| Allow / Deny the card in front | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Y</kbd> / <kbd>N</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F8</kbd> / <kbd>F9</kbd> |
| Hold to dictate | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F4</kbd> |
| Hold for a voice command | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Z</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F5</kbd> |
| Copy the last dictation again | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>B</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F6</kbd> |
| Cancel dictation or Chat voice | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>X</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F10</kbd> |
| Mini / Quick / Room | from the island | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F1</kbd> / <kbd>F2</kbd> / <kbd>F3</kbd> |
| Command palette, while Vults has focus | <kbd>Ctrl</kbd>+<kbd>K</kbd> | <kbd>Ctrl</kbd>+<kbd>K</kbd> |

On the island, <kbd>↑</kbd> <kbd>↓</kbd> move between sessions, <kbd>Enter</kbd> opens the session's
terminal and <kbd>Esc</kbd> folds it. Every key can be changed in Settings.

## Where your data lives

| What | Linux | Windows |
|---|---|---|
| Settings | `~/.config/vults/` | `%APPDATA%\Vults\` |
| History, memory, voice models, the hook relay | `~/.local/share/vults/` | `%LOCALAPPDATA%\Vults\` |
| API keys and tokens | Secret Service (the keyring) | Credential Manager, this computer only |

To take the hooks out of an agent, use **Remove hooks…** in **Settings → Agents**: the same diff, backup
and click as installing. See [Settings and files](docs/reference/settings.md) for every file.

## FAQ

<details>
<summary><b>Does Vults send my code or prompts anywhere?</b></summary>

No. The hooks talk to the app on your computer only, over a socket or named pipe that only your
account can open. Nothing goes out unless you turn on a feature that needs the network (a connector,
an API chat, web search, the phone relay), and each one has its own switch, budget and local trace.
There is no telemetry.
</details>

<details>
<summary><b>What happens if Vults crashes or is closed?</b></summary>

Your agents keep working. The hook exits at once with no answer, and each agent asks in its own
terminal as it always did.
</details>

<details>
<summary><b>Which agents can I answer from the island?</b></summary>

Claude Code, Codex, OpenCode, Qwen Code and Copilot CLI take answers from the island. Cursor,
Factory Droid, Hermes Agent, Kimi Code and Grok Build show on the wire but ask in their own prompt, and
so does Antigravity unless you turn on its **Approve commands from the island**: then its shell
commands that none of its own rules covers come to the island too. See the
[per-agent table](docs/guide/other-agents.md#what-each-agent-can-do).
</details>

<details>
<summary><b>Do I need Zeca?</b></summary>

No. Turn him off in **Settings → Zeca**: the flock, cards, notifications, connectors and
dictation keep working, and only the chat goes away.
</details>

<details>
<summary><b>Does dictation need the internet?</b></summary>

No. Speech is turned into text on your computer with whisper.cpp, on the GPU when there is one. Model
cleanup and translation styles are optional and use the provider you pick.
</details>

## Documentation

- **Start:** [Getting started](docs/getting-started.md) · [Agent support](docs/guide/other-agents.md)
- **Guides:** [Island](docs/guide/island.md) · [Nest](docs/guide/nest.md) · [Approvals](docs/guide/approvals.md) · [Chat](docs/guide/chat.md) · [Memory](docs/guide/memory.md) · [Dictation](docs/guide/dictation.md) · [Voice](docs/guide/voice.md) · [Meetings](docs/guide/meetings.md) · [Connections](docs/guide/connectors.md) · [Activity](docs/guide/activity.md) · [Phone](docs/guide/phone.md) · [WSL](docs/guide/wsl.md)
- **Reference:** [Settings and files](docs/reference/settings.md) · [Safety](docs/safety.md)
- **Development:** [Architecture](docs/contributing/architecture.md) · [Roadmap](docs/dev/ROADMAP.md) · [Changelog](CHANGELOG.md)

[Read the published documentation online](https://rogeriojunior31.github.io/en/docs/vults/). It
follows releases; the guides in this repository include unreleased changes.

## Building from source

On Linux, install `webkit2gtk-4.1`, `gtk3`, `gtk-layer-shell`, `libayatana-appindicator`, `openssl`,
`alsa-lib`, `gst-plugins-good` and `vulkan-icd-loader`, plus `cmake`, `vulkan-headers` and `shaderc`
to build. On Windows, see [Windows development](docs/contributing/windows-development.md).

```sh
git clone https://github.com/rogeriojunior31/Vults
cd Vults
npm install
npm run tauri dev        # the release hook first, then the UI and the app
cargo test --workspace
```

## Contributing

Bug reports, agent integrations, connectors and documentation are welcome. Start with
[CONTRIBUTING.md](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md), and
[SECURITY.md](SECURITY.md) for private vulnerability reports.

## License

MIT. See [LICENSE](LICENSE) and the third-party attributions in [NOTICE](NOTICE).
