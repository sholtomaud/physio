import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phq9Item9 } from './phq9-item9.ts';

test('PHQ-9 item 9 above 0 raises a crisis flag with crisis resources', () => {
  for (const score of [1, 2, 3]) {
    const f = phq9Item9.check({ phq9Item9: score });
    assert.ok(f);
    assert.equal(f.urgency, 'crisis');
    assert.match(f.message, /emergency number/);
    assert.match(f.message, /findahelpline\.com/);
    assert.deepEqual(f.cite, ['Kroenke2001']);
    assert.equal(f.review, 'pending-clinician-review');
  }
});

test('PHQ-9 item 9 of 0, or not asked, raises nothing', () => {
  assert.equal(phq9Item9.check({ phq9Item9: 0 }), undefined);
  assert.equal(phq9Item9.check({}), undefined);
  assert.equal(phq9Item9.check({ phq9Item9: Number.NaN }), undefined);
});
