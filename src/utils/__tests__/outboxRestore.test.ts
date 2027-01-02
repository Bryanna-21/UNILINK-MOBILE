import test from 'node:test';
import assert from 'node:assert/strict';
import { createOutbox } from '../outbox.ts';

test('saved messages are put back and sent with their original ids', async () => {
  const ids: string[] = [];
  const box = createOutbox({ send: async (i) => { ids.push(i.localId); return { _id: 's1' }; }, isTemporary: () => true });
  box.replace([{ localId: 'local-1', conversationId: 'c', text: 'hi', status: 'failed', createdAt: '', autoRetry: true }]);
  await box.flush();
  assert.deepEqual(ids, ['local-1']);
  assert.equal(box.getSnapshot().items.length, 0);
});
