import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkHypotheses,
  renderHypotheses,
  runSealed,
  type Hypothesis,
  type HypothesisContext,
  type SealedHypothesisPlan,
} from './hypotheses.ts';
import type { Schema } from './schema.ts';

const schema: Schema = { type: 'object', required: ['hypotheses'] };

const ctx = (sealed: SealedHypothesisPlan[] = []): HypothesisContext => ({
  schema,
  measures: new Set(['hrv', 'resting-heart-rate']),
  references: new Set(['Plews2013', 'Kravitz2014']),
  sealed: new Map(sealed.map((s) => [s.hypothesis, s])),
});

const h = (extra: Partial<Hypothesis> = {}): Hypothesis => ({
  id: 'H2',
  title: 'Slow breathing raises next-morning RMSSD',
  statement: 'Daily slow breathing raises next-morning RMSSD.',
  prediction: 'Morning RMSSD is higher in B than in either A phase.',
  refutation: 'B does not exceed both A phases by more than the SDC.',
  conjecture: true,
  measures: ['hrv'],
  primaryOutcome: 'hrv',
  design: 'n-of-1',
  readiness: 'testable-now',
  analysisPlan: {
    test: 'B − A by regression with AR(1) errors',
    effectSize: 'mean difference, ms',
    interval: '95% t interval',
    alpha: null,
    minimumData: '7 mornings per phase label',
  },
  nof1: {
    id: 'H2',
    outcome: 'hrv',
    direction: 'increase',
    phases: [
      { label: 'A', days: 14 },
      { label: 'B', days: 14 },
      { label: 'A', days: 14 },
    ],
    start: '2027-01-04',
    minimumPerPhase: 7,
  },
  status: 'planned',
  cite: ['Kravitz2014'],
  ...extra,
});

const sealedFrom = (x: Hypothesis): SealedHypothesisPlan => ({
  hypothesis: x.id,
  sealedAt: '2027-01-01T09:00:00+11:00',
  analysisPlan: x.analysisPlan,
  nof1: x.nof1,
});

test('a planned hypothesis with known measures and keys passes', () => {
  assert.deepEqual(checkHypotheses({ hypotheses: [h()] }, ctx()), []);
});

test('unknown measures, unknown keys and duplicate ids are reported', () => {
  const problems = checkHypotheses(
    {
      hypotheses: [
        h({ measures: ['telepathy'], cite: ['Nobody1999'] }),
        h({ primaryOutcome: 'grip' }),
      ],
    },
    ctx()
  ).join('\n');
  assert.match(problems, /telepathy/);
  assert.match(problems, /Nobody1999/);
  assert.match(problems, /H2 is listed twice/);
  assert.match(problems, /primaryOutcome grip/);
});

test('an n-of-1 hypothesis needs a valid n-of-1 plan for its outcome before it collects', () => {
  assert.deepEqual(
    checkHypotheses({ hypotheses: [h({ nof1: undefined })] }, ctx()),
    []
  );
  const noPlan = h({ nof1: undefined, status: 'collecting' });
  assert.match(
    checkHypotheses({ hypotheses: [noPlan] }, ctx([sealedFrom(noPlan)])).join(),
    /nof1/
  );
  const bad = h();
  bad.nof1 = { ...bad.nof1!, outcome: 'resting-heart-rate' };
  assert.match(
    checkHypotheses({ hypotheses: [bad] }, ctx()).join(),
    /primary outcome/
  );
});

test('once collecting, the plan must match its sealed copy exactly', () => {
  const collecting = h({ status: 'collecting' });
  assert.match(
    checkHypotheses({ hypotheses: [collecting] }, ctx()).join(),
    /sealed plan/
  );
  assert.deepEqual(
    checkHypotheses(
      { hypotheses: [collecting] },
      ctx([sealedFrom(collecting)])
    ),
    []
  );
  const edited = h({
    status: 'collecting',
    analysisPlan: { ...collecting.analysisPlan, interval: '90% t interval' },
  });
  assert.match(
    checkHypotheses(
      { hypotheses: [edited] },
      ctx([sealedFrom(collecting)])
    ).join(),
    /differs from its sealed plan/
  );
});

test('a sealed plan for a hypothesis still planned, or for none, is an error', () => {
  assert.match(
    checkHypotheses({ hypotheses: [h()] }, ctx([sealedFrom(h())])).join(),
    /planned/
  );
  assert.match(
    checkHypotheses(
      { hypotheses: [h()] },
      ctx([{ ...sealedFrom(h()), hypothesis: 'H9' }])
    ).join(),
    /H9/
  );
});

test('the generated page lists every hypothesis with its refutation and status', () => {
  const md = renderHypotheses({ hypotheses: [h()] });
  assert.match(md, /Generated/);
  assert.match(md, /## H2\. Slow breathing raises next-morning RMSSD/);
  assert.match(md, /\*\*Refuted if:\*\* B does not exceed/);
  assert.match(md, /Conjecture/);
  assert.match(md, /planned/);
});

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

test('the sealed plan is what runs, and a changed plan is marked', () => {
  const x = h({ status: 'collecting' });
  const sealed = sealedFrom(x);
  const data = Array.from({ length: 42 }, (_, i) => ({
    day: addDays('2027-01-04', i),
    value: (i >= 14 && i < 28 ? 60 : 50) + ((i * 7) % 5),
  }));
  const r = runSealed(sealed, x, data);
  assert.equal(r.analysis.status, 'analysed');
  assert.equal(r.underChangedPlan, false);
  assert.equal(r.suggestedStatus, 'supported');
  const changed = runSealed(
    sealed,
    h({ status: 'collecting', nof1: { ...x.nof1!, minimumPerPhase: 3 } }),
    data
  );
  assert.equal(changed.underChangedPlan, true);
  assert.equal(changed.analysis.status, 'analysed');
});
