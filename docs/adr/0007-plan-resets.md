# 0007. Using a plan's banked resets

**Status:** Proposed, 2026-11-30. Nothing here is accepted yet; until it is, Vults only opens the
provider's own page (option A).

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

### A. Hand off to the provider (shipped now)

The card's **Open usage page** opens claude.ai's usage settings or ChatGPT's usage page in the
user's browser, from fixed addresses in `app/src/usage.rs`; for Claude it also points to `/usage` in
Claude Code. Vults makes no request, reads no sign-in and spends nothing. The card says this before
the click, and shows no control for using a reset until one of the options below is accepted: a
permanently disabled button would present a planned feature as a control.

### B. Codex: ask the CLI to spend one

`codex app-server` has an `account/rateLimitResetCredit/consume` call that takes an idempotency
key. The `codex` the user signed into makes the request with its own login: Vults reads no
credential, as with the usage read. What it would need:

- its own gate feature (for example `codex-reset`) with a small daily budget (about 10) and a local
  trace, behind the existing **Codex usage** switch;
- a click on **Use a reset here**, then a confirm dialog that says what is spent and that it cannot
  be undone, with focus on Cancel; one audit-log row per attempt with its outcome;
- one key per attempt, kept in the store until a settled answer, so a timeout or a restart retries
  with the same key and never spends two; attempts serialised per Codex home;
- after it, the usage read again with a short backoff, and one plain sentence for each outcome
  (applied, nothing to reset, none left, already used, not confirmed yet);
- a recorded fixture of the installed CLI's answers before it ships: the call is not documented.

### C. Claude: call Anthropic directly with Claude Code's token

Claude Code does not report banked resets through any request Vults uses today. Reading or
spending them would mean:

1. reading Claude Code's OAuth access token from `~/.claude/.credentials.json` (the macOS
   Keychain on a Mac) and the organisation id from `~/.claude.json`;
2. calling undocumented endpoints (`GET api.anthropic.com/api/oauth/usage` and
   `POST /api/organizations/{org}/reset_rate_limits`) with that token;
3. a beta header those endpoints expect, and a choice about the user agent.

This breaks the first rule above, so it needs a change to rule 4 in `CLAUDE.md` before any code.
If it were ever accepted, the bounds would be: its own switch, off by default, whose words say
that Vults reads Claude Code's sign-in; the token read only at the moment of a call, held in
memory, never stored, logged or traced; its own gate features and budgets for the read and for
the redeem, with the same confirm, key and audit as B; Vults' own user agent, never Claude
Code's; parsers that fail closed when the answer changes shape; Linux and Windows only. Anthropic
may change these endpoints at any time without notice.

### D. Wait for a CLI path

Use Claude's resets once Claude Code reports them through its own control requests (as `get_usage`
reports the windows today). Until then option A covers it.

## Proposal

Keep A. Take D as the default for Claude, and leave C rejected unless the owner decides otherwise
after reading this record. Build B for Codex next, once its answers are recorded from the installed
CLI.

## Consequences

- With A, the Plans tab never spends anything and Vults' network and secret rules stay as they are.
- B adds the first action that spends account value; it stays a click, through the gate, audited.
- C would be the first time Vults reads another application's credential; it is not built.
