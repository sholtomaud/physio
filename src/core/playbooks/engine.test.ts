import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findStratum, holds, normalCdf, runPlaybook } from './engine.ts';
import type { MeasureInput, Playbook, PlaybookInput } from './types.ts';

// A synthetic playbook: its numbers are made up and test the engine only.
const playbook: Playbook = {
  id: 'grip-strength',
  version: '1.0.0',
  title: 'Grip strength',
  measure: 'grip-strength',
  requires: { quality: 0.8, context: ['sex', 'age'] },
  norms: {
    cite: ['NormKey'],
    instrument: 'Jamar dynamometer',
    validatedInstruments: ['Validated rig'],
    instrumentCaveat: { text: 'Not a Jamar.', cite: ['CaveatKey'] },
    strata: [
      { sex: 'female', ageMin: 20, ageMax: 39, mean: 30, sd: 5 },
      { sex: 'male', ageMin: 20, ageMax: 39, mean: 45, sd: 8 },
    ],
  },
  rules: [
    {
      id: 'low',
      when: { fact: 'percentile', op: '<', value: 33 },
      say: 'Lowest third.',
      cite: ['RuleKey'],
      certainty: 'moderate',
      kind: 'association',
    },
    {
      id: 'poor-signal',
      when: {
        all: [
          { fact: 'quality', op: '<', value: 0.9 },
          { fact: 'value', op: '>', value: 0 },
        ],
      },
      say: 'Borderline quality.',
      cite: ['OtherKey'],
      certainty: 'low',
      kind: 'screening',
    },
  ],
};

const measure = (
  value: number | null,
  extra: Partial<MeasureInput> = {}
): MeasureInput => ({
  value,
  unit: 'kg',
  quality: 1,
  provenance: {
    algorithm: 'force/peak',
    version: 1,
    calibrationId: 'c1',
    recordingIds: ['r1'],
  },
  notes: [],
  citations: [],
  smallestDetectableChange: null,
  instrument: 'physio load-cell rig',
  ...extra,
});

const input = (
  m: MeasureInput,
  context: PlaybookInput['context'] = { sex: 'female', age: 30 }
): PlaybookInput => ({
  measures: { 'grip-strength': m },
  context,
});

test('a low reading gives a cited, graded finding with the E5 caveat', () => {
  const r = runPlaybook(playbook, input(measure(25)));
  assert.deepEqual(r.withheld, []);
  assert.equal(r.findings.length, 1);
  assert.deepEqual(r.findings[0], {
    playbook: 'grip-strength',
    version: '1.0.0',
    rule: 'low',
    statement: 'Lowest third.',
    cite: ['RuleKey', 'NormKey'],
    certainty: 'moderate',
    kind: 'association',
    caveats: [{ text: 'Not a Jamar.', cite: ['CaveatKey'] }],
  });
  assert.equal(r.facts.z, -1);
  assert.ok(Math.abs((r.facts.percentile as number) - 15.8655) < 1e-3);
});

test('the norm instrument, or one validated against it, gets no E5 caveat', () => {
  for (const instrument of ['Jamar dynamometer', 'Validated rig'])
    assert.deepEqual(
      runPlaybook(playbook, input(measure(25, { instrument }))).findings[0]
        .caveats,
      []
    );
  // Unknown instrument: caveat.
  const r = runPlaybook(
    playbook,
    input(measure(25, { instrument: undefined }))
  );
  assert.equal(r.findings[0].caveats.length, 1);
});

test('a finding that does not compare with the norm carries no norm caveat or citation', () => {
  const r = runPlaybook(playbook, input(measure(40, { quality: 0.85 })));
  assert.deepEqual(
    r.findings.map((f) => f.rule),
    ['poor-signal']
  );
  assert.deepEqual(r.findings[0].cite, ['OtherKey']);
  assert.deepEqual(r.findings[0].caveats, []);
});

test('the same input and version give the same result, and the input is not changed', () => {
  const i = input(measure(25));
  const copy = structuredClone(i);
  assert.deepEqual(runPlaybook(playbook, i), runPlaybook(playbook, i));
  assert.deepEqual(i, copy);
  const r = runPlaybook(playbook, i);
  r.findings[0].cite.push('X');
  r.findings[0].caveats[0].cite.push('Y');
  assert.deepEqual(playbook.norms!.instrumentCaveat.cite, ['CaveatKey']);
  assert.deepEqual(playbook.rules[0].cite, ['RuleKey']);
});

