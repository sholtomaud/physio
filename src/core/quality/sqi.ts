// Signal-quality index for ECG and PPG recordings (#18, MS-3). Pure.
//
// Five checks, each scored from 1 (good) to 0 (bad) by a straight line
// between two limits; the recording's quality is the lowest score, so one
// bad property is enough to withhold its measures.
//
// The checks are the usual ones (clipping, flat line, noise, baseline
// movement from motion, beat plausibility), but the limits below are
// physio's own engineering choices, tuned on synthetic signals in
// sqi.test.ts. The evidence store has no source for them, so they are not
// presented as validated; validating them against reference recordings is
// #42.

import type { Measure } from '../measures/types.ts';

/** Measures from a recording scoring below this are withheld. */
export const QUALITY_THRESHOLD = 0.5;

export interface SqiOptions {
  fs: number;
  /** ADC resolution; samples at either rail count as clipped. */
  adcBits: number;
  kind: 'ecg' | 'ppg';
}

export interface SignalQuality {
  quality: number;
  problems: string[];
}

const LIMITS = {
  /** Share of samples at an ADC rail. */
  clipped: [0.001, 0.01],
  /** Share of samples in flat runs of 0.2 s or longer. */
  flat: [0.005, 0.05],
  /** Noise (from sample-to-sample differences) over signal amplitude. */
  noise: [0.02, 0.1],
  /** Range of the 1 s moving average over signal amplitude. */
  baseline: [0.5, 1.5],
  /** Share of beat intervals outside 30–220 bpm or 30% from the median. */
  beats: [0.05, 0.2],
} as const;

const score = (value: number, [good, bad]: readonly [number, number]) =>
  Math.max(0, Math.min(1, (bad - value) / (bad - good)));

const pct = (x: number) => `${Math.round(1000 * x) / 10}%`;

function percentile(sorted: Float64Array, p: number) {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

function movingAverage(x: ArrayLike<number>, w: number): Float64Array {
  const n = x.length;
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + x[i];
  const out = new Float64Array(n);
  const half = Math.floor(w / 2);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - half);
    const hi = Math.min(n, i - half + w);
    out[i] = (prefix[hi] - prefix[lo]) / (hi - lo);
  }
  return out;
}

export function signalQuality(
  x: ArrayLike<number>,
  beats: number[],
  opts: SqiOptions
): SignalQuality {
  const n = x.length;
  const problems: string[] = [];
  const scores: number[] = [];
  const check = (
    value: number,
    limits: readonly [number, number],
    say: string
  ) => {
    const s = score(value, limits);
    scores.push(s);
    if (s < 1) problems.push(say);
  };
  if (n < 2 * opts.fs) return { quality: 0, problems: ['under 2 s of signal'] };

  const top = 2 ** opts.adcBits - 1;
  let clipped = 0;
  for (let i = 0; i < n; i++) if (x[i] <= 0 || x[i] >= top) clipped++;
  check(clipped / n, LIMITS.clipped, `${pct(clipped / n)} of samples clipped`);

  let flat = 0;
  let run = 1;
  const minRun = Math.round(0.2 * opts.fs);
  for (let i = 1; i <= n; i++) {
    if (i < n && Math.abs(x[i] - x[i - 1]) < 1e-9) run++;
    else {
      if (run >= minRun) flat += run;
      run = 1;
    }
  }
  check(flat / n, LIMITS.flat, `${pct(flat / n)} of the signal is flat`);

  const base = movingAverage(x, Math.round(opts.fs));
  const detrended = new Float64Array(n);
  for (let i = 0; i < n; i++) detrended[i] = x[i] - base[i];
  const sorted = Float64Array.from(detrended).sort();
  const amplitude = Math.max(
    1e-9,
    percentile(sorted, 0.995) - percentile(sorted, 0.005)
  );
  // Noise SD from the median absolute first difference: QRS and pulse
  // upstrokes are a small share of samples, so the median ignores them.
  const diffs = new Float64Array(n - 1);
  for (let i = 1; i < n; i++) diffs[i - 1] = Math.abs(x[i] - x[i - 1]);
  diffs.sort();
  const noise = percentile(diffs, 0.5) / (0.6745 * Math.SQRT2);
  check(
    noise / amplitude,
    LIMITS.noise,
    `high-frequency noise (${pct(noise / amplitude)} of amplitude)`
  );

  let lo = Infinity;
  let hi = -Infinity;
  for (const v of base) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const wander = (hi - lo) / amplitude;
  check(
    wander,
    LIMITS.baseline,
    `baseline moves ${Math.round(wander * 100) / 100}× the signal amplitude (motion?)`
  );

  if (beats.length < 3) {
    scores.push(0);
    problems.push(`only ${beats.length} beats detected`);
  } else {
    const rr: number[] = [];
    for (let i = 1; i < beats.length; i++)
      rr.push((beats[i] - beats[i - 1]) / opts.fs);
    const med = [...rr].sort((a, b) => a - b)[rr.length >> 1];
    const bad = rr.filter(
      (v) => v < 60 / 220 || v > 60 / 30 || Math.abs(v - med) > 0.3 * med
    ).length;
    check(
      bad / rr.length,
      LIMITS.beats,
      `${pct(bad / rr.length)} of beat intervals implausible`
    );
  }
  return {
    quality: Math.round(100 * Math.min(...scores)) / 100,
    problems,
  };
}

/** A measure with the recording's quality; withheld below the threshold. */
export function withhold(m: Measure, q: SignalQuality): Measure {
  const quality = Math.min(m.quality, q.quality);
  if (q.quality >= QUALITY_THRESHOLD)
    return { ...m, quality, notes: [...m.notes, ...q.problems] };
  return {
    ...m,
    value: null,
    quality,
    notes: [...m.notes, ...q.problems],
    unavailable: `signal quality ${q.quality} is below ${QUALITY_THRESHOLD}: ${q.problems.join('; ')}`,
  };
}
