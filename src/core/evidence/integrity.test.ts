import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkIntegrity, citedKeys } from './integrity.ts';
import type { Reference, Register } from './types.ts';

const ref = (key: string, extra: Partial<Reference> = {}): Reference => ({
  key,
  kind: 'article',
  section: 'S',
  title: `Title of ${key}`,
  year: 2020,
  doi: `10.1000/${key}`,
  citation: `Author. Title of ${key}. J 2020.`,
  status: 'verified',
  ...extra,
});

const empty: Register = { measures: [], interventions: [] };

test('finds citation keys in markdown, ignoring links', () => {
  assert.deepEqual(
    citedKeys(
      'As shown [Leong2015, CelisMorales2018] and [a link](x) [TGA-SaMD].'
    ),
    ['Leong2015', 'CelisMorales2018', 'TGA-SaMD']
  );
});

test('a consistent store has no problems', () => {
  const register: Register = {
    measures: [
      {
        id: 'grip',
        name: 'Grip',
        method: 'm',
        methodCite: ['A'],
        interpretation: 'i',
        interpretationCite: ['B'],
        hardware: 'h',
        certainty: 'moderate',
        certaintyNote: '',
        gaps: [],
      },
    ],
    interventions: [],
  };
  assert.deepEqual(
    checkIntegrity([ref('A'), ref('B')], register, { 'doc.md': '' }),
    []
  );
});

test('reports duplicate keys and DOIs, unknown and unused keys', () => {
  const problems = checkIntegrity(
    [ref('A'), ref('A'), ref('B', { doi: '10.1000/A' }), ref('C')],
    empty,
    { 'doc.md': 'See [A] and [Missing] and [B].' }
  );
  assert.deepEqual(problems.sort(), [
    'doc.md cites unknown key Missing',
    'duplicate DOI 10.1000/a (A, B)',
    'duplicate key A',
    'reference C is never cited',
  ]);
});

test('a measure must cite its method and interpretation or record the gap (E2)', () => {
  const register: Register = {
    measures: [
      {
        id: 'x',
        name: 'X',
        method: '',
        methodCite: [],
        interpretation: '',
        interpretationCite: ['A'],
        hardware: '',
        certainty: 'low',
        certaintyNote: '',
        gaps: [],
      },
    ],
    interventions: [],
  };
  assert.deepEqual(checkIntegrity([ref('A')], register, {}), [
    'measure x has no method citation and records no gap (E2)',
  ]);
});

test('an intervention with no citation must be evaluated-not-supported and say what was searched', () => {
  const register: Register = {
    measures: [],
    interventions: [
      {
        id: 'y',
        name: 'Y',
        tradition: '',
        evidence: '',
        cite: [],
        certainty: 'none',
        certaintyNote: '',
        status: 'recommended',
        statusNote: '',
      },
    ],
  };
  assert.deepEqual(checkIntegrity([], register, {}), [
    'intervention y cites nothing; only evaluated-not-supported with a searchNote may (E1)',
  ]);
});

test('articles need a DOI or a URL', () => {
  assert.deepEqual(
    checkIntegrity([ref('A', { doi: undefined })], empty, { 'd.md': '[A]' }),
    ['reference A is an article with neither a DOI nor a URL']
  );
});
