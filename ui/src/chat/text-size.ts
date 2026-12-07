import { tk } from "../i18n";

export type ChatTextSize = "small" | "medium" | "large";

export const CHAT_TEXT_SIZE_KEY = "vults.chat.textSize";
export const DEFAULT_CHAT_TEXT_SIZE: ChatTextSize = "medium";
export const UI_PREFS_CHANNEL = "vults-ui-prefs";

export const CHAT_TEXT_SIZES: readonly { value: ChatTextSize; label: string }[] = [
  { value: "small", label: tk("Small") },
  { value: "medium", label: tk("Medium") },
  { value: "large", label: tk("Large") },
];

export function normalizeChatTextSize(raw: unknown): ChatTextSize {
  return raw === "small" || raw === "medium" || raw === "large" ? raw : DEFAULT_CHAT_TEXT_SIZE;
}

export function readChatTextSize(): ChatTextSize {
  try {
    return normalizeChatTextSize(localStorage.getItem(CHAT_TEXT_SIZE_KEY));
  } catch {
    return DEFAULT_CHAT_TEXT_SIZE;
  }
}

export function applyChatTextSize(size: ChatTextSize = readChatTextSize()): ChatTextSize {
  const next = normalizeChatTextSize(size);
  if (typeof document !== "undefined" && document.documentElement?.dataset) {
    document.documentElement.dataset.chatTextSize = next;
  }
  return next;
}

export function saveChatTextSize(size: ChatTextSize): ChatTextSize {
  const next = applyChatTextSize(size);
  try {
    localStorage.setItem(CHAT_TEXT_SIZE_KEY, next);
  } catch {
    /* private mode or disabled storage: applied for this window */
  }
  if (typeof BroadcastChannel === "function") {
    try {
      const channel = new BroadcastChannel(UI_PREFS_CHANNEL);
      channel.postMessage({ type: "chat-text-size", size: next });
      channel.close();
    } catch {
      /* ignore channel errors in restricted contexts */
    }
  }
  return next;
}

export function watchChatTextSize(onChange?: (size: ChatTextSize) => void): () => void {
  let current = applyChatTextSize();
  const notify = (raw: unknown) => {
    const next = applyChatTextSize(normalizeChatTextSize(raw));
    if (next !== current) {
      current = next;
      onChange?.(next);
    }
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== CHAT_TEXT_SIZE_KEY && event.key !== null) return;
    notify(event.newValue);
  };
  const win = typeof window !== "undefined" ? window : undefined;
  win?.addEventListener?.("storage", onStorage);

  let channel: BroadcastChannel | null = null;
  const onMessage = (event: MessageEvent<{ type?: unknown; size?: unknown }>) => {
    if (event.data?.type !== "chat-text-size") return;
    notify(event.data.size);
  };
  if (typeof BroadcastChannel === "function") {
    try {
      channel = new BroadcastChannel(UI_PREFS_CHANNEL);
      channel.addEventListener("message", onMessage);
      (channel as unknown as { unref?: () => void }).unref?.();
    } catch {
      channel = null;
    }
  }

  return () => {
    win?.removeEventListener?.("storage", onStorage);
    if (channel) {
      channel.removeEventListener("message", onMessage);
      channel.close();
    }
  };
}
