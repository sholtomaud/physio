// Force measures from a calibrated load cell (#12): peak force, impulse,
// and grip strength by the standardised protocol of 3 trials per hand
// [Roberts2011]. Pure.

import type { Measure, Provenance } from './types.ts';

/** Standard gravity, m/s², for kg-force to newtons. */
export const G = 9.80665;

export interface TrialInput {
  recordingId: string;
  /** Calibrated samples in kilograms (zeroed by the calibration). */
  kg: ArrayLike<number>;
  fs: number;
  calibrationId: string | null;
  /** A calibration exists and has not expired. */
  calibrationValid: boolean;
  /** The hub reported a gap or corrupt frame during the trial. */
  dataLost: boolean;
  fullScaleKg: number;
}

const round = (x: number, places: number) => {
  const f = 10 ** places;
  return Math.round(x * f) / f;
};

function measure(
  value: number | null,
  unit: string,
  quality: number,
  provenance: Provenance,
  notes: string[],
  extra: Partial<Measure> = {}
): Measure {
  return {
    value,
    unit,
    quality,
    provenance,
    notes,
    citations: [],
    smallestDetectableChange: null,
    ...extra,
  };
}

/** Problems that make a trial unusable; quality is 0 if any apply. */
export function trialProblems(t: TrialInput): string[] {
  const notes: string[] = [];
  if (!t.calibrationValid) notes.push('no valid calibration for this channel');
  if (t.dataLost) notes.push('data was lost during the trial');
  let peak = -Infinity;
  for (let i = 0; i < t.kg.length; i++) peak = Math.max(peak, t.kg[i]);
  if (peak > t.fullScaleKg)
    notes.push(`peak exceeds the cell's ${t.fullScaleKg} kg full scale`);
  if (t.kg.length === 0) notes.push('no samples');
  return notes;
}

export function forceMeasures(t: TrialInput) {
  const notes = trialProblems(t);
  const quality = notes.length ? 0 : 1;
  const prov = (algorithm: string): Provenance => ({
    algorithm,
    version: 1,
    calibrationId: t.calibrationId,
    recordingIds: [t.recordingId],
  });
  let peak = 0;
  let impulseKgS = 0;
  for (let i = 0; i < t.kg.length; i++) {
    peak = Math.max(peak, t.kg[i]);
    if (t.kg[i] > 0) impulseKgS += t.kg[i] / t.fs;
  }
  return {
    peak: measure(round(peak, 2), 'kg', quality, prov('force/peak'), notes),
    peakN: measure(round(peak * G, 1), 'N', quality, prov('force/peak'), notes),
    impulse: measure(
      round(impulseKgS * G, 1),
      'N·s',
      quality,
      prov('force/impulse'),
      notes
    ),
    rfd: measure(null, 'N/s', 0, prov('force/rfd'), [], {
      unavailable: `not computed: the hub samples at ${t.fs} Hz, and the evidence store has no source yet for the sampling rate and method rate of force development needs`,
    }),
  };
}

export interface GripInput {
  /** Peak kg of each trial, in order. */
  right: number[];
  left: number[];
  recordingIds: string[];
  calibrationId: string | null;
  /** Lowest quality of the six trials. */
  quality: number;
}

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const sd = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
};

export function gripSummary(input: GripInput) {
  if (input.right.length !== 3 || input.left.length !== 3)
    throw new Error('grip needs 3 trials per hand [Roberts2011]');
  const provenance: Provenance = {
    algorithm: 'grip/summary',
    version: 1,
    calibrationId: input.calibrationId,
    recordingIds: input.recordingIds,
  };
  const notes = input.quality < 1 ? ['one or more trials had problems'] : [];
  const m = (value: number, unit: string) =>
    measure(value, unit, input.quality, provenance, notes, {
      citations: ['Roberts2011'],
    });
  const bestRight = Math.max(...input.right);
  const bestLeft = Math.max(...input.left);
  const best = Math.max(bestRight, bestLeft);
  return {
    bestRight: m(round(bestRight, 1), 'kg'),
    bestLeft: m(round(bestLeft, 1), 'kg'),
    best: m(round(best, 1), 'kg'),
    cvRight: m(round((sd(input.right) / mean(input.right)) * 100, 1), '%'),
    cvLeft: m(round((sd(input.left) / mean(input.left)) * 100, 1), '%'),
    /** Stronger minus weaker hand, as a percentage of the stronger. */
    asymmetry: m(round((Math.abs(bestRight - bestLeft) / best) * 100, 1), '%'),
  };
}
