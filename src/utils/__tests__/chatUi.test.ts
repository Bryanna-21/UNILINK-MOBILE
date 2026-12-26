// Run with:  npm run test:utils
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUS_COLORS,
  STATUS_LABELS,
  REACTION_EMOJIS,
  normalizeStatus,
  statusOf,
  senderLabel,
  groupReactions,
  myReaction,
  availableActions,
  mergeMessages,
  lastMineIndex,
  statusLabel,
  isTemporaryFailure,
} from '../chatUi.ts';

test('the dot colours are the ones asked for: red not sent, orange sent, blue delivered, green read', () => {
  assert.equal(STATUS_COLORS.failed, '#EF4444');
  assert.equal(STATUS_COLORS.sent, '#F59E0B');
  assert.equal(STATUS_COLORS.delivered, '#3B82F6');
  assert.equal(STATUS_COLORS.read, '#22C55E');
  assert.equal(new Set(Object.values(STATUS_COLORS)).size, 5, 'every state has its own colour');
  for (const k of Object.keys(STATUS_COLORS)) assert.ok(STATUS_LABELS[k as keyof typeof STATUS_LABELS], `label for ${k}`);
});

test('the reaction list matches the server', () => {
  assert.deepEqual(REACTION_EMOJIS, ['👍', '❤️', '😂', '😮', '😢', '😡']);
});

test('status: unknown or missing values count as sent; pending wins', () => {
  assert.equal(normalizeStatus('read'), 'read');
  assert.equal(normalizeStatus('delivered'), 'delivered');
  assert.equal(normalizeStatus(undefined), 'sent');
  assert.equal(normalizeStatus('weird'), 'sent');
  assert.equal(statusOf({ status: 'read', pending: 'failed' }), 'failed');
  assert.equal(statusOf({ status: 'delivered' }), 'delivered');
});

test('sender label: you, a named person with username, and an unknown sender', () => {
  assert.deepEqual(senderLabel({ senderId: 'me' }, 'me'), { isMe: true, name: 'You', username: null });
  assert.deepEqual(senderLabel({ senderId: 'x', senderName: 'Amina', senderUsername: 'amina_k' }, 'me'), { isMe: false, name: 'Amina', username: 'amina_k' });
  assert.deepEqual(senderLabel({ senderId: 'x' }, 'me'), { isMe: false, name: 'Unknown user', username: null });
  assert.deepEqual(senderLabel({ senderId: 'x', senderName: '   ', senderUsername: null }, 'me').name, 'Unknown user');
});

test('reactions are grouped per emoji with a count and whether you used it', () => {
  const r = [
    { userId: 'a', emoji: '👍' },
    { userId: 'me', emoji: '❤️' },
    { userId: 'b', emoji: '👍' },
  ];
  assert.deepEqual(groupReactions(r, 'me'), [
    { emoji: '👍', count: 2, mine: false },
    { emoji: '❤️', count: 1, mine: true },
  ]);
  assert.deepEqual(groupReactions(undefined, 'me'), []);
  assert.deepEqual(groupReactions([null as any, { userId: 'a', emoji: 5 as any }], 'me'), []);
  assert.equal(myReaction(r, 'me'), '❤️');
  assert.equal(myReaction(r, 'zzz'), null);
  assert.equal(myReaction(undefined, 'me'), null);
});

test('what the long-press menu offers', () => {
  assert.deepEqual(availableActions({ senderId: 'me' }, 'me'), ['react', 'share', 'edit', 'unsend', 'delete']);
  assert.deepEqual(availableActions({ senderId: 'x' }, 'me'), ['react', 'share', 'delete', 'report']);
  assert.deepEqual(availableActions({ senderId: 'me', fileUrl: 'http://f' }, 'me'), ['react', 'unsend', 'delete'], 'files cannot be edited');
  assert.deepEqual(availableActions({ senderId: 'me', unsent: true }, 'me'), ['delete'], 'an unsent message can only be removed from your own view');
  assert.deepEqual(availableActions({ senderId: 'x', unsent: true }, 'me'), ['delete']);
  assert.deepEqual(availableActions({ senderId: 'me', pending: 'failed' }, 'me'), []);
});

