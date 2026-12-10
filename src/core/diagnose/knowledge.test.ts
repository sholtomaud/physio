import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkKnowledge,
  inputFrom,
  type KnowledgeContext,
} from './knowledge.ts';
import type { KnowledgeBase } from './knowledge.ts';
import type { Schema } from '../evidence/schema.ts';

const schema: Schema = {
  type: 'object',
  required: ['id', 'candidates'],
  properties: { id: { type: 'string', minLength: 1 } },
};

const ctx: KnowledgeContext = {
  schema,
  references: new Map([
    ['Deeks2004', 'verified'],
    ['Draft2020', 'unverified'],
  ]),
  measures: new Set(['questionnaires']),
};

const kb = (): KnowledgeBase => ({
  id: 'example',
  version: '1.0.0',
  presentation: 'Example',
  setting: 'synthetic',
  findings: [{ id: 'f', measure: 'questionnaires', definition: 'a finding' }],
  candidates: [
    {
      id: 'c',
      name: 'Candidate',
      confirmatoryTest: 'a test',
      pretest: {
        p: 0.1,
        cite: ['Deeks2004'],
        population: 'synthetic',
        certainty: 'low',
      },
    },
  ],
  accuracy: [
    {
      finding: 'f',
      candidate: 'c',
      sensitivity: 0.8,
      specificity: 0.9,
      cite: ['Deeks2004'],
      population: 'synthetic',
      certainty: 'low',
    },
  ],
});

test('a well-formed knowledge base has no problems', () => {
  assert.deepEqual(checkKnowledge(kb(), ctx), []);
});

test('schema errors are reported first', () => {
  const bad = { ...kb(), id: '' };
  assert.match(checkKnowledge(bad, ctx).join('\n'), /id/);
});

test('an entry without a population is rejected (#41)', () => {
  const k = kb();
  k.accuracy[0].population = '';
  assert.match(checkKnowledge(k, ctx).join('\n'), /population/);
  const j = kb();
  j.candidates[0].pretest.population = ' ';
  assert.match(checkKnowledge(j, ctx).join('\n'), /population/);
});

test('every cite must be a verified reference', () => {
  const k = kb();
  k.accuracy[0].cite = ['Nobody1999'];
  k.candidates[0].pretest.cite = ['Draft2020'];
  const problems = checkKnowledge(k, ctx).join('\n');
  assert.match(problems, /Nobody1999.*not in the evidence store/);
  assert.match(problems, /Draft2020.*not verified/);
});

test('findings, candidates and measures must exist', () => {
  const k = kb();
  k.findings[0].measure = 'telepathy';
  k.accuracy.push({ ...k.accuracy[0], finding: 'ghost', candidate: 'nobody' });
  const problems = checkKnowledge(k, ctx).join('\n');
  assert.match(problems, /telepathy/);
  assert.match(problems, /finding ghost/);
  assert.match(problems, /candidate nobody/);
});

test('numbers the engine would refuse are reported', () => {
  const k = kb();
  k.candidates[0].pretest.p = 1.5;
  assert.match(checkKnowledge(k, ctx).join('\n'), /pre-test/);
});

test('inputFrom builds engine input stamped with the knowledge base version', () => {
  const k = kb();
  const input = inputFrom(
    [k],
    [{ finding: 'f', present: true, source: 'questionnaire' }],
    '2026-12-09'
  );
  assert.deepEqual(input.evidence, {
    version: 'example@1.0.0',
    date: '2026-12-09',
  });
  assert.equal(input.candidates.length, 1);
  assert.equal(input.accuracy.length, 1);
  assert.equal(input.observations.length, 1);
});
