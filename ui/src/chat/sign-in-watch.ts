// After Sign in opened an engine's own login in a terminal, the chat reads the engines again until
// that one says signed in, so nobody has to press Check again. Vults never sees the login itself.
import type { ChatEngines } from "../bridge";

/** Reads every `every` ms, at most `tries` times; `done` gets the first reading where `engine` is
 *  signed in. Returns a stop: a new sign-in, or the chat moving to another machine, calls it. */
export function watchSignIn(read: () => Promise<ChatEngines>, engine: string, done: (engines: ChatEngines) => void, every = 4000, tries = 45): () => void {
  let left = tries;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = () => {
    if (left-- <= 0) return;
    void read().then(e => (e as Record<string, unknown>)[engine] === "signed-in" ? done(e) : schedule(), schedule);
  };
  const schedule = () => { timer = setTimeout(tick, every); };
  schedule();
  return () => { left = 0; clearTimeout(timer); };
}
