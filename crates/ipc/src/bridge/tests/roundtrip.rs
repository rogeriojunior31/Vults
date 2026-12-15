//! Every kind of request the app sends a bridge, out and back.

use super::*;

#[tokio::test]
async fn each_kind_of_request_goes_out_by_name_and_version_and_its_answer_comes_back() {
    use serde_json::json;
    use vults_protocol::bridge::ops;
    let (mut fake, _rx, _served, requests) = asking(bridge::VERSION).await;
    let cases = [
        (
            ops::CONFIG_STATUS,
            json!({ "agent": "claude" }),
            json!({ "done": { "installed": false } }),
        ),
        (
            ops::CONFIG_PREVIEW,
            json!({ "agent": "claude", "install": true }),
            json!({ "done": { "diff": "+ hook", "fingerprint": "00ff" } }),
        ),
        (
            ops::CONFIG_APPLY,
            json!({ "agent": "claude", "install": true, "fingerprint": "00ff" }),
            json!({ "done": { "path": "/home/ana/.claude/settings.json", "backup": null } }),
        ),
        (
            ops::WHICH,
            json!({ "names": ["claude"] }),
            json!({ "paths": { "claude": "/usr/bin/claude" }, "login": true }),
        ),
        (
            ops::REPO_OF,
            json!({ "cwd": "/home/ana/proj" }),
            json!({ "repo": { "root": "/home/ana/proj", "common": "/home/ana/proj/.git", "origin": null, "branch": "main" }, "linked": false, "ahead": null }),
        ),
        (
            ops::REPO_LOOK,
            json!({ "cwd": "/home/ana/proj" }),
            json!({ "look": 7 }),
        ),
        (
            ops::REPO_CHANGED,
            json!({ "before": 7, "after": 8 }),
            json!({ "files": ["/home/ana/proj/a.rs"], "cut": false }),
        ),
        (
            ops::REPO_DIFF,
            json!({ "cwd": "/home/ana/proj" }),
            json!({ "diff": { "files": [], "cut": false }, "mark": "00ff" }),
        ),
        (
            ops::REPO_BRANCH,
            json!({ "cwd": "/home/ana/proj" }),
            json!({ "base": "origin/main", "ahead": 2, "diff": { "files": [], "cut": false } }),
        ),
        (
            ops::REPO_CHANGES,
            json!({ "cwd": "/home/ana/proj" }),
            json!({ "count": 3 }),
        ),
        (
            ops::REPO_COMMIT,
            json!({ "cwd": "/home/ana/proj", "message": "fix", "mark": "00ff" }),
            json!({ "done": { "id": "abc1234" } }),
        ),
        (
            ops::REPO_PUSH,
            json!({ "cwd": "/home/ana/proj", "branch": "main" }),
            json!({ "refused": "The folder is on another branch now: look again before pushing." }),
        ),
        (
            ops::REPO_WORKTREES,
            json!({ "cwd": "/home/ana/proj" }),
            json!([{ "path": "/home/ana/proj", "branch": "main", "current": true, "changes": 0 }]),
        ),
        (
            ops::REPO_WORKTREE_PLAN,
            json!({ "cwd": "/home/ana/proj" }),
            json!({ "done": { "path": "/home/ana/proj-k3x9qa", "branch": "vults/k3x9qa", "base": "main" } }),
        ),
        (
            ops::REPO_WORKTREE_ADD,
            json!({ "cwd": "/home/ana/proj", "path": "/home/ana/proj-k3x9qa", "branch": "vults/k3x9qa" }),
            json!({ "done": {} }),
        ),
        (
            ops::REPO_WORKTREE_REMOVE,
            json!({ "path": "/home/ana/proj-k3x9qa" }),
            json!({ "done": {} }),
        ),
        (
            ops::REPO_PROJECT,
            json!({ "cwd": "/home/ana/proj-k3x9qa/src" }),
            json!({ "root": "/home/ana/proj/src" }),
        ),
        (
            ops::REPO_ACTIONS,
            json!({ "cwd": "/home/ana/proj" }),
            json!({ "done": null }),
        ),
        (
            ops::FILES_SEARCH,
            json!({ "folder": "/home/ana/proj", "query": "main" }),
            json!([{ "path": "src/main.rs", "dir": false }]),
        ),
        (
            ops::FILES_STAT,
            json!({ "path": "/home/ana/proj" }),
            json!({ "kind": "dir", "real": "/home/ana/proj" }),
        ),
        (
            ops::PATH_TRANSLATE,
            json!({ "to": "windows", "paths": ["/mnt/c/proj", "/home/ana"] }),
            json!({ "paths": ["C:\\proj", "\\\\wsl.localhost\\Ubuntu\\home\\ana"] }),
        ),
        (
            ops::PROC_ALIVE,
            json!({ "pids": [842, 900] }),
            json!({ "births": { "842": 5120, "900": null } }),
        ),
        (
            ops::OWN_PUT,
            json!({ "area": "inbox", "key": "c7", "name": "notes.txt", "at": 0, "data": "aGk=" }),
            json!({ "path": "/home/ana/.vults/inbox/c7/notes.txt", "size": 2 }),
        ),
        (ops::OWN_CLEAR, json!({ "area": "inbox", "key": "c7" }), json!({})),
        (
            ops::CHAT_MCP,
            json!({ "key": "c7", "servers": [{ "name": "vults-zeca", "token": "abc" }] }),
            json!({ "path": "/home/ana/.vults/chat/c7/mcp.json", "size": 180 }),
        ),
        (
            ops::USAGE_LOGS,
            json!({ "after": null }),
            json!({ "logs": [{ "kind": "claude", "path": "/home/ana/.claude/projects/p/s.jsonl", "size": 717 }], "more": false }),
        ),
        (
            ops::USAGE_READ,
            json!({ "kind": "codex", "path": "/home/ana/.codex/sessions/2026/12/01/rollout-a.jsonl", "offset": 0, "state": "" }),
            json!({ "records": [{ "at_ms": 1, "model": "gpt-6.2", "input": 1500, "cache_read": 500, "output": 100 }], "next": 383, "state": "{}" }),
        ),
        (
            ops::METRICS_PRICES,
            json!({ "catalog": { "checked_at": 1, "etag": null, "models": {} } }),
            json!({}),
        ),
        (
            ops::METRICS_READ,
            json!({ "sessions": [{ "agent": "codex", "id": "t1" }] }),
            json!({ "reports": [{ "context_tokens": 2100 }, null], "prices": 1 }),
        ),
        (
            ops::ACCOUNT_CLAUDE,
            json!({ "organization": false }),
            json!({ "token": null, "organization": null, "unreadable": false }),
        ),
        (
            ops::CLI_VERSIONS,
            json!({ "names": ["claude", "codex"] }),
            json!({ "versions": { "claude": "2.1.332 (Claude Code)" } }),
        ),
        (
            ops::MACHINE_DIAG,
            json!({}),
            json!({ "login": true, "path": ["/usr/bin"], "git": "git version 2.52.0" }),
        ),
        (
            ops::NET_LISTENS,
            json!({ "ports": [5173, 8080] }),
            json!({ "open": [5173] }),
        ),
        (
            ops::CHAT_SERVERS,
            // Zeca's turn with the host's tools (X11c): two servers, each under its word.
            json!({ "key": "t1", "servers": [{ "name": "vults-specialist", "token": "abc" }, { "name": "vults-zeca", "token": "def" }] }),
            json!({ "path": "/home/ana/.vults/chat/t1/mcp.json", "servers": [
                { "name": "vults-specialist", "command": "/home/ana/.vults/bin/vults-wsl", "args": ["--mcp-relay", "/home/ana/.vults/chat/t1/mcp.json", "vults-specialist"] },
                { "name": "vults-zeca", "command": "/home/ana/.vults/bin/vults-wsl", "args": ["--mcp-relay", "/home/ana/.vults/chat/t1/mcp.json", "vults-zeca"] }] }),
        ),
        (
            ops::FILES_WORDS,
            json!({ "cwd": "/home/ana/proj" }),
            json!({ "root": "/home/ana/proj", "name": "proj", "words": ["proj", "main"] }),
        ),
        (
            ops::USAGE_DBS,
            json!({ "after": null }),
            json!({ "dbs": [{ "kind": "opencode", "path": "/home/ana/.local/share/opencode/opencode.db", "modified": 1 }], "more": false }),
        ),
        (
            ops::USAGE_DB,
            json!({ "kind": "antigravity", "path": "/home/ana/.gemini/antigravity-cli/conversations/c.db", "since": 0, "skip": 0 }),
            json!({ "records": [{ "at_ms": 1, "model": "gemini-4-neon", "key": "antigravity:r1", "input": 100, "output": 20 }], "next": 5, "more": false }),
        ),
        (
            ops::QUESTIONS_STATUS,
            json!({ "agent": "claude" }),
            json!({ "done": { "path": "/home/ana/.claude.json", "installed": false } }),
        ),
        (
            ops::QUESTIONS_PREVIEW,
            json!({ "agent": "codex", "install": true }),
            json!({ "done": { "diff": "+ vults-questions", "fingerprint": "00ff" } }),
        ),
        (
            ops::QUESTIONS_APPLY,
            json!({ "agent": "codex", "install": true, "fingerprint": "00ff" }),
            json!({ "done": { "path": "/home/ana/.codex/config.toml", "backup": null } }),
        ),
        (
            ops::SESSION_NAME,
            json!({ "agent": "claude", "session": "3fe4437c-1619-442d-af79-01d889263629", "name": "Login fix" }),
            json!({}),
        ),
        (
            ops::AGY_CARD,
            json!({ "command": "git push", "cwd": "/home/ana/site" }),
            json!({ "card": true }),
        ),
        (
            ops::SKILLS_LIST,
            json!({ "cwd": "/home/ana/site" }),
            json!({ "skills": [{ "name": "review", "about": "Reviews a change" }] }),
        ),
        (
            ops::ROOST_SHARE,
            json!({ "cwd": "/home/ana/site" }),
            json!({ "agents": "offer" }),
        ),
        (
            ops::ROOST_SHARE_PREVIEW,
            json!({ "cwd": "/home/ana/site" }),
            json!({ "done": { "file": "/home/ana/site/CLAUDE.md", "diff": "+@AGENTS.md", "fingerprint": "00ff" } }),
        ),
        (
            ops::ROOST_SHARE_APPLY,
            json!({ "cwd": "/home/ana/site", "file": "/home/ana/site/CLAUDE.md", "fingerprint": "00ff" }),
            json!({ "done": { "path": "/home/ana/site/CLAUDE.md", "backup": "/home/ana/.vults/backups/site-0011aabb/CLAUDE.md.2026-12-02" } }),
        ),
        (
            ops::CODEX_HOME,
            json!({ "scope": "s0011aabb", "account": "a1", "thread": "t-1", "own": true }),
            json!({ "done": { "root": "/home/ana/.vults/codex/s0011aabb/accounts/a1", "home": "/home/ana/.vults/codex/s0011aabb/accounts/a1/home" } }),
        ),
        (
            ops::ACCOUNT_MARKS,
            json!({}),
            json!({ "claude": "ab", "codex": null }),
        ),
        (
            ops::REPO_CHECKPOINT_CAPTURE,
            json!({ "cwd": "/home/ana/site", "conversationId": 7, "turnSeq": 2, "stage": "before" }),
            json!({ "done": { "ref": "refs/vults/checkpoints/7/2-before" } }),
        ),
        (
            ops::REPO_CHECKPOINT_SAFETY,
            json!({ "cwd": "/home/ana/site", "activeOtherConversationsInCwd": false, "hasLiveSubagent": false }),
            json!({ "done": { "safe": true } }),
        ),
        (
            ops::REPO_CHECKPOINT_DIFF,
            json!({ "cwd": "/home/ana/site", "refName": "refs/vults/checkpoints/7/2-before" }),
            json!({ "done": { "files": [] } }),
        ),
        (
            ops::REPO_CHECKPOINT_RESTORE,
            json!({ "cwd": "/home/ana/site", "refName": "refs/vults/checkpoints/7/2-before" }),
            json!({}),
        ),
        (
            ops::REPO_CHECKPOINT_DELETE,
            json!({ "cwd": "/home/ana/site", "conversationId": 7 }),
            json!({ "done": { "deleted": 2 } }),
        ),
        (
            ops::MEMORY_SESSIONS,
            json!({ "since_ms": 5 }),
            json!({ "sessions": [{ "agent": "claude", "session": "abc-1", "path": "/home/ana/.claude/projects/w/abc-1.jsonl", "modified_ms": 9, "root": "" }], "more": false }),
        ),
        (
            ops::MEMORY_READ,
            json!({ "agent": "claude", "session": "abc-1", "path": "/home/ana/.claude/projects/w/abc-1.jsonl", "cursor": 0 }),
            json!({ "messages": [{ "user": true, "text": "Rename the folder", "outside": false }], "next": 80, "outside": false }),
        ),
    ];
    assert_eq!(cases.len(), ops::ALL.len(), "every kind has its round trip");
    let mut numbers = Vec::new();
    for (op, args, answer) in cases {
        let calling = {
            let (requests, args) = (requests.clone(), args.clone());
            tokio::spawn(async move { requests.call(op, args, SOON).await })
        };
        let (id, name, v, sent) = asked(&mut fake).await;
        assert_eq!((name.as_str(), v, &sent), (op.name, op.v, &args));
        numbers.push(id);
        fake.send(ok(id, answer.clone())).await;
        assert_eq!(calling.await.unwrap(), Ok(answer), "{}", op.name);
    }
    numbers.dedup();
    assert_eq!(numbers.len(), ops::ALL.len(), "a number is never used twice");
}
