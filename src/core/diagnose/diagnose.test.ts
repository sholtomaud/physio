import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, likelihoodRatios, SEPARATION_RATIO } from './diagnose.ts';
import type { Accuracy, Candidate, DiagnoseInput } from './types.ts';

const close = (a: number, b: number, tol: number) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

// Deeks & Altman 2004 [Deeks2004], Table 1: ≥40 pack-years of smoking in 42 of
// 148 people with obstructive airway disease and 2 of 144 without. With a
// pre-test probability of 0.1 the post-test probability is about 0.7.
const COPD: Candidate = {
  id: 'oad',
  name: 'Obstructive airway disease',
  pretest: {
    p: 0.1,
    cite: ['Deeks2004'],
    population: 'worked example',
    certainty: 'moderate',
  },
  confirmatoryTest: 'spirometry',
};
const SMOKING: Accuracy = {
  finding: 'smoking-40-pack-years',
  candidate: 'oad',
  sensitivity: 42 / 148,
  specificity: 142 / 144,
  cite: ['Deeks2004'],
  population: '292 adults referred for spirometry (Deeks2004 Table 1)',
  certainty: 'moderate',
};

const input = (extra: Partial<DiagnoseInput> = {}): DiagnoseInput => ({
  candidates: [COPD],
  accuracy: [SMOKING],
  observations: [
    { finding: 'smoking-40-pack-years', present: true, source: 'entered' },
  ],
  evidence: { version: 'test', date: '2026-12-09' },
  ...extra,
});

test('likelihood ratios from sensitivity and specificity match Deeks2004 (LR+ 20.4, LR− 0.73)', () => {
  const lr = likelihoodRatios(SMOKING);
  close(lr.positive, 20.43, 0.01);
  close(lr.negative, 0.726, 0.001);
  assert.deepEqual(
    likelihoodRatios({
      ...SMOKING,
      sensitivity: undefined,
      specificity: undefined,
      lrPositive: 5,
      lrNegative: 0.2,
    }),
    {
      positive: 5,
      negative: 0.2,
    }
  );
});

test('a positive finding moves 0.1 to about 0.7, as in Deeks2004', () => {
  const d = diagnose(input());
  const e = d.entries[0];
  close(e.postTest, 0.694, 0.001);
  assert.equal(e.pretest.p, 0.1);
  assert.equal(e.for.length, 1);
  close(e.for[0].lr, 20.43, 0.01);
  assert.deepEqual(e.against, []);
  assert.equal(e.confirmatoryTest, 'spirometry');
  assert.deepEqual(e.cite, ['Deeks2004']);
  assert.equal(e.certainty, 'moderate');
});

test('a negative finding moves it down with LR−', () => {
  const d = diagnose(
    input({
      observations: [
        { finding: 'smoking-40-pack-years', present: false, source: 'entered' },
      ],
    })
  );
  const e = d.entries[0];
  // odds 1/9 × 0.726 = 0.0807 → 0.0747
  close(e.postTest, 0.0747, 0.0005);
  assert.equal(e.against.length, 1);
});

test('independent findings multiply, and the output says it assumes independence', () => {
  const second: Accuracy = {
    ...SMOKING,
    finding: 'wheeze',
    sensitivity: undefined,
    specificity: undefined,
    lrPositive: 2,
    lrNegative: 0.5,
  };
  const d = diagnose(
    input({
      accuracy: [SMOKING, second],
      observations: [
        { finding: 'smoking-40-pack-years', present: true, source: 'entered' },
        { finding: 'wheeze', present: true, source: 'questionnaire' },
      ],
    })
  );
  // odds 1/9 × 20.43 × 2 = 4.54 → 0.820
  close(d.entries[0].postTest, 0.8195, 0.001);
  assert.match(d.assumptions.join(' '), /independent/);
});

