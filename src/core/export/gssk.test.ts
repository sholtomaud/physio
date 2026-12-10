import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkInSeries, gsskExport, type DatedMeasure } from './gssk.ts';
import type { Measure } from '../measures/types.ts';
import type { CheckIn } from '../checkin/checkin.ts';

const m = (value: number | null, quality = 1, rec = 'r1'): Measure => ({
  value,
  unit: 'bpm',
  quality,
  provenance: {
    algorithm: 'hrv/mean-hr',
    version: 1,
    calibrationId: null,
    recordingIds: [rec],
  },
  notes: [],
  citations: [],
  smallestDetectableChange: null,
});

const hr = (day: string, value: number | null, quality = 1): DatedMeasure => ({
  series: 'resting-heart-rate',
  day,
  measure: m(value, quality, `rec-${day}`),
});

// gssk-studio's observation import (src/fit/csv.ts, src/fit/observations.ts):
// a heading row; numeric model time in the first column; each other column a
// series whose heading is matched to a node id or label ignoring case and
// punctuation; an empty cell is no observation. A decimal comma is accepted
// there only as a fallback, so we always write a point.
function readAsStudio(csv: string) {
  const lines = csv.split('\r\n');
  assert.equal(lines.at(-1), '', 'ends with CRLF');
  const [head, ...rows] = lines.slice(0, -1).map((l) => l.split(','));
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  assert.equal(new Set(head.map(key)).size, head.length, 'headings distinct');
  for (const r of rows) {
    assert.equal(r.length, head.length);
    assert.ok(Number.isFinite(Number(r[0])), `time ${r[0]}`);
    for (const c of r.slice(1))
      assert.ok(c === '' || /^-?\d+(\.\d+)?(e-?\d+)?$/.test(c), `cell ${c}`);
  }
  return { head, rows };
}

test('daily series: one row per day from the origin, empty cells for missing days', () => {
  const { csv } = gsskExport([hr('2026-12-01', 61), hr('2026-12-03', 59.5)], {
    series: ['resting-heart-rate'],
    from: '2026-12-01',
    to: '2026-12-04',
    time: { unit: 'days', origin: '2026-11-30' },
  });
  const { head, rows } = readAsStudio(csv);
  assert.deepEqual(head, ['time_days', 'resting-heart-rate']);
  assert.deepEqual(rows, [
    ['1', '61'],
    ['2', ''],
    ['3', '59.5'],
    ['4', ''],
  ]);
});

test('only quality-1 values by default; the option adds all with a quality column', () => {
  const data = [hr('2026-12-01', 61), hr('2026-12-02', 70, 0.4)];
  const opts = {
    series: ['resting-heart-rate'],
    from: '2026-12-01',
    to: '2026-12-02',
    time: { unit: 'days', origin: '2026-12-01' },
  } as const;
  assert.deepEqual(readAsStudio(gsskExport(data, opts).csv).rows, [
    ['0', '61'],
    ['1', ''],
  ]);
  const all = readAsStudio(gsskExport(data, { ...opts, includeAll: true }).csv);
  assert.deepEqual(all.head, [
    'time_days',
    'resting-heart-rate',
    'resting-heart-rate_quality',
  ]);
  assert.deepEqual(all.rows, [
    ['0', '61', '1'],
    ['1', '70', '0.4'],
  ]);
});

test('values outside the range, of other series, or null are left out', () => {
  const { csv } = gsskExport(
    [
      hr('2026-11-01', 80),
      hr('2026-12-01', null),
      { ...hr('2026-12-01', 30), series: 'rmssd' },
    ],
    {
      series: ['resting-heart-rate'],
      from: '2026-12-01',
      to: '2026-12-01',
      time: { unit: 'days', origin: '2026-12-01' },
    }
  );
  assert.deepEqual(readAsStudio(csv).rows, [['0', '']]);
});

