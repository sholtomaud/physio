import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkStore, checkDois, type Fetch } from './evidence.ts';
import type { Reference } from '../src/core/evidence/types.ts';

test('the repository evidence store is consistent and its docs are generated (EV-1, EV-2)', () => {
  assert.deepEqual(checkStore(process.cwd()), []);
});

const ref = (
  key: string,
  doi: string,
  title: string,
  year: number
): Reference => ({
  key,
  kind: 'article',
  section: 'S',
  title,
  year,
  doi,
  citation: `${title}.`,
  status: 'unverified',
});

test('DOI check reports matches, mismatches, unknown DOIs and failures (EV-4)', async () => {
  const works: Record<string, unknown> = {
    '10.1/ok': {
      title: ['A real-time QRS detection algorithm'],
      issued: { 'date-parts': [[1985]] },
    },
    '10.1/wrong': {
      title: ['Something else'],
      issued: { 'date-parts': [[2001]] },
    },
  };
  const fake: Fetch = async (url) => {
    const doi = decodeURIComponent(url.split('/works/')[1]);
    if (doi === '10.1/boom') throw new Error('network down');
    const work = works[doi];
    return { status: work ? 200 : 404, json: async () => ({ message: work }) };
  };
  const results = await checkDois(
    [
      ref('Ok', '10.1/ok', 'A real-time QRS detection algorithm', 1985),
      ref('Wrong', '10.1/wrong', 'Grip strength and mortality', 2015),
      ref('Gone', '10.1/gone', 'Made up', 2020),
      ref('Boom', '10.1/boom', 'x', 2020),
    ],
    fake,
    0
  );
  assert.deepEqual(
    results.map((r) => [r.key, r.ok, r.problems.length]),
    [
      ['Ok', true, 0],
      ['Wrong', false, 2],
      ['Gone', false, 1],
      ['Boom', false, 1],
    ]
  );
  assert.equal(results[2].problems[0], 'DOI not found at Crossref');
  assert.match(results[3].problems[0], /network down/);
});
