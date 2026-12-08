import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderReferences, renderRegister } from './render.ts';

test('references render by section with status marks and escaped pipes', () => {
  const md = renderReferences([
    {
      key: 'A',
      kind: 'article',
      section: 'One',
      title: 't',
      citation: 'A | B. t.',
      status: 'verified',
    },
    {
      key: 'B',
      kind: 'web',
      section: 'Two',
      title: 't',
      citation: 'B. t.',
      status: 'unverified',
      statusNote: 'grey',
    },
  ]);
  assert.match(
    md,
    /## One\n\n\| Key \| Reference \| Status \|\n\|---\|---\|---\|\n\| A \| A \\\| B\. t\. \| ✓ \|/
  );
  assert.match(md, /\| B \| B\. t\. \| ◐ \(grey\) \|/);
  assert.match(md, /1 of 2 references are ✓\./);
});

test('the register renders citations, certainty and gaps', () => {
  const md = renderRegister({
    measures: [
      {
        id: 'g',
        name: 'Grip',
        method: 'Protocol',
        methodCite: ['R'],
        interpretation: 'Assoc',
        interpretationCite: [],
        hardware: 'Load cell',
        certainty: 'moderate',
        certaintyNote: 'cohort',
        gaps: ['Interpretation: to add.'],
      },
    ],
    interventions: [
      {
        id: 'h',
        name: 'H',
        tradition: 'T',
        evidence: '',
        cite: [],
        certainty: 'none',
        certaintyNote: '—',
        status: 'evaluated-not-supported',
        statusNote: 'Evaluated, not supported',
        searchNote: 'None found.',
      },
    ],
  });
  assert.match(
    md,
    /\| Grip \| Protocol \[R\] \| Assoc \| Load cell \| cohort \| Interpretation: to add\. \|/
  );
  assert.match(
    md,
    /\| H \| T \| None found\. \| — \| Evaluated, not supported \|/
  );
});
