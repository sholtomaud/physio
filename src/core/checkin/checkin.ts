// The daily check-in (#20, ConOps S2): a 5-minute resting recording,
// resting heart rate and RMSSD, an optional temperature, and the session
// context MS-8 requires. Pure.
//
// Trends compare today with the person's own previous 7 days, via the
// rolling ln RMSSD baseline [Plews2013] in measures/hrv.ts, and describe
// today as within, above or below the range of those days. That is a
// description, not a threshold: no cut-off for "meaningful" change is
// claimed, since the evidence store has no reliability source yet (MS-7).

import { dayNumber, rollingBaseline } from '../measures/hrv.ts';

export const POSTURES = ['lying', 'sitting', 'standing'] as const;

/** MS-8: posture, fasting, caffeine, alcohol, exercise, sleep, illness. */
export interface SessionContext {
  posture: (typeof POSTURES)[number];
  fasting: boolean;
  /** In the last 12 hours. */
  caffeine: boolean;
  /** In the last 24 hours. */
  alcohol: boolean;
  /** Hard exercise in the last 24 hours. */
  exercise: boolean;
  sleepHours: number | null;
  illness: boolean;
}

export interface CheckIn {
  /** Local date, YYYY-MM-DD. */
  day: string;
  context: SessionContext;
  /** null when the recording was unusable. */
  rmssd: number | null;
  restingHr: number | null;
  temperatureC: number | null;
  quality: number;
}

export function validateContext(c: SessionContext): string[] {
  const problems: string[] = [];
  if (!(POSTURES as readonly string[]).includes(c.posture))
    problems.push('posture: lying, sitting or standing');
  for (const k of [
    'fasting',
    'caffeine',
    'alcohol',
    'exercise',
    'illness',
  ] as const)
    if (typeof c[k] !== 'boolean') problems.push(`${k}: yes or no`);
  if (
    c.sleepHours !== null &&
    !(
      typeof c.sleepHours === 'number' &&
      c.sleepHours >= 0 &&
      c.sleepHours <= 24
    )
  )
    problems.push('sleepHours: 0 to 24, or null');
  return problems;
}

const range = (xs: number[]): [number, number] | null =>
  xs.length ? [Math.min(...xs), Math.max(...xs)] : null;

function compare(
  name: string,
  unit: string,
  value: number | null,
  r: [number, number] | null
): string | undefined {
  if (value === null || r === null) return undefined;
  const where = value < r[0] ? 'below' : value > r[1] ? 'above' : 'within';
  return `${name} ${value} ${unit} is ${where} your previous 7 days (${r[0]}–${r[1]} ${unit}).`;
}

export function checkInTrend(all: CheckIn[], today: string) {
  const t = dayNumber(today);
  const previous = all.filter((c) => {
    const age = t - dayNumber(c.day);
    return age >= 1 && age <= 7;
  });
  const current = all.find((c) => c.day === today);
  const baseline = rollingBaseline(
    all.flatMap((c) =>
      c.rmssd === null ? [] : [{ day: c.day, rmssd: c.rmssd }]
    ),
    today
  );
  const rmssdRange = range(
    previous.flatMap((c) => (c.rmssd === null ? [] : [c.rmssd]))
  );
  const restingHrRange = range(
    previous.flatMap((c) => (c.restingHr === null ? [] : [c.restingHr]))
  );
  const statements: string[] = [];
  if (baseline.meanLnRmssd === null)
    statements.push(`No trend yet: ${baseline.unavailable}.`);
  else {
    const s = [
      compare('RMSSD', 'ms', current?.rmssd ?? null, rmssdRange),
      compare(
        'Resting heart rate',
        'bpm',
        current?.restingHr ?? null,
        restingHrRange
      ),
    ].filter((x): x is string => x !== undefined);
    statements.push(...s);
  }
  return { baseline, rmssdRange, restingHrRange, statements };
}
