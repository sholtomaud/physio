// QRS detection after Pan and Tompkins [PanTompkins1985] (#16), for any
// sample rate. Pure, and offline: it takes a whole recording, so its filters
// run forward and backward (zero phase) and no delay needs correcting.
//
// Steps, as in the paper: a 5–15 Hz band-pass; a five-point derivative;
// squaring; a 150 ms moving-window integration; then adaptive thresholds on
// both the integrated and the band-passed signal, a 200 ms refractory
// period, a T-wave slope check within 360 ms of the last beat, and a search
// back at half threshold when no beat is found for 166% of the average RR.
//
// Differences from the paper, so its results are not claimed for this code:
// - Butterworth sections instead of the integer filters designed for 200 Hz.
// - The thresholds are not halved for irregular rhythms, and only the
//   recent-RR average (the last 8 beats) is kept.
// How well this detector does is what the MIT-BIH check measures
// (scripts/mitdb.ts), not what the paper reports.

import { bandpass } from './filters.ts';

interface Candidate {
  /** Peak of the integrated signal. */
  at: number;
  /** Height of that peak. */
  mwi: number;
  /** Where the band-passed signal peaks near it: the reported beat. */
  loc: number;
  /** |band-passed| at loc. */
  bp: number;
  /** Largest |derivative| in the 75 ms before loc, for the T-wave check. */
  slope: number;
}

export function panTompkins(x: ArrayLike<number>, fs: number): number[] {
  const n = x.length;
  const bp = bandpass(x, fs, 5, 15);

  const d = new Float64Array(n);
  for (let i = 2; i < n - 2; i++)
    d[i] = ((2 * bp[i + 2] + bp[i + 1] - bp[i - 1] - 2 * bp[i - 2]) * fs) / 8;

  // Squared derivative, integrated over a centred 150 ms window.
  const w = Math.max(1, Math.round(0.15 * fs));
  const half = Math.floor(w / 2);
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + d[i] * d[i];
  const mwi = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - half);
    const hi = Math.min(n, i - half + w);
    mwi[i] = (prefix[hi] - prefix[lo]) / w;
  }

  const refractory = Math.round(0.2 * fs);
  const near = Math.round(0.1 * fs);
  const slopeWindow = Math.round(0.075 * fs);
  const candidate = (at: number): Candidate => {
    let loc = at;
    for (let i = Math.max(0, at - near); i <= Math.min(n - 1, at + near); i++)
      if (Math.abs(bp[i]) > Math.abs(bp[loc])) loc = i;
    let slope = 0;
    for (let i = Math.max(0, loc - slopeWindow); i <= loc; i++)
      slope = Math.max(slope, Math.abs(d[i]));
    return { at, mwi: mwi[at], loc, bp: Math.abs(bp[loc]), slope };
  };

  // Local maxima of the integrated signal, at least 200 ms apart.
  const peaks: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (!(mwi[i] > 0 && mwi[i] > mwi[i - 1] && mwi[i] >= mwi[i + 1])) continue;
    const last = peaks[peaks.length - 1];
    if (last !== undefined && i - last < refractory) {
      if (mwi[i] > mwi[last]) peaks[peaks.length - 1] = i;
    } else peaks.push(i);
  }
  if (peaks.length === 0) return [];

  // Learning phase: the first 2 s set the starting signal and noise levels.
  const learn = Math.min(n, 2 * fs);
  let maxI = 0;
  let sumI = 0;
  let maxF = 0;
  let sumF = 0;
  for (let i = 0; i < learn; i++) {
    maxI = Math.max(maxI, mwi[i]);
    sumI += mwi[i];
    maxF = Math.max(maxF, Math.abs(bp[i]));
    sumF += Math.abs(bp[i]);
  }
  let spki = maxI / 3;
  let npki = sumI / learn / 2;
  let spkf = maxF / 3;
  let npkf = sumF / learn / 2;
  const thresholds = () => ({
    i: npki + 0.25 * (spki - npki),
    f: npkf + 0.25 * (spkf - npkf),
  });

  const beats: Candidate[] = [];
  const rr: number[] = [];
  let noise: Candidate[] = []; // since the last beat, for the search back
  const accept = (c: Candidate, weight: number) => {
    const prev = beats[beats.length - 1];
    if (prev) {
      rr.push(c.at - prev.at);
      if (rr.length > 8) rr.shift();
    }
    beats.push(c);
    spki = weight * c.mwi + (1 - weight) * spki;
    spkf = weight * c.bp + (1 - weight) * spkf;
    noise = noise.filter((q) => q.at > c.at);
  };
  const searchBack = (until: number) => {
    for (;;) {
      const prev = beats[beats.length - 1];
      if (!prev || rr.length === 0) return;
      const avg = rr.reduce((a, b) => a + b, 0) / rr.length;
      if (until - prev.at <= 1.66 * avg) return;
      const t = thresholds();
      const found = noise
        .filter(
          (q) =>
            q.at - prev.at >= refractory && q.mwi >= t.i / 2 && q.bp >= t.f / 2
        )
        .sort((a, b) => b.mwi - a.mwi)[0];
      if (!found) return;
      accept(found, 0.25);
    }
  };

  for (const at of peaks) {
    const c = candidate(at);
    searchBack(at);
    const t = thresholds();
    const prev = beats[beats.length - 1];
    let isBeat = c.mwi >= t.i && c.bp >= t.f;
    if (
      isBeat &&
      prev &&
      c.at - prev.at < 0.36 * fs &&
      c.slope < prev.slope / 2
    )
      isBeat = false; // a T wave: much shallower than the last QRS
    if (isBeat) accept(c, 0.125);
    else {
      npki = 0.125 * c.mwi + 0.875 * npki;
      npkf = 0.125 * c.bp + 0.875 * npkf;
      noise.push(c);
    }
  }
  return beats.map((b) => b.loc).sort((a, b) => a - b);
}
