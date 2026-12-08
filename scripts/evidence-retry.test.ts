import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDois, type Fetch } from './evidence.ts';
import type { Reference } from '../src/core/evidence/types.ts';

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

test('DOI check retries a rate-limited lookup before reporting it (#45)', async () => {
  let calls = 0;
  const work = {
    title: ['A real-time QRS detection algorithm'],
    issued: { 'date-parts': [[1985]] },
  };
  const limited: Fetch = async () => {
    calls += 1;
    return calls < 3
      ? { status: 429, json: async () => ({}) }
      : { status: 200, json: async () => ({ message: work }) };
  };
  const [result] = await checkDois(
    [ref('Ok', '10.1/ok', 'A real-time QRS detection algorithm', 1985)],
    limited,
    0
  );
  assert.deepEqual([result.ok, calls], [true, 3]);

  const always: Fetch = async () => ({ status: 429, json: async () => ({}) });
  const [gaveUp] = await checkDois([ref('X', '10.1/x', 'x', 2020)], always, 0);
  assert.deepEqual(gaveUp.problems, ['Crossref answered HTTP 429']);
});
