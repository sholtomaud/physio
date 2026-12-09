import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkInTrend,
  validateContext,
  type CheckIn,
  type SessionContext,
} from './checkin.ts';

const context: SessionContext = {
  posture: 'lying',
  fasting: true,
  caffeine: false,
  alcohol: false,
  exercise: false,
  sleepHours: 7.5,
  illness: false,
};

test('session context covers every MS-8 item and rejects bad values', () => {
  assert.deepEqual(validateContext(context), []);
  assert.deepEqual(
    validateContext({
      ...context,
      posture: 'upside-down' as never,
      sleepHours: 30,
    }),
    ['posture: lying, sitting or standing', 'sleepHours: 0 to 24, or null']
  );
  assert.deepEqual(validateContext({ ...context, sleepHours: null }), []);
});

const day = (d: number, rmssd: number | null, hr: number): CheckIn => ({
  day: `2026-12-${String(d).padStart(2, '0')}`,
  context,
  rmssd,
  restingHr: hr,
  temperatureC: null,
  quality: 1,
});

test('trend: today against the previous 7 days, with their range', () => {
  const history = [40, 42, 38, 41, 39, 43, 37].map((r, i) =>
    day(i + 1, r, 55 + i)
  );
  const t = checkInTrend([...history, day(8, 30, 63)], '2026-12-08');
  assert.equal(t.baseline.n, 7);
  assert.deepEqual(t.rmssdRange, [37, 43]);
  assert.deepEqual(t.restingHrRange, [55, 61]);
  assert.deepEqual(t.statements, [
    'RMSSD 30 ms is below your previous 7 days (37–43 ms).',
    'Resting heart rate 63 bpm is above your previous 7 days (55–61 bpm).',
  ]);
});

test('trend within range says so; too little history says what is missing', () => {
  const history = [40, 42, 38].map((r, i) => day(i + 5, r, 56));
  const ok = checkInTrend([...history, day(8, 41, 56)], '2026-12-08');
  assert.deepEqual(ok.statements, [
    'RMSSD 41 ms is within your previous 7 days (38–42 ms).',
    'Resting heart rate 56 bpm is within your previous 7 days (56–56 bpm).',
  ]);
  const thin = checkInTrend([day(7, 40, 56), day(8, 41, 56)], '2026-12-08');
  assert.match(
    thin.statements[0],
    /No trend yet: needs RMSSD on at least 3 of the previous 7 days/
  );
});

test('a check-in without RMSSD (unusable recording) is left out of the baseline', () => {
  const history = [40, null, 38, 41].map((r, i) => day(i + 4, r, 56));
  const t = checkInTrend([...history, day(8, 39, 56)], '2026-12-08');
  assert.equal(t.baseline.n, 3);
});
