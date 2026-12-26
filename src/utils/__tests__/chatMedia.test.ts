// Run with:  npm run test:utils
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ATTACHMENT_BYTES, fileKind, isAllowedType, attachmentLabel, formatFileSize, checkAttachment, fromImageAsset, fromDocumentAsset,
} from '../chatMedia.ts';

test('what kind of file it is', () => {
  assert.equal(fileKind('image/png'), 'image');
  assert.equal(fileKind('IMAGE/JPEG'), 'image');
  assert.equal(fileKind('video/mp4'), 'video');
  assert.equal(fileKind('application/pdf'), 'document');
  assert.equal(fileKind(undefined), 'document');
  assert.deepEqual(['image', 'video', 'document'].map((k) => attachmentLabel(k as any)), ['Photo', 'Video', 'Document']);
});

test('only photos, videos, PDFs and Word files are allowed (the same list as the server)', () => {
  for (const ok of ['image/jpeg', 'video/mp4', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']) assert.equal(isAllowedType(ok), true, ok);
  for (const no of ['application/zip', 'application/x-msdownload', 'text/html', 'application/vnd.android.package-archive', '', undefined, null]) assert.equal(isAllowedType(no as any), false, String(no));
});

test('file sizes read naturally', () => {
  assert.equal(formatFileSize(0), '');
  assert.equal(formatFileSize(undefined), '');
  assert.equal(formatFileSize(500), '500 B');
  assert.equal(formatFileSize(2048), '2 KB');
  assert.equal(formatFileSize(1.5 * 1024 * 1024), '1.5 MB');
  assert.equal(formatFileSize(24 * 1024 * 1024), '24 MB');
});

test('a file is checked before any upload starts', () => {
  assert.equal(checkAttachment({ type: 'image/png', size: 1000 }), null);
  assert.equal(checkAttachment({ type: 'image/png', size: null }), null, 'an unknown size is left to the server');
  assert.equal(checkAttachment({ type: 'image/png', size: MAX_ATTACHMENT_BYTES }), null);
  assert.match(checkAttachment({ type: 'video/mp4', size: MAX_ATTACHMENT_BYTES + 1 }) || '', /too large/);
  assert.match(checkAttachment({ type: 'application/zip', size: 10 }) || '', /cannot be sent/);
});

test('photo picker results become one shape, with sensible fallbacks', () => {
  assert.deepEqual(fromImageAsset({ uri: 'file:///a/IMG_1.jpg', fileName: 'IMG_1.jpg', mimeType: 'image/jpeg', fileSize: 10 }), { uri: 'file:///a/IMG_1.jpg', name: 'IMG_1.jpg', type: 'image/jpeg', size: 10 });
  assert.equal(fromImageAsset({ uri: 'file:///a/b/c%20d.png' }).name, 'c d.png');
  assert.equal(fromImageAsset({ uri: 'file:///a/b/' }).name, 'photo.jpg');
  assert.deepEqual([fromImageAsset({ uri: 'file:///x', type: 'video' }).type, fromImageAsset({ uri: 'file:///x', type: 'video' }).name], ['video/mp4', 'x']);
  assert.equal(fromImageAsset({ uri: 'file:///a/' + 'n'.repeat(300) + '.jpg' }).name.length, 100);
});

test('document picker results become one shape', () => {
  assert.deepEqual(fromDocumentAsset({ uri: 'file:///d/notes.pdf', name: 'notes.pdf', mimeType: 'application/pdf', size: 99 }), { uri: 'file:///d/notes.pdf', name: 'notes.pdf', type: 'application/pdf', size: 99 });
  assert.equal(fromDocumentAsset({ uri: 'file:///d/', mimeType: null }).type, 'application/octet-stream');
  assert.equal(fromDocumentAsset({ uri: 'file:///d/' }).name, 'document');
});

import { resizedImageUrl } from '../chatMedia.ts';

test('chat photos are shrunk for the bubble to save data, but only when that is safe', () => {
  assert.equal(
    resizedImageUrl('https://res.cloudinary.com/demo/image/upload/v1700000000/unilink/chat/abc.jpg', 480),
    'https://res.cloudinary.com/demo/image/upload/w_480,q_auto,f_auto/v1700000000/unilink/chat/abc.jpg'
  );
  assert.equal(resizedImageUrl('https://res.cloudinary.com/demo/image/upload/w_100/v1/a.jpg', 480), 'https://res.cloudinary.com/demo/image/upload/w_100/v1/a.jpg', 'already transformed: left alone');
  assert.equal(resizedImageUrl('https://res.cloudinary.com/demo/video/upload/v1/a.mp4', 480), 'https://res.cloudinary.com/demo/video/upload/v1/a.mp4', 'not a photo');
  assert.equal(resizedImageUrl('https://example.com/image/upload/v1/a.jpg', 480), 'https://example.com/image/upload/v1/a.jpg', 'another host');
  assert.equal(resizedImageUrl('http://res.cloudinary.com/demo/image/upload/v1/a.jpg', 480), 'http://res.cloudinary.com/demo/image/upload/v1/a.jpg', 'not https');
  assert.equal(resizedImageUrl(undefined, 480), '');
  assert.equal(resizedImageUrl(null, 480), '');
});
