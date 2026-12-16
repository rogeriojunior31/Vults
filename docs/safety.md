# Safety

What Vults promises:

- **It never blocks your agent.** If the app is closed, slow or broken, the hook exits within
  milliseconds and prints nothing, and your agent asks in its terminal as usual.
- **Only you answer a permission.** No timer or default ever answers one. Besides your click, only
  these do: an exact rule you made with **Always**, for that command or file; a
  [policy](guide/approvals.md#policies) you wrote, saw as a diff and accepted with a click (a deny
  beats an allow); a phone
  you paired, when its answer is signed by its key for that very card, in time, never seen before
  (approving needs your biometrics on the phone, denying does not; see [The phone](guide/phone.md));
  and, in Zeca's chat only, the access you chose for its cards
  ([Who answers Zeca's cards](guide/chat.md#who-answers-zecas-cards)); under its full access, which
  you confirm, everything runs, destructive calls included, and only a policy's deny still denies.
  Everywhere else a destructive call (`rm -rf`, a forced push) always asks: its card offers no
  **Always**, and no rule or policy ever answers it. A question from Claude Code is answered only with the choice or the words you gave on
  its card.
- **A scheduled task never answers for you.** A
  [scheduled task](guide/scheduled-tasks.md) runs Zeca or its specialist with no window open. Its run has
  the specialist's access, never more, and full access only when you gave it to that task too;
  otherwise only your policies answer. A destructive call and an agent's question always wait for
  you as a card, and a card nobody answers in time (15 minutes) is refused and stops the run.
- **Only your user account can talk to it.** The socket lives in your private runtime folder with mode
  `0600`, and both ends check the other process runs as you (on Windows, by SID).
- **A WSL distro adds no way in.** With the Lab *Agents in WSL* on, a distro you turn on gets two
  programs of Vults in `~/.vults/bin`, copied after your click and updated after that without one
  ([Agents in WSL](guide/wsl.md)). The bridge listens only on sockets of your Linux user, with the
  same checks, and talks to the app only over the input and output of the `wsl.exe` the app
  started: no port, no network. It never decides: every answer is made on Windows, and *Always*
  rules and policies hold only on the machine they were made for. It writes an agent's
  configuration only for the diff you clicked, commits and pushes only on your click, and starts a
  program only when the app asks: the chat's CLI for your message, each CLI's `--version` for
  Settings, the usage reads you switched on. What crosses the stream is the hooks'
  own lines, the git and file results the app shows, the chat's streams and, from the logs, token
  counts, never what was said. The sign-in of a distro's Claude Code crosses it only for Claude's
  banked resets, and this computer's Codex sign-in only for a clean Codex in a distro folder
  (both below).
- **The preview window is a plain browser, walled off from Vults.** With the Lab *Preview window*
  on, the [preview window](guide/preview.md) loads only `http` and `https` pages, never a `file:`,
  `data:` or `javascript:` address nor Vults' own pages; every navigation of the page, its redirects
  and the new windows it asks for pass that check (`app/src/preview.rs`). The page is a webview
  that no capability names (`app/capabilities/`), so it can call nothing in the app, and its
  window holds only the bar Vults draws above it. It keeps no cookies, storage or cache after it
  closes, downloads nothing, and no agent drives it. It loads what you opened or typed, as your
  browser would, and nothing by itself.
- **Looking at a session's folder only reads it.** To see the files a session's commands wrote,
  at each turn's start and end the app lists its folder's repository with `git ls-files` and
  compares each file's size and modification time itself. Git reads no file's content and writes
  nothing; fsmonitor and hooks are turned off, so no filter, hook or monitor in the repository's
  config runs.
- **It never edits an agent's config behind your back.** Every change gets a dated backup and a diff
  you approve; hooks from other tools are kept, a Claude Code status line of your own keeps running
  ([how](reference/settings.md#agent-configs-vults-edits)), and Codex's `trusted_hash` is never
  written (you trust our hooks yourself, in Codex's `/hooks`).
- **Plan usage comes from the CLIs only.** Claude Code's status line input is cut down in the hook
  to its `rate_limits` and the session's cost before anything leaves it; Codex is asked with a read-only call, only while
  **Settings → Agents → Codex usage** is on. The one exception is Claude's banked resets (below).
- **Claude's banked resets are the one credential Vults sends out itself.** Only with **Settings → Agents →
  Claude usage** on, Vults reads Claude Code's sign-in from its own
  file (`~/.claude/.credentials.json`) at the moment of each call, to read how many resets are
  banked and, on your confirmed click, use one. The token stays in memory for that call, goes only
  to `api.anthropic.com`, and is never stored, logged or traced. With a WSL distro turned on (the
  Lab *Agents in WSL*), the same switch covers the Claude Code signed in inside it: Vults' own
  program in the distro reads that sign-in from Claude Code's file there at the moment of a call
  and hands it to the app in memory, over the private stream between the two; it is not written,
  logged or kept in the distro either, and the request still leaves from the app. Codex's resets go through the
  `codex` you logged into, which reads no credential. Using a reset cannot be undone: each attempt
  asks first and is kept in the audit log ([ADR 0007](adr/0007-plan-resets.md)).
- **A clean Codex gets your Codex login in memory only.** A chat with a clean setup, and a
  specialist, run Codex in a home of its own. When it starts, Vults reads the login of Codex on
  this computer (`~/.codex/auth.json`, or the keyring entry Codex keeps), keeps only the access
  token and the account, and hands them to that Codex on its standard input; it keeps them in
  memory (`cli_auth_credentials_store = "ephemeral"`). The refresh token and any API key never go.
  With the Lab *Agents in WSL* on and the folder in a distro, that Codex is the distro's own, its
  home is in the distro's `~/.vults/codex/`, and the token crosses the private stream once for
  each start. It is never written, logged or put on a command line in the distro.
- **Usage on this computer only reads counts.** Every ten minutes the app reads the lines Claude
  Code and Codex added to their own logs (`~/.claude/projects`, `~/.codex/sessions`) and keeps only
  each reply's model, time and token counts (and a cost the agent wrote), for the days you chose in
  **Settings → Usage and budget → Prices**. What was said is never stored or sent; the scan makes
  no request. For a WSL distro you turned on, the bridge reads the same logs inside the distro and
  hands the app only those numbers.
- **The chat uses the CLIs you logged into** (`claude`, `codex`), and Vults never reads their
  credentials for it; every command and edit your own rules don't allow waits for your Allow (see
  [Your setup](guide/chat.md#your-setup)).
- **API keys stay in your OS keyring.** If you give the chat a provider's API key, it is written
  only to the keyring (Secret Service on Linux), never to a file or a log, never sent back to a
  window, and only ever sent to that provider. Local models (Ollama, LM Studio) are reached on
  `127.0.0.1` only. The API chat can't run commands or edit files. Its tools read what the island
  shows (sessions, cards waiting, usage, explicitly enabled repository snapshots); with the memory on, `recall` reads the
  journal and `memory_propose` writes only a proposal; with the web on, it gets the web tools. What
  they return goes to that provider with the conversation, commands with their secrets redacted.
- **Each chat message says what the island shows.** Through a CLI or an API, a message to Zeca
  carries the date and time and a line for each session (agent, project, state, its step with
  secrets redacted), never a card's command. With the memory on, what Zeca remembers joins when a
  conversation starts, and up to 3 recalled passages go with each message.
- **The deep memory reads your agents' sessions only with its Lab on.** With Zeca's memory on and
  **Settings → Labs → Deep memory** on, the app reads what you and your agents said in their
  sessions into `vults.sqlite`, secrets redacted, for 90 days; what an agent said after its session
  read the web or an MCP tool is kept apart and never given. Its words leave this computer only in
  three ways, each behind its own switch: a part of a quiet session to your Claude Code's smallest
  model for the digest (20 a day, through the gate), a recalled passage beside your message to the
  chat's provider, and an item to one of your agents that asks its read-only server or whose hook
  gets it at a prompt, marked as records. An item that reads as instructions, holds a key or would
  lower your agents' guard is never kept from a model's answer nor given; the memory never answers a
  permission. See [what it reads, keeps and gives](guide/memory.md#what-it-reads-keeps-and-gives),
  and how to turn each part off and clear it.
- **Chat voice uses memory-only recording.** Chat voice is off until you download a
  model; then the mic records into memory only while its button is red (a minute at most), and
  whisper.cpp transcribes it on this computer. Chat and dictation audio are never saved or sent anywhere.
- **Text questions require a separate human Send.** On Linux, Zeca's `ask_user` tool accepts only a
  verified live requester (for an agent in a WSL distro, verified by that distro's bridge, which
  reads it again while it asks). External clients need their own default-off Dictation > Agents consent;
  their question-only server has no flock or memory tools. The reply is consumed once and audited without a second
  copy of its text, before delivery. Leaving, lock, expiry and disconnection revoke pending drafts;
  a consumed reply is never retried after an uncertain delivery. It never answers a permission.
  [Agent-question dictation](guide/voice.md#answer-an-agents-question) starts only on a physical
  key and edits the draft through local, memory-only transcription. Turning external access off
  revokes pending questions; turning it on again cannot resume them. Agent configuration changes
  require their own diff, backup and click. An agent cannot open the mic or enable voice via MCP config.
- **Meeting recording checks require explicit consent.** On Linux, Dictation > Meetings captures
  a reviewed microphone and system-output monitor for up to one minute into private temporary WAVs.
  Local transcription retains the cleanup lock; completion/cancel removes audio and startup cleans
  interrupted files. Unsaved transcripts stay only in the current page. Leaving the page or locking
  the screen cancels pending work and discards unsaved text. **Save meeting** explicitly keeps a
  text-only snapshot of the current transcript/completed notes; no audio archive exists. Clear all
  history removes saved meetings too, while exported files remain independent copies. See
  [Saved meetings and export](guide/meetings.md#saved-meetings-and-export). The summary backend has independent, default-off consent and sends only
  transcript text through the selected API chat model, with no tools and a 120-second deadline.
  Enable it in Dictation > Meeting settings, then explicitly choose Generate summary on the
  Summary tab; recording/transcribing alone never requests a summary. Canceling notes or a failed request leaves the local transcript intact.
- **Checking a voice phrase never executes it.** Dictation's typed command check uses the same local
  parser and name resolver as spoken commands. It does not record audio, answer cards, run actions,
  write command history or send to Chat. Application-name matching requires its existing opt-in.
  Recognition does not verify native availability. Project notification mute, selected-player audio
  and default computer output are separate scopes ([Voice commands](guide/voice.md#voice-commands)).
- **Now playing is off until you turn it on.** Then the app reads your media players over the
  session bus (MPRIS on Linux) to show the song; it is never stored or sent anywhere.
- **What the app asks on its own goes through one gate.** A request made without a click at that
  moment (a connector's check, the Codex usage read, a paired phone's cards and answers, the web
  tools, the journal summary, memory suggestions, the deep memory's digest, Zeca's sleep and scheduled tasks' runs) asks the app's network gate
  first: only a feature you switched on, each with its own daily cap (see the table), each request
  kept as a line in `vults.sqlite` (when, which feature, whether it answered; 30 days). A connector
  over its cap waits and says so in Settings → Repositories and issues.

What it keeps stays on this computer, is never sent anywhere, and is listed in
[Settings and files](reference/settings.md#where-things-live-linux);
[Clear history](guide/activity.md#the-history) removes most of it:

- **The edits it shows stay in memory**: a finished edit's changed lines (400 at most), for the
  session's last 32 edits, and the paths of the files it changed with their counts, never written
  to a file or a log.
- **Connectors keep only their last answer**, so a restart does not replay old news
  ([Connectors](guide/connectors.md#the-github-card)).
- **The activity history is counts**: never a prompt, a reply, a command, a file name or a path
  ([Activity](guide/activity.md#what-a-turn-is)).
- **Zeca's turns are traced** for 30 days: engine, model, tokens, cost and each tool's redacted
  target, never a prompt or a reply ([The Nest](guide/nest.md#activity)).
- **Zeca's conversations are kept**, the newest 200, never a card's answer nor an *Always in this
  chat* rule ([Conversations](guide/chat.md#conversations)).
- **Zeca's memory is off until you turn it on**, and only you write it: what Zeca, a model or his
  MCP server would add waits for your yes, and a project's `CLAUDE.md` changes only over the file
  you saw, after a dated backup ([Zeca's memory](guide/memory.md)).
- **Every answer is on record.** An audit log keeps, for 90 days, each answer to a card, the flock's
  and Zeca's chat's: who gave it (you, your paired phone, an *Always* rule, the chat's *Always in this chat*, a
  [policy](guide/approvals.md#policies) with its consent, the chat's
  [full access](guide/chat.md#who-answers-zecas-cards), or the app when a card's time ran out or
  *Paused* sent it to the terminal), what it did (allow, deny, always allow, allow in this
  conversation, answer, send to the terminal, or time ran out), the agent, the project's folder name, the tool and
  the exact command or path, with tokens and `NAME=secret` values redacted first. An answer given in
  the agent's own terminal is not in it. Each agent config the installer writes is kept too. A line
  is never changed and none leaves before 90 days, except through **Clear history**, which leaves
  one line: that you cleared it, and when. It also keeps the last receipt of a GitHub merge, rerun,
  cancel or branch deletion that GitHub may have carried out, so the same write is never sent
  twice. It is always on.
- **What you agree to is kept for good.** Each policy you accept is a row in `vults.sqlite`'s
  consents: when, what it is about, the words you accepted and a SHA-256 of the diff you saw. A row
  is never changed or deleted, and **Clear history** does not touch it: a policy must never lose the
  proof that you said yes. Revoking turns the policy off at once; the row stays, marked revoked.
  The row's words are the policy itself, and one whose diff does not end at those words never
  answers.
- **Secrets stay in your OS keyring**, and there is no telemetry. The one exception is reading
  Claude Code's own sign-in for Claude's banked resets, only while **Claude usage** is on.

## Every request Vults makes

Nothing else reaches the network. CI checks it: `scripts/check-network.sh` fails on a crate that
depends on an HTTP client, or a file that names one or starts a network command, outside
`scripts/network-allowlist.txt`, which names each one and why; and on a webview allowed to connect
anywhere but the app. The one webview that does is the [preview window](guide/preview.md)'s page,
a browser you point yourself (below), with no access to the app.

| Request | Who starts it | What turns it on | Where |
|---|---|---|---|
| A chat turn through an API (Anthropic, OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI; Ollama and LM Studio on `127.0.0.1`) | You, with each message | The provider and key you chose; sent only to that provider | `crates/chat/src/api.rs`, `openai.rs`, `providers.rs` |
| Optional dictation text clean-up | The app, after local dictation, only with **Dictation > Styles > Clean up with a model** on (separate `dictation_cleanup` preference, default off) | The API provider selected in Settings → Agents, or literal-loopback Ollama/LM Studio; gate reserves one of 2,000 attempts per rolling 24 hours before sending, including failures and local calls. No tools, proxies, redirects or automatic retries; failure/timeout keeps local text | `crates/chat/src/filter.rs`, `app/src/dictation/cleanup.rs`, `app/src/gate.rs` |
| Optional meeting summaries | An explicit Nest request after separate `meeting_summary` consent; never triggered by recording alone | Selected API chat provider/model, including literal-loopback Ollama/LM Studio; `meeting-summary` durably charges up to 20 attempts per rolling 24 hours, including failures/local calls. No tools, proxies, redirects or automatic retries; cancellation, lock/page departure or provider/model/key changes revoke pending work. Only bounded validated notes can appear; transcripts are retained on failure | `app/src/meetings/summary.rs`, `app/src/gate.rs`, `crates/chat/src/filter.rs` |
| Optional native voice consultation (no renderer control yet) | The realtime model after independent default-off `voice_consultation` or `voice_codex_consultation` consent; Settings-only writes | Tool-free Claude or Codex text question, each with its own quota of at most 20 durably admitted attempts per rolling day with metadata-only traces. No project/session context, file expansion, memory discovery or permission answers. Supported CLI controls required; managed policy still applies. Cancellation retains native ownership through child exit. Both providers share one busy slot; Codex opt-in, offering, gate and helper execution fail closed behind an unqualified capability until subscription-only authentication is established | `app/src/realtime/consultation.rs`, `app/src/gate.rs`, `crates/chat/src/summary.rs`, `crates/chat/src/consult_codex.rs` |
| Realtime voice backend (V6; no renderer entry) | Only the native voice owner after independent default-off consent; Settings-only writes, US$1 default rolling limit, zero disables | Fixed OpenAI TLS WebSocket; durable monetary reservation before keyring/connect/PCM, no proxy/redirect/retry; bounded PCM/queues/deadlines and revocation on settings/lock/shutdown. Unknown costs keep the ceiling; Linux exclusive ownership permits atomic orphan reconciliation at full unknown cost, with every detached worker retaining the lock. Complete failed turns stay in memory for review-only local Whisper recovery, with no download or automatic Chat/provider handoff; a consumed tool response releases that original input. Cached flock and service reads stay read-only, with independent service permissions; every continuation gets its own reservation, bounded identities/results and no replay. Synthetic duplex/process tests make no provider calls | `crates/chat/src/realtime/transport.rs`, `app/src/realtime.rs`, `app/src/realtime/local.rs`, `app/src/gate/realtime.rs` |
| The list of a provider's models | You, opening **Settings → Agents** with a key saved (or a local Ollama or LM Studio), or with **Try again** | The provider and key you chose | `crates/chat/src/providers.rs` |
| A web search (Zeca's web, **Settings → Web**, off until you turn it on) | The API chat's model, during a turn you sent; through the network gate (200 a day, with page reads) | Brave Search or Tavily with your key, or your own SearXNG | `crates/chat/src/web.rs`, `app/src/web_tools.rs` |
| A task Zeca hands to a specialist (**Settings → Labs → Zeca hands tasks to specialists**, off until you turn it on) | Zeca's model asks (Claude Code or Codex through a per-turn MCP server of the app's, or the API chat); it runs only after your click on its card | The task on the card, and nothing of Zeca's memory or conversation, goes to that specialist's own engine (its CLI or API provider) in a new conversation of its own, with its own permissions; its answer, cut at 12 KB and quoted as untrusted, goes back to Zeca's engine | `app/src/delegate.rs`, `app/src/chat.rs` |
| A web page read (the same switch) | The API chat's model, during a turn you sent; through the network gate (the same 200) | The page's site, public addresses only; its text then goes to your API provider in a call of its own, with no tools | `crates/chat/src/web.rs`, `app/src/web_tools.rs` |
| A page in the preview window (the Lab *Preview window*, off until you turn it on) | You: a link you opened there (with **Settings → General → Open links in** set to it), an address you typed, or a link the page itself follows | `http` and `https` only, never Vults' own pages; the page is a browser view with no access to the app, keeps nothing after it closes and is not driven by any agent | `app/src/preview.rs` |
| A paired phone's cards and answers (**Settings → Phone**, off until you turn it on) | The app: each card it sends, and a read of each phone's box every 25 s; through the network gate (10,000 a day) | The relay you chose, which sees only sealed messages; in **Straight**, this computer listens on the address you gave instead | `crates/relay/src/client.rs`, `app/src/phone.rs` |
| Codex's list of models | You, opening the chat's model picker with Codex (once per run) | The `codex` you logged into, through `codex app-server`'s `model/list` | `crates/chat/src/codex_server.rs` |
| A chat turn through `claude` or `codex` | You, with each message | The engine you chose; the CLI talks to its own service on your login | `crates/chat/src/claude.rs`, `codex.rs`, `codex_server.rs` |
| A side question (`/btw <question>` in Chat) | You, typing it | The engine of the conversation, in one tool-free, single-turn, non-persisted run: `claude -p` with no tools, settings, MCP servers or slash commands, or `codex exec` read-only for a Codex conversation | `crates/chat/src/btw.rs`, `app/src/chat/btw_ops.rs` |
| A continued session (`claude` or `codex app-server` in its existing folder) | You, typing `/continue <words>` in Chat; `/continue stop` stops only that execution | The CLI talks to its own service on your login, in its sandbox, each command asking first | `app/src/continuation.rs`, `crates/chat/src/claude.rs`, `codex_server.rs` |
| The Codex usage read (`account/rateLimits/read`, through `codex app-server`) | The app, every 5 minutes and half a minute after a window resets, never while the screen is locked | **Settings → Agents → Codex usage**, through the network gate (400 a day). With the Lab *Agents in WSL* on, the `codex` of each distro you turned on is asked the same way there, for the account signed in there, with its own 400 | `app/src/usage.rs`, `app/src/usage_machines.rs` |
| The Antigravity usage read (`agy usage --json`) | The app, every few minutes, never while the screen is locked or without `agy` | **Settings → Agents → Antigravity usage**, through the network gate (400 a day) | `app/src/usage.rs`, `app/src/antigravity_usage.rs` |
| The Grok Build usage read (`grok usage --json`) | The app, every few minutes, never while the screen is locked or without `grok` | **Settings → Agents → Grok usage**, off until you turn it on, through the network gate (400 a day); Grok asks its own service with its own sign-in | `app/src/usage.rs`, `app/src/grok_usage.rs` |
| Claude's native allowance read (`get_usage`; once a run, its `initialize` answer for the plan's name) | The app, every 5 minutes, never while locked; no model prompt or session is created | Independent **Settings → Agents → Claude usage**, off by default, through the network gate (400 a day). Local status line reports remain independent. With the Lab *Agents in WSL* on, the Claude Code of each distro you turned on is asked the same way there, with its own 400; its banked resets too, each machine with its own limits | `app/src/usage.rs`, `app/src/usage_machines.rs`, `crates/chat/src/claude_account.rs` |
| Using one of Codex's banked resets (`account/rateLimitResetCredit/consume`, through `codex app-server`) | You, with **Use a reset** in **Activity → Plans** and its confirm | **Settings → Agents → Codex usage**, through the network gate (10 a day); one idempotency key per attempt until a settled answer, one audit row per attempt | `app/src/resets.rs`, `crates/chat/src/codex_server.rs` |
| Claude's banked resets: the count (`GET api.anthropic.com/api/oauth/usage`) and using one (`POST /api/organizations/{org}/reset_rate_limits`) | The app, every 30 minutes at most, never while locked; using one, you, with **Use a reset** and its confirm | **Settings → Agents → Claude usage**; off, nothing is read; Claude Code's sign-in read for each call and sent only there, Claude Code's user agent with the installed version (the endpoints answer the banked resets to it), no proxy/redirects, through the network gate (60 reads and 10 uses a day); one idempotency key per attempt, one audit row per attempt | `app/src/resets.rs`, `crates/chat/src/claude_resets.rs` |
| Update notice | The app, about 30 seconds after launch and then at most once a day; or you, with **Check now** in **Settings → General → Updates** (4 a day) | Asked once in the island ("May Vults look at its releases on GitHub?") and switched in **Settings → General → Updates**, nothing before you say yes; one unauthenticated `GET` of the fixed `https://api.github.com/repos/rogeriojunior31/Vults/releases` list, no credentials, cookies or session data, no proxy/redirects, 2 MiB limit and 4 requests/day. It only tells you a newer version exists: nothing is downloaded or installed. Distro packages (AUR) are built without it | `app/src/update.rs`, `crates/chat/src/releases.rs` |
| Public model-price catalog | The app, every 15 minutes or when you choose Refresh prices | Independent **Settings → Usage and budget → Automatic model prices**, off by default; fixed `https://models.dev/api.json`, conditional requests, no credentials/session data, no proxy/redirects, 16 MiB limit and 120 requests/day. Cached prices expire after 24 hours. Estimates at current standard API prices are separate from native spend and subscription charges | `app/src/pricing.rs`, `crates/chat/src/model_prices.rs` |
| Community skill packs | You, on each **Install** or **Update** in the Nest's **Skill packs** | A click each time, so no switch; one `GET raw.githubusercontent.com/<repo>/<pinned commit>/<file>` per file, each checked against its SHA-256 before anything is kept, no credentials, no proxy/redirects, 64 KiB per file and 100 requests/day. Only text is kept (`SKILL.md`, its `.md` references, the license and NOTICE) | `app/src/skill_library.rs`, `crates/chat/src/skill_packs.rs` |
| A past day of Zeca's journal summed up (**Settings → Memory → A summary of each day**, off until you turn it on) | The app, in an hourly pass: each past day without a summary since you turned it on, up to 3 a pass; through the network gate (8 a day) | The `claude` you logged into, its smallest model, with no tools and none of your settings | `crates/chat/src/summary.rs`, `app/src/journal.rs` |
| The deep memory's digest of a quiet session (**Settings → Labs → Deep memory digest**, off until you turn it on) | The app, after its index pass, for a session quiet for half an hour and active in the last 7 days; through the network gate (20 a day) | The `claude` you logged into, its smallest model, with no tools and none of your settings; the part not read yet, secrets redacted | `crates/zeca/src/digest.rs`, `app/src/memory_digest.rs` |
| A conversation's title (**Settings → Chat → Name conversations with a model**, off until you turn it on) | The app, after the first reply of a Claude Code, Codex or API conversation, and you with *Name again*; through the network gate (40 a day). Only by the engine the conversation already talks to: its words go nowhere new | The engine of the conversation, reading the first message and reply (1,500 characters each): the `claude` you logged into, its smallest model, with no tools and none of your settings; your `codex`, read-only, without hooks or MCP servers, not kept among its sessions; or the API provider and model, with its key from the keyring | `crates/chat/src/summary.rs`, `app/src/titles.rs` |
| An embedding of a journal summary, a deep memory item or your message, for recall (**Recall by meaning**, off until you turn it on) | The app, in the hourly journal pass for each summary without one and, with **Deep memory** on, up to 200 items without one; and before each chat message | An Ollama on `127.0.0.1` with `nomic-embed-text`, never through a proxy; nothing leaves the computer | `crates/chat/src/embed.rs`, `app/src/recall.rs` |
| Memory suggestions from a conversation you left (**Suggest what to remember**, off until you turn it on) | The app, when you start a new conversation or open another; through the network gate (20 a day), only with at least 2 of your messages, never for one that read outside content | The `claude` you logged into, its smallest model, with no tools and none of your settings; what it proposes waits for your yes | `crates/chat/src/summary.rs`, `app/src/memory.rs` |
| A scheduled task's run (**Settings → Scheduled tasks → Scheduled runs**, off until you turn it on) | The app, at the task's time; or you, with **Run now** | The task's prompt goes to Zeca's or its specialist's own engine (its CLI or API provider), as if you sent it from that window, with that access capped as [Scheduled tasks](guide/scheduled-tasks.md#what-a-run-may-do-without-you) says; through the network gate (48 runs a day), each run traced; **Run now** is your click and needs no switch | `app/src/routines.rs`, `app/src/chat.rs` |
| Zeca's sleep (**Let Zeca sleep on it**, off until you turn it on): what he remembers about you and across projects, the last 7 days' summaries and, with **Deep memory** on, up to 20 of its items about you | The app, once a day from 2 a.m. while nothing works; through the network gate (4 a day) | The `claude` you logged into, its smallest model, with no tools and none of your settings; its merges wait for your yes | `app/src/sleep.rs`, `crates/chat/src/summary.rs` |
| A connector's check (GitHub, through `gh`) | The app, on its own schedule | Each connector's switch in **Settings → Repositories and issues**, through the network gate (3,000 a day). With the Lab *Agents in WSL* on and a distro's GitHub CLI chosen in **Settings → Machines**, this and every other `gh` request below runs the same command inside that distro, on the login `gh` has there; the gate, the limits and the trace are the same, and no token is read on either side | `crates/connectors/src/github.rs`, `app/src/machines/gh.rs` |
| GitLab.com connector check (through `glab`) | The app, on its own schedule | Independent GitLab switch in **Settings > Repositories and issues**, network gate (3,000 a day), one bounded read-only query; CLI authentication, no token reads or remote writes | `crates/connectors/src/gitlab.rs` |
| Gitea account, pull requests, reviews, checks, Actions jobs, default branches and releases | The app; adaptive polling based on activity and request count | Independent Gitea switch; each GET through the network gate (3,000 a day), URL/token bound in the OS keyring, verified HTTPS only, no redirects/proxies or remote writes; complete bounded pagination, head/run/attempt binding, bounded body and deadline | `crates/connectors/src/gitea.rs`, `crates/connectors/src/gitea/` |
| GitHub's *Check access*: the `gh` account and, if you name one, a repository's permissions (through `gh`) | You, clicking **Check access** under GitHub in **Settings → Repositories and issues** | Works with the connector off; at most two reads a click, traced, 20 checks a day; only the cause is shown, never `gh`'s output or a token | `crates/connectors/src/github/diagnose.rs`, `app/src/connectors.rs` |
| Your GitHub contribution calendar (through `gh`) | You, opening the GitHub tab of the year's grid in the Nest's **Activity → Week** | The GitHub connector on | `crates/connectors/src/github.rs` |
| A squash merge of your pull request (through `gh`), with a line in the local trace | You, clicking **Squash and merge** on its row in the island's Connections, then **Merge** | The GitHub connector on; only your own pull request, approved, with its checks passing | `crates/connectors/src/github.rs`, `app/src/connectors.rs` |
| An issue's or pull request's reading in the Nest's Connections: its detail, timeline, Issues tab search, changed files, a repository's labels, the failed runs of a commit, the Chat's branch with its pull request and checks (through `gh`) | You, opening an item, a tab, *Load older* or *Load more*, a picker, *Rerun failed checks*, or a Chat folder on a GitHub branch | The GitHub connector on, the Nest's own page only, through the network gate; the item's text is drawn as text, never run | `crates/connectors/src/github/item.rs`, `app/src/connectors.rs` |
| A change on GitHub from the Nest's Connections: a comment, close or reopen, labels, assignees, a review with line comments, resolving a thread, ready or draft, a merge with its method, a rerun of failed jobs, a pull request created from the Chat's workspace bar (through `gh`) | You: each is read on GitHub first and shown as a preview (what, where, which account and commit), then sent only on your click | The GitHub connector on; GitHub read again before and after the write; a proposal older than ten minutes is not sent; a merge or rerun is reserved so the same one is never sent twice; every change in the audit log as yours | `app/src/issue_acts.rs`, `crates/connectors/src/github.rs`, `app/src/flock_tools/` |
| A voice model's download | You, with a click in **Dictation > Voice** | Nothing until you click; from Hugging Face (`ggerganov/whisper.cpp`), checked against its SHA-256 | `crates/voice/src/models.rs` |
| Optional meeting model/runtime downloads | You, after reviewing sources/licenses and confirming in **Dictation > Meeting settings**; no automatic start or resume | One-use, one-minute review bound to manifest and ledger; app gate reserves each HTTPS attempt, redirects included, within 24 per rolling 24 hours. Content-free local traces; pinned hashes/licenses; navigation keeps the explicit job running, cancellation or quitting stops it; no speaker analysis is activated | `crates/voice/src/meeting/assets/download.rs`, `app/src/meeting_assets.rs`, `app/src/gate/meeting_assets.rs` |
| The speech detector's download (Silero VAD, under 1 MB) | The app, by itself, outside the gate, while voice is on and it is missing | A voice model you chose; from Hugging Face (`ggml-org/whisper-vad`), checked against its SHA-256 | `crates/voice/src/models.rs`, `app/src/voice.rs` |
| A local server tried before it opens, for a session in a WSL distro (behind the Lab *Agents in WSL*) | You, clicking the server's address on that session's card | One connection to this computer's own loopback at that port, and one by the distro's bridge to its own loopback: nothing is sent on either, and no other address is ever tried. A session on this computer opens its server with no such try | `app/src/machines/servers.rs`, `crates/wsl/src/extra.rs` |
| Claude Code's plan usage | Claude Code, which hands it to our status line | No request of ours | the hook |
| The update check | Not built yet | It will be off until you turn it on, through the gate | — |
