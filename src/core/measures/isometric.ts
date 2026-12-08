// Isometric strength through a strap held at a fixed length (#47): the
// strap rig used as a fixed dynamometer. Force is resolved perpendicular to
// the segment, and torque is that force times the measured lever arm. Pure.
//
// No thresholds or norms here: the evidence store has no source yet for the
// validity of fixed load-cell dynamometry or for normative values, so only
// the person's own results and their own repeatability are reported.

import { G, forceMeasures, type TrialInput } from './force.ts';
import type { Measure } from './types.ts';

/** physio's own limit: below this the angle correction more than doubles the
 * reading, so a small angle error becomes a large force error. */
export const MIN_PERPENDICULAR_SHARE = 0.5;

/** The share of strap tension acting perpendicular to the segment. */
export function perpendicularShare(strapToSegmentDeg: number): number {
  const share = Math.sin((strapToSegmentDeg * Math.PI) / 180);
  if (share < MIN_PERPENDICULAR_SHARE)
    throw new Error(
      'the strap is more than 30° from perpendicular to the segment; reposition it'
    );
  return share;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

export function isometricEffort(
  trial: TrialInput,
  setup: { leverM: number; strapToSegmentDeg: number }
): { peakN: Measure; torque: Measure } {
  const share = perpendicularShare(setup.strapToSegmentDeg);
  const { peak } = forceMeasures(trial);
  const peakN = peak.value === null ? null : peak.value * G * share;
  const prov = (algorithm: string) => ({ ...peak.provenance, algorithm });
  return {
    peakN: {
      ...peak,
      value: peakN === null ? null : round1(peakN),
      unit: 'N',
      provenance: prov('isometric/peak-perpendicular'),
    },
    torque: {
      ...peak,
      value: peakN === null ? null : round1(peakN * setup.leverM),
      unit: 'N·m',
      provenance: prov('isometric/torque'),
    },
  };
}

/** Best and mean of three maximal efforts. */
export function isometricSummary(values: number[]) {
  if (values.length !== 3) throw new Error('needs 3 efforts');
  return {
    best: Math.max(...values),
    mean: round1(values.reduce((a, b) => a + b, 0) / 3),
  };
}

/**
 * Repeatability of this rig for one joint action, from pairs of results on
 * two sessions: typical error = SD of the differences / √2, and the
 * smallest detectable change = 1.96 × √2 × typical error (evidence rule E7).
 */
export function repeatability(pairs: [number, number][]) {
  if (pairs.length < 3) throw new Error('needs at least 3 pairs of sessions');
  const d = pairs.map(([a, b]) => b - a);
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  const sd = Math.sqrt(
    d.reduce((a, x) => a + (x - mean) ** 2, 0) / (d.length - 1)
  );
  const typicalError = sd / Math.SQRT2;
  return {
    n: pairs.length,
    typicalError,
    smallestDetectableChange: 1.96 * Math.SQRT2 * typicalError,
  };
}
