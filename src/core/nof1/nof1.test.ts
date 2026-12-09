import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tCdf, tQuantile } from './stats.ts';
import {
  phaseOf,
  sealPlan,
  validatePlan,
  planChanged,
  type Plan,
} from './plan.ts';
import { analyse, type DayValue } from './analyse.ts';
import { lintEffectClaims } from './claims.ts';

const close = (a: number, b: number, tol: number) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('Student t quantiles match the printed tables', () => {
  close(tQuantile(0.975, 5), 2.5706, 1e-3);
  close(tQuantile(0.975, 10), 2.2281, 1e-3);
  close(tQuantile(0.975, 30), 2.0423, 1e-3);
  close(tQuantile(0.95, 1), 6.3138, 1e-3);
  close(tQuantile(0.5, 7), 0, 1e-9);
  close(tCdf(0, 4), 0.5, 1e-12);
  close(tCdf(2.2281, 10) + tCdf(-2.2281, 10), 1, 1e-9);
});

const plan = (): Plan => ({
  id: 'slow-breathing',
  hypothesis: 'H2',
  outcome: 'hrv',
  direction: 'increase',
  phases: [
    { label: 'A', days: 14 },
    { label: 'B', days: 14 },
    { label: 'A', days: 14 },
  ],
  start: '2027-01-04',
  minimumPerPhase: 7,
});

test('a plan needs an outcome, alternating A/B phases and a start date', () => {
  assert.deepEqual(validatePlan(plan()), []);
  assert.match(validatePlan({ ...plan(), outcome: '' }).join(), /outcome/);
  assert.match(
    validatePlan({ ...plan(), phases: [{ label: 'A', days: 7 }] }).join(),
    /phases/
  );
  assert.match(
    validatePlan({
      ...plan(),
      phases: [
        { label: 'A', days: 7 },
        { label: 'A', days: 7 },
      ],
    }).join(),
    /alternate/
  );
  assert.match(validatePlan({ ...plan(), start: '4/1/27' }).join(), /start/);
});

test('phases follow each other from the start date', () => {
  const p = plan();
  assert.equal(phaseOf('2027-01-03', p), null);
  assert.deepEqual(phaseOf('2027-01-04', p), { index: 0, label: 'A' });
  assert.deepEqual(phaseOf('2027-01-18', p), { index: 1, label: 'B' });
  assert.deepEqual(phaseOf('2027-02-14', p), { index: 2, label: 'A' });
  assert.equal(phaseOf('2027-02-15', p), null);
});

test('a plan sealed after phase A has started is refused (NF-1)', () => {
  assert.throws(() => sealPlan(plan(), '2027-01-04T07:00:00Z'), /before/);
  const sealed = sealPlan(plan(), '2027-01-03T20:00:00Z');
  assert.equal(sealed.sealedAt, '2027-01-03T20:00:00Z');
  assert.equal(planChanged(sealed, plan()), false);
  assert.equal(planChanged(sealed, { ...plan(), minimumPerPhase: 3 }), true);
});

// A seeded generator, for simulations with known answers.
function rng(seed: number) {
  let a = seed >>> 0;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => {
    const u = uniform() || 1e-12;
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * uniform());
  };
}

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Daily values: baseline 50, `effect` added in B phases, AR(1) noise. */
function simulate(p: Plan, effect: number, rho: number, seed: number) {
  const normal = rng(seed);
  const out: DayValue[] = [];
  const total = p.phases.reduce((a, b) => a + b.days, 0);
  let e = normal() / Math.sqrt(1 - rho * rho);
  for (let i = 0; i < total; i++) {
    const day = addDays(p.start, i);
    const phase = phaseOf(day, p)!;
    out.push({ day, value: 50 + (phase.label === 'B' ? effect : 0) + 5 * e });
    e = rho * e + normal();
  }
  return out;
}

test('a known effect is found, with an interval that covers it', () => {
  const sealed = sealPlan(plan(), '2027-01-01T00:00:00Z');
  const r = analyse(sealed, plan(), simulate(plan(), 8, 0.5, 1));
  assert.equal(r.status, 'analysed');
  if (r.status !== 'analysed') return;
  assert.ok(r.interval[0] < 8 && 8 < r.interval[1], `${r.interval}`);
  assert.equal(r.conclusion, 'increase');
  assert.equal(r.n.A, 28);
  assert.equal(r.n.B, 14);
  assert.ok(r.rho > 0.2 && r.rho < 0.8, `rho ${r.rho}`);
  assert.equal(r.planChanged, false);
});

