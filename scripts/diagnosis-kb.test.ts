import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  checkKnowledge,
  inputFrom,
  type KnowledgeBase,
  type KnowledgeContext,
} from '../src/core/diagnose/knowledge.ts';
import { diagnose } from '../src/core/diagnose/diagnose.ts';
import type { Schema } from '../src/core/evidence/schema.ts';

// #41: CI (npm test) fails any knowledge base entry without a population, with
// a cite that is not a verified reference, or with numbers the engine refuses.

const read = (f: string): unknown => JSON.parse(fs.readFileSync(f, 'utf8'));
const DIR = 'evidence/diagnosis';

const ctx: KnowledgeContext = {
  schema: read('evidence/schemas/diagnosis.schema.json') as Schema,
  references: new Map(
    (
      read('evidence/references.json') as {
        references: { key: string; status: 'verified' | 'unverified' }[];
      }
    ).references.map((r) => [r.key, r.status])
  ),
  measures: new Set(
    (
      read('evidence/register.json') as { measures: { id: string }[] }
    ).measures.map((m) => m.id)
  ),
};

const files = (): string[] =>
  fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => path.join(DIR, f));

test('every knowledge base file passes its checks', () => {
  assert.ok(files().length > 0);
  const candidates = new Set<string>();
  for (const f of files()) {
    const kb = read(f) as KnowledgeBase;
    assert.deepEqual(checkKnowledge(kb, ctx), [], f);
    assert.equal(
      path.basename(f),
      `${kb.id}.json`,
      `${f} is named after its id`
    );
    for (const c of kb.candidates) {
      assert.ok(!candidates.has(c.id), `${c.id} is defined in one file`);
      candidates.add(c.id);
    }
  }
});

test('the real schema rejects an entry without a population', () => {
  const kb = read(path.join(DIR, 'low-mood.json')) as Record<string, unknown>;
  const accuracy = (kb.accuracy as Record<string, unknown>[]).map((a) => {
    const { population: _, ...rest } = a;
    return rest;
  });
  const problems = checkKnowledge(
    { ...kb, accuracy } as unknown as KnowledgeBase,
    ctx
  );
  assert.match(problems.join('\n'), /population/);
});

test('low mood: a PHQ-9 of 10 or more in primary care moves 7% to about 36% [Kroenke2001]', () => {
  const kb = read(path.join(DIR, 'low-mood.json')) as KnowledgeBase;
  const d = diagnose(
    inputFrom(
      [kb],
      [{ finding: 'phq9-10-or-more', present: true, source: 'questionnaire' }],
      '2026-12-09'
    )
  );
  // odds 41/539 × (0.88 / 0.12) = 0.558 → 0.358
  assert.ok(Math.abs(d.entries[0].postTest - 0.358) < 0.002);
  assert.deepEqual(d.entries[0].cite, ['Kroenke2001']);
});
