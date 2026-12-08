import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panTompkins } from './qrs.ts';
import { matchBeats } from './match.ts';

/** A synthetic ECG: Gaussian P, QRS and T waves on a wandering baseline,
 * with mains hum and a deterministic pseudo-random noise. */
function syntheticEcg(fs: number, rr: number[], opts: { noise?: number } = {}) {
  const total = Math.ceil((rr.reduce((a, b) => a + b, 0) + 1) * fs);
  const x = new Float64Array(total);
  const beats: number[] = [];
  const wave = (centre: number, width: number, height: number) => {
    for (
      let i = Math.max(0, Math.floor(centre - 5 * width));
      i < Math.min(total, centre + 5 * width);
      i++
    )
      x[i] += height * Math.exp(-(((i - centre) / width) ** 2) / 2);
  };
  let t = 0.5;
  for (const interval of rr) {
    const r = Math.round(t * fs);
    beats.push(r);
    wave(r - 0.16 * fs, 0.02 * fs, 0.15); // P
    wave(r - 0.02 * fs, 0.006 * fs, -0.15); // Q
    wave(r, 0.01 * fs, 1.2); // R
    wave(r + 0.025 * fs, 0.008 * fs, -0.3); // S
    wave(r + 0.28 * fs, 0.04 * fs, 0.35); // T
    t += interval;
  }
  let seed = 12345;
  const rand = () =>
    (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31 - 0.5;
  for (let i = 0; i < total; i++)
    x[i] +=
      0.4 * Math.sin((2 * Math.PI * 0.2 * i) / fs) + // breathing wander
      0.05 * Math.sin((2 * Math.PI * 50 * i) / fs) + // mains
      (opts.noise ?? 0.03) * rand();
  return { x, beats };
}

const rrSeries = (n: number) =>
  Array.from({ length: n }, (_, i) => 0.8 + 0.15 * Math.sin(i / 3));

for (const fs of [250, 360]) {
  test(`Pan–Tompkins finds every beat of a synthetic ECG at ${fs} Hz`, () => {
    const { x, beats } = syntheticEcg(fs, rrSeries(90));
    const detected = panTompkins(x, fs);
    const m = matchBeats(beats, detected, Math.round(0.15 * fs));
    assert.equal(m.fn, 0, 'no missed beats');
    assert.equal(m.fp, 0, 'no false detections');
    // Located on the R wave, not the T wave.
    for (const [i, r] of beats.entries())
      assert.ok(Math.abs(detected[i] - r) <= 0.02 * fs, `beat ${i}`);
  });
}

test('a tall T wave is not counted as a second beat', () => {
  const fs = 360;
  const { x, beats } = syntheticEcg(fs, rrSeries(60));
  // Make every T wave as tall as half the R wave.
  for (const r of beats) {
    const c = r + 0.28 * fs;
    for (
      let i = Math.floor(c - 0.2 * fs);
      i < c + 0.2 * fs && i < x.length;
      i++
    )
      x[i] += 0.3 * Math.exp(-(((i - c) / (0.04 * fs)) ** 2) / 2);
  }
  const m = matchBeats(beats, panTompkins(x, fs), Math.round(0.15 * fs));
  assert.equal(m.fp, 0);
  assert.equal(m.fn, 0);
});

test('a dropped beat (a pause) and a premature beat are both handled', () => {
  const fs = 360;
  const rr = rrSeries(60);
  rr[20] = 1.9; // a pause
  rr[40] = 0.45; // a premature beat after beat 40
  const { x, beats } = syntheticEcg(fs, rr);
  const m = matchBeats(beats, panTompkins(x, fs), Math.round(0.15 * fs));
  assert.deepEqual([m.fn, m.fp], [0, 0]);
});

test('a flat line has no beats', () => {
  assert.deepEqual(panTompkins(new Float64Array(3600), 360), []);
});

test('matchBeats pairs within the window, once each, and counts the rest', () => {
  const m = matchBeats([100, 400, 700, 1000], [105, 390, 402, 1100, 1300], 20);
  assert.deepEqual(m, {
    tp: 2,
    fn: 2,
    fp: 3,
    sensitivity: 0.5,
    ppv: 0.4,
  });
});
