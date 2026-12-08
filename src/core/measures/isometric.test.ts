import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  perpendicularShare,
  isometricEffort,
  isometricSummary,
  repeatability,
  MIN_PERPENDICULAR_SHARE,
} from './isometric.ts';
import { G } from './force.ts';

const close = (a: number, b: number, tol = 1e-6) =>
  assert.ok(Math.abs(a - b) < tol, `${a} ≈ ${b}`);

const fs = 80;
const push = (peakKg: number) => [
  ...Array(fs).fill(0),
  ...Array(3 * fs).fill(peakKg),
  ...Array(fs).fill(0),
];

const base = {
  recordingId: 'iso-1',
  fs,
  calibrationId: 'cal-1',
  calibrationValid: true,
  dataLost: false,
  fullScaleKg: 100,
};

test('force is resolved perpendicular to the segment (#47)', () => {
  close(perpendicularShare(90), 1);
  close(perpendicularShare(60), Math.sqrt(3) / 2);
  assert.equal(MIN_PERPENDICULAR_SHARE, 0.5);
  assert.throws(() => perpendicularShare(20), /more than 30° from/);
});

test('peak force and torque of one effort, corrected for strap angle', () => {
  const e = isometricEffort(
    { ...base, kg: push(30) },
    { leverM: 0.35, strapToSegmentDeg: 90 }
  );
  close(e.peakN.value ?? 0, Math.round(30 * G * 10) / 10);
  close(e.torque.value ?? 0, Math.round(30 * G * 0.35 * 10) / 10);
  assert.equal(e.torque.unit, 'N·m');
  assert.equal(e.torque.quality, 1);
  const angled = isometricEffort(
    { ...base, kg: push(30) },
    { leverM: 0.35, strapToSegmentDeg: 60 }
  );
  close(
    angled.peakN.value ?? 0,
    Math.round(30 * G * (Math.sqrt(3) / 2) * 10) / 10
  );
});

test('three efforts give best and mean; fewer is refused', () => {
  const s = isometricSummary([20, 22, 21]);
  assert.deepEqual([s.best, s.mean], [22, 21]);
  assert.throws(() => isometricSummary([20, 22]), /3 efforts/);
});

test('repeatability: typical error and smallest detectable change from repeat sessions (E7)', () => {
  // Differences between two sessions: +1, −1, +1, −1 N·m.
  const r = repeatability([
    [50, 51],
    [60, 59],
    [55, 56],
    [70, 69],
  ]);
  const sdDiff = Math.sqrt(4 / 3); // SD of [1, −1, 1, −1]
  close(r.typicalError, sdDiff / Math.SQRT2);
  close(r.smallestDetectableChange, 1.96 * Math.SQRT2 * (sdDiff / Math.SQRT2));
  assert.equal(r.n, 4);
  assert.throws(() => repeatability([[1, 2]]), /at least 3/);
});
