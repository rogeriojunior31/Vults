// A stand-in for Tauri's runtime: commands answer from window.__demo.fixtures, events are pushed with __demo.emit.
(() => {
  const callbacks = new Map(); let next = 1; const listeners = new Map(); const missing = new Set();
  const label = location.pathname.includes("nest") ? "nest" : location.pathname.includes("settings") ? "settings" : "island";
  const demo = window.__demo = {
    fixtures: {}, missing, calls: [],
    emit(event, payload) { for (const [, l] of listeners) if (l.event === event) callbacks.get(l.handler)?.({ event, id: 0, payload }); },
  };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label }, currentWebview: { windowLabel: label, label } },
    transformCallback(cb, once) { const id = next++; callbacks.set(id, (v) => { if (once) callbacks.delete(id); return cb?.(v); }); return id; },
    unregisterCallback(id) { callbacks.delete(id); },
    convertFileSrc: (p) => p,
    async invoke(cmd, args = {}) {
      demo.calls.push(cmd);
      if (cmd === "plugin:event|listen") { const id = next++; listeners.set(id, { event: args.event, handler: args.handler }); return id; }
      if (cmd === "plugin:event|unlisten") { listeners.delete(args.eventId); return null; }
      if (cmd.startsWith("plugin:")) return null;
      const f = demo.fixtures[cmd];
      if (f === undefined) { missing.add(cmd); return structuredClone(demo.defaults?.[cmd] ?? null); }
      return typeof f === "function" ? f(args) : structuredClone(f); // a function may answer with a promise
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
})();
