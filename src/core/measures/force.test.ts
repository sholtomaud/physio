import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forceMeasures, gripSummary, G, type TrialInput } from './force.ts';

const fs = 80;
/** A synthetic pull: rest, a linear rise over 0.5 s, a 2 s plateau, rest. */
function pull(peakKg: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < fs; i++) out.push(0);
  for (let i = 0; i < fs / 2; i++) out.push((peakKg * i) / (fs / 2));
  for (let i = 0; i < 2 * fs; i++) out.push(peakKg);
  for (let i = 0; i < fs; i++) out.push(0);
  return out;
}

const trial = (overrides: Partial<TrialInput> = {}): TrialInput => ({
  recordingId: 'rec-1',
  kg: pull(40),
  fs,
  calibrationId: 'cal-1',
  calibrationValid: true,
  dataLost: false,
  fullScaleKg: 100,
  ...overrides,
});

test('peak force and impulse from a synthetic pull, with provenance (MS-3)', () => {
  const m = forceMeasures(trial());
  assert.equal(m.peak.value, 40);
  assert.equal(m.peak.unit, 'kg');
  assert.equal(m.peak.quality, 1);
  assert.deepEqual(m.peak.provenance, {
    algorithm: 'force/peak',
    version: 1,
    calibrationId: 'cal-1',
    recordingIds: ['rec-1'],
  });
  assert.equal(m.peakN.value, Math.round(40 * G * 10) / 10);
  assert.equal(m.peakN.unit, 'N');
  // Impulse above rest: the rise (0.5 s × 40 kg / 2) plus the plateau (2 s × 40 kg), in N·s.
  assert.ok(Math.abs((m.impulse.value ?? 0) - (10 + 80) * G) < 0.6 * G);
  assert.equal(m.impulse.unit, 'N·s');
});

test('rate of force development is reported unavailable, with the reason (#12)', () => {
  const m = forceMeasures(trial());
  assert.equal(m.rfd.value, null);
  assert.equal(m.rfd.quality, 0);
  assert.match(m.rfd.unavailable ?? '', /80 Hz/);
});

test('an uncalibrated, clipped or broken recording has quality 0 and says why', () => {
  const cases: [Partial<TrialInput>, RegExp][] = [
    [{ calibrationValid: false }, /calibration/],
    [{ dataLost: true }, /data was lost/],
    [{ kg: pull(120) }, /full scale/],
  ];
  for (const [overrides, reason] of cases) {
    const m = forceMeasures(trial(overrides));
    assert.equal(m.peak.quality, 0);
    assert.match(m.peak.notes.join(), reason);
  }
});

test('grip: best of three per hand, CV and asymmetry (Roberts 2011 protocol)', () => {
  const s = gripSummary({
    right: [38, 40, 39],
    left: [34, 35, 36],
    recordingIds: ['a', 'b', 'c', 'd', 'e', 'f'],
    calibrationId: 'cal-1',
    quality: 1,
  });
  assert.equal(s.bestRight.value, 40);
  assert.equal(s.bestLeft.value, 36);
  assert.equal(s.best.value, 40);
  assert.equal(s.cvRight.unit, '%');
  assert.equal(s.cvRight.value, 2.6); // SD 1 / mean 39, to 0.1 %
  assert.equal(s.asymmetry.value, 10); // (40 − 36) / 40
  assert.equal(s.best.provenance.recordingIds.length, 6);
  assert.deepEqual(s.best.citations, ['Roberts2011']);
  // No reliability source in the evidence store yet, so no detectable change (MS-7).
  assert.equal(s.best.smallestDetectableChange, null);
});

test('grip needs three trials per hand', () => {
  assert.throws(
    () =>
      gripSummary({
        right: [40, 41],
        left: [35, 36, 37],
        recordingIds: [],
        calibrationId: null,
        quality: 1,
      }),
    /3 trials per hand/
  );
});
