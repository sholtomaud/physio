import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBiquad,
  bandpass,
  filtfilt,
  highpass,
  lowpass,
  notch,
  removeBaseline,
} from './filters.ts';

const FS = 360;
const sine = (f: number, seconds = 4, fs = FS) =>
  Float64Array.from({ length: seconds * fs }, (_, i) =>
    Math.sin((2 * Math.PI * f * i) / fs)
  );
/** Peak amplitude over the middle half, away from start-up transients. */
const amplitude = (x: ArrayLike<number>) => {
  let max = 0;
  for (let i = Math.floor(x.length / 4); i < (3 * x.length) / 4; i++)
    max = Math.max(max, Math.abs(x[i]));
  return max;
};

test('a low-pass passes below its corner, is -3 dB at it, and cuts above it', () => {
  const lp = lowpass(15, FS);
  assert.ok(Math.abs(amplitude(applyBiquad(lp, sine(2))) - 1) < 0.02);
  assert.ok(
    Math.abs(amplitude(applyBiquad(lp, sine(15))) - Math.SQRT1_2) < 0.02
  );
  assert.ok(amplitude(applyBiquad(lp, sine(100))) < 0.05);
});

test('a high-pass cuts below its corner and passes above it', () => {
  const hp = highpass(5, FS);
  assert.ok(amplitude(applyBiquad(hp, sine(0.5, 20))) < 0.02);
  assert.ok(
    Math.abs(amplitude(applyBiquad(hp, sine(5))) - Math.SQRT1_2) < 0.02
  );
  assert.ok(Math.abs(amplitude(applyBiquad(hp, sine(40))) - 1) < 0.02);
});

test('a notch removes mains hum and leaves nearby frequencies', () => {
  for (const mains of [50, 60]) {
    const n = notch(mains, FS);
    assert.ok(amplitude(applyBiquad(n, sine(mains))) < 0.02, `${mains} Hz`);
    assert.ok(amplitude(applyBiquad(n, sine(10))) > 0.98);
  }
});

test('filtfilt has zero phase: a filtered sine peaks where the input does', () => {
  const x = sine(10);
  const y = filtfilt([lowpass(15, FS)], x);
  const peakIn = x.indexOf(Math.max(...x.slice(720, 756)), 720);
  const peakOut = y.indexOf(Math.max(...y.slice(720, 756)), 720);
  assert.equal(peakOut, peakIn);
});

test('bandpass keeps 10 Hz and removes 1 Hz and 40 Hz', () => {
  // Two second-order sections, run twice: |H(10 Hz)|² = 0.97² × 0.92² ≈ 0.79.
  assert.ok(Math.abs(amplitude(bandpass(sine(10), FS, 5, 15)) - 0.79) < 0.02);
  assert.ok(amplitude(bandpass(sine(1), FS, 5, 15)) < 0.05);
  assert.ok(amplitude(bandpass(sine(40), FS, 5, 15)) < 0.03);
});

test('baseline removal takes out slow wander and keeps a QRS-like spike', () => {
  const wander = sine(0.15, 40);
  const x = Float64Array.from(wander, (v, i) => v + (i % FS === 180 ? 2 : 0));
  const y = removeBaseline(x, FS);
  // The wander is gone: away from spikes the output stays near zero.
  let worst = 0;
  for (let i = 5 * FS; i < 35 * FS; i++)
    if (Math.abs((i % FS) - 180) > 20) worst = Math.max(worst, Math.abs(y[i]));
  assert.ok(worst < 0.1, `residual wander ${worst}`);
  assert.ok(y[10 * FS + 180] > 1.5, 'the spike survives');
});
