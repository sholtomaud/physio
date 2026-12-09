import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symptoms } from './symptoms.ts';

test('each red-flag symptom stops the session with emergency advice', () => {
  for (const key of [
    'chestPain',
    'fainting',
    'suddenWeaknessOrNumbness',
    'severeShortnessOfBreath',
  ] as const) {
    const f = symptoms.check({ symptoms: { [key]: true } });
    assert.ok(f, key);
    assert.equal(f.urgency, 'emergency');
    assert.match(f.message, /^Stop the session\..*emergency number/);
  }
});

test('no symptoms, or none reported, raise nothing', () => {
  assert.equal(symptoms.check({}), undefined);
  assert.equal(
    symptoms.check({ symptoms: { chestPain: false, fainting: false } }),
    undefined
  );
});
