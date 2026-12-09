// Heart-rate variability from RR intervals (#17, MS-5, MS-7). Pure.
//
// Definitions, band limits and the 5-minute short-term segment follow the
// Task Force standards [TaskForce1996]:
// - SDNN: standard deviation of NN intervals; RMSSD: root mean square of
//   successive differences; pNN50: share of successive differences > 50 ms.
// - LF 0.04–0.15 Hz and HF 0.15–0.4 Hz power, in ms², from the tachogram.
// Values from segments of different lengths are not comparable, so only
// 5-minute segments are accepted.
//
// physio's own engineering choices, not from a source (stated so they are
// not mistaken for evidence):
// - Artefact and ectopic rule: an interval outside 300–2000 ms, or more than
//   20% from the median of the 5 intervals either side, is removed. Removed
//   intervals are never interpolated, and no successive difference spans a
//   removed one.
// - A segment with more than 5% of its intervals removed is unusable.
// - Spectrum: the NN tachogram is resampled at 4 Hz (natural cubic spline), linearly
//   detrended, Hann-windowed, and its periodogram integrated over each band.
//   Beats sample the tachogram, so power near the top of HF is understated
//   at low heart rates: at 60 bpm a 0.35 Hz rhythm reads about 16% low
//   (hrv.test.ts measures 0.1 and 0.25 Hz within 3%).
//
// No smallest detectable change: the evidence store has no reliability
// source for these measures yet (MS-7), so `smallestDetectableChange` is
// null and trends use the personal rolling baseline [Plews2013].

import type { Measure, Provenance } from './types.ts';

export const HRV_SEGMENT_S = 300;
export const MAX_REMOVED_SHARE = 0.05;
const RR_MIN_MS = 300;
const RR_MAX_MS = 2000;
const LOCAL_HALF = 5;
const LOCAL_TOLERANCE = 0.2;
const RESAMPLE_HZ = 4;
const BANDS = { lf: [0.04, 0.15], hf: [0.15, 0.4] } as const;

export interface HrvInput {
  rrMs: number[];
  recordingId: string;
}

export function rrFromBeats(beats: number[], fs: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < beats.length; i++)
    out.push(((beats[i] - beats[i - 1]) * 1000) / fs);
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Applies the artefact and ectopic rule. `kept[i]` says whether interval i
 * survived; `removed` lists the indices that did not. */
export function cleanRr(rr: number[]) {
  const kept = rr.map((v, i) => {
    if (!(v >= RR_MIN_MS && v <= RR_MAX_MS)) return false;
    const around = [
      ...rr.slice(Math.max(0, i - LOCAL_HALF), i),
      ...rr.slice(i + 1, i + 1 + LOCAL_HALF),
    ].filter((x) => x >= RR_MIN_MS && x <= RR_MAX_MS);
    if (around.length === 0) return true;
    const m = median(around);
    return Math.abs(v - m) <= LOCAL_TOLERANCE * m;
  });
  return {
    kept,
    nn: rr.filter((_, i) => kept[i]),
    removed: kept.flatMap((k, i) => (k ? [] : [i])),
  };
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Natural cubic spline through (xs, ys), xs increasing. Linear
 * interpolation would attenuate HF: beats sample the tachogram at about
 * 1 Hz, and HF reaches 0.4 Hz. */
function naturalSpline(xs: number[], ys: number[]) {
  const n = xs.length;
  const h = xs.slice(1).map((x, i) => x - xs[i]);
  // Second derivatives m, with m[0] = m[n-1] = 0 (Thomas algorithm).
  const m = new Float64Array(n);
  const c = new Float64Array(n);
  const d = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const a = h[i - 1];
    const b = 2 * (h[i - 1] + h[i]);
    const r = 6 * ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1]);
    const denom = b - a * c[i - 1];
    c[i] = h[i] / denom;
    d[i] = (r - a * d[i - 1]) / denom;
  }
  for (let i = n - 2; i >= 1; i--) m[i] = d[i] - c[i] * m[i + 1];
  let k = 0;
  return (x: number) => {
    while (k < n - 2 && xs[k + 1] < x) k++;
    const t = x - xs[k];
    const hk = h[k];
    const slope = (ys[k + 1] - ys[k]) / hk - (hk * (2 * m[k] + m[k + 1])) / 6;
    return (
      ys[k] +
      slope * t +
      (m[k] / 2) * t * t +
      ((m[k + 1] - m[k]) / (6 * hk)) * t ** 3
    );
  };
}

function bandPowers(rr: number[], kept: boolean[]) {
  // Tachogram: each kept interval at the time its beat ends.
  const times: number[] = [];
  const values: number[] = [];
  let t = 0;
  rr.forEach((v, i) => {
    t += v / 1000;
    if (kept[i]) {
      times.push(t);
      values.push(v);
    }
  });
  const n = Math.floor((times[times.length - 1] - times[0]) * RESAMPLE_HZ);
  const spline = naturalSpline(times, values);
  const x = new Float64Array(n);
  for (let j = 0; j < n; j++) x[j] = spline(times[0] + j / RESAMPLE_HZ);
  // Linear detrend.
  const mt = (n - 1) / 2;
  let mx = 0;
  for (const v of x) mx += v / n;
  let sxy = 0;
  let sxx = 0;
  for (let j = 0; j < n; j++) {
    sxy += (j - mt) * (x[j] - mx);
    sxx += (j - mt) ** 2;
  }
  const slope = sxy / sxx;
  let wss = 0;
  for (let j = 0; j < n; j++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (n - 1));
    x[j] = (x[j] - mx - slope * (j - mt)) * w;
    wss += w * w;
  }
  // One-sided periodogram in ms²/Hz, integrated over each band.
  const df = RESAMPLE_HZ / n;
  const power = { lf: 0, hf: 0 };
  for (let b = 1; b < n / 2; b++) {
    const f = b * df;
    const band =
      f >= BANDS.lf[0] && f < BANDS.lf[1]
        ? 'lf'
        : f >= BANDS.hf[0] && f <= BANDS.hf[1]
          ? 'hf'
          : undefined;
    if (!band) continue;
    let re = 0;
    let im = 0;
    for (let j = 0; j < n; j++) {
      const a = (2 * Math.PI * b * j) / n;
      re += x[j] * Math.cos(a);
      im -= x[j] * Math.sin(a);
    }
    power[band] += ((2 * (re * re + im * im)) / (RESAMPLE_HZ * wss)) * df;
  }
  return power;
}

