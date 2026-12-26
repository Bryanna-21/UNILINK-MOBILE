// Run with:  npm run test:utils
import test from 'node:test';
import assert from 'node:assert/strict';
import { isUnreadRow, otherParticipantId, profileName, rowTitle, chatMenuOptions, type ListConversation } from '../chatList.ts';

const direct: ListConversation = { _id: 'c1', type: 'direct', participantIds: ['me', 'amina'] };

test('a row is unread when messages are waiting or it was marked unread', () => {
  assert.equal(isUnreadRow({ unreadCount: 0 }), false);
  assert.equal(isUnreadRow({}), false);
  assert.equal(isUnreadRow({ unreadCount: 3 }), true);
  assert.equal(isUnreadRow({ unreadCount: 0, markedUnread: true }), true);
});

test('who the other person is', () => {
  assert.equal(otherParticipantId(direct, 'me'), 'amina');
  assert.equal(otherParticipantId({ participantIds: ['me'] }, 'me'), 'me', 'a chat with yourself');
});

test('your private nickname wins over their name', () => {
  assert.equal(profileName({ name: 'Amina Otieno', nickname: 'Mum' }), 'Mum');
  assert.equal(profileName({ name: 'Amina Otieno', nickname: '  ' }), 'Amina Otieno');
  assert.equal(profileName({ name: 'Amina Otieno', nickname: null }), 'Amina Otieno');
  assert.equal(profileName(undefined), '');
});

test('row titles: nickname or name for a person, the title for a group, Saved Messages for yourself', () => {
  const profiles = { amina: { id: 'amina', name: 'Amina Otieno', nickname: 'Mum' } };
  assert.equal(rowTitle(direct, 'me', profiles), 'Mum');
  assert.equal(rowTitle(direct, 'me', {}), '...');
  assert.equal(rowTitle({ ...direct, type: 'group', title: 'Study group' }, 'me', profiles), 'Study group');
  assert.equal(rowTitle({ ...direct, type: 'course' }, 'me', profiles), 'Untitled');
  assert.equal(rowTitle({ ...direct, type: 'self' }, 'me', profiles), 'Saved Messages');
});

test('the menu for a one-to-one chat has everything asked for', () => {
  assert.deepEqual(chatMenuOptions(direct).map((o) => o.id), ['pin', 'mute', 'read', 'nickname', 'block', 'delete']);
});

test('the menu for a group or course chat has no nickname or block', () => {
  assert.deepEqual(chatMenuOptions({ ...direct, type: 'group' }).map((o) => o.id), ['pin', 'mute', 'read', 'delete']);
  assert.deepEqual(chatMenuOptions({ ...direct, type: 'course' }).map((o) => o.id), ['pin', 'mute', 'read', 'delete']);
});

test('menu labels follow the current state', () => {
  const labels = (c: ListConversation, nick?: string | null) => Object.fromEntries(chatMenuOptions(c, nick).map((o) => [o.id, o.label]));
  assert.deepEqual(labels(direct), { pin: 'Pin chat', mute: 'Mute notifications', read: 'Mark as unread', nickname: 'Set nickname', block: 'Block', delete: 'Delete chat' });
  const on = labels({ ...direct, isPinned: true, isMuted: true, unreadCount: 2, blockedByMe: true }, 'Mum');
  assert.deepEqual(on, { pin: 'Unpin chat', mute: 'Unmute notifications', read: 'Mark as read', nickname: 'Edit nickname', block: 'Unblock', delete: 'Delete chat' });
  assert.equal(labels({ ...direct, markedUnread: true }).read, 'Mark as read');
});

test('blocking and deleting are marked as serious; unblocking is not', () => {
  const byId = (c: ListConversation) => Object.fromEntries(chatMenuOptions(c).map((o) => [o.id, !!o.destructive]));
  assert.equal(byId(direct).block, true);
  assert.equal(byId(direct).delete, true);
  assert.equal(byId({ ...direct, blockedByMe: true }).block, false);
  assert.equal(byId(direct).pin, false);
});
