// Finger-flexor critical force from the 4-minute all-out test (#13, MS-6):
// 24 maximal contractions of 7 s with 3 s rest; critical force (CF) is the
// mean force of the last six contractions [Giles2021], validated in sport
// climbers [Balas2024]. W′ is the impulse above CF. Pure.
//
// Each contraction's force is the mean over its scheduled 7 s window. Check
// this windowing against Giles 2021's methods before relying on small
// differences; it is the simplest reading of the protocol.

import { trialProblems, type TrialInput } from './force.ts';
import type { Measure, Provenance } from './types.ts';

export const CF_PROTOCOL = {
  contractions: 24,
  onS: 7,
  offS: 3,
  lastN: 6,
  citations: ['Giles2021'],
} as const;

/** Standard error of measurement for CF, as recorded in the evidence register
 * for [Giles2021, Balas2024] (docs/evidence-register.md). */
export const CF_SEM_KG = 2.2;

const round = (x: number, places: number) => {
  const f = 10 ** places;
  return Math.round(x * f) / f;
};

/** Smallest detectable change at 95%: 1.96 × √2 × SEM (evidence rule E7). */
export const cfSmallestDetectableChange = () =>
  round(1.96 * Math.SQRT2 * CF_SEM_KG, 1);

export function criticalForce(t: TrialInput) {
  const { contractions, onS, offS, lastN } = CF_PROTOCOL;
  const notes = trialProblems(t);
  const quality = notes.length ? 0 : 1;
  const prov = (algorithm: string): Provenance => ({
    algorithm,
    version: 1,
    calibrationId: t.calibrationId,
    recordingIds: [t.recordingId],
  });
  const citations = ['Giles2021', 'Balas2024'];
  const cycle = Math.round((onS + offS) * t.fs);
  const on = Math.round(onS * t.fs);
  const needed = (contractions - 1) * cycle + on;
  const base = (algorithm: string, unit: string): Measure => ({
    value: null,
    unit,
    quality: 0,
    provenance: prov(algorithm),
    notes,
    citations,
    smallestDetectableChange: null,
  });
  if (t.kg.length < needed) {
    const unavailable = `the recording is too short for ${contractions} contractions of ${onS} s on, ${offS} s off`;
    return {
      cf: { ...base('force/critical-force', 'kg'), unavailable },
      wPrime: { ...base('force/w-prime', 'kg·s'), unavailable },
      peak: { ...base('force/peak', 'kg'), unavailable },
      contractionMeans: [] as number[],
    };
  }

  const contractionMeans: number[] = [];
  let peak = 0;
  for (let k = 0; k < contractions; k++) {
    let sum = 0;
    for (let i = k * cycle; i < k * cycle + on; i++) {
      sum += t.kg[i];
      peak = Math.max(peak, t.kg[i]);
    }
    contractionMeans.push(sum / on);
  }
  const cf = contractionMeans.slice(-lastN).reduce((s, x) => s + x, 0) / lastN;
  let wPrime = 0;
  for (let k = 0; k < contractions; k++)
    for (let i = k * cycle; i < k * cycle + on; i++)
      if (t.kg[i] > cf) wPrime += (t.kg[i] - cf) / t.fs;

  return {
    cf: {
      ...base('force/critical-force', 'kg'),
      value: round(cf, 2),
      quality,
      smallestDetectableChange: cfSmallestDetectableChange(),
    },
    wPrime: {
      ...base('force/w-prime', 'kg·s'),
      value: round(wPrime, 1),
      quality,
    },
    peak: { ...base('force/peak', 'kg'), value: round(peak, 2), quality },
    contractionMeans: contractionMeans.map((m) => round(m, 2)),
  };
}

/** Compares two CF results, reporting change only above the SDC (E7). */
export function compareCriticalForce(previousKg: number, currentKg: number) {
  const sdc = cfSmallestDetectableChange();
  const changeKg = round(currentKg - previousKg, 2);
  const detectable = Math.abs(changeKg) >= sdc;
  const signed = `${changeKg >= 0 ? '+' : '−'}${Math.abs(changeKg).toFixed(1)} kg`;
  return {
    changeKg,
    detectable,
    text: detectable
      ? `${changeKg > 0 ? 'up' : 'down'} ${Math.abs(changeKg).toFixed(1)} kg, above the ${sdc} kg smallest detectable change`
      : `no detectable change (${signed} is within the ${sdc} kg smallest detectable change)`,
  };
}
