// Pure helpers for the Messages list: what a row shows and what the long-press menu offers. Tested on their own.

export interface ListProfile {
  id: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  nickname?: string | null;
  role?: string;
}

export interface ListConversation {
  _id: string;
  type: 'direct' | 'course' | 'group' | 'self';
  participantIds: string[];
  title?: string;
  unreadCount?: number;
  markedUnread?: boolean;
  isPinned?: boolean;
  isMuted?: boolean;
  blockedByMe?: boolean;
  participantProfiles?: ListProfile[];
}

export type ChatMenuId = 'pin' | 'mute' | 'read' | 'nickname' | 'block' | 'delete';

export interface ChatMenuOption {
  id: ChatMenuId;
  label: string;
  hint?: string;
  destructive?: boolean;
}

// A row counts as unread when there are unread messages, or the person marked it unread themselves.
export const isUnreadRow = (c: Pick<ListConversation, 'unreadCount' | 'markedUnread'>): boolean => (c.unreadCount || 0) > 0 || !!c.markedUnread;

export function otherParticipantId(c: Pick<ListConversation, 'participantIds'>, me?: string): string | undefined {
  return c.participantIds.find((id) => id !== me) || c.participantIds[0];
}

// The name a person goes by in YOUR list: your private nickname first, then their name.
export function profileName(p?: Pick<ListProfile, 'name' | 'nickname'> | null): string {
  return (p?.nickname && p.nickname.trim()) || (p?.name && p.name.trim()) || '';
}

export function rowTitle(c: ListConversation, me: string | undefined, profiles: Record<string, ListProfile>): string {
  if (c.type === 'self') return 'Saved Messages';
  if (c.type === 'course' || c.type === 'group') return c.title || 'Untitled';
  const id = otherParticipantId(c, me);
  return (id && profileName(profiles[id])) || '...';
}

// The options of the long-press menu, in the order shown. Only what applies to this kind of chat.
export function chatMenuOptions(c: ListConversation, currentNickname?: string | null): ChatMenuOption[] {
  const options: ChatMenuOption[] = [
    { id: 'pin', label: c.isPinned ? 'Unpin chat' : 'Pin chat' },
    { id: 'mute', label: c.isMuted ? 'Unmute notifications' : 'Mute notifications' },
    { id: 'read', label: isUnreadRow(c) ? 'Mark as read' : 'Mark as unread' },
  ];
  if (c.type === 'direct') {
    options.push({ id: 'nickname', label: currentNickname ? 'Edit nickname' : 'Set nickname', hint: 'Only you see it' });
    options.push(
      c.blockedByMe
        ? { id: 'block', label: 'Unblock', hint: 'They can message you again' }
        : { id: 'block', label: 'Block', hint: 'You will not receive their messages', destructive: true }
    );
  }
  options.push({ id: 'delete', label: 'Delete chat', hint: 'Removes it for you only', destructive: true });
  return options;
}
