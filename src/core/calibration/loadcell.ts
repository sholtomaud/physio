// Load-cell calibration (#11, MS-1, MS-2): a least-squares line through a
// zero point and known masses, the MS-1 acceptance checks, a creep check
// after a 60 s hold, and the calibration record. Procedure:
// docs/hardware-bom.md §4. Pure: times are passed in.

export const MIN_R2 = 0.999;
export const MAX_RESIDUAL_PCT_FS = 0.5;
/** Creep tolerance. physio's own engineering limit, set equal to MS-1's
 * residual limit; it is not taken from a published standard. */
export const MAX_CREEP_PCT_FS = 0.5;
export const CREEP_HOLD_S = 60;
export const CALIBRATION_DAYS = 30;
const DAY_MS = 86_400_000;

export interface CalibrationPoint {
  massKg: number;
  /** Mean raw reading with this mass on the cell. */
  raw: number;
}

export interface LoadCellFit {
  ok: boolean;
  /** Counts per kilogram. */
  gain: number;
  /** Counts with nothing on the cell. */
  offset: number;
  r2: number;
  maxResidualPctFs: number;
  problems: string[];
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Fits raw = offset + gain × mass by least squares and applies MS-1. */
export function fitLoadCell(
  points: CalibrationPoint[],
  fullScaleKg: number
): LoadCellFit {
  const fail = (problems: string[]): LoadCellFit => ({
    ok: false,
    gain: NaN,
    offset: NaN,
    r2: NaN,
    maxResidualPctFs: NaN,
    problems,
  });
  if (!points.some((p) => p.massKg === 0))
    return fail(['need a zero point (nothing on the cell)']);
  const known = new Set(
    points.filter((p) => p.massKg > 0).map((p) => p.massKg)
  );
  if (known.size < 2)
    return fail([
      `need a zero point and at least 2 known masses; got ${known.size} known mass${known.size === 1 ? '' : 'es'}`,
    ]);

  const n = points.length;
  const mx = points.reduce((s, p) => s + p.massKg, 0) / n;
  const my = points.reduce((s, p) => s + p.raw, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const p of points) {
    sxy += (p.massKg - mx) * (p.raw - my);
    sxx += (p.massKg - mx) ** 2;
    syy += (p.raw - my) ** 2;
  }
  if (syy === 0 || sxy === 0)
    return fail(['the reading does not change with mass']);
  const gain = sxy / sxx;
  const offset = my - gain * mx;
  const r2 = (sxy * sxy) / (sxx * syy);
  const maxResidualKg = Math.max(
    ...points.map((p) => Math.abs((p.raw - offset) / gain - p.massKg))
  );
  const maxResidualPctFs = (maxResidualKg / fullScaleKg) * 100;

  const problems: string[] = [];
  if (r2 < MIN_R2) problems.push(`r² ${r2.toFixed(4)} is below ${MIN_R2}`);
  if (maxResidualPctFs > MAX_RESIDUAL_PCT_FS)
    problems.push(
      `residual ${maxResidualKg.toFixed(3)} kg (${maxResidualPctFs.toFixed(2)}% FS) exceeds ${MAX_RESIDUAL_PCT_FS}% of full scale`
    );
  return {
    ok: problems.length === 0,
    gain,
    offset,
    r2,
    maxResidualPctFs,
    problems,
  };
}

export interface Collector {
  /** Adds samples; true once N have been collected (extra ones are ignored). */
  push(samples: ArrayLike<number>): boolean;
  result(): { mean: number; sd: number; n: number };
}

/** Collects the next `n` raw samples, e.g. 1 s at the channel's rate. */
export function createCollector(n: number): Collector {
  const values: number[] = [];
  return {
    push(samples) {
      for (let i = 0; i < samples.length && values.length < n; i++)
        values.push(samples[i]);
      return values.length >= n;
    },
    result() {
      const count = values.length;
      const mean = values.reduce((s, v) => s + v, 0) / count;
      const sd =
        count > 1
          ? Math.sqrt(
              values.reduce((s, v) => s + (v - mean) ** 2, 0) / (count - 1)
            )
          : 0;
      return { mean, sd, n: count };
    },
  };
}

export interface CreepCheck {
  ok: boolean;
  driftKg: number;
  driftPctFs: number;
  holdS: number;
  problems: string[];
}

/** Compares the reading at the start and end of a hold under load. */
export function checkCreep(
  fit: LoadCellFit,
  startRaw: number,
  endRaw: number,
  holdS: number,
  fullScaleKg: number
): CreepCheck {
  const driftKg = round6((endRaw - startRaw) / fit.gain);
  const driftPctFs = round6((Math.abs(driftKg) / fullScaleKg) * 100);
  const problems: string[] = [];
  if (holdS < CREEP_HOLD_S)
    problems.push(`hold lasted ${holdS} s; it must last ${CREEP_HOLD_S} s`);
  if (driftPctFs > MAX_CREEP_PCT_FS)
    problems.push(
      `drift ${driftKg} kg (${driftPctFs}% FS) over the hold exceeds ${MAX_CREEP_PCT_FS}% of full scale`
    );
  return { ok: problems.length === 0, driftKg, driftPctFs, holdS, problems };
}

export interface LoadCellCalibration {
  id: string;
  deviceId: string;
  channel: number;
  method: 'loadcell-multipoint-v1';
  fullScaleKg: number;
  points: CalibrationPoint[];
  fit: { gain: number; offset: number; r2: number; maxResidualPctFs: number };
  creep: { driftKg: number; driftPctFs: number; holdS: number };
  /** ms since the epoch. */
  performedAt: number;
  expiresAt: number;
  ambientTempC: number | null;
}

export function makeCalibration(input: {
  id: string;
  deviceId: string;
  channel: number;
  fullScaleKg: number;
  points: CalibrationPoint[];
  fit: LoadCellFit;
  creep: CreepCheck;
  performedAt: number;
  ambientTempC: number | null;
}): LoadCellCalibration {
  if (!input.fit.ok)
    throw new Error(`fit was rejected: ${input.fit.problems.join('; ')}`);
  if (!input.creep.ok)
    throw new Error(`creep check failed: ${input.creep.problems.join('; ')}`);
  const { gain, offset, r2, maxResidualPctFs } = input.fit;
  const { driftKg, driftPctFs, holdS } = input.creep;
  return {
    id: input.id,
    deviceId: input.deviceId,
    channel: input.channel,
    method: 'loadcell-multipoint-v1',
    fullScaleKg: input.fullScaleKg,
    points: input.points,
    fit: { gain, offset, r2, maxResidualPctFs },
    creep: { driftKg, driftPctFs, holdS },
    performedAt: input.performedAt,
    expiresAt: input.performedAt + CALIBRATION_DAYS * DAY_MS,
    ambientTempC: input.ambientTempC,
  };
}

export const isExpired = (cal: LoadCellCalibration, nowMs: number) =>
  nowMs >= cal.expiresAt;

export const toKg = (cal: LoadCellCalibration, raw: number) =>
  (raw - cal.fit.offset) / cal.fit.gain;
