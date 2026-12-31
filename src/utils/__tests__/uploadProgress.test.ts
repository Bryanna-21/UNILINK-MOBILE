// Run with:  npm run test:utils
import test from 'node:test';
import assert from 'node:assert/strict';
import { progressPercent, buttonLabel, uploadNote } from '../uploadProgress.ts';

test('progress as a whole percent, never over 100', () => {
  assert.equal(progressPercent(0, 100), 0);
  assert.equal(progressPercent(50, 200), 25);
  assert.equal(progressPercent(1, 3), 33);
  assert.equal(progressPercent(300, 200), 100);
});

test('progress is unknown when the total is unknown', () => {
  for (const [l, t] of [[5, 0], [5, undefined], [5, null], [NaN, 10], [-1, 10]]) assert.equal(progressPercent(l as any, t as any), null, `${l}/${t}`);
});

test('the button shows the percentage, then says it is finishing', () => {
  assert.equal(buttonLabel(null), null);
  assert.equal(buttonLabel(0), '0%');
  assert.equal(buttonLabel(42), '42%');
  assert.equal(buttonLabel(100), 'Finishing…');
});

test('the note under the button follows the progress', () => {
  assert.match(uploadNote(null), /Uploading\. Attachments can take a minute/);
  assert.match(uploadNote(42), /Uploading 42%/);
  assert.match(uploadNote(100), /Almost done/);
});
