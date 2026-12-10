import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exertionStop } from './exertion-stop.ts';

test('chest pain or dizziness during exertion stops the protocol', () => {
  for (const d of [{ chestPain: true }, { dizziness: true }]) {
    const f = exertionStop.check({ duringExertion: d });
    assert.ok(f);
    assert.equal(f.urgency, 'stop-protocol');
    assert.match(f.message, /^Stop the test now/);
  }
  assert.equal(exertionStop.check({ duringExertion: {} }), undefined);
  assert.equal(exertionStop.check({}), undefined);
});
