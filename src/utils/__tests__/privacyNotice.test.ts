// Run with:  npm run test:utils
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePrivacyNotice } from '../legalUi.ts';

// The exact shape the server sends: the text is nested inside `notice`.
const serverShape = {
  type: 'privacy',
  version: '1.1',
  effectiveDate: '2026-11-22',
  reviewStatus: 'draft',
  complete: false,
  openItems: ['contact email for privacy questions and rights requests'],
  notice: {
    title: 'UniLink Privacy Notice',
    intro: 'This notice explains things.',
    sections: [
      { id: 'who', number: 1, title: 'Who is responsible', blocks: [{ p: 'We run UniLink.' }, { ul: ['Contact: a@b.c', 'Address: x'] }] },
      { id: 'collect', number: 2, title: 'What we collect', blocks: [{ p: 'Your name.' }] },
    ],
  },
};

test('the real server shape is unwrapped, so the prompt has sections to draw', () => {
  const n = normalizePrivacyNotice(serverShape);
  assert.equal(n.version, '1.1');
  assert.equal(n.effectiveDate, '2026-11-22');
  assert.equal(n.intro, 'This notice explains things.');
  assert.equal(n.sections.length, 2);
  assert.deepEqual(n.sections[0].blocks, [{ p: 'We run UniLink.' }, { ul: ['Contact: a@b.c', 'Address: x'] }]);
  assert.equal(n.isDraft, true);
  assert.deepEqual(n.missing, ['contact email for privacy questions and rights requests']);
});

test('a reviewed notice is not a draft', () => {
  assert.equal(normalizePrivacyNotice({ ...serverShape, reviewStatus: 'reviewed' }).isDraft, false);
});

test('a flat shape (text at the top level) still works', () => {
  const n = normalizePrivacyNotice({ version: '2', effectiveDate: '2027-01-01', sections: serverShape.notice.sections });
  assert.equal(n.sections.length, 2);
  assert.equal(n.version, '2');
});

test('anything malformed becomes an empty notice and never throws', () => {
  for (const raw of [null, undefined, 'x', 5, [], {}, { notice: 'x' }, { notice: { sections: 'x' } }, { notice: { sections: [null, 3, 'a'] } }]) {
    const n = normalizePrivacyNotice(raw);
    assert.deepEqual(n.sections, []);
  }
});

test('bad blocks and bad list items are dropped, good ones kept', () => {
  const n = normalizePrivacyNotice({ notice: { sections: [{ id: 'a', title: 'T', blocks: [null, { p: 5 }, { x: 1 }, { ul: ['ok', 7, null] }, { p: 'fine' }] }] } });
  assert.deepEqual(n.sections[0].blocks, [{ ul: ['ok'] }, { p: 'fine' }]);
  assert.equal(n.sections[0].number, 1);
});
