// Run with:  npm run test:utils
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOutbox, type OutboxItem } from '../outbox.ts';

// A fake server: each call is answered from a script, in order. 'ok' stores the message; 'offline' fails temporarily;
// 'refuse' fails for good.
const rig = (script: Array<'ok' | 'offline' | 'refuse'>) => {
  const log: Array<{ localId: string; text: string; attempt: number }> = [];
  const stored: OutboxItem[] = [];
  let calls = 0;
  const outbox = createOutbox({
    send: async (item) => {
      calls += 1;
      log.push({ localId: item.localId, text: item.text, attempt: calls });
      await Promise.resolve();
      const step = script.shift() ?? 'ok';
      if (step === 'offline') throw Object.assign(new Error('Network Error'), { temporary: true });
      if (step === 'refuse') throw Object.assign(new Error('blocked'), { temporary: false, message: 'You cannot send messages here.' });
      stored.push(item);
      return { _id: `srv-${stored.length}` };
    },
    isTemporary: (e: any) => !!e?.temporary,
    describeError: (e: any) => e?.message,
    now: () => '2026-12-20T10:00:00Z',
    makeId: (() => { let n = 0; return () => `id-${(n += 1)}`; })(),
  });
  return { outbox, log, stored };
};
const settle = () => new Promise((r) => setTimeout(r, 5));

test('a message goes out, leaves the outbox, and is remembered until the chat loads it', async () => {
  const { outbox, stored } = rig(['ok']);
  outbox.enqueue('conv1', 'hello');
  await settle();
  assert.equal(stored.length, 1);
  assert.deepEqual(outbox.getSnapshot().items, []);
  assert.equal(outbox.getSnapshot().sent.length, 1);
  assert.equal(outbox.getSnapshot().sent[0].conversationId, 'conv1');
  outbox.prune('conv1', ['srv-1']);
  assert.deepEqual(outbox.getSnapshot().sent, []);
});

test('prune only forgets what the chat has really loaded, and only for that conversation', async () => {
  const { outbox } = rig(['ok', 'ok']);
  outbox.enqueue('conv1', 'a');
  outbox.enqueue('conv2', 'b');
  await settle();
  outbox.prune('conv1', ['something-else']);
  assert.equal(outbox.getSnapshot().sent.length, 2);
  outbox.prune('conv2', ['srv-1', 'srv-2']);
  assert.deepEqual(outbox.getSnapshot().sent.map((s) => s.conversationId), ['conv1']);
});

test('offline: the message waits, keeps its id, and goes out when flush runs again', async () => {
  const { outbox, log, stored } = rig(['offline', 'ok']);
  const id = outbox.enqueue('conv1', 'hi');
  await settle();
  assert.equal(stored.length, 0);
  let item = outbox.getSnapshot().items[0];
  assert.deepEqual([item.status, item.autoRetry], ['failed', true]);
  assert.equal(outbox.hasWaiting(), true);
  await outbox.flush(); // "the connection came back"
  assert.equal(stored.length, 1);
  assert.deepEqual(outbox.getSnapshot().items, []);
  assert.deepEqual(log.map((l) => l.localId), [id, id], 'the same id on every attempt');
  assert.equal(outbox.hasWaiting(), false);
});

test('order is kept: nothing behind a waiting message is sent before it', async () => {
  const { outbox, log } = rig(['offline']);
  outbox.enqueue('conv1', 'first');
  outbox.enqueue('conv1', 'second');
  outbox.enqueue('conv1', 'third');
  await settle();
  assert.deepEqual(log.map((l) => l.text), ['first'], 'only the first was tried while offline');
  await outbox.flush();
  assert.deepEqual(log.map((l) => l.text), ['first', 'first', 'second', 'third']);
  assert.deepEqual(outbox.getSnapshot().items, []);
});

test('a message the server refuses is marked failed, does not hold up the others, and is not retried by itself', async () => {
  const { outbox, log, stored } = rig(['refuse', 'ok', 'ok']);
  outbox.enqueue('conv1', 'blocked one');
  outbox.enqueue('conv1', 'fine one');
  await settle();
  assert.deepEqual(stored.map((s) => s.text), ['fine one']);
  const failed = outbox.getSnapshot().items;
  assert.equal(failed.length, 1);
  assert.deepEqual([failed[0].status, failed[0].autoRetry, failed[0].error], ['failed', false, 'You cannot send messages here.']);
  assert.equal(outbox.hasWaiting(), false);
  await outbox.flush();
  assert.equal(log.filter((l) => l.text === 'blocked one').length, 1, 'no automatic second attempt');
  outbox.retry(failed[0].localId);
  await settle();
  assert.deepEqual(stored.map((s) => s.text), ['fine one', 'blocked one']);
});

test('calling flush many times at once never sends a message twice', async () => {
  const { outbox, log } = rig(['ok']);
  outbox.enqueue('conv1', 'only once');
  await Promise.all([outbox.flush(), outbox.flush(), outbox.flush()]);
  await settle();
  assert.equal(log.length, 1);
});

test('a message written while another is being sent goes out in the same run, in order', async () => {
  const { outbox, log } = rig(['ok', 'ok', 'ok']);
  outbox.enqueue('conv1', 'one');
  outbox.enqueue('conv1', 'two');
  outbox.enqueue('conv1', 'three');
  await settle();
  assert.deepEqual(log.map((l) => l.text), ['one', 'two', 'three']);
});

test('discard removes a message; subscribers are told about every change and snapshots change identity', async () => {
  const { outbox } = rig(['offline']);
  let told = 0;
  const unsubscribe = outbox.subscribe(() => { told += 1; });
  const before = outbox.getSnapshot();
  const id = outbox.enqueue('conv1', 'bye');
  await settle();
  assert.ok(told >= 2);
  assert.notEqual(outbox.getSnapshot(), before);
  outbox.discard(id);
  assert.deepEqual(outbox.getSnapshot().items, []);
  const count = told;
  unsubscribe();
  outbox.enqueue('conv1', 'after unsubscribe');
  assert.equal(told, count);
});

test('an attachment travels with its message through every attempt', async () => {
  const seen: Array<OutboxItem['attachment']> = [];
  const outbox = createOutbox({
    send: async (item) => {
      seen.push(item.attachment);
      if (seen.length === 1) throw Object.assign(new Error('Network Error'), { temporary: true });
      return { _id: 'srv-1' };
    },
    isTemporary: (e: any) => !!e?.temporary,
    makeId: () => 'id-1',
  });
  const file = { uri: 'file:///a/pic.jpg', name: 'pic.jpg', type: 'image/jpeg', size: 1234 };
  outbox.enqueue('conv1', 'a caption', file);
  await settle();
  await outbox.flush();
  assert.deepEqual(seen, [file, file], 'the same file on the retry');
  assert.deepEqual(outbox.getSnapshot().items, []);
  const plain = createOutbox({ send: async () => ({ _id: 'x' }), isTemporary: () => false });
  plain.enqueue('conv1', 'no file');
  assert.equal('attachment' in plain.getSnapshot().items[0], false);
});
