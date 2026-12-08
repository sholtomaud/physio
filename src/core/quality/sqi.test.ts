import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signalQuality, withhold, QUALITY_THRESHOLD } from './sqi.ts';
import type { Measure } from '../measures/types.ts';

const FS = 250;

/** Synthetic single-lead ECG in ADC counts (12-bit, mid-rail baseline). */
function ecg(seconds = 30, rrS = 0.85) {
  const n = seconds * FS;
  const x = new Float64Array(n).fill(2048);
  const beats: number[] = [];
  for (let t = 0.4; t < seconds - 0.4; t += rrS) {
    const r = Math.round(t * FS);
    beats.push(r);
    for (let i = r - 20; i < r + 90 && i < n; i++) {
      const d = (i - r) / FS;
      x[i] +=
        600 * Math.exp(-((d / 0.01) ** 2) / 2) +
        120 * Math.exp(-(((d - 0.28) / 0.04) ** 2) / 2);
    }
  }
  let seed = 7;
  const rand = () =>
    (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31 - 0.5;
  for (let i = 0; i < n; i++) x[i] += 6 * rand();
  return { x, beats };
}

const opts = { fs: FS, adcBits: 12, kind: 'ecg' as const };

test('a clean ECG scores 1', () => {
  const { x, beats } = ecg();
  const q = signalQuality(x, beats, opts);
  assert.equal(q.quality, 1, q.problems.join('; '));
  assert.deepEqual(q.problems, []);
});

test('clipping at the ADC rails lowers quality', () => {
  const { x, beats } = ecg();
  for (let i = 0; i < x.length; i++) if (x[i] > 2400) x[i] = 4095;
  const q = signalQuality(x, beats, opts);
  assert.ok(q.quality < QUALITY_THRESHOLD);
  assert.match(q.problems.join(' '), /clipped/);
});

test('a flat line (lead off) lowers quality', () => {
  const { x, beats } = ecg();
  x.fill(2048, 5 * FS, 9 * FS);
  const q = signalQuality(
    x,
    beats.filter((b) => b < 5 * FS || b > 9 * FS),
    opts
  );
  assert.ok(q.quality < QUALITY_THRESHOLD);
  assert.match(q.problems.join(' '), /flat/);
});

test('heavy high-frequency noise lowers quality', () => {
  const { x, beats } = ecg();
  let seed = 3;
  for (let i = 0; i < x.length; i++)
    x[i] +=
      400 * ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31 - 0.5);
  const q = signalQuality(x, beats, opts);
  assert.ok(q.quality < QUALITY_THRESHOLD);
  assert.match(q.problems.join(' '), /noise/);
});

test('large baseline movement (motion) lowers quality', () => {
  const { x, beats } = ecg();
  for (let i = 0; i < x.length; i++)
    x[i] += 1200 * Math.sin((2 * Math.PI * 0.3 * i) / FS);
  const q = signalQuality(x, beats, opts);
  assert.ok(q.quality < QUALITY_THRESHOLD);
  assert.match(q.problems.join(' '), /baseline/);
});

test('implausible beats (missed and doubled detections) lower quality', () => {
  const { x, beats } = ecg();
  const bad = beats.filter((_, i) => i % 3 !== 0); // a third missed
  const q = signalQuality(x, bad, opts);
  assert.ok(q.quality < QUALITY_THRESHOLD);
  assert.match(q.problems.join(' '), /beat/);
  const none = signalQuality(x, [], opts);
  assert.equal(none.quality, 0);
});

test('withhold blanks a measure below the threshold and keeps one above', () => {
  const m: Measure = {
    value: 42,
    unit: 'ms',
    quality: 1,
    provenance: {
      algorithm: 'hrv/rmssd',
      version: 1,
      calibrationId: null,
      recordingIds: ['r'],
    },
    notes: [],
    citations: [],
    smallestDetectableChange: null,
  };
  const kept = withhold(m, { quality: 0.9, problems: [] });
  assert.equal(kept.value, 42);
  assert.equal(kept.quality, 0.9);
  const gone = withhold(m, {
    quality: 0.2,
    problems: ['8% of samples clipped'],
  });
  assert.equal(gone.value, null);
  assert.equal(gone.quality, 0.2);
  assert.match(
    gone.unavailable!,
    /signal quality 0.2 is below 0.5: 8% of samples clipped/
  );
});
