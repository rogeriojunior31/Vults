// The models a person hid from the chat's picker (Settings → Agents), by engine: `engine:model`.
// Kept on this computer beside the favorites; every window reads the same list, and a change in one
// reaches the others through the `storage` event.

export const HIDDEN_MODELS_KEY = "vults.chat.hidden-models";

export function readHiddenModels(): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(HIDDEN_MODELS_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((x): x is string => typeof x === "string").slice(0, 500) : []);
  } catch {
    return new Set();
  }
}

export function setModelHidden(engine: string, model: string, hidden: boolean): Set<string> {
  const all = readHiddenModels();
  if (hidden) all.add(`${engine}:${model}`);
  else all.delete(`${engine}:${model}`);
  try { localStorage.setItem(HIDDEN_MODELS_KEY, JSON.stringify([...all])); } catch { /* private mode: this window only */ }
  return all;
}
