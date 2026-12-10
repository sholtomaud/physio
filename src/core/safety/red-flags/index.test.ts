import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RED_FLAG_RULES, evaluateRedFlags } from './index.ts';

test('crisis resources come first, then the most urgent flags (#23)', () => {
  const flags = evaluateRedFlags({
    restingHeartRate: [
      { value: 130, quality: 1 },
      { value: 131, quality: 1 },
    ],
    symptoms: { chestPain: true },
    phq9Item9: 1,
    duringExertion: { dizziness: true },
  });
  assert.deepEqual(
    flags.map((f) => f.rule),
    ['phq9-item9', 'symptoms', 'exertion-stop', 'resting-heart-rate']
  );
});

test('nothing reported or measured raises nothing', () => {
  assert.deepEqual(evaluateRedFlags({}), []);
});

test('every rule has a unique id, a version, a source and its own test file', () => {
  const ids = RED_FLAG_RULES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const r of RED_FLAG_RULES) {
    assert.ok(Number.isInteger(r.version) && r.version >= 1, r.id);
    assert.ok(r.source.length > 0, r.id);
    assert.ok(fs.existsSync(new URL(`./${r.id}.ts`, import.meta.url)), r.id);
    assert.ok(
      fs.existsSync(new URL(`./${r.id}.test.ts`, import.meta.url)),
      r.id
    );
  }
});

test('every rule file and its test are sealed by proof-lock (SF-1)', () => {
  const config = JSON.parse(
    fs.readFileSync(
      new URL('../../../../uplift.config.json', import.meta.url),
      'utf8'
    )
  ) as { proofLock: { harnessPaths: string[] } };
  const sealed = new Set(config.proofLock.harnessPaths);
  for (const f of fs.readdirSync(new URL('.', import.meta.url)))
    if (f.endsWith('.ts'))
      assert.ok(
        sealed.has(`src/core/safety/red-flags/${f}`),
        `${f} is a harness path`
      );
});