test('the playbook withholds findings when it cannot interpret the measure', () => {
  const none = runPlaybook(playbook, {
    measures: {},
    context: { sex: 'female', age: 30 },
  });
  assert.match(none.withheld[0], /No grip-strength measure/);
  assert.match(
    runPlaybook(
      playbook,
      input(measure(null, { unavailable: 'no clean trials' }))
    ).withheld[0],
    /could not be computed: no clean trials/
  );
  const low = runPlaybook(
    playbook,
    input(measure(25, { quality: 0.5, notes: ['CV 15%'] }))
  );
  assert.match(low.withheld[0], /quality 0.5 is below the 0.8.*CV 15%/);
  assert.deepEqual(low.findings, []);
  assert.match(
    runPlaybook(playbook, input(measure(25), { sex: 'female' })).withheld[0],
    /Needs age/
  );
});

test('with no matching normative group, norm rules stay silent and say why', () => {
  const r = runPlaybook(
    playbook,
    input(measure(10), { sex: 'female', age: 70 })
  );
  assert.deepEqual(r.findings, []);
  assert.match(r.withheld[0], /No normative group/);
  assert.equal(r.facts.percentile, undefined);
});

test('conditions: comparisons, all, any, missing facts and types', () => {
  const facts = { a: 2, s: 'x', b: true };
  assert.ok(holds({ fact: 'a', op: '<=', value: 2 }, facts));
  assert.ok(holds({ fact: 'a', op: '>=', value: 2 }, facts));
  assert.ok(holds({ fact: 'a', op: '!=', value: 3 }, facts));
  assert.ok(holds({ fact: 's', op: '==', value: 'x' }, facts));
  assert.ok(holds({ fact: 'b', op: '==', value: true }, facts));
  assert.ok(!holds({ fact: 's', op: '<', value: 3 }, facts));
  assert.ok(!holds({ fact: 'missing', op: '==', value: 1 }, facts));
  assert.ok(!holds({ fact: 'a' }, facts));
  assert.ok(!holds({ fact: 'a', op: '~' as never, value: 1 }, facts));
  assert.ok(
    holds(
      {
        any: [
          { fact: 'a', op: '>', value: 5 },
          { fact: 'a', op: '<', value: 5 },
        ],
      },
      facts
    )
  );
  assert.ok(
    !holds(
      {
        all: [
          { fact: 'a', op: '>', value: 5 },
          { fact: 'a', op: '<', value: 5 },
        ],
      },
      facts
    )
  );
});

test('other measures and context are facts too', () => {
  const pb: Playbook = {
    ...playbook,
    norms: undefined,
    requires: { quality: 0, context: ['sex'] },
    rules: [
      {
        id: 'both',
        when: {
          all: [
            { fact: 'context.sex', op: '==', value: 'male' },
            { fact: 'resting-heart-rate.value', op: '>', value: 50 },
          ],
        },
        say: 'Both.',
        cite: ['K'],
        certainty: 'low',
        kind: 'association',
      },
    ],
  };
  const r = runPlaybook(pb, {
    measures: {
      'grip-strength': measure(40),
      'resting-heart-rate': measure(60, { unit: 'bpm' }),
    },
    context: { sex: 'male' },
  });
  assert.deepEqual(
    r.findings.map((f) => f.rule),
    ['both']
  );
  assert.deepEqual(r.findings[0].caveats, []);
});

test('normalCdf and findStratum', () => {
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-4);
  assert.ok(Math.abs(normalCdf(-1.96) - 0.025) < 1e-4);
  assert.equal(
    findStratum(playbook.norms!, { sex: 'male', age: 20 })?.mean,
    45
  );
  assert.equal(
    findStratum(playbook.norms!, { sex: 'male', age: '20' }),
    undefined
  );
  assert.equal(
    findStratum({ ...playbook.norms!, strata: [{ mean: 1, sd: 1 }] }, {})?.mean,
    1
  );
});
