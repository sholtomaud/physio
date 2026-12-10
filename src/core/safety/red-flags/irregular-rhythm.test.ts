import { test } from 'node:test';
import assert from 'node:assert/strict';
import { irregularRhythm } from './irregular-rhythm.ts';

test('an irregular rhythm on a good ECG names AF with its uncertainty', () => {
  const f = irregularRhythm.check({
    rhythm: { irregular: true, quality: 0.8 },
  });
  assert.equal(f?.urgency, 'prompt-review');
  assert.match(f!.message, /atrial fibrillation/);
  assert.match(f!.message, /turn out to be normal/);
  assert.deepEqual(f!.cite, ['Perez2019']);
});

test('a regular rhythm, or a poor recording, raises nothing', () => {
  assert.equal(
    irregularRhythm.check({ rhythm: { irregular: false, quality: 1 } }),
    undefined
  );
  assert.equal(
    irregularRhythm.check({ rhythm: { irregular: true, quality: 0.2 } }),
    undefined
  );
  assert.equal(irregularRhythm.check({}), undefined);
});
