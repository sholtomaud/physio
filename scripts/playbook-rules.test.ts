import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  checkPlaybook,
  wordingProblems,
  type CheckContext,
} from '../src/core/playbooks/check.ts';
import { validate, type Schema } from '../src/core/evidence/schema.ts';
import { runPlaybook, runSet } from '../src/core/playbooks/engine.ts';
import type {
  MeasureInput,
  Playbook,
  PlaybookInput,
  PlaybookSet,
} from '../src/core/playbooks/types.ts';

// The first playbooks (#22): each cites verified references only, every
// rule is exercised by a synthetic measure, and association statements do
// not claim cause (E4).

const read = (f: string): unknown => JSON.parse(fs.readFileSync(f, 'utf8'));
const refs = (
  read('evidence/references.json') as {
    references: { key: string; status: string }[];
  }
).references;
const ctx: CheckContext = {
  schema: read('evidence/schemas/playbook.schema.json') as Schema,
  referenceKeys: new Set(refs.map((r) => r.key)),
  unverifiedKeys: new Set(
    refs.filter((r) => r.status !== 'verified').map((r) => r.key)
  ),
  registerMeasures: new Set(
    (
      read('evidence/register.json') as { measures: { id: string }[] }
    ).measures.map((m) => m.id)
  ),
};

const playbooks = new Map<string, Playbook>(
  fs
    .readdirSync('playbooks')
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const pb = read(path.join('playbooks', f)) as Playbook;
      return [pb.id, pb];
    })
);

const measure = (
  value: number | null,
  extra: Partial<MeasureInput> = {}
): MeasureInput => ({
  value,
  unit: '',
  quality: 1,
  provenance: {
    algorithm: 'synthetic',
    version: 1,
    calibrationId: null,
    recordingIds: [],
  },
  notes: [],
  citations: [],
  smallestDetectableChange: null,
  ...extra,
});

const rig = { instrument: 'physio load-cell rig' };

/** Synthetic cases: playbook, input, the rules that must fire (exactly). */
const cases: [string, PlaybookInput, string[]][] = [
  [
    'grip-strength',
    {
      measures: { 'grip-strength': measure(26.9, rig) },
      context: { sex: 'male' },
    },
    ['low-strength-men', 'low-strength-mortality'],
  ],
  [
    'grip-strength',
    {
      measures: { 'grip-strength': measure(27, rig) },
      context: { sex: 'male' },
    },
    [],
  ],
  [
    'grip-strength',
    {
      measures: { 'grip-strength': measure(15.9, rig) },
      context: { sex: 'female' },
    },
    ['low-strength-women', 'low-strength-mortality'],
  ],
  [
    'grip-strength',
    {
      measures: { 'grip-strength': measure(16, rig) },
      context: { sex: 'female' },
    },
    [],
  ],
  [
    'grip-strength',
    {
      measures: { 'grip-strength': measure(20, rig) },
      context: { sex: 'female' },
    },
    [],
  ],
  [
    'resting-heart-rate',
    { measures: { 'resting-heart-rate': measure(81) }, context: {} },
    ['above-80'],
  ],
  [
    'resting-heart-rate',
    { measures: { 'resting-heart-rate': measure(80) }, context: {} },
    [],
  ],
  [
    'hrv',
    { measures: { hrv: measure(42) }, context: {} },
    ['trend-not-single-value'],
  ],
];

test('every playbook passes its checks and cites verified references only (EV-2)', () => {
  assert.ok(playbooks.size >= 3);
  for (const pb of playbooks.values())
    assert.deepEqual(checkPlaybook(pb, ctx), [], pb.id);
});

test('each synthetic case fires exactly its rules, and every rule is covered', () => {
  const fired = new Set<string>();
  for (const [id, input, want] of cases) {
    const r = runPlaybook(playbooks.get(id)!, input);
    assert.deepEqual(r.withheld, [], `${id}: ${JSON.stringify(input)}`);
    assert.deepEqual(
      r.findings.map((f) => f.rule),
      want,
      `${id}: ${JSON.stringify(input)}`
    );
    for (const f of r.findings) fired.add(`${id}/${f.rule}`);
  }
  const all = [...playbooks.values()].flatMap((pb) =>
    pb.rules.map((r) => `${pb.id}/${r.id}`)
  );
  assert.deepEqual(
    all.filter((r) => !fired.has(r)),
    []
  );
});