test('a finding from physio’s own hardware without recorded accuracy only raises a hypothesis (DX-3)', () => {
  const d = diagnose(
    input({
      observations: [
        {
          finding: 'smoking-40-pack-years',
          present: true,
          source: 'physio-hardware',
          hardwareAccuracyRecorded: false,
        },
      ],
    })
  );
  const e = d.entries[0];
  assert.equal(e.postTest, 0.1);
  assert.deepEqual(e.for, []);
  assert.equal(e.hypothesesOnly.length, 1);
  assert.match(e.hypothesesOnly[0].reason, /DX-3/);
  const ok = diagnose(
    input({
      observations: [
        {
          finding: 'smoking-40-pack-years',
          present: true,
          source: 'physio-hardware',
          hardwareAccuracyRecorded: true,
        },
      ],
    })
  );
  close(ok.entries[0].postTest, 0.694, 0.001);
});

test('a finding with no accuracy data for a candidate does not move it, and says so', () => {
  const d = diagnose(
    input({
      observations: [{ finding: 'cough', present: true, source: 'entered' }],
    })
  );
  assert.equal(d.entries[0].postTest, 0.1);
  assert.match(d.entries[0].unused[0].reason, /No accuracy data/);
});

const ASTHMA: Candidate = {
  id: 'asthma',
  name: 'Asthma',
  pretest: {
    p: 0.1,
    cite: ['Deeks2004'],
    population: 'synthetic',
    certainty: 'low',
  },
  confirmatoryTest: 'spirometry with reversibility',
};

test('candidates are ranked, and close ones are called inseparable with the test that would separate them (DX-4)', () => {
  assert.equal(SEPARATION_RATIO, 3);
  // Synthetic numbers for the engine only.
  const discriminating: Accuracy[] = [
    {
      finding: 'reversibility',
      candidate: 'asthma',
      lrPositive: 8,
      lrNegative: 0.3,
      cite: ['Deeks2004'],
      population: 'synthetic',
      certainty: 'low',
    },
    {
      finding: 'reversibility',
      candidate: 'oad',
      lrPositive: 1.2,
      lrNegative: 0.9,
      cite: ['Deeks2004'],
      population: 'synthetic',
      certainty: 'low',
    },
  ];
  const d = diagnose(
    input({
      candidates: [COPD, ASTHMA],
      accuracy: [...discriminating],
      observations: [],
    })
  );
  assert.equal(d.separated, false);
  assert.match(
    d.separation,
    /cannot separate Obstructive airway disease and Asthma/
  );
  assert.equal(d.nextTest?.finding, 'reversibility');
  assert.match(d.nextTest!.why, /spirometry/);

  const after = diagnose(
    input({
      candidates: [COPD, ASTHMA],
      accuracy: [...discriminating],
      observations: [
        { finding: 'reversibility', present: true, source: 'entered' },
      ],
    })
  );
  assert.deepEqual(
    after.entries.map((e) => e.candidate),
    ['asthma', 'oad']
  );
  assert.equal(after.separated, true);
  assert.equal(after.nextTest, undefined);
});

test('the result carries the evidence version and date (DX-5) and the lowest certainty used', () => {
  const d = diagnose(input({ accuracy: [{ ...SMOKING, certainty: 'low' }] }));
  assert.deepEqual(d.evidence, { version: 'test', date: '2026-12-09' });
  assert.equal(d.entries[0].certainty, 'low');
});

test('impossible inputs are refused rather than computed', () => {
  assert.throws(
    () =>
      diagnose(
        input({ candidates: [{ ...COPD, pretest: { ...COPD.pretest, p: 1 } }] })
      ),
    /pre-test/
  );
  assert.throws(
    () => diagnose(input({ accuracy: [{ ...SMOKING, specificity: 0 }] })),
    /accuracy/
  );
  assert.throws(
    () =>
      diagnose(input({ accuracy: [{ ...SMOKING, sensitivity: undefined }] })),
    /accuracy/
  );
  assert.throws(
    () => diagnose(input({ accuracy: [SMOKING, SMOKING] })),
    /twice/
  );
  assert.throws(
    () => diagnose(input({ accuracy: [{ ...SMOKING, cite: [] }] })),
    /cite/
  );
  assert.throws(
    () => diagnose(input({ accuracy: [{ ...SMOKING, population: '' }] })),
    /population/
  );
});
