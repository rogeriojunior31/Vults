// The demo world the README's pictures show: made-up projects and sessions, nothing read from a
// real machine. Commands answer from `fixtures`; `__demo.set(view)` pushes a new flock view.
(() => {
  const demo = window.__demo;
  const now = Date.now();
  const params = new URLSearchParams(location.search);
  const ref = (agent, id) => ({ agent, id, machine: "local" });

  const step = (count, list) => ({ step_count: count, steps: list, step_at: list.map((_, i) => Math.floor(now / 1000) - (list.length - i) * 40) });
  const base = (over) => ({
    machine: "local", machine_name: null, agent_name: null, title: null, named: null, rested: false, card: false, waiting: false,
    skipped: false, raise: false, muted: false, watched: false, pinned: false, silent: null, activity: null, step: null, steps: [],
    step_count: 0, subagents: 0, children: [], trace: [], note: null, editor: null, bird_chosen: false, servers: [], branch: "main",
    event_age_secs: 4, metrics_age_secs: 6, elapsed_ms: 1000 * 60 * 23, context_percent: 38, cost_usd: 0.92, cost_estimated: false,
    ...over,
  });
  const sessions = {
    api: base({ id: "s-api", agent: "claude", project: "api-server", cwd: "/home/me/work/api-server", title: "Add rate limiting to the login endpoint",
      status: "working", attention: "info", activity: "edit", step: "Editing src/auth/limiter.rs", species: "atratus", branch: "rate-limit",
      cost_usd: 1.84, context_percent: 46, elapsed_ms: 1000 * 60 * 18,
      ...step(14, ["Reading src/auth/login.rs", "Searching for RateLimiter", "Editing src/auth/limiter.rs"]), diffs: [null, null, { step: 14, added: 4, removed: 2, files: 1 }],
      touched: [{ path: "src/auth/limiter.rs", added: 64, removed: 3, edits: 2 }, { path: "src/auth/login.rs", added: 9, removed: 2, edits: 1 }] }),
    shop: base({ id: "s-shop", agent: "codex", project: "web-shop", cwd: "/home/me/work/web-shop", title: "Redesign the checkout page",
      status: "approval", attention: "needs-you", card: true, waiting: true, request: "r-push", activity: "run", step: "git push origin checkout-redesign",
      species: "aura", branch: "checkout-redesign", cost_usd: 0.67, context_percent: 31, ...step(22, ["Running npm test", "git commit", "git push origin checkout-redesign"]) }),
    docs: base({ id: "s-docs", agent: "opencode", project: "docs-site", cwd: "/home/me/work/docs-site", title: "Write the getting started guide",
      status: "thinking", attention: "info", activity: "think", step: "Thinking", species: "burrovianus", cost_usd: 0.21, context_percent: 12,
      ...step(5, ["Reading docs/index.md", "Thinking"]) }),
    mobile: base({ id: "s-mobile", agent: "claude", project: "mobile-app", cwd: "/home/me/work/mobile-app", title: "Fix the flaky login test",
      status: "finished", attention: "done", step: null, species: "melambrotus", cost_usd: 2.31, context_percent: 61, elapsed_ms: 1000 * 60 * 41,
      note: "Fixed the login test: it waited on a timer instead of the page. All 214 tests pass.", ...step(52, ["Running npm test -- login", "Editing src/auth/login.test.ts"]) }),
    data: base({ id: "s-data", agent: "copilot", project: "data-pipeline", cwd: "/home/me/work/data-pipeline", title: "Speed up the nightly import",
      status: "working", attention: "info", activity: "read", step: "Reading jobs/import.py", species: "atratus", cost_usd: 0.44, context_percent: 22,
      ...step(9, ["Searching for batch_size", "Reading jobs/import.py"]) }),
  };
  const approval = {
    request: "r-push", cwd: "/home/me/work/web-shop", agent: "codex", session: "s-shop", machine: "local", project: "web-shop",
    tool: "Bash", target: "git push origin checkout-redesign", description: "Push the checkout branch to GitHub",
    full: "git push origin checkout-redesign", cut: false, added: 0, removed: 0, questions: [], queue: 1, why: null,
    risk: "external", risk_line: "Sends your commits to GitHub.", expires_at: Math.floor(now / 1000) + 540,
  };
  // Without its card, web-shop is just another working session.
  if (params.get("card") === "0") Object.assign(sessions.shop, { status: "working", attention: "info", card: false, waiting: false, request: null });
  const order = (params.get("flock") ?? "api,shop,docs,mobile,data").split(",").filter(Boolean);
  const flock = order.map((k) => sessions[k]);
  const view = {
    sessions: flock, approval: sessions.shop.card && order.includes("shop") ? approval : null, waiting: [], alerts: [], inbox: [],
    attention: sessions.shop.card && order.includes("shop") ? "needs-you" : "info", ended: [], boards: [], look: "none", cast: "vults",
    focus: null, front: sessions.shop.card && order.includes("shop") ? ref("codex", "s-shop") : null, dnd: false, locked: false, digest: null, recap: null, debrief: null,
    chat: { greeting: "Good afternoon", caption: "Three agents are working. What would you like to check?",
      suggestions: [{ id: "now", text: "What is the flock doing now?", session: null }, { id: "changed", text: "What changed today?", session: null }], followups: [] },
  };
  demo.view = view;
  demo.sessions = sessions;
  demo.approval = approval;
  demo.set = (next) => { demo.view = next; demo.emit("view", next); };

  const settings = {
    questionAgents: true, antigravityApprovals: true, labs: {}, dictationKeep: "week", dictationSound: true, dictationCommands: true,
    dictationCommandMedia: true, dictationCommandApps: true, dictationCommandOutput: true, dictationCleanup: true, meetingSummary: false,
    dictationStyle: "plain", dictationWriteIn: null, dictationSessionsEnglish: false, dictationCommandChat: false, dictationCutRepeats: true,
    dictationVocabulary: true, dictationProjectVocabulary: true, dictationRetryBase: false, dictationMusic: "keep", dictationCancelByVoice: true,
    dictationSpokenCode: true, dictationMicrophone: null, dictationDoubleTap: true, dictationSpaceLock: true, dictationEscapeCancel: true,
    dictationCaption: true, dictationInsert: true, dictationInsertAvailable: true, dictationWayland: false, sounds: true, volume: 60,
    autostart: true, foldAfter: 8, openOnHover: false, monitor: null, islandSpot: "top", nowPlaying: false, codexUsage: true,
    antigravityUsage: false, grokUsage: false, claudeUsage: true, claudeResets: false, priceUpdates: true, usageKeepDays: 90, priceOverrides: {},
    nativeChat: true, chatFallback: "codex", chatEngine: "claude", chatTitles: true, chatSettleDays: null, chatAccess: "ask", chatWorkLog: "all",
    memory: true, journalSummary: true, localEmbeddings: false, memorySuggest: true, sleep: false, zecaSpeaks: "debrief", routines: true,
    zecaSpecies: "atratus", zecaLook: "none", flock: "brazil", cast: "vults", visitors: false, presence: "island", notifications: true,
    quietWhenWatching: true, keepAwake: false, history: true, widget: null, openLinks: "system", dndUntil: null, setupDone: true,
    language: "en", theme: "dark", lang: "en", settingsPath: "~/.config/vults/settings.json", dataPath: "~/.local/share/vults",
  };
  if (params.get("music") === "1") settings.nowPlaying = true;
  const talk = params.get("talk") !== "0";
  const conversation = {
    generation: 1, busy: false, partial: "", waiting: [], provider: "claude", label: "Claude Code", folder: "/home/me/work/api-server",
    started: talk, model: "claude-opus-5-5", effort: "high", lines: talk ? [
      { who: "you", text: "What is the flock doing right now?", files: [], ms: now - 240e3 },
      { who: "zeca", ms: now - 225e3, files: [], text: "Four sessions are out, one needs you:\n\n" +
        "- **web-shop** (Codex) wants to run `git push origin checkout-redesign`. The tests passed, so it looks ready; the card is on the island.\n" +
        "- **api-server** (Claude Code) is adding the rate limiter: 2 files so far, 73 lines added.\n" +
        "- **docs-site** (OpenCode) is drafting the getting started guide.\n" +
        "- **data-pipeline** (Copilot) is reading the import job.\n\n" +
        "**mobile-app** finished 12 minutes ago: the flaky login test waited on a timer instead of the page. All 214 tests pass." },
      { who: "you", text: "Ask the Reviewer to look at the rate limiter when it's done.", files: [], ms: now - 120e3 },
      { who: "zeca", ms: now - 110e3, files: [], text: "Done. The **Reviewer** will read `src/auth/limiter.rs` once api-server finishes, and its notes will come back here." },
    ] : [],
  };
  // ?wait=1: Zeca's turn stops on a command he asks to run.
  if (params.get("wait") === "1") Object.assign(conversation, { busy: true, partial: "I'll run the tests first, then read the failure.",
    lines: [...conversation.lines, { who: "you", text: "The login tests fail on my machine. Can you look?", files: [], ms: now - 30e3 }],
    waiting: [{ id: "w-test", tool: "Bash", target: "cargo test --workspace", outside: null, description: "Run the test suite", full: "cargo test --workspace" }] });
  const conversations = [
    ["What is the flock doing right now?", "claude", "api-server", 0.05], ["Why does the checkout test fail on CI?", "codex", "web-shop", 1], ["Summarize this week's merged pull requests", "claude", "api-server", 2],
    ["Plan the rate limiter", "claude", "api-server", 26], ["Review the import job before I merge", "claude", "data-pipeline", 50],
    ["Draft the release notes", "codex", "docs-site", 75], ["Explain the session cache", "claude", "api-server", 98],
  ].map(([title, provider, project, hours], i) => ({ id: i + 1, title, provider, label: provider === "claude" ? "Claude Code" : "Codex",
    folder: `/home/me/work/${project}`, project, updatedMs: now - hours * 3600e3, current: i === 0 && talk }));
  const profile = (id, title, about, species, look, executor, model) => ({ id, title, about, species, look, built_in: true, revision: 1,
    instructions: "", skills: [], skill_catalog: [], access: "ask", providers: [],
    state: { version: 1, archived: false, defaults: { executor, model, effort: "high" } } });
  const profiles = [
    profile("developer", "Developer", "Builds features and fixes bugs in your repositories.", "aura", "headphones", "claude", "claude-opus-5-5"),
    { ...profile("reviewer", "Reviewer", "Reads a change before you merge it and says what to fix.", "melambrotus", "sunglasses", "codex", "gpt-5.5"),
      sample: "Review the changes on this branch compared with main. List what must be fixed before merging, most severe first, with the file and line of each problem." },
    profile("researcher", "Researcher", "Looks things up on the web and in your docs, with sources.", "burrovianus", "bucket-hat", "claude", "claude-sonnet-5-5"),
  ];
  const usage = [
    { agent: "claude", minutes: 300, used_percent: 42, resets_at: Math.floor(now / 1000) + 2 * 3600 },
    // ?music=1 also runs the week low, so Quick's header shows the plan meters beside the song.
    { agent: "claude", minutes: 10080, used_percent: settings.nowPlaying ? 84 : 18, resets_at: Math.floor(now / 1000) + 4 * 86400 },
    { agent: "codex", minutes: 300, used_percent: 27, resets_at: Math.floor(now / 1000) + 3 * 3600 },
  ];
  // Activity: a believable week, a year of days for the grid.
  const iso = (d) => d.toISOString().slice(0, 10);
  const today = new Date(now); const monday = new Date(now - ((today.getDay() + 6) % 7) * 86400e3);
  const week = (scale) => ({ monday: iso(monday), sunday: iso(new Date(+monday + 6 * 86400e3)),
    active_secs: Math.round(26.5 * 3600 * scale), turns: Math.round(412 * scale), steps: Math.round(3180 * scale), commands: Math.round(690 * scale),
    files: Math.round(214 * scale), added: Math.round(9840 * scale), removed: Math.round(3125 * scale), allowed: Math.round(141 * scale),
    denied: Math.round(9 * scale), answered: Math.round(23 * scale), questions: Math.round(23 * scale), failed: Math.round(4 * scale),
    top_agent: "claude", agents: [{ agent: "claude", turns: Math.round(231 * scale) }, { agent: "codex", turns: Math.round(108 * scale) },
      { agent: "opencode", turns: Math.round(41 * scale) }, { agent: "copilot", turns: Math.round(32 * scale) }],
    top_project: "api-server", busiest_day: iso(new Date(+monday + 86400e3)), longest_secs: Math.round(3.2 * 3600 * scale),
    days: [5.1, 6.4, 4.8, 5.9, 4.3, 0, 0].map((h) => Math.round(h * 3600 * scale)),
    projects: [{ name: "api-server", secs: 9.8 * 3600, turns: 160 }, { name: "web-shop", secs: 7.1 * 3600, turns: 118 },
      { name: "docs-site", secs: 4.2 * 3600, turns: 61 }, { name: "data-pipeline", secs: 3.4 * 3600, turns: 47 }, { name: "mobile-app", secs: 2 * 3600, turns: 26 }]
      .map((p) => ({ ...p, secs: Math.round(p.secs * scale), turns: Math.round(p.turns * scale) })),
    headline: "Your busiest week this month" });
  const grid = Array.from({ length: 364 }, (_, i) => { const d = new Date(now - (363 - i) * 86400e3); const wd = d.getDay();
    const t = wd === 0 || wd === 6 ? (i % 5 === 0 ? 6 : 0) : Math.round(20 + 50 * Math.abs(Math.sin(i * 1.7)) * (0.4 + i / 364));
    return { day: iso(d), turns: t, secs: t * 240, level: t === 0 ? 0 : t < 25 ? 1 : t < 45 ? 2 : t < 60 ? 3 : 4 }; });
  const activity = { history: true, today: iso(today), weeks: [iso(monday)], week: week(1), previous: week(0.82), grid, dictatedWords: 6240 };
  const dictated = [
    ["Code", "Add a test that the limiter lets ten requests through and blocks the eleventh.", 9],
    ["Slack", "I'll push the checkout redesign after the review, probably around four.", 14],
    ["Terminal", "git log --oneline -5", 21], ["Code", "Rename fetchUser to loadUser everywhere in the client.", 33],
    ["Notes", "Ask the design team about the empty state on the orders page.", 52], ["Browser", "rate limiting token bucket vs sliding window", 70],
  ].map(([app, text, mins], i) => ({ id: 100 - i, at: Math.floor(now / 1000) - mins * 60, app, session: null, heard: text, text, style: "plain",
    language: "en", outputLanguage: null, secs: 3 + text.length / 18, words: text.split(" ").length, fixes: i % 3 === 0 ? 1 : 0, outcome: "inserted",
    timings: { total_ms: 640, stt_ms: 410, pipeline_ms: 90, cleanup_ms: 60, insert_ms: 80 } }));
  const dist = { count: 6, p50_ms: 520, p95_ms: 910 };
  // Connections: GitHub's inbox, as the core would build its board.
  const pr = (item, group, name, title, checks, review, facts) => ({ item, group, name, title, checks, review, link: true, merge: group === "yours" && checks === "passing" && review === "approved",
    facts: { repo: null, branch: null, diff: null, author: null, reviewers: [], updated: Math.floor(now / 1000) - 1800, runs: [], release: null, command: null, ...facts } });
  view.boards = [{ connector: "github", rows: [
    pr("pr:acme/web-shop#128", "yours", "web-shop #128", "Redesign the checkout page", "failing", null, { repo: "acme/web-shop", branch: "checkout-redesign", diff: { added: 412, removed: 96, files: 14 }, author: "me",
      reviewers: [{ login: "ana", said: "commented" }], runs: [{ name: "test (ubuntu)", state: "failed" }, { name: "lint", state: "passed" }, { name: "build", state: "passed" }] }),
    pr("pr:acme/api-server#342", "yours", "api-server #342", "Add rate limiting to the login endpoint", "passing", "approved", { repo: "acme/api-server", branch: "rate-limit", diff: { added: 188, removed: 21, files: 6 }, author: "me",
      reviewers: [{ login: "bruno", said: "approved" }], runs: [{ name: "test", state: "passed" }, { name: "clippy", state: "passed" }] }),
    pr("pr:acme/docs-site#77", "to-review", "docs-site #77", "Getting started guide", "running", null, { repo: "acme/docs-site", branch: "getting-started", diff: { added: 530, removed: 12, files: 9 }, author: "carla",
      reviewers: [{ login: "me", said: "waiting" }], runs: [{ name: "build", state: "running" }] }),
    pr("pr:acme/data-pipeline#55", "to-review", "data-pipeline #55", "Batch the nightly import", "passing", null, { repo: "acme/data-pipeline", branch: "batch-import", diff: { added: 74, removed: 38, files: 3 }, author: "diego",
      reviewers: [{ login: "me", said: "waiting" }], runs: [{ name: "pytest", state: "passed" }] }),
    pr("release:acme/api-server@v2.4.0", "releases", "api-server v2.4.0", "v2.4.0", null, null, { repo: "acme/api-server", release: "latest" }),
  ] }];
  // Agents: four installed and hooked, the rest not on this computer.
  const AGENTS = { claude: ["Claude Code", "claude", "2.1.360"], codex: ["Codex", "codex", "0.130.0"], opencode: ["OpenCode", "opencode", "2.7.1"], copilot: ["Copilot CLI", "copilot", "1.4.2"] };
  const agentRows = Object.entries(AGENTS).map(([id, [name, command, version]]) => ({ id, name, command, permissions: "card", questions: "card",
    diffs: "numbered", stop: "interrupt", sandbox: "no", starts: true, path: `/usr/bin/${command}`, version, update: null, hooks: "ok" }));
  const installStatus = ({ agent }) => ({ agent, configPath: agent === "claude" ? "~/.claude/settings.json" : `~/.${agent}/config`, hookPath: "/usr/bin/vults-hook",
    hookReady: true, installed: agent in AGENTS, outdated: false, otherHookPath: null, error: null, installBlocked: null,
    codex: agent === "codex" ? { hooksDisabled: false, untrusted: 0, total: 3, error: null } : null, statusLine: agent === "claude" ? "ours" : null });
  // Cost: thirty days of hourly use, by provider and model, priced as the app would.
  const HOUR = 3600e3, hour0 = Math.floor(now / HOUR) * HOUR;
  const MODELS = [["claude", "claude-opus-5-5", 1, 15 / 1e6, 75 / 1e6], ["codex", "gpt-5.5", 0.55, 1.25 / 1e6, 10 / 1e6], ["opencode", "kimi-k2", 0.25, 0.6 / 1e6, 2.5 / 1e6]];
  const hours = [];
  for (let h = 0; h < 30 * 24; h++) {
    const at = hour0 - h * HOUR, d = new Date(at), wd = d.getDay(), hr = d.getHours();
    if (wd === 0 || wd === 6 || hr < 9 || hr > 19) continue;
    const wave = 0.5 + 0.5 * Math.abs(Math.sin(h * 0.37));
    for (const [provider, model, share, inP, outP] of MODELS) {
      if ((h + provider.length) % 3 === 0 && provider !== "claude") continue;
      const input = Math.round(180000 * share * wave), output = Math.round(9000 * share * wave), cacheRead = Math.round(input * 2.4);
      hours.push({ hour: at, provider, model, input, cacheRead, cacheWrite5m: Math.round(input * 0.2), cacheWrite1h: 0, output, reasoning: Math.round(output * 0.3),
        replies: Math.round(14 * share * wave) + 1, cost: { input: input * inP, cacheRead: cacheRead * inP * 0.1, cacheWrite: input * 0.2 * inP * 1.25, output: output * outP,
          savings: cacheRead * inP * 0.9, source: "priced" } });
    }
  }
  Object.assign(demo.fixtures, {
    usage_local: { hours, keptFromMs: now - 90 * 86400e3 },
    spend_today: { usd: 5.47, tokens: 2310000, budget: 25, subscription: true },
    model_price_status: { enabled: true, checkedAt: now - 3 * 3600e3, stale: false, updating: false, failed: false },
    dictation_statistics: ({ period }) => ({ period, from: iso(new Date(now - 6 * 86400e3)), through: iso(today),
      usage: { words: 6240, secs: 2580, count: 212, saved_minutes: 96, wpm: 145 },
      days: Array.from({ length: 7 }, (_, i) => { const w = [980, 1240, 760, 1110, 1310, 420, 420][i]; return { day: iso(new Date(now - (6 - i) * 86400e3)), words: w, count: Math.round(w / 29) }; }),
      chart_limited: false, apps: [{ app: "Code", words: 2710 }, { app: "Slack", words: 1480 }, { app: "Terminal", words: 920 }, { app: "Browser", words: 690 }, { app: null, words: 440 }], apps_complete: true }),
    dictation_doctor: { system: { host: "PipeWire", device: "Built-in microphone", rate: 48000, session: "Wayland (KDE Plasma)", shortcuts: "ready",
      keyboard: "ready", kwin: "ready", gpu: true, vad: true }, counters: { loops: 0, retries: 2, copied: 14 },
      timings: { total: { count: 212, p50_ms: 540, p95_ms: 920 }, stt: { count: 212, p50_ms: 360, p95_ms: 640 }, pipeline: { count: 212, p50_ms: 70, p95_ms: 130 },
        cleanup: { count: 212, p50_ms: 40, p95_ms: 90 }, insert: { count: 212, p50_ms: 60, p95_ms: 110 } } },
    voice_conversation_options: { available: true, semantic: true },
    space_used: { voiceModels: 487e6, meetings: 12e6, database: 38e6, logs: 4e6 },
    agents_doctor: agentRows,
    media_now: settings.nowPlaying ? { title: "Night Drive", artist: "Neon Coast", playing: true } : null,
    step_diff: { cut: false, files: [{ path: "src/auth/limiter.rs", added: 4, removed: 2, hunks: [{ old_start: 8, new_start: 8, lines: [
      " pub struct RateLimiter {", "     window: Duration,", "-    max_tries: u32,", "+    max_tries: NonZeroU32,", "+    /// Tries left per client, reset when the window ends.", "     tries: HashMap<IpAddr, Tries>,", " }", "",
      " impl RateLimiter {", "-    pub fn new(max_tries: u32) -> Self {", "+    pub fn new(max_tries: NonZeroU32) -> Self {", "+        // One minute, as the login form says.", "         Self { window: Duration::from_secs(60), max_tries, tries: HashMap::new() }"] }] }] },
    rules_list: [{ agent: "claude", cwd: "/home/me/work/api-server", tool: "Bash", target: "cargo test" },
      { agent: "codex", cwd: "/home/me/work/web-shop", tool: "Bash", target: "npm run lint" }],
    policies_list: [{ consent: 1, project: "web-shop", text: "Allow npm test and npm run build; deny any git push --force.", at: Math.floor(now / 1000) - 5 * 86400, machine: null }],
    nest_audit: [["human", "allow", "codex", "web-shop", "Bash", "git push origin checkout-redesign", 6], ["rule", "allow", "claude", "api-server", "Bash", "cargo test", 14],
      ["human", "deny", "claude", "mobile-app", "Bash", "rm -rf ios/build", 52], ["policy", "allow", "codex", "web-shop", "Bash", "npm test", 75],
      ["human", "always-allow", "claude", "api-server", "Bash", "cargo test", 190]]
      .map(([actor, act, agent, project, tool, target, mins]) => ({ at: Math.floor(now / 1000) - mins * 60, actor, act, agent, project, tool, target, consent: null, machine: null })),
    install_status: installStatus,
    // A drawn cast's sheet, read from the repository as the app reads it from its packs.
    cast_sheet: ({ cast, member }) => fetch(`/src/character/casts/${cast}/${member}.json`).then((r) => r.arrayBuffer()),
    activity,
    dictation_history: { retention: "week", rows: dictated, today: { words: 412, secs: 380, count: 31 }, timing_summary: { total: dist, stt: dist, pipeline: dist, cleanup: dist, insert: dist } },
    nest_usage: { windows: [...usage, { agent: "codex", minutes: 10080, used_percent: 34, resets_at: Math.floor(now / 1000) + 5 * 86400 }],
      days: Array.from({ length: 14 }, (_, i) => ({ day: iso(new Date(now - (13 - i) * 86400e3)), usd: [3.1, 4.8, 2.2, 6.4, 5.1, 0.4, 0, 4.2, 7.3, 3.9, 5.6, 6.1, 0.8, 2.9][i], tokens: 0 }))
        .map((d) => ({ ...d, tokens: Math.round(d.usd * 410000) })),
      roosts: [{ name: "api-server", today: 1.84, total: 21.4 }, { name: "web-shop", today: 0.67, total: 14.9 }, { name: "mobile-app", today: 2.31, total: 9.2 },
        { name: "docs-site", today: 0.21, total: 4.1 }, { name: "data-pipeline", today: 0.44, total: 3.3 }], budget: 25, subscription: true },
    settings_defaults: settings,
    text_question_depart: { seq: 1, surface: "none", phase: "idle", offer: null },
    connectors_status: [{ id: "github", enabled: true, lastOk: Math.floor(now / 1000) - 60, error: null, watching: 4, overBudget: false, account: "me", host: "github.com" }],
    app_settings: settings,
    project_override_summary: { engine: [], model: [], instructions: [] },
    current_view: () => demo.view,
    usage,
    chat_engines: { claude: "signed-in", codex: "signed-in", acp: [] },
    chat_models: ({ provider } = {}) => provider === "codex"
      ? [{ id: "gpt-5.5", label: "GPT-5.5", efforts: ["low", "medium", "high"], default: true, defaultEffort: "medium" }]
      : [{ id: "claude-opus-5-5", label: "Opus 5.5", efforts: ["low", "medium", "high", "xhigh"], default: true, defaultEffort: "high" },
        { id: "claude-sonnet-5-5", label: "Sonnet 5.5", efforts: ["low", "medium", "high"] }],
    chat_pick: { claude: { model: "claude-opus-5-5", effort: "high" }, codex: { model: "gpt-5.5", effort: "medium" } },
    // Zeca's conversation, or a specialist's empty one with its own name and bird.
    conversation_current: ({ actor } = {}) => {
      if (actor?.kind !== "specialist") return conversation;
      const p = profiles.find((x) => x.id === actor.profile) ?? profiles[0];
      return { generation: 1, conversation: null, choice: null, draft: { text: "", files: [], folder: null, provider: null },
        profileTitle: p.title, profileRevision: p.revision, profileSpecies: p.species, profileLook: p.look };
    },
    conversation_list: () => conversations,
    // Pin and Archive change the list, so the menu shows what was chosen.
    chat_mark: ({ id, pinned, archived }) => { const c = conversations.find((x) => x.id === id);
      if (c && pinned !== null) c.pinned = pinned; if (c && archived !== null) c.archived = archived; return null; },
    chat_draft: { generation: 1, text: "", files: [], folder: "/home/me/work/api-server", provider: "claude" },
    shortcut_keys: { talk: "Ctrl+Alt+Space", dictate: "Ctrl+Alt+D", island: "Ctrl+Alt+V", chat: "Ctrl+Alt+C" },
    text_question_status: { seq: 1, surface: "none", phase: "idle", offer: null },
    island_place: { presence: "island", dock: "top", align: "center" },
    voice_status: { models: [{ id: "small", label: "Small", size: 487e6, installed: true }], selected: "small", language: null, system: null, downloading: [], ready: true },
    update_status: { available: false, consent: "off", ask: false, current: "0.1.10", checkedAtMs: null, checking: false, failed: false, notice: null },
    api_key_status: { ready: false, label: "API" },
    routines_list: () => ({ switch: true, specialists: [{ id: "zeca", title: "Zeca", species: "atratus", look: "none", engine: "Claude Code", access: "ask" },
      ...profiles.map((p) => ({ id: p.id, title: p.title, species: p.species, look: p.look, engine: p.state.defaults.executor === "codex" ? "Codex" : "Claude Code", access: "ask" }))],
      tasks: [] }),
    nest_record_query: "",
    nest_tab_ready: () => location.hash.slice(1) || "flock",
    editors_found: [],
    agent_profiles: profiles,
    // `@Reviewer …` in Zeca's chat: the specialist answers after a moment.
    specialist_addressees: () => profiles.map((p) => ({ id: p.id, title: p.title, about: p.about, builtIn: false })),
    specialist_address: ({ profile }) => new Promise((done) => setTimeout(() => done(profile === "reviewer"
      ? { kind: "answered", text: "Two things before you merge:\n\n- `limiter.rs` resets the window on every retry, so a burst gets through.\n- No test covers the 429 path.", conversation: 9 }
      : { kind: "failed", message: "Codex is not signed in here.", conversation: null }), 2500)),
  });
})();
