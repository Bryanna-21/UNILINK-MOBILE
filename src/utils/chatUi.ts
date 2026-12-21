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
  reactions?: ChatReaction[];
  readBy?: string[];
  // Set only on a message that exists on this phone alone (still sending, or failed).
  pending?: 'sending' | 'failed';
}

export interface PendingMessage {
  localId: string;
  text: string;
  status: 'sending' | 'failed';
  createdAt: string;
}

export type MessageAction = 'react' | 'share' | 'edit' | 'unsend' | 'delete' | 'report';

export function normalizeStatus(raw: unknown): DeliveryStatus {
  return raw === 'delivered' || raw === 'read' ? raw : 'sent';
}

export function statusOf(message: Pick<ChatMessage, 'status' | 'pending'>): DeliveryStatus {
  return message.pending ?? normalizeStatus(message.status);
}

export function senderLabel(message: Pick<ChatMessage, 'senderId' | 'senderName' | 'senderUsername'>, me?: string) {
  const isMe = !!me && message.senderId === me;
  return {
    isMe,
    name: isMe ? 'You' : message.senderName?.trim() || 'Unknown user',
    username: isMe ? null : message.senderUsername || null,
  };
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
export function mergeMessages(server: ChatMessage[], pending: PendingMessage[], me?: string): ChatMessage[] {
  const local: ChatMessage[] = pending.map((p) => ({
    _id: p.localId,
    senderId: me ?? '',
    text: p.text,
    createdAt: p.createdAt,
    pending: p.status,
  }));
  return [...server, ...local];
}

// Index of the newest message sent by `me`, or -1.
export function lastMineIndex(messages: Pick<ChatMessage, 'senderId'>[], me?: string): number {
  if (!me) return -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i].senderId === me) return i;
  return -1;
}
