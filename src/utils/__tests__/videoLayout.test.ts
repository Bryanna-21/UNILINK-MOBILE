// Run with:  npm run test:utils
import test from 'node:test';
import assert from 'node:assert/strict';
import { aspectFromSize, clampAspect, videoBox, MIN_ASPECT, MAX_ASPECT } from '../videoLayout.ts';

test('the shape of a video from its recorded size', () => {
  assert.equal(aspectFromSize(1920, 1080), 1920 / 1080);
  assert.equal(aspectFromSize(1080, 1920), 1080 / 1920);
  for (const bad of [[0, 100], [100, 0], [-1, 5], [undefined, 5], [5, null], [NaN, 5], ['x' as any, 5]]) assert.equal(aspectFromSize(bad[0] as any, bad[1] as any), null, String(bad));
});

test('a shape is kept inside sensible limits', () => {
  assert.equal(clampAspect(9 / 16), MIN_ASPECT);
  assert.equal(clampAspect(0.1), MIN_ASPECT, 'a very tall video is not allowed to make a taller box');
  assert.equal(clampAspect(5), MAX_ASPECT, 'a very wide one becomes letterboxed, not a thin strip');
  assert.equal(clampAspect(16 / 9), 16 / 9);
  assert.equal(clampAspect(1), 1);
});

test('a video of known shape gets a shaped box no taller than 70% of the screen', () => {
  const box = videoBox(9 / 16, 260, 800);
  assert.deepEqual(box, { kind: 'shaped', aspectRatio: 9 / 16, maxHeight: 560 });
  assert.deepEqual(videoBox(16 / 9, 260, 800), { kind: 'shaped', aspectRatio: 16 / 9, maxHeight: 560 });
});

test('a video of unknown shape keeps the old fixed height, so older posts look as before', () => {
  for (const unknown of [null, undefined, 0, -3, NaN]) assert.deepEqual(videoBox(unknown as any, 260, 800), { kind: 'fixed', height: 260 });
});
