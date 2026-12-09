import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkStore } from './evidence.ts';
import { readDayValues } from './hypotheses.ts';

// #74: evidence:check validates the registry against the register, the
// references and the sealed plans in evidence/plans/.

function copyStore(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'physio-hyp-'));
  fs.cpSync('evidence', path.join(dir, 'evidence'), { recursive: true });
  fs.cpSync('docs', path.join(dir, 'docs'), { recursive: true });
  for (const f of ['README.md', 'AGENTS.md'])
    fs.copyFileSync(f, path.join(dir, f));
  return dir;
}

const registryOf = (dir: string) =>
  JSON.parse(
    fs.readFileSync(path.join(dir, 'evidence/hypotheses.json'), 'utf8')
  );
const write = (dir: string, file: string, value: unknown) =>
  fs.writeFileSync(path.join(dir, file), JSON.stringify(value, null, 2));

test('the registry in the repository passes', () => {
  assert.deepEqual(checkStore(process.cwd()), []);
});

test('moving to collecting without a sealed plan fails, and a sealed copy that differs fails', () => {
  const dir = copyStore();
  try {
    const reg = registryOf(dir);
    const h2 = reg.hypotheses.find((h: { id: string }) => h.id === 'H2');
    h2.status = 'collecting';
    h2.nof1 = {
      id: 'H2',
      outcome: 'hrv',
      direction: 'increase',
      phases: [
        { label: 'A', days: 14 },
        { label: 'B', days: 14 },
        { label: 'A', days: 14 },
      ],
      start: '2027-01-04',
      minimumPerPhase: 7,
    };
    write(dir, 'evidence/hypotheses.json', reg);
    assert.match(
      checkStore(dir).join('\n'),
      /H2: is collecting but has no sealed plan/
    );

    const sealed = {
      hypothesis: 'H2',
      sealedAt: '2027-01-01T09:00:00+11:00',
      analysisPlan: h2.analysisPlan,
      nof1: h2.nof1,
    };
    write(dir, 'evidence/plans/H2.plan.json', sealed);
    assert.ok(
      !checkStore(dir).some((p) => p.includes('H2')),
      checkStore(dir).join('\n')
    );

    h2.analysisPlan = { ...h2.analysisPlan, interval: '90% t interval' };
    write(dir, 'evidence/hypotheses.json', reg);
    assert.match(
      checkStore(dir).join('\n'),
      /H2: its analysis plan differs from its sealed plan/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a measure not in the register is refused', () => {
  const dir = copyStore();
  try {
    const reg = registryOf(dir);
    reg.hypotheses[0].measures.push('telepathy');
    write(dir, 'evidence/hypotheses.json', reg);
    assert.match(checkStore(dir).join('\n'), /telepathy/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the analyse command reads day,value CSV', () => {
  assert.deepEqual(
    readDayValues('day,value\r\n2027-01-04,51.5\n2027-01-05,\n'),
    [{ day: '2027-01-04', value: 51.5 }]
  );
});
