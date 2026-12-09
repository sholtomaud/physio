// physio measures as GSSK Studio observations (#75). The studio reads a CSV
// with model time in the first column and one series per column, headings
// matched to node ids (sholtomaud/gssk-studio FR-OBS-001); a sidecar JSON
// carries each series' provenance (MS-3). Missing values stay empty; nothing
// is interpolated or filled in. Pure.

import type { Measure } from '../measures/types.ts';
import type { CheckIn } from '../checkin/checkin.ts';

export interface DatedMeasure {
  /** The column heading, e.g. "resting-heart-rate". */
  series: string;
  /** Local date, YYYY-MM-DD. */
  day: string;
  /** Epoch ms, when the time of day is known. */
  atMs?: number;
  measure: Measure;
}

export type TimeAxis =
  { unit: 'days'; origin: string } | { unit: 'seconds'; originMs: number };

export interface GsskOptions {
  series: readonly string[];
  /** Inclusive local dates, YYYY-MM-DD. */
  from: string;
  to: string;
  time: TimeAxis;
  /** Include values below quality 1, with a quality column per series. */
  includeAll?: boolean;
}

export interface SeriesProvenance {
  column: string;
  unit: string | null;
  algorithms: { id: string; version: number }[];
  recordingIds: string[];
  calibrationIds: string[];
  count: number;
  /** Values dropped because a later one fell on the same day. */
  superseded: number;
  qualityColumn: string | null;
}

export interface GsskSidecar {
  format: 'physio-gssk-observations';
  version: 1;
  notice: string;
  range: { from: string; to: string };
  qualityFilter: 'quality 1 only' | 'all, with quality columns';
  time:
    | { column: 'time_days'; unit: 'days'; origin: string }
    | { column: 'time_s'; unit: 'seconds'; origin: string };
  series: SeriesProvenance[];
}

const NOTICE =
  'From physio, a self-built, uncertified diagnostic tool. Values are as measured; missing ones are left empty and never filled in.';

const DAY_MS = 86_400_000;
const dayIndex = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A number as gssk-studio reads it: decimal point, no grouping. */
const cell = (x: number) => String(Number(x.toPrecision(12)));

const quote = (s: string) =>
  /[",\r\n;\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;

export function gsskExport(
  data: DatedMeasure[],
  opts: GsskOptions
): { csv: string; sidecar: GsskSidecar } {
  for (const d of [opts.from, opts.to])
    if (!DATE.test(d)) throw new Error(`range: ${d} is not YYYY-MM-DD`);
  if (opts.from > opts.to) throw new Error('range: from is after to');
  if (opts.series.length === 0) throw new Error('series: choose at least one');

  const wanted = new Set(opts.series);
  const kept = data.filter(
    (d) =>
      wanted.has(d.series) &&
      d.day >= opts.from &&
      d.day <= opts.to &&
      d.measure.value !== null &&
      Number.isFinite(d.measure.value) &&
      (opts.includeAll || d.measure.quality === 1)
  );

  const seconds = opts.time.unit === 'seconds';
  if (seconds && kept.some((d) => d.atMs === undefined))
    throw new Error(
      'seconds: every value needs its time of day; export in days instead'
    );

  // Row key → series → measure (latest wins within a day).
  const rows = new Map<number, Map<string, DatedMeasure>>();
  const superseded = new Map<string, number>();
  const timeOf = (d: DatedMeasure) =>
    opts.time.unit === 'seconds'
      ? (d.atMs! - opts.time.originMs) / 1000
      : dayIndex(d.day) - dayIndex(opts.time.origin);
  for (const d of kept) {
    const t = timeOf(d);
    const row = rows.get(t) ?? new Map<string, DatedMeasure>();
    rows.set(t, row);
    const prev = row.get(d.series);
    if (prev) {
      superseded.set(d.series, (superseded.get(d.series) ?? 0) + 1);
      if ((prev.atMs ?? 0) > (d.atMs ?? 0)) continue;
    }
    row.set(d.series, d);
  }
  if (opts.time.unit === 'days') {
    const origin = opts.time.origin;
    if (!DATE.test(origin))
      throw new Error(`origin: ${origin} is not YYYY-MM-DD`);
    for (let i = dayIndex(opts.from); i <= dayIndex(opts.to); i++) {
      const t = i - dayIndex(origin);
      if (!rows.has(t)) rows.set(t, new Map());
    }
  }

  const series: SeriesProvenance[] = opts.series.map((s) => {
    const used = [...rows.values()].flatMap((r) => {
      const d = r.get(s);
      return d ? [d.measure] : [];
    });
    const units = [...new Set(used.map((u) => u.unit))];
    if (units.length > 1)
      throw new Error(
        `${s}: values in more than one unit (${units.join(', ')})`
      );
    const algorithms = new Map<string, { id: string; version: number }>();
    for (const u of used)
      algorithms.set(`${u.provenance.algorithm}@${u.provenance.version}`, {
        id: u.provenance.algorithm,
        version: u.provenance.version,
      });
    const uniq = (xs: string[]) => [...new Set(xs)].sort();
    return {
      column: s,
      unit: units[0] ?? null,
      algorithms: [...algorithms.values()],
      recordingIds: uniq(used.flatMap((u) => u.provenance.recordingIds)),
      calibrationIds: uniq(
        used.flatMap((u) =>
          u.provenance.calibrationId ? [u.provenance.calibrationId] : []
        )
      ),
      count: used.length,
      superseded: superseded.get(s) ?? 0,
      qualityColumn: opts.includeAll ? `${s}_quality` : null,
    };
  });

  const timeColumn = seconds ? 'time_s' : 'time_days';
  const head = [timeColumn];
  for (const s of series) {
    head.push(s.column);
    if (s.qualityColumn) head.push(s.qualityColumn);
  }
  const lines = [head.map(quote).join(',')];
  for (const t of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(t)!;
    const cells = [cell(t)];
    for (const s of series) {
      const d = row.get(s.column);
      cells.push(d ? cell(d.measure.value!) : '');
      if (s.qualityColumn) cells.push(d ? cell(d.measure.quality) : '');
    }
    lines.push(cells.join(','));
  }

  return {
    csv: `${lines.join('\r\n')}\r\n`,
    sidecar: {
      format: 'physio-gssk-observations',
      version: 1,
      notice: NOTICE,
      range: { from: opts.from, to: opts.to },
      qualityFilter: opts.includeAll
        ? 'all, with quality columns'
        : 'quality 1 only',
      time:
        opts.time.unit === 'seconds'
          ? {
              column: 'time_s',
              unit: 'seconds',
              origin: new Date(opts.time.originMs).toISOString(),
            }
          : { column: 'time_days', unit: 'days', origin: opts.time.origin },
      series,
    },
  };
}

/** Check-ins as dated measures: resting heart rate and RMSSD. */
export function checkInSeries(checkIns: CheckIn[]): DatedMeasure[] {
  const one = (
    c: CheckIn,
    series: string,
    algorithm: string,
    unit: string,
    value: number | null
  ): DatedMeasure => ({
    series,
    day: c.day,
    measure: {
      value,
      unit,
      quality: c.quality,
      provenance: {
        algorithm,
        version: 1,
        calibrationId: null,
        recordingIds: [],
      },
      notes: [],
      citations: ['TaskForce1996'],
      smallestDetectableChange: null,
    },
  });
  return checkIns.flatMap((c) => [
    one(c, 'resting-heart-rate', 'hrv/mean-hr', 'bpm', c.restingHr),
    one(c, 'rmssd', 'hrv/rmssd', 'ms', c.rmssd),
  ]);
}
