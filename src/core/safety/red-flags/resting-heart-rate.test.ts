import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HIGH_BPM, LOW_BPM, restingHeartRate } from './resting-heart-rate.ts';

const r = (value: number, quality = 0.9) => ({ value, quality });

test('the limits are the safety table’s: below 40, above 120', () => {
  assert.equal(LOW_BPM, 40);
  assert.equal(HIGH_BPM, 120);
});

test('two good readings below 40, or above 120, raise a prompt-review flag', () => {
  const low = restingHeartRate.check({ restingHeartRate: [r(38), r(39)] });
  assert.equal(low?.urgency, 'prompt-review');
  assert.match(low!.message, /below 40/);
  const high = restingHeartRate.check({
    restingHeartRate: [r(125), r(130), r(121)],
  });
  assert.match(high!.message, /above 120/);
});

test('a single reading, a reading at the limit, or a mixed pair raise nothing', () => {
  assert.equal(
    restingHeartRate.check({ restingHeartRate: [r(30)] }),
    undefined
  );
  assert.equal(
    restingHeartRate.check({ restingHeartRate: [r(40), r(39)] }),
    undefined
  );
  assert.equal(
    restingHeartRate.check({ restingHeartRate: [r(120), r(125)] }),
    undefined
  );
  assert.equal(
    restingHeartRate.check({ restingHeartRate: [r(130), r(80)] }),
    undefined
  );
  assert.equal(restingHeartRate.check({}), undefined);
});

test('poor-quality readings do not count towards the repeat', () => {
  assert.equal(
    restingHeartRate.check({ restingHeartRate: [r(30), r(31, 0.2)] }),
    undefined
  );
  // A poor reading in between does not break two good ones.
  assert.ok(
    restingHeartRate.check({ restingHeartRate: [r(30), r(70, 0.1), r(31)] })
  );
});
