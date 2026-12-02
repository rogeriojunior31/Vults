# 0007. Using a plan's banked resets

**Status:** Accepted (B and C), 2026-11-30. The owner chose to use resets from the card for both
providers, under the bounds below; A stays beside them, and D is no longer waited for.

## Context

Claude and Codex plans can bank *resets*: a credit that clears a plan's current rate-limit windows
once. Activity → Plans shows each plan's windows and, for Codex, how many resets are banked (Codex
reports the count in its read-only `account/rateLimits/read`). The roadmap item U9 asks whether
Vults may also use one from the card.

Using a reset spends account value and cannot be undone. Two of the paths to it touch rules that
`CLAUDE.md` and [Safety](../safety.md) state for the whole project:

- *Secrets only in the OS keyring*, and the CLI read's own promise: plan usage comes from the CLIs
  only, never through a credential Vults reads (`crates/chat/src/lib.rs`, `claude_usage`).
- *A request on the user's behalf only with its own switch, budget and local trace, through the
  one network gate* (`app/src/gate.rs`).

## Options

### A. Hand off to the provider

The card's **Open usage page** opens claude.ai's usage settings or ChatGPT's usage page in the
user's browser, from fixed addresses in `app/src/usage.rs`; for Claude it also points to `/usage` in
Claude Code. Vults makes no request, reads no sign-in and spends nothing. It stays on every card.

### B. Codex: ask the CLI to spend one (accepted)

`codex app-server` has an `account/rateLimitResetCredit/consume` call that takes an idempotency
key. The `codex` the user signed into makes the request with its own login: Vults reads no
credential, as with the usage read. As built (`app/src/resets.rs`, `crates/chat/src/codex_server.rs`):

- its own gate feature, `codex-reset`, with a budget of 10 a day and a local trace, behind the
  existing **Codex usage** switch;
- **Use a reset** on the card only while a reset is banked, then a confirm that says it spends one
  reset and cannot be undone, with focus on Cancel; one audit-log row per attempt with its outcome
  (`plan_reset`, `external-write`);
- one key per attempt, written to `plan-resets.json` in Vults' data folder before the request and
  kept until a settled answer, so a timeout, a crash or a restart retries with the same key and
  never spends two; one attempt at a time per provider;
- after it, the usage read again at once and a few seconds later, and one plain sentence for each
  outcome (applied, nothing to reset, none left, already used, not confirmed yet, no answer);
- the call's parameters (`idempotencyKey`) and outcomes (`reset`, `nothingToReset`, `noCredit`,
  `alreadyRedeemed`) follow the app-server's published protocol schema; an outcome of another
  shape is treated as unconfirmed and keeps the key.

### C. Claude: call Anthropic directly with Claude Code's token (accepted)

Claude Code does not report banked resets through any request Vults used before. Reading or
spending them means:

1. reading Claude Code's OAuth access token from `~/.claude/.credentials.json` (or
   `$CLAUDE_CONFIG_DIR`) and the organisation id from `~/.claude.json`;
2. calling undocumented endpoints (`GET api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1`
   and `POST /api/organizations/{org}/reset_rate_limits` with `program`, `grant_id` and
   `request_id`) with that token;
3. the `anthropic-beta: oauth-2025-04-20` header those endpoints expect.

This is the first time Vults reads another application's credential, so rule 4 in `CLAUDE.md`
names it as the one exception. The bounds, as built (`crates/chat/src/claude_resets.rs`,
`app/src/resets.rs`; the files are read by `vults_agents::resets::claude_sign_in`): the **Settings → General → Claude usage** switch (first its own switch, off by
default; merged into Claude usage on 2026-11-30 at the owner's request), whose words say that Vults
reads Claude Code's sign-in, and with it off nothing is read; the token read only at the moment
of a call, held in memory inside that call, sent only to api.anthropic.com, never stored, logged
or traced; its own gate features and budgets, `claude-resets-read` (60 a day, at most every 30
minutes) and `claude-reset` (10 a day), with the same confirm, key and audit as B; Claude Code's user
agent with the installed version (`claude --version`), since the endpoints answer the banked resets
only to it; no proxy and no redirects; parsers that fail closed when the answer
changes shape; Linux and Windows only (on a Mac the sign-in is in the Keychain, which Vults does
not open). Anthropic may change these endpoints at any time without notice; the card then says the
count is not reported and offers no reset.

### The account of a WSL distro (2026-12-02, with WSL-10)

A plan is its account's, and an account lives where its CLI is signed in. With the Lab `wsl` on
and a distro turned on in **Settings → Machines**, the Plans tab shows that distro's accounts
under its name, and B and C hold for them with the same bounds and one more path
([wsl.md, section F](../dev/wsl.md#what-wsl-10-built)):

- **B, Codex.** The `codex` asked and told to spend a reset is the one installed and signed in
  inside the distro, started there through the bridge. Vults still reads no credential.
- **C, Claude.** The sign-in is the one of the distro's Claude Code. The app asks the bridge for
  it (`account.claude`) at the moment of a call, only with **Claude usage** on; the bridge reads
  it from Claude Code's own file in the distro (`~/.claude/.credentials.json`, or
  `$CLAUDE_CONFIG_DIR` as the login shell there sets it) with the same strict reader the app runs
  for this computer, and answers once. The token crosses the bridge's private stream (the
  standard input and output of the `wsl.exe` the app started, never a socket or a file) in
  memory, is held by the app inside that one call, and goes only to api.anthropic.com in the
  `Authorization` header. The bridge keeps none of it: it writes it to no file, prints it in no
  log line, and puts it in no error (an unreadable file is answered as *unreadable*, with
  nothing of its content). The app checks its shape again before it reaches a header. The
  organisation id is read only for using a reset, never for reading the count.
- **The request still leaves from the app**, through its one network gate: the bridge opens no
  connection and links no TLS. The user agent carries the version of the distro's Claude Code
  (`claude --version`, run there).
- **One budget and one trace per machine** (the owner's decision, wsl.md Q11): the gate's keys
  for `codex-usage`, `claude-usage`, `codex-reset`, `claude-resets-read` and `claude-reset` name
  the distro (`claude-reset@wsl:<distro>`), each with the feature's own budget, so a distro's
  reads never spend this computer's. The switches stay one per feature: **Codex usage** and
  **Claude usage** cover every machine, and Settings says so when the Lab is on.
- **The attempt's key, the confirm and the audit row** are per account: the key is kept under the
  provider and the machine, the confirm names the distro whose account pays, and the audit row
  names the machine.
- A distro that is off, not connected, or behind the Lab turned off is never asked, and what was
  read of its accounts is dropped.

### D. Wait for a CLI path

Use Claude's resets once Claude Code reports them through its own control requests (as `get_usage`
reports the windows today). Not chosen: C covers it now. If Claude Code adds such a request, C's
token read should move to it.

## Decision

Build B and C under the bounds above, and keep A on every card.

## Consequences

- The Plans tab can now spend account value: only on a confirmed click, through the gate, audited,
  and never twice for one attempt.
- Codex's path reads no credential. Claude's reads Claude Code's sign-in, only while its switch is
  on: this computer's, and that of the Claude Code in a WSL distro the user turned on, read there
  by the bridge for the call. `CLAUDE.md` rule 4 and [Safety](../safety.md) say so.
- Neither path was exercised against a live account when it was built: both answers come from the
  providers' published shapes, and any other shape spends nothing new and keeps the key.