test('two values on one day: the later one is kept and the sidecar says so', () => {
  const a = { ...hr('2026-12-01', 61), atMs: 1000 };
  const b = { ...hr('2026-12-01', 63), atMs: 2000 };
  const { csv, sidecar } = gsskExport([b, a], {
    series: ['resting-heart-rate'],
    from: '2026-12-01',
    to: '2026-12-01',
    time: { unit: 'days', origin: '2026-12-01' },
  });
  assert.deepEqual(readAsStudio(csv).rows, [['0', '63']]);
  assert.equal(sidecar.series[0].superseded, 1);
});

test('seconds: one row per timestamp from the origin, no grid', () => {
  const { csv } = gsskExport(
    [
      { ...hr('2026-12-01', 61), atMs: 10_000 },
      { ...hr('2026-12-01', 62), atMs: 70_000, series: 'rmssd' },
    ],
    {
      series: ['resting-heart-rate', 'rmssd'],
      from: '2026-12-01',
      to: '2026-12-01',
      time: { unit: 'seconds', originMs: 0 },
    }
  );
  const { head, rows } = readAsStudio(csv);
  assert.deepEqual(head, ['time_s', 'resting-heart-rate', 'rmssd']);
  assert.deepEqual(rows, [
    ['10', '61', ''],
    ['70', '', '62'],
  ]);
  assert.throws(
    () =>
      gsskExport([hr('2026-12-01', 61)], {
        series: ['resting-heart-rate'],
        from: '2026-12-01',
        to: '2026-12-01',
        time: { unit: 'seconds', originMs: 0 },
      }),
    /time of day/
  );
});

test('the sidecar gives each series its unit, algorithms, versions and recordings (MS-3)', () => {
  const { sidecar } = gsskExport([hr('2026-12-01', 61), hr('2026-12-02', 60)], {
    series: ['resting-heart-rate'],
    from: '2026-12-01',
    to: '2026-12-02',
    time: { unit: 'days', origin: '2026-12-01' },
  });
  assert.deepEqual(sidecar.time, {
    column: 'time_days',
    unit: 'days',
    origin: '2026-12-01',
  });
  assert.deepEqual(sidecar.series, [
    {
      column: 'resting-heart-rate',
      unit: 'bpm',
      algorithms: [{ id: 'hrv/mean-hr', version: 1 }],
      recordingIds: ['rec-2026-12-01', 'rec-2026-12-02'],
      calibrationIds: [],
      count: 2,
      superseded: 0,
      qualityColumn: null,
    },
  ]);
  assert.match(sidecar.notice, /uncertified/);
});

test('mixed units in one series are refused rather than exported', () => {
  const other = hr('2026-12-02', 1);
  other.measure = { ...other.measure, unit: 'Hz' };
  assert.throws(
    () =>
      gsskExport([hr('2026-12-01', 61), other], {
        series: ['resting-heart-rate'],
        from: '2026-12-01',
        to: '2026-12-02',
        time: { unit: 'days', origin: '2026-12-01' },
      }),
    /unit/
  );
});

test('check-ins become resting heart rate and RMSSD series', () => {
  const c: CheckIn = {
    day: '2026-12-01',
    context: {
      posture: 'lying',
      fasting: true,
      caffeine: false,
      alcohol: false,
      exercise: false,
      sleepHours: 7,
      illness: false,
    },
    rmssd: 42,
    restingHr: 58,
    temperatureC: null,
    quality: 1,
  };
  const s = checkInSeries([
    c,
    { ...c, day: '2026-12-02', rmssd: null, restingHr: null, quality: 0.2 },
  ]);
  assert.deepEqual(
    s.map((x) => [
      x.series,
      x.day,
      x.measure.value,
      x.measure.unit,
      x.measure.quality,
    ]),
    [
      ['resting-heart-rate', '2026-12-01', 58, 'bpm', 1],
      ['rmssd', '2026-12-01', 42, 'ms', 1],
      ['resting-heart-rate', '2026-12-02', null, 'bpm', 0.2],
      ['rmssd', '2026-12-02', null, 'ms', 0.2],
    ]
  );
  assert.equal(s[0].measure.provenance.algorithm, 'hrv/mean-hr');
  assert.equal(s[1].measure.provenance.algorithm, 'hrv/rmssd');
});
