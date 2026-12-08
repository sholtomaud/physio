import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkCreep,
  createCollector,
  fitLoadCell,
  isExpired,
  makeCalibration,
  toKg,
  CALIBRATION_DAYS,
} from './loadcell.ts';

const OFFSET = 8000;
const GAIN = 22000; // counts per kg
const point = (massKg: number, noise = 0) => ({
  massKg,
  raw: OFFSET + GAIN * massKg + noise,
});

test('a linear cell fits gain and offset exactly (MS-1)', () => {
  const fit = fitLoadCell([point(0), point(5), point(10), point(20)], 50);
  assert.deepEqual(fit.problems, []);
  assert.equal(fit.ok, true);
  assert.ok(Math.abs(fit.gain - GAIN) < 1e-6);
  assert.ok(Math.abs(fit.offset - OFFSET) < 1e-6);
  assert.ok(1 - fit.r2 < 1e-12);
  assert.ok(fit.maxResidualPctFs < 1e-9);
});

test('fewer than a zero and two known masses is rejected (MS-1)', () => {
  assert.deepEqual(fitLoadCell([point(0), point(10)], 50).problems, [
    'need a zero point and at least 2 known masses; got 1 known mass',
  ]);
  assert.deepEqual(fitLoadCell([point(5), point(10)], 50).problems, [
    'need a zero point (nothing on the cell)',
  ]);
});

test('residuals over 0.5% of full scale are rejected (MS-1)', () => {
  // 0.3 kg off on a 50 kg cell is 0.6% FS.
  const fit = fitLoadCell(
    [point(0), point(10, 0.45 * GAIN), point(20), point(30)],
    50
  );
  assert.equal(fit.ok, false);
  assert.ok(fit.maxResidualPctFs > 0.5);
  assert.match(fit.problems.join(), /residual .* exceeds 0\.5% of full scale/);
});

test('r² under 0.999 is rejected (MS-1)', () => {
  const fit = fitLoadCell(
    [point(0), point(1, 0.4 * GAIN), point(2, -0.4 * GAIN), point(3)],
    1000 // a huge full scale so only r² fails
  );
  assert.ok(fit.r2 < 0.999);
  assert.deepEqual(
    fit.problems.filter((p) => p.startsWith('r²')),
    [`r² ${fit.r2.toFixed(4)} is below 0.999`]
  );
});

test('a cell whose reading does not change with mass is rejected', () => {
  const fit = fitLoadCell(
    [
      { massKg: 0, raw: 5 },
      { massKg: 5, raw: 5 },
      { massKg: 10, raw: 5 },
    ],
    50
  );
  assert.equal(fit.ok, false);
  assert.deepEqual(fit.problems, ['the reading does not change with mass']);
});

test('a collector averages the next N samples and reports their spread', () => {
  const c = createCollector(4);
  assert.equal(c.push([10, 12]), false);
  assert.equal(c.push([14, 16, 99]), true);
  assert.deepEqual(c.result(), { mean: 13, sd: Math.sqrt(20 / 3), n: 4 });
});

test('creep over a 60 s hold is checked against 0.5% of full scale', () => {
  const fit = fitLoadCell([point(0), point(10), point(20)], 50);
  const ok = checkCreep(fit, OFFSET + GAIN * 20, OFFSET + GAIN * 20.2, 60, 50);
  assert.deepEqual(ok, {
    ok: true,
    driftKg: 0.2,
    driftPctFs: 0.4,
    holdS: 60,
    problems: [],
  });
  const bad = checkCreep(fit, OFFSET + GAIN * 20, OFFSET + GAIN * 20.5, 60, 50);
  assert.equal(bad.ok, false);
  const short = checkCreep(fit, 0, 0, 30, 50);
  assert.deepEqual(short.problems, ['hold lasted 30 s; it must last 60 s']);
});

test('a calibration record expires after 30 days and converts raw to kg (MS-2)', () => {
  const fit = fitLoadCell([point(0), point(10), point(20)], 50);
  const creep = checkCreep(fit, 0, 0, 60, 50);
  const day = 86_400_000;
  const cal = makeCalibration({
    id: 'cal-1',
    deviceId: 'hub-01',
    channel: 0,
    fullScaleKg: 50,
    points: [point(0), point(10), point(20)],
    fit,
    creep,
    performedAt: 1_000 * day,
    ambientTempC: 21,
  });
  assert.equal(CALIBRATION_DAYS, 30);
  assert.equal(cal.method, 'loadcell-multipoint-v1');
  assert.equal(cal.expiresAt, 1_030 * day);
  assert.equal(isExpired(cal, 1_029 * day), false);
  assert.equal(isExpired(cal, 1_030 * day), true);
  assert.ok(Math.abs(toKg(cal, OFFSET + GAIN * 12.5) - 12.5) < 1e-9);
});

test('a failed fit or creep check cannot become a calibration record', () => {
  const bad = fitLoadCell([point(0), point(10)], 50);
  const good = fitLoadCell([point(0), point(10), point(20)], 50);
  const base = {
    id: 'x',
    deviceId: 'h',
    channel: 0,
    fullScaleKg: 50,
    points: [],
    performedAt: 0,
    ambientTempC: null,
  };
  assert.throws(
    () =>
      makeCalibration({
        ...base,
        fit: bad,
        creep: checkCreep(good, 0, 0, 60, 50),
      }),
    /fit was rejected/
  );
  assert.throws(
    () =>
      makeCalibration({
        ...base,
        fit: good,
        creep: checkCreep(good, 0, 0, 10, 50),
      }),
    /creep check failed/
  );
});
