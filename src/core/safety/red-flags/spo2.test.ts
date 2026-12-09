import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOW_SPO2, spo2 } from './spo2.ts';

const r = (value: number, quality = 0.9) => ({ value, quality });

test('two good readings below 92% raise a flag that never reassures', () => {
  assert.equal(LOW_SPO2, 92);
  const f = spo2.check({ spo2: [r(91), r(90)] });
  assert.equal(f?.urgency, 'prompt-review');
  assert.match(f!.message, /does not rule a problem out/);
  assert.deepEqual(f!.cite, ['Sjoding2020']);
});

test('92% and above, a single reading, or poor signal raise nothing', () => {
  assert.equal(spo2.check({ spo2: [r(92), r(91)] }), undefined);
  assert.equal(spo2.check({ spo2: [r(85)] }), undefined);
  assert.equal(spo2.check({ spo2: [r(85), r(85, 0.3)] }), undefined);
  assert.equal(spo2.check({}), undefined);
});