test('messages still on this phone are shown last, as yours', () => {
  const server = [{ _id: '1', senderId: 'x', text: 'hi', createdAt: 't1' }];
  const merged = mergeMessages(server, [{ localId: 'local-1', text: 'sending…', status: 'sending', createdAt: 't2' }], 'me');
  assert.equal(merged.length, 2);
  assert.equal(merged[1]._id, 'local-1');
  assert.equal(merged[1].senderId, 'me');
  assert.equal(merged[1].pending, 'sending');
  assert.deepEqual(mergeMessages(server, [], 'me'), server);
});

test('the newest message you sent', () => {
  const list = [{ senderId: 'me' }, { senderId: 'x' }, { senderId: 'me' }, { senderId: 'x' }];
  assert.equal(lastMineIndex(list, 'me'), 2);
  assert.equal(lastMineIndex(list, 'nobody'), -1);
  assert.equal(lastMineIndex([], 'me'), -1);
  assert.equal(lastMineIndex(list, undefined), -1);
});

test('the heart keeps its invisible variation selector, because the server compares the exact characters', () => {
  assert.deepEqual([...REACTION_EMOJIS[1]].map((c) => c.codePointAt(0)), [0x2764, 0xfe0f]);
});

test('your own messages show your name and @username too, falling back to what this phone knows, then to "You"', () => {
  const mine = { name: 'Emmanuel Kiprotich', username: 'emma' };
  assert.deepEqual(senderLabel({ senderId: 'me', senderName: 'Emmanuel Kiprotich', senderUsername: 'emma' }, 'me'), { isMe: true, name: 'Emmanuel Kiprotich', username: 'emma' });
  assert.deepEqual(senderLabel({ senderId: 'me' }, 'me', mine), { isMe: true, name: 'Emmanuel Kiprotich', username: 'emma' }, 'a message still sending uses the local profile');
  assert.deepEqual(senderLabel({ senderId: 'me' }, 'me'), { isMe: true, name: 'You', username: null });
  assert.deepEqual(senderLabel({ senderId: 'x', senderName: 'Amina', senderUsername: 'amina_k' }, 'me', mine), { isMe: false, name: 'Amina', username: 'amina_k' }, 'other people never borrow your profile');
});

test('the words next to the dot', () => {
  assert.equal(statusLabel({ pending: 'failed', autoRetry: true }), "Not sent. Will send when you're back online");
  assert.equal(statusLabel({ pending: 'failed', pendingError: "You can't send messages in this conversation." }), "Not sent: You can't send messages in this conversation.");
  assert.equal(statusLabel({ pending: 'failed' }), 'Not sent. Tap to retry');
  assert.equal(statusLabel({ pending: 'sending' }), 'Sending…');
  assert.equal(statusLabel({ status: 'read' }), 'Read');
});

test('which failures are worth retrying by themselves', () => {
  assert.equal(isTemporaryFailure(new Error('Network Error')), true, 'no answer at all');
  assert.equal(isTemporaryFailure(undefined), true);
  for (const status of [408, 425, 429, 502, 503, 504]) assert.equal(isTemporaryFailure({ response: { status } }), true, String(status));
  for (const status of [400, 401, 403, 404, 413, 422, 500]) assert.equal(isTemporaryFailure({ response: { status } }), false, String(status));
});

test('messages the server accepted but the chat has not loaded yet bridge the gap, without duplicating', () => {
  const server = [{ _id: 's1', senderId: 'x', text: 'hi', createdAt: 't1' }];
  const sent = [
    { _id: 's1', senderId: 'x', text: 'hi', createdAt: 't1' },
    { _id: 's2', senderId: 'me', text: 'just sent', createdAt: 't2' },
  ];
  const merged = mergeMessages(server, [{ localId: 'local-9', text: 'waiting', status: 'failed', createdAt: 't3', autoRetry: true }], 'me', sent);
  assert.deepEqual(merged.map((m) => m._id), ['s1', 's2', 'local-9']);
  assert.equal(merged[2].autoRetry, true);
});

test('a photo or document still on this phone is carried into the message list', () => {
  const file = { uri: 'file:///a/pic.jpg', name: 'pic.jpg', type: 'image/jpeg', size: 10 };
  const merged = mergeMessages([], [{ localId: 'local-1', text: 'caption', status: 'sending', createdAt: 't', attachment: file }], 'me');
  assert.deepEqual(merged[0].localAttachment, file);
  assert.equal(merged[0].text, 'caption');
  assert.equal(merged[0].pending, 'sending');
});
