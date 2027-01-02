// The outbox: messages waiting to be sent, kept OUTSIDE any screen so they survive leaving the chat. Pure logic (no React, no
// network code of its own), so it is tested on its own: the real sending is passed in. Rules:
//  - messages leave in the order they were written, one at a time;
//  - if the connection is down (a temporary failure) the message stays and everything behind it waits, then it is tried again
//    by flush(), which the app calls when the connection returns, when it comes to the front, and every few seconds;
//  - if the server refuses a message for good (for example, you were blocked) it is marked failed, does not block the ones
//    behind it, and is only sent again if you tap retry;
//  - every message keeps the same id (clientId) for all its attempts, so the server can recognise a repeat and keep just one.

export interface OutboxItem {
  localId: string;
  conversationId: string;
  text: string; // the message, or the caption of an attachment
  attachment?: { uri: string; name: string; type: string; size?: number | null };
  status: 'sending' | 'failed';
  createdAt: string;
  autoRetry: boolean; // true while it is simply waiting for the connection
  error?: string; // why the server refused it, when it did
}

export interface SentRecord {
  conversationId: string;
  message: { _id: string; [key: string]: unknown };
}

export interface OutboxState {
  items: OutboxItem[];
  sent: SentRecord[]; // messages the server accepted that the chat has not loaded yet (so they do not blink out)
}

interface Deps {
  send: (item: OutboxItem) => Promise<{ _id: string } | undefined | null>;
  isTemporary: (error: unknown) => boolean;
  describeError?: (error: unknown) => string | undefined;
  now?: () => string;
  makeId?: () => string;
}

export function createOutbox(deps: Deps) {
  const now = deps.now ?? (() => new Date().toISOString());
  const makeId = deps.makeId ?? (() => `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  let state: OutboxState = { items: [], sent: [] };
  let flushing = false;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<OutboxState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const update = (localId: string, change: Partial<OutboxItem>) =>
    set({ items: state.items.map((i) => (i.localId === localId ? { ...i, ...change } : i)) });
  const needsSending = (i: OutboxItem) => i.status === 'sending' || (i.status === 'failed' && i.autoRetry);

  async function flush(): Promise<void> {
    if (flushing) return;
    flushing = true;
    try {
      for (;;) {
        const next = state.items.find(needsSending);
        if (!next) break;
        update(next.localId, { status: 'sending', error: undefined });
        try {
          const message = await deps.send(state.items.find((i) => i.localId === next.localId) ?? next);
          set({
            items: state.items.filter((i) => i.localId !== next.localId),
            sent: message ? [...state.sent, { conversationId: next.conversationId, message }] : state.sent,
          });
        } catch (error) {
          const temporary = deps.isTemporary(error);
          update(next.localId, { status: 'failed', autoRetry: temporary, error: temporary ? undefined : deps.describeError?.(error) });
          if (temporary) break; // still offline: stop here so order is kept, and try again later
        }
      }
    } finally {
      flushing = false;
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    enqueue(conversationId: string, text: string, attachment?: OutboxItem['attachment']): string {
      const item: OutboxItem = { localId: makeId(), conversationId, text, ...(attachment ? { attachment } : {}), status: 'sending', createdAt: now(), autoRetry: false };
      set({ items: [...state.items, item] });
      void flush();
      return item.localId;
    },
    retry(localId: string) {
      update(localId, { status: 'sending', autoRetry: false, error: undefined });
      void flush();
    },
    discard(localId: string) {
      set({ items: state.items.filter((i) => i.localId !== localId) });
    },
    // Forget sent records the chat has now loaded from the server.
    // Puts back messages saved before the app closed (or empties the queue when the account changes).
    replace(items: OutboxItem[]) {
      set({ items, sent: [] });
    },
    prune(conversationId: string, loadedIds: string[]) {
      if (!state.sent.some((s) => s.conversationId === conversationId)) return;
      const loaded = new Set(loadedIds);
      const keep = state.sent.filter((s) => s.conversationId !== conversationId || !loaded.has(s.message._id));
      if (keep.length !== state.sent.length) set({ sent: keep });
    },
    hasWaiting: () => state.items.some((i) => i.status === 'failed' && i.autoRetry),
    flush,
  };
}
