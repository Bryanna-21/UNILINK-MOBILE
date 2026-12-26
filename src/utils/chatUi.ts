// Pure helpers for the chat screen: no React, no network, so they are tested on their own (npm run test:utils).

export type DeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

// The dots under your own messages. Colour alone is never the only signal: the last message also shows the word.
export const STATUS_COLORS: Record<DeliveryStatus, string> = {
  sending: '#9CA3AF', // grey: on its way
  sent: '#F59E0B', // orange: the server has it
  delivered: '#3B82F6', // blue: their phone has it
  read: '#22C55E', // green: they opened the chat
  failed: '#EF4444', // red: not sent
};

export const STATUS_LABELS: Record<DeliveryStatus, string> = {
  sending: 'Sending…',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Not sent. Tap to retry',
};

// The reactions the server accepts (the same list as the backend).
export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '😡'];

export interface ChatReaction {
  userId: string;
  emoji: string;
}

export interface ChatMessage {
  _id: string;
  senderId: string;
  text: string;
  createdAt: string;
  senderName?: string;
  senderUsername?: string | null;
  status?: string;
  unsent?: boolean;
  editedAt?: string | null;
  fileUrl?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  fileSize?: number | null;
  localAttachment?: { uri: string; name: string; type: string; size?: number | null }; // a file still on this phone only
  reactions?: ChatReaction[];
  readBy?: string[];
  // Set only on a message that exists on this phone alone (still sending, or failed).
  pending?: 'sending' | 'failed';
  autoRetry?: boolean; // failed only because the connection is down: it will be sent again by itself
  pendingError?: string; // why the server refused it, when it did
}

export interface PendingMessage {
  localId: string;
  text: string;
  status: 'sending' | 'failed';
  createdAt: string;
  autoRetry?: boolean;
  error?: string;
  attachment?: { uri: string; name: string; type: string; size?: number | null };
}

export type MessageAction = 'react' | 'share' | 'edit' | 'unsend' | 'delete' | 'report';

export function normalizeStatus(raw: unknown): DeliveryStatus {
  return raw === 'delivered' || raw === 'read' ? raw : 'sent';
}

export function statusOf(message: Pick<ChatMessage, 'status' | 'pending'>): DeliveryStatus {
  return message.pending ?? normalizeStatus(message.status);
}

// Who to name above a message. Everyone gets their name and @username, you included. Your own messages that the server has
// not named yet (still sending) use the profile this phone already has; "You" is the last resort.
export function senderLabel(
  message: Pick<ChatMessage, 'senderId' | 'senderName' | 'senderUsername'>,
  me?: string,
  mine?: { name?: string | null; username?: string | null }
) {
  const isMe = !!me && message.senderId === me;
  if (isMe) {
    return {
      isMe,
      name: message.senderName?.trim() || mine?.name?.trim() || 'You',
      username: message.senderUsername || mine?.username || null,
    };
  }
  return { isMe, name: message.senderName?.trim() || 'Unknown user', username: message.senderUsername || null };
}

// The words next to the dot. A message waiting only for the connection says so, because that is good news.
export function statusLabel(message: Pick<ChatMessage, 'status' | 'pending' | 'autoRetry' | 'pendingError'>): string {
  const status = statusOf(message);
  if (status === 'failed' && message.autoRetry) return "Not sent. Will send when you're back online";
  if (status === 'failed' && message.pendingError) return `Not sent: ${message.pendingError}`;
  return STATUS_LABELS[status];
}

// Whether a failed send is worth trying again by itself: no answer at all (offline, timed out, server asleep) or a server that
// said "busy / try again". A refusal such as "you are blocked" is not temporary.
export function isTemporaryFailure(error: unknown): boolean {
  const response = (error as { response?: { status?: number } } | null | undefined)?.response;
  if (!response) return true;
  return [408, 425, 429, 502, 503, 504].includes(response.status ?? 0);
}

// One chip per emoji with how many people used it, and whether one of them is you.
export function groupReactions(reactions: ChatReaction[] | undefined, me?: string) {
  const order: string[] = [];
  const counts: Record<string, { count: number; mine: boolean }> = {};
  for (const r of reactions ?? []) {
    if (!r || typeof r.emoji !== 'string') continue;
    if (!counts[r.emoji]) {
      counts[r.emoji] = { count: 0, mine: false };
      order.push(r.emoji);
    }
    counts[r.emoji].count += 1;
    if (me && r.userId === me) counts[r.emoji].mine = true;
  }
  return order.map((emoji) => ({ emoji, count: counts[emoji].count, mine: counts[emoji].mine }));
}

export function myReaction(reactions: ChatReaction[] | undefined, me?: string): string | null {
  return (reactions ?? []).find((r) => !!me && r.userId === me)?.emoji ?? null;
}

// What the long-press menu offers for a message.
export function availableActions(
  message: Pick<ChatMessage, 'senderId' | 'unsent' | 'pending' | 'fileUrl'>,
  me?: string
): MessageAction[] {
  if (message.pending) return [];
  if (message.unsent) return ['delete'];
  const mine = !!me && message.senderId === me;
  if (!mine) return ['react', 'share', 'delete', 'report'];
  return message.fileUrl ? ['react', 'unsend', 'delete'] : ['react', 'share', 'edit', 'unsend', 'delete'];
}

// Server messages first (oldest to newest), then the ones still on this phone, which are always the newest.
// `sent` are messages the server accepted that the chat has not loaded yet; they bridge the gap so nothing blinks out.
export function mergeMessages(server: ChatMessage[], pending: PendingMessage[], me?: string, sent: ChatMessage[] = []): ChatMessage[] {
  const known = new Set(server.map((m) => m._id));
  const fresh = sent.filter((m) => !known.has(m._id));
  const local: ChatMessage[] = pending.map((p) => ({
    _id: p.localId,
    senderId: me ?? '',
    text: p.text,
    createdAt: p.createdAt,
    pending: p.status,
    autoRetry: p.autoRetry,
    pendingError: p.error,
    localAttachment: p.attachment,
  }));
  return [...server, ...fresh, ...local];
}

// Index of the newest message sent by `me`, or -1.
export function lastMineIndex(messages: Pick<ChatMessage, 'senderId'>[], me?: string): number {
  if (!me) return -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i].senderId === me) return i;
  return -1;
}
