# 0008. More than one of an agent, and a local ACP command

**Status:** Proposed, 2026-12-06. Waits on the owner; nothing below is built. Settings → Agents adds
an agent the way it already installs one (one per kind) until this is decided.

## Context

t3code's *Add provider* adds *instances*: a second Claude Code with its own config folder (another
account), or any agent that speaks ACP, started from a command the user types. Vults knows each
agent by its kind (`crates/agents/src/registry.rs`), and that kind is the agent's identity in the
whole app:

- the installer writes one set of hooks per kind, into the config file the registry names
  (`~/.claude/settings.json` for Claude Code);
- a session is reported by the hook relay with its kind, and the flock, the cards, the usage and the
  audit log group by it;
- the chat starts an engine by kind (`claude`, `codex`, `acp:<id>`), and its picks, favorites and
  sign-in are keyed by that name.

Two things t3code allows would each give one kind more than one identity, and one of them would run
a program Vults does not know.

## Options

### A. One per kind (today)

The wizard chooses among the registry's agents, writes the hooks with the existing review (diff,
backup, click) and offers the agent's own sign-in. A second account stays in the agent's own tool:
`claude /login` switches it, and Vults follows the one signed in.

### B. More than one instance of a known agent

An instance would be a kind plus its own config folder (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`). It needs:

- an instance id in the hook payload (the relay reads it from the environment it runs in), so the
  core can tell two Claude Code sessions of different accounts apart;
- the installer writing and removing hooks per folder, each with its own backup and diff;
- the chat, its picks and favorites, the usage reads and the plan cards keyed by instance, not kind;
- a name and a mark per instance, everywhere the kind's name shows today.

It changes the protocol (`crates/protocol`) and the core's session key, so it is a version of the
wire format and a migration of the stored picks.

### C. A local ACP command

The user types a command (`my-agent --acp`) and Vults runs it as a chat engine. It needs:

- a trust step before the first run: the command, where it runs, and what it may reach, as the
  policies already say for tools;
- its own capabilities (none known in `capabilities.gen.ts`), so the composer offers only what any
  ACP agent has;
- no hooks: Vults watches it only through the chat it runs.

It adds a program Vults starts that is not in the registry, a new trust question.

## Decision

None yet. A (today's behaviour) is what the wizard builds now. B and C each wait for the owner's
choice, and each would get its own design before code.

## Consequences

- The add-agent wizard stays a guided path to what Settings could already do: no new identity, no
  new program, no new request.
- If B is chosen, the protocol and the core change first; the wizard gains an *Identity* step
  (a name and a folder) after that.
- If C is chosen, the trust step is designed with the policies, and the wizard gains *Command* as a
  choice beside the registry's agents.
