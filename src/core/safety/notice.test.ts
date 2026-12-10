import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOTICE, NOTICE_VERSION, withNotice } from './notice.ts';

test('the notice says physio is self-built, uncertified, and does not replace a clinician (SF-2)', () => {
  assert.match(NOTICE, /self-built, uncertified diagnostic tool/);
  assert.match(NOTICE, /not cleared, approved or CE-marked/);
  assert.match(NOTICE, /do not replace a clinician/);
  assert.ok(Number.isInteger(NOTICE_VERSION) && NOTICE_VERSION >= 1);
});

test('withNotice puts the notice at the top of a report or export', () => {
  const out = withNotice('# Report\n\nGrip 30 kg.');
  assert.ok(out.startsWith(`> ${NOTICE}\n\n`));
  assert.ok(out.endsWith('# Report\n\nGrip 30 kg.'));
  // Once only, even when applied twice.
  assert.equal(withNotice(out), out);
});
