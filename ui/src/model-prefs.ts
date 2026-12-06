// The models a person hid from the chat's picker, starred or added by id (Settings → Agents and the
// picker itself), by engine: `engine:model`. Kept on this computer; every window reads the same lists,
// and a change in one reaches the others through the `storage` event.

export const HIDDEN_MODELS_KEY = "vults.chat.hidden-models";
export const FAVORITE_MODELS_KEY = "vults.chat.favorite-models";

function read(key: string, cap: number): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((x): x is string => typeof x === "string").slice(0, cap) : []);
  } catch {
    return new Set();
  }
}

function write(key: string, all: Set<string>): void {
  try { localStorage.setItem(key, JSON.stringify([...all])); } catch { /* private mode: this window only */ }
}

export const readHiddenModels = (): Set<string> => read(HIDDEN_MODELS_KEY, 500);
export const readFavorites = (): Set<string> => read(FAVORITE_MODELS_KEY, 100);
export const saveFavorites = (favorites: Set<string>): void => write(FAVORITE_MODELS_KEY, favorites);

/** Hides or shows models of one engine in the picker, all in one write. */
export function setModelsHidden(engine: string, models: string[], hidden: boolean): Set<string> {
  const all = readHiddenModels();
  for (const model of models) {
    if (hidden) all.add(`${engine}:${model}`);
    else all.delete(`${engine}:${model}`);
  }
  write(HIDDEN_MODELS_KEY, all);
  return all;
}

export const setModelHidden = (engine: string, model: string, hidden: boolean): Set<string> => setModelsHidden(engine, [model], hidden);

export function setModelFavorite(engine: string, model: string, favorite: boolean): Set<string> {
  const all = readFavorites();
  if (favorite) all.add(`${engine}:${model}`);
  else all.delete(`${engine}:${model}`);
  saveFavorites(all);
  return all;
}

export const CUSTOM_MODELS_KEY = "vults.chat.custom-models";

/** A model id its CLI could run: the same rule the chat keeps (`valid_model` in crates/chat). */
export const validModelId = (id: string): boolean => /^[A-Za-z0-9][A-Za-z0-9._:/[\]@-]{0,99}$/.test(id);

/** Models a person added by id for one engine, beyond what its CLI lists. */
export function readCustomModels(engine: string): string[] {
  return [...read(CUSTOM_MODELS_KEY, 200)].filter((k) => k.startsWith(`${engine}:`)).map((k) => k.slice(engine.length + 1));
}

export function setCustomModel(engine: string, model: string, on: boolean): void {
  const all = read(CUSTOM_MODELS_KEY, 200);
  if (on) all.add(`${engine}:${model}`);
  else all.delete(`${engine}:${model}`);
  write(CUSTOM_MODELS_KEY, all);
}