test('grip compared with a dynamometer cut-off carries the E5 caveat (EV-6)', () => {
  const r = runPlaybook(playbooks.get('grip-strength')!, cases[0][1]);
  for (const f of r.findings) {
    assert.equal(f.caveats.length, 1);
    assert.deepEqual(f.caveats[0].cite, ['Roberts2011']);
    assert.ok(f.cite.includes('CruzJentoft2019'));
  }
  const jamar = runPlaybook(playbooks.get('grip-strength')!, {
    measures: {
      'grip-strength': measure(20, { instrument: 'Jamar hand dynamometer' }),
    },
    context: { sex: 'male' },
  });
  assert.ok(jamar.findings.every((f) => f.caveats.length === 0));
});

test('grip needs sex and a clean measure before it says anything', () => {
  const pb = playbooks.get('grip-strength')!;
  assert.match(
    runPlaybook(pb, {
      measures: { 'grip-strength': measure(10, rig) },
      context: {},
    }).withheld[0],
    /Needs sex/
  );
  assert.match(
    runPlaybook(pb, {
      measures: { 'grip-strength': measure(10, { ...rig, quality: 0.6 }) },
      context: { sex: 'male' },
    }).withheld[0],
    /below the 0.8/
  );
});

test('association statements do not claim cause (E4)', () => {
  for (const pb of playbooks.values())
    for (const r of pb.rules) {
      assert.deepEqual(wordingProblems(r.say, r.kind), [], `${pb.id}/${r.id}`);
      if (r.kind === 'association')
        assert.match(r.say, /associat|track/i, `${pb.id}/${r.id}`);
    }
  for (const bad of [
    'Low grip causes early death.',
    'Training will lower your risk.',
    'A high heart rate leads to heart disease.',
    'Exercise reduces your mortality.',
    'Smoking is a cause of disease.',
  ])
    assert.equal(wordingProblems(bad, 'association').length, 1, bad);
  assert.deepEqual(
    wordingProblems('Training reduces your risk.', 'causal'),
    []
  );
});

test('a playbook citing an unverified reference fails (#22)', () => {
  const pb = structuredClone(playbooks.get('hrv')!);
  pb.rules[0].cite = ['Unchecked'];
  const c = {
    ...ctx,
    referenceKeys: new Set([...ctx.referenceKeys, 'Unchecked']),
    unverifiedKeys: new Set(['Unchecked']),
  };
  assert.match(checkPlaybook(pb, c).join('\n'), /Unchecked is not verified/);
  const flagged = structuredClone(playbooks.get('hrv')!);
  flagged.rules[0].norm = true;
  assert.match(checkPlaybook(flagged, ctx).join('\n'), /norm: needs norms/);
});

test('the Baseline set runs grip, resting heart rate and HRV in order (ConOps S1)', () => {
  const setSchema = read('evidence/schemas/playbook-set.schema.json') as Schema;
  const sets = fs
    .readdirSync('playbooks/sets')
    .filter((f) => f.endsWith('.json'));
  for (const f of sets) {
    const s = read(path.join('playbooks/sets', f)) as PlaybookSet;
    assert.deepEqual(validate(setSchema, s), [], f);
    assert.equal(f, `${s.id}.json`);
    for (const id of s.includes)
      assert.ok(playbooks.has(id), `${s.id} includes ${id}`);
  }
  const baseline = read('playbooks/sets/baseline.json') as PlaybookSet;
  const r = runSet(baseline, playbooks, {
    measures: {
      'grip-strength': measure(15, rig),
      'resting-heart-rate': measure(85),
      hrv: measure(30),
    },
    context: { sex: 'female' },
  });
  assert.deepEqual(
    r.results.map((x) => x.playbook),
    ['grip-strength', 'resting-heart-rate', 'hrv']
  );
  assert.deepEqual(
    r.results.map((x) => x.findings.length),
    [2, 1, 1]
  );
  assert.throws(
    () =>
      runSet({ ...baseline, includes: ['nope'] }, playbooks, {
        measures: {},
        context: {},
      }),
    /unknown playbook nope/
  );
});