test('over many simulations the 95% interval covers the true effect about 95% of the time, with autocorrelation', () => {
  const sealed = sealPlan(plan(), '2027-01-01T00:00:00Z');
  let covered = 0;
  let nullPositive = 0;
  const runs = 400;
  for (let s = 0; s < runs; s++) {
    const r = analyse(sealed, plan(), simulate(plan(), 5, 0.6, 1000 + s));
    if (r.status === 'analysed' && r.interval[0] <= 5 && 5 <= r.interval[1])
      covered++;
    const n = analyse(sealed, plan(), simulate(plan(), 0, 0.6, 5000 + s));
    if (n.status === 'analysed' && n.conclusion !== 'inconclusive')
      nullPositive++;
  }
  const coverage = covered / runs;
  const falsePositive = nullPositive / runs;
  assert.ok(coverage >= 0.9 && coverage <= 0.99, `coverage ${coverage}`);
  assert.ok(falsePositive <= 0.1, `false positives ${falsePositive}`);
});

test('ignoring autocorrelation would undercover; the analysis does not', () => {
  const sealed = sealPlan(plan(), '2027-01-01T00:00:00Z');
  let naive = 0;
  let ours = 0;
  const runs = 300;
  for (let s = 0; s < runs; s++) {
    const r = analyse(sealed, plan(), simulate(plan(), 0, 0.7, 9000 + s));
    if (r.status !== 'analysed') continue;
    if (r.naiveInterval[0] <= 0 && 0 <= r.naiveInterval[1]) naive++;
    if (r.interval[0] <= 0 && 0 <= r.interval[1]) ours++;
  }
  assert.ok(naive / runs < 0.85, `naive ${naive / runs}`);
  assert.ok(ours / runs >= 0.9, `ours ${ours / runs}`);
});

test('too few values in a phase, or data outside the phases, are not analysed as if fine', () => {
  const sealed = sealPlan(plan(), '2027-01-01T00:00:00Z');
  const data = simulate(plan(), 5, 0.3, 7).filter(
    (d, i) => i < 14 || i % 4 === 0
  );
  const r = analyse(sealed, plan(), data);
  assert.equal(r.status, 'insufficient-data');
  assert.match(r.status === 'insufficient-data' ? r.reason : '', /minimum/);
  const before = [
    { day: '2026-12-30', value: 1 },
    ...simulate(plan(), 5, 0.3, 8),
  ];
  const ok = analyse(sealed, plan(), before);
  assert.equal(ok.status, 'analysed');
  if (ok.status === 'analysed') assert.equal(ok.excluded, 1);
});

test('a result under a changed plan says so', () => {
  const sealed = sealPlan(plan(), '2027-01-01T00:00:00Z');
  const r = analyse(
    sealed,
    { ...plan(), minimumPerPhase: 3 },
    simulate(plan(), 5, 0.3, 9)
  );
  assert.equal(r.planChanged, true);
});

test('the LLM may not claim an effect the analysis does not show (NF-2)', () => {
  const sealed = sealPlan(plan(), '2027-01-01T00:00:00Z');
  const none = analyse(sealed, plan(), simulate(plan(), 0, 0.3, 12345));
  assert.equal(none.status, 'analysed');
  if (none.status !== 'analysed') return;
  assert.equal(none.conclusion, 'inconclusive');
  assert.match(
    lintEffectClaims('Slow breathing improved your HRV.', none).join(),
    /inconclusive/
  );
  assert.deepEqual(
    lintEffectClaims(
      'The analysis could not separate the phases: no detectable effect.',
      none
    ),
    []
  );
  const yes = analyse(sealed, plan(), simulate(plan(), 12, 0.3, 2));
  assert.equal(yes.status, 'analysed');
  if (yes.status !== 'analysed') return;
  assert.equal(yes.conclusion, 'increase');
  assert.deepEqual(lintEffectClaims('Your HRV increased in phase B.', yes), []);
  assert.match(
    lintEffectClaims('Your HRV decreased in phase B.', yes).join(),
    /increase/
  );
});
