import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  checkPlaybook,
  type CheckContext,
} from '../src/core/playbooks/check.ts';
import type { Schema } from '../src/core/evidence/schema.ts';
import type { Playbook } from '../src/core/playbooks/types.ts';

// EV-2: CI (npm test) fails any playbook with a rule that cites a key not in
// the evidence store, or that the schema or the engine would not accept.

const read = (f: string): unknown => JSON.parse(fs.readFileSync(f, 'utf8'));
const ctx: CheckContext = {
  schema: read('evidence/schemas/playbook.schema.json') as Schema,
  referenceKeys: new Set(
    (
      read('evidence/references.json') as { references: { key: string }[] }
    ).references.map((r) => r.key)
  ),
  registerMeasures: new Set(
    (
      read('evidence/register.json') as { measures: { id: string }[] }
    ).measures.map((m) => m.id)
  ),
};

export const playbookFiles = (): string[] =>
  fs.existsSync('playbooks')
    ? fs
        .readdirSync('playbooks')
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((f) => path.join('playbooks', f))
    : [];

test('every playbook in playbooks/ passes its checks and cites only known keys (EV-2)', () => {
  const ids = new Set<string>();
  for (const f of playbookFiles()) {
    const pb = read(f) as Playbook;
    assert.deepEqual(checkPlaybook(pb, ctx), [], f);
    assert.equal(
      path.basename(f),
      `${pb.id}.json`,
      `${f} is named after its id`
    );
    assert.ok(!ids.has(pb.id), `${pb.id} is defined once`);
    ids.add(pb.id);
  }
});

// A valid playbook built from keys that exist in the store.
const [k1, k2] = [...ctx.referenceKeys];
const good = (): Playbook => ({
  id: 'example',
  version: '0.1.0',
  title: 'Example',
  measure: 'grip-strength',
  requires: { quality: 0.8, context: ['sex', 'age'] },
  norms: {
    cite: [k1],
    instrument: 'Jamar dynamometer',
    instrumentCaveat: { text: 'Different instrument.', cite: [k2] },
    strata: [{ sex: 'female', ageMin: 20, ageMax: 29, mean: 1, sd: 1 }],
  },
  rules: [
    {
      id: 'low',
      when: {
        any: [
          { fact: 'percentile', op: '<', value: 33 },
          { fact: 'context.sex', op: '==', value: 'female' },
        ],
      },
      say: 'Low.',
      cite: [k1],
      certainty: 'moderate',
      kind: 'association',
    },
  ],
});

test('a well-formed playbook citing known keys passes', () => {
  assert.deepEqual(checkPlaybook(good(), ctx), []);
});

test('a rule citing nothing, or a key not in the store, fails (EV-2)', () => {
  const uncited = good();
  uncited.rules[0].cite = [];
  assert.match(
    checkPlaybook(uncited, ctx).join('\n'),
    /rules\[0\]\.cite: expected at least 1/
  );
  const unknown = good();
  unknown.rules[0].cite = ['NoSuchKey2099'];
  unknown.norms!.instrumentCaveat.cite = ['AlsoMissing'];
  const p = checkPlaybook(unknown, ctx).join('\n');
  assert.match(
    p,
    /rules\[0\]\.cite: NoSuchKey2099 is not in evidence\/references\.json/
  );
  assert.match(p, /instrumentCaveat\.cite: AlsoMissing/);
});

test('a finding without a certainty grade or kind fails (EV-3)', () => {
  const pb = good() as unknown as { rules: Record<string, unknown>[] };
  delete pb.rules[0].certainty;
  pb.rules[0].kind = 'probably';
  const p = checkPlaybook(pb, ctx).join('\n');
  assert.match(p, /certainty: required/);
  assert.match(p, /kind: must be one of/);
});

test('norms must say which instrument and carry an E5 caveat (EV-6)', () => {
  const pb = good() as unknown as { norms: Record<string, unknown> };
  delete pb.norms.instrumentCaveat;
  delete pb.norms.instrument;
  const p = checkPlaybook(pb, ctx).join('\n');
  assert.match(p, /norms\.instrument: required/);
  assert.match(p, /norms\.instrumentCaveat: required/);
});

test('bad conditions, facts, strata and measures are refused', () => {
  const pb = good();
  pb.measure = 'not-a-measure';
  pb.requires = { quality: 2, context: [] };
  pb.norms!.strata = [{ sex: 'male', ageMin: 40, ageMax: 30, mean: 1, sd: 0 }];
  pb.rules.push(
    { ...pb.rules[0], id: 'low' },
    {
      ...pb.rules[0],
      id: 'mixed',
      when: {
        fact: 'value',
        op: '<',
        value: 1,
        all: [{ fact: 'value', op: '<', value: 1 }],
      },
    },
    { ...pb.rules[0], id: 'half', when: { fact: 'value' } },
    {
      ...pb.rules[0],
      id: 'typed',
      when: { fact: 'value', op: '<', value: 'ten' },
    },
    {
      ...pb.rules[0],
      id: 'object',
      when: { fact: 'value', op: '==', value: {} as never },
    },
    {
      ...pb.rules[0],
      id: 'facts',
      when: {
        all: [
          { fact: 'mystery', op: '==', value: 1 },
          { fact: 'nope.value', op: '>', value: 1 },
          { fact: 'grip-strength.value', op: '>', value: 1 },
        ],
      },
    }
  );
  const p = checkPlaybook(pb, ctx).join('\n');
  for (const want of [
    /measure: not-a-measure is not a measure/,
    /quality: must be at most 1/,
    /strata\[0\]\.sd: must be above 0/,
    /strata\[0\]: ageMin is above ageMax/,
    /strata by sex need "sex"/,
    /strata by age need "age"/,
    /rules\[1\]\.id: low is used twice/,
    /rules\[2\]\.when: a condition is one comparison/,
    /rules\[3\]\.when: a comparison needs fact, op and value/,
    /rules\[4\]\.when: < compares numbers only/,
    /rules\[5\]\.when\.value: must be a number, string or boolean/,
    /unknown fact mystery/,
    /nope is not a register measure/,
    /context\.sex is not in requires\.context/,
  ])
    assert.match(p, want);
  assert.doesNotMatch(p, /grip-strength is not a register measure/);
});

test('z and percentile need norms', () => {
  const pb = good();
  delete pb.norms;
  assert.match(checkPlaybook(pb, ctx).join('\n'), /percentile needs norms/);
});
