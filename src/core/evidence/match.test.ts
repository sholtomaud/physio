import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseTitle, titleMatches, compareWithCrossref } from './match.ts';

test('normalises case, punctuation, markup and dashes', () => {
  assert.equal(
    normaliseTitle('The <i>PHQ-9</i>: Validity of a Brief—Depression Measure.'),
    'the phq 9 validity of a brief depression measure'
  );
});

test('matches titles that differ only in case, punctuation or a subtitle', () => {
  assert.ok(
    titleMatches(
      'A real-time QRS detection algorithm',
      'A Real-Time QRS Detection Algorithm'
    )
  );
  assert.ok(
    titleMatches(
      'Sarcopenia: revised European consensus on definition and diagnosis',
      'Sarcopenia: revised European consensus on definition and diagnosis'
    )
  );
  assert.ok(
    !titleMatches(
      'Resting heart rate and mortality',
      'Grip strength and mortality in UK adults'
    )
  );
});

test('a stored title that is only a fragment of the real one does not match', () => {
  assert.ok(
    !titleMatches(
      'The PHQ-9',
      'The PHQ-9: validity of a brief depression severity measure'
    )
  );
});

test('compares title and year with a Crossref work', () => {
  const ref = {
    key: 'X',
    title: 'A real-time QRS detection algorithm',
    year: 1985,
  };
  const work = {
    title: ['A Real-Time QRS Detection Algorithm'],
    issued: { 'date-parts': [[1985, 3]] },
  };
  assert.deepEqual(compareWithCrossref(ref, work), []);
  assert.deepEqual(compareWithCrossref({ ...ref, year: 1986 }, work), [
    'year: stored 1986, Crossref 1985',
  ]);
  assert.deepEqual(
    compareWithCrossref({ ...ref, title: 'Something else entirely' }, work),
    [
      'title: stored "Something else entirely", Crossref "A Real-Time QRS Detection Algorithm"',
    ]
  );
});

test('accepts the print year when it differs from the online year by one', () => {
  const work = {
    title: ['Racial bias in pulse oximetry measurement'],
    issued: { 'date-parts': [[2020, 12]] },
    published: { 'date-parts': [[2020]] },
    'published-print': { 'date-parts': [[2020, 12, 17]] },
    'published-online': { 'date-parts': [[2020, 12, 17]] },
  };
  const ref = {
    key: 'S',
    title: 'Racial bias in pulse oximetry measurement',
    year: 2020,
  };
  assert.deepEqual(compareWithCrossref(ref, work), []);
  const shifted = { ...work, issued: { 'date-parts': [[2019, 12]] } };
  assert.deepEqual(compareWithCrossref(ref, shifted), []);
});
