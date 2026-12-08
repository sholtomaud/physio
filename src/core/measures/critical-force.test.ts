import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CF_PROTOCOL,
  criticalForce,
  compareCriticalForce,
  CF_SEM_KG,
  cfSmallestDetectableChange,
} from './critical-force.ts';

const fs = 80;
/** 24 contractions of 7 s on / 3 s off; contraction k holds force(k). */
function allOut(force: (k: number) => number): number[] {
  const out: number[] = [];
  for (let k = 0; k < 24; k++) {
    for (let i = 0; i < 7 * fs; i++) out.push(force(k));
    for (let i = 0; i < 3 * fs; i++) out.push(0);
  }
  return out;
}
// Force decays from 60 kg towards a 30 kg asymptote, the published shape.
const decay = (k: number) => 30 + 30 * Math.exp(-k / 4);

const input = (kg: number[], overrides = {}) => ({
  recordingId: 'cf-1',
  kg,
  fs,
  calibrationId: 'cal-1',
  calibrationValid: true,
  dataLost: false,
  fullScaleKg: 100,
  ...overrides,
});

test('the protocol is 24 contractions of 7 s on, 3 s off (Giles 2021)', () => {
  assert.deepEqual(CF_PROTOCOL, {
    contractions: 24,
    onS: 7,
    offS: 3,
    lastN: 6,
    citations: ['Giles2021'],
  });
});

test('critical force is the mean of the last six contractions (MS-6)', () => {
  const r = criticalForce(input(allOut(decay)));
  const expected =
    [18, 19, 20, 21, 22, 23].map(decay).reduce((s, x) => s + x, 0) / 6;
  assert.ok(Math.abs((r.cf.value ?? 0) - expected) < 0.01);
  assert.equal(r.cf.unit, 'kg');
  assert.equal(r.cf.quality, 1);
  assert.deepEqual(r.cf.citations, ['Giles2021', 'Balas2024']);
  assert.equal(r.peak.value, 60);
  assert.equal(r.contractionMeans.length, 24);
});

test('W′ is the impulse above critical force across the test', () => {
  const r = criticalForce(input(allOut(decay)));
  const cf = [18, 19, 20, 21, 22, 23].map(decay).reduce((a, b) => a + b, 0) / 6;
  const expected = Array.from(
    { length: 24 },
    (_, k) => Math.max(0, decay(k) - cf) * 7
  ).reduce((s, x) => s + x, 0);
  assert.ok(Math.abs((r.wPrime.value ?? 0) - expected) < 0.1);
  assert.equal(r.wPrime.unit, 'kg·s');
});

test('a short recording is refused rather than guessed at', () => {
  const r = criticalForce(input(allOut(decay).slice(0, 200 * fs)));
  assert.equal(r.cf.value, null);
  assert.match(r.cf.unavailable ?? '', /24 contractions/);
});

test('change is reported only above the smallest detectable change (MS-7, E7)', () => {
  assert.equal(CF_SEM_KG, 2.2);
  const sdc = cfSmallestDetectableChange();
  assert.equal(sdc, 6.1); // 1.96 × √2 × 2.2, to 0.1 kg
  assert.deepEqual(compareCriticalForce(30, 34), {
    changeKg: 4,
    detectable: false,
    text: 'no detectable change (+4.0 kg is within the 6.1 kg smallest detectable change)',
  });
  assert.equal(compareCriticalForce(30, 37).detectable, true);
  assert.equal(
    compareCriticalForce(30, 37).text,
    'up 7.0 kg, above the 6.1 kg smallest detectable change'
  );
});

test('quality falls to 0 with the reason for uncalibrated or broken tests', () => {
  const r = criticalForce(input(allOut(decay), { dataLost: true }));
  assert.equal(r.cf.quality, 0);
  assert.match(r.cf.notes.join(), /data was lost/);
});
