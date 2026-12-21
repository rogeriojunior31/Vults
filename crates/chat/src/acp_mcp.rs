//! The MCP servers an ACP agent is told at session/new (or load).
use serde_json::{Value, json};
use vults_agents::driver::{Role, Spec};

/// The MCP servers for this conversation, in ACP's stdio form: Zeca's own, so the agent can read
/// the lines a handoff left out (`conversation_read`), or a specialist's host tool service and
/// nothing else. It asks through `session/request_permission` as for any tool.
pub(crate) fn mcp_servers(spec: &Spec) -> Value {
    // A specialist's config is only ever the host's tool service, never Zeca's: read as his is.
    let servers = match spec.role {
        Role::Specialist => crate::codex_server::zeca_servers(&Spec {
            role: Role::Worker,
            ..spec.clone()
        }),
        _ => crate::codex_server::zeca_servers(spec),
    };
    Value::Array(
        servers
            .into_iter()
            .map(|(name, command, args)| json!({ "name": name, "command": command, "args": args, "env": [] }))
            .collect(),
    )
}