export function hrv(input: HrvInput) {
  const { rrMs } = input;
  const prov = (algorithm: string): Provenance => ({
    algorithm,
    version: 1,
    calibrationId: null,
    recordingIds: [input.recordingId],
  });
  const make = (
    algorithm: string,
    unit: string,
    value: number | null,
    quality: number,
    notes: string[],
    unavailable?: string
  ): Measure => ({
    value,
    unit,
    quality,
    provenance: prov(algorithm),
    notes,
    ...(unavailable ? { unavailable } : {}),
    citations: ['TaskForce1996'],
    smallestDetectableChange: null,
  });
  const names = {
    meanHr: ['hrv/mean-hr', 'bpm'],
    sdnn: ['hrv/sdnn', 'ms'],
    rmssd: ['hrv/rmssd', 'ms'],
    pnn50: ['hrv/pnn50', '%'],
    lf: ['hrv/lf', 'ms²'],
    hf: ['hrv/hf', 'ms²'],
    lfHf: ['hrv/lf-hf', 'ratio'],
  } as const;
  type Name = keyof typeof names;
  const all = (f: (name: Name) => Measure) =>
    Object.fromEntries(
      (Object.keys(names) as Name[]).map((k) => [k, f(k)])
    ) as Record<Name, Measure>;

  const seconds = rrMs.reduce((a, b) => a + b, 0) / 1000;
  if (seconds < HRV_SEGMENT_S)
    return all((k) =>
      make(
        names[k][0],
        names[k][1],
        null,
        0,
        [],
        `needs 5 minutes of RR intervals; got ${Math.round(seconds)} s`
      )
    );

  const { kept, nn, removed } = cleanRr(rrMs);
  const notes: string[] = [];
  if (removed.length)
    notes.push(
      `${removed.length} of ${rrMs.length} intervals removed as artefacts or ectopic beats`
    );
  const share = removed.length / rrMs.length;
  if (share > MAX_REMOVED_SHARE)
    notes.push(
      `more than 5% of intervals removed (${round1(100 * share)}%): segment unusable`
    );
  const quality = share > MAX_REMOVED_SHARE ? 0 : 1;

  const mean = nn.reduce((a, b) => a + b, 0) / nn.length;
  const sdnn = Math.sqrt(
    nn.reduce((a, v) => a + (v - mean) ** 2, 0) / (nn.length - 1)
  );
  const diffs: number[] = [];
  for (let i = 1; i < rrMs.length; i++)
    if (kept[i] && kept[i - 1]) diffs.push(rrMs[i] - rrMs[i - 1]);
  const rmssd = Math.sqrt(diffs.reduce((a, d) => a + d * d, 0) / diffs.length);
  const pnn50 =
    (100 * diffs.filter((d) => Math.abs(d) > 50).length) / diffs.length;
  const { lf, hf } = bandPowers(rrMs, kept);
  const values: Record<Name, number> = {
    meanHr: 60000 / mean,
    sdnn,
    rmssd,
    pnn50,
    lf,
    hf,
    lfHf: lf / hf,
  };
  return all((k) =>
    make(names[k][0], names[k][1], round1(values[k]), quality, notes)
  );
}

/** Days since 1970-01-01 for a 'YYYY-MM-DD' date (proleptic Gregorian). */
export function dayNumber(iso: string): number {
  const [y0, m, d] = iso.split('-').map(Number);
  const y = m <= 2 ? y0 - 1 : y0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/**
 * Personal baseline for daily RMSSD: the mean and SD of ln RMSSD over the
 * previous 7 days, as a rolling average [Plews2013]. Needs 3 of those days
 * (physio's own minimum). Today's value is compared with it, not with
 * population norms.
 */
export function rollingBaseline(
  days: { day: string; rmssd: number }[],
  today: string
) {
  const t = dayNumber(today);
  const previous = days
    .filter((d) => {
      const age = t - dayNumber(d.day);
      return age >= 1 && age <= 7 && d.rmssd > 0;
    })
    .map((d) => Math.log(d.rmssd));
  const todayEntry = days.find((d) => d.day === today && d.rmssd > 0);
  const todayLnRmssd = todayEntry ? Math.log(todayEntry.rmssd) : null;
  const citations = ['Plews2013'];
  if (previous.length < 3)
    return {
      n: previous.length,
      meanLnRmssd: null,
      sdLnRmssd: null,
      todayLnRmssd,
      citations,
      unavailable: `needs RMSSD on at least 3 of the previous 7 days; has ${previous.length}`,
    };
  const mean = previous.reduce((a, b) => a + b, 0) / previous.length;
  const sd = Math.sqrt(
    previous.reduce((a, v) => a + (v - mean) ** 2, 0) / (previous.length - 1)
  );
  return {
    n: previous.length,
    meanLnRmssd: mean,
    sdLnRmssd: sd,
    todayLnRmssd,
    citations,
  };
}
