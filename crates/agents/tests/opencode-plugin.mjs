// Exercise the generated production plugin against both hook APIs, without an agent or model.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const plugin = (await import(pathToFileURL(process.env.VULTS_PLUGIN_MODULE))).default;
const args = { filePath: '/w/a.ts', oldString: 'before', newString: 'after' };
async function untilRecords(count) {
  let records;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { records = readFileSync(process.env.VULTS_PLUGIN_EVENTS, 'utf8').trim().split('\n').map(JSON.parse); } catch {}
    if (records?.length === count) return records;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.equal(records?.length, count);
}
const v1 = await plugin.server({ client: {}, directory: '/w' });
await v1['tool.execute.before']({ sessionID: 'v1', callID: 'call1', tool: 'edit' }, { args });
await v1['tool.execute.after']({ sessionID: 'v1', callID: 'call1', tool: 'edit' });
await untilRecords(2);
const callbacks = {};
const cleanup = await plugin.setup({
  location: { directory: '/w' },
  event: { async *subscribe() {} },
  session: { async hook() {} },
  tool: { async hook(name, callback) { callbacks[name] = callback; } },
});
callbacks['execute.before']({ sessionID: 'v2', id: 'call2', tool: 'edit', input: args });
callbacks['execute.after']({ sessionID: 'v2', id: 'call2', tool: 'edit', status: 'success' });
const records = await untilRecords(4);
for (const session of ['v1', 'v2']) {
  const events = records.filter(event => event.session_id === session);
  assert.deepEqual(events.map(event => event.hook_event_name), ['PreToolUse', 'PostToolUse']);
  assert.deepEqual(events.map(event => event.tool_use_id), session === 'v1' ? ['call1', 'call1'] : ['call2', 'call2']);
  assert.deepEqual(events[1].tool_input, { file_path: '/w/a.ts', old_string: 'before', new_string: 'after' });
}
cleanup();

// Exercise failure, parallel same-file calls, permission routing and duplicate lifecycle events.
const pending = [];
let wake;
const replies = [];
const callbacks2 = {};
const abortableFeed = async function* ({ signal }) {
  signal.addEventListener('abort', () => wake?.(), { once: true });
  while (!signal.aborted) {
    if (!pending.length) await new Promise(resolve => { wake = resolve; });
    if (signal.aborted) return;
    while (pending.length) yield pending.shift();
  }
};
const emit = event => { pending.push(event); wake?.(); };
const cleanup2 = await plugin.setup({
  location: { directory: '/w' },
  event: { subscribe: abortableFeed },
  session: { async hook() {} },
  tool: { async hook(name, callback) { callbacks2[name] = callback; } },
  permission: { async reply(reply) { replies.push(reply); } },
});
callbacks2['execute.before']({ sessionID: 'parallel', id: 'a', tool: 'edit', input: args });
callbacks2['execute.before']({ sessionID: 'parallel', id: 'b', tool: 'edit', input: { ...args, oldString: 'second', newString: 'replacement', directory: '/w/child' } });
emit({ id: 'permission-a', type: 'permission.asked', data: { id: 'request-a', sessionID: 'parallel', source: { id: 'a' } } });
await untilRecords(7);
for (let attempt = 0; !replies.length && attempt < 100; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
assert.deepEqual(replies, [{ sessionID: 'parallel', requestID: 'request-a', decision: 'once' }]);
callbacks2['execute.after']({ sessionID: 'parallel', id: 'b', tool: 'edit', status: 'success' });
callbacks2['execute.after']({ sessionID: 'parallel', id: 'a', tool: 'edit', status: 'error', error: { message: 'edit failed' } });
emit({ id: 'done-event', type: 'session.execution.succeeded', data: { sessionID: 'parallel' } });
emit({ id: 'done-event', type: 'session.execution.succeeded', data: { sessionID: 'parallel' } });
emit({ id: 'superseded-event', type: 'session.execution.interrupted', data: { sessionID: 'parallel', reason: 'superseded' } });
emit({ id: 'interrupted-event', type: 'session.execution.interrupted', data: { sessionID: 'parallel', reason: 'cancelled' } });
const all = await untilRecords(11);
const parallel = all.filter(event => event.session_id === 'parallel');
const done = parallel.find(event => event.hook_event_name === 'PostToolUse');
assert.equal(done.tool_use_id, 'b');
assert.equal(done.tool_input.old_string, 'second');
assert.equal(done.tool_input.workdir, '/w/child');
const failed = parallel.find(event => event.hook_event_name === 'PostToolUseFailure');
assert.equal(failed.tool_use_id, 'a');
assert.equal(failed.tool_input.old_string, 'before');
assert.equal(failed.error, 'edit failed');
const permission = parallel.find(event => event.hook_event_name === 'PermissionRequest');
assert.equal(permission.tool_use_id, 'a');
assert.equal(permission.tool_input.old_string, 'before');
assert.equal(parallel.filter(event => event.hook_event_name === 'Stop').length, 2);
cleanup2();

// A subagent is a child session: its events reach its parent as the subagent's, never as a
// second session, and its own prompt is not a new turn of the parent.
const v1c = await plugin.server({ client: {}, directory: '/w' });
await v1c.event({ event: { type: 'session.created', properties: { info: { id: 'main' } } } });
await v1c['tool.execute.before']({ sessionID: 'main', callID: 't1', tool: 'task' }, { args: { description: 'explore' } });
await v1c.event({ event: { type: 'session.created', properties: { info: { id: 'kid', parentID: 'main' } } } });
await v1c['chat.message']({ sessionID: 'kid' });
await v1c['tool.execute.before']({ sessionID: 'kid', callID: 'k1', tool: 'read' }, { args: { filePath: '/w/a.ts' } });
await v1c.event({ event: { type: 'session.idle', properties: { sessionID: 'kid' } } });
await v1c.event({ event: { type: 'session.deleted', properties: { info: { id: 'kid' } } } });
await v1c['tool.execute.after']({ sessionID: 'main', callID: 't1', tool: 'task' });
await v1c.event({ event: { type: 'session.idle', properties: { sessionID: 'main' } } });
const withChild = (await untilRecords(18)).slice(11);
assert.deepEqual(withChild.map(e => [e.hook_event_name, e.session_id, e.agent_id ?? null]), [
  ['SessionStart', 'main', null],
  ['PreToolUse', 'main', null],
  ['SubagentStart', 'main', 'kid'],
  ['PreToolUse', 'main', 'kid'],
  ['SubagentStop', 'main', 'kid'],
  ['PostToolUse', 'main', null],
  ['Stop', 'main', null],
]);

// The deep memory's context: OpenCode 2's prompt goes to the relay, and what it printed goes into
// the system prompt of that session's model calls, and no other session's.
const hooks3 = {};
const cleanup3 = await plugin.setup({
  location: { directory: '/w' },
  event: { async *subscribe() {} },
  session: { async hook(name, callback) { hooks3[name] = callback; } },
  tool: { async hook() {} },
});
await hooks3.prompt({ sessionID: 'mem', prompt: { text: 'fix the migration', files: [] } });
const prompted = (await untilRecords(19)).at(-1);
assert.equal(prompted.hook_event_name, 'UserPromptSubmit');
assert.equal(prompted.prompt, 'fix the migration');
const call = { sessionID: 'mem', system: [] };
await hooks3.context(call);
assert.deepEqual(call.system, [{ type: 'text', text: 'a pitfall' }]);
const other = { sessionID: 'elsewhere', system: [] };
await hooks3.context(other);
assert.deepEqual(other.system, []);
cleanup3();
