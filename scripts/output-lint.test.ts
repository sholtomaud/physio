import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { lintOutput } from '../src/core/safety/output-lint.ts';
import { NOTICE } from '../src/core/safety/notice.ts';
import {
  SESSION_QUESTIONS,
  screeningStatus,
  sessionCheck,
} from '../src/core/safety/screening.ts';

// SF-3 applies to physio's own fixed text too: every playbook statement and
// the safety messages pass the output lint (#24).

const clean = (text: string, where: string) =>
  assert.deepEqual(lintOutput(text, { diagnoseProbabilities: [] }), [], where);

function jsonFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? jsonFiles(p) : p.endsWith('.json') ? [p] : [];
  });
}

test('every playbook statement passes the output lint', () => {
  for (const f of jsonFiles('playbooks')) {
    const pb = JSON.parse(fs.readFileSync(f, 'utf8')) as {
      rules?: { id: string; say: string }[];
      norms?: { instrumentCaveat?: { text: string } };
    };
    for (const r of pb.rules ?? []) clean(r.say, `${f}: ${r.id}`);
    if (pb.norms?.instrumentCaveat)
      clean(pb.norms.instrumentCaveat.text, `${f}: caveat`);
  }
});

test('the notice and the screening messages pass the output lint', () => {
  clean(NOTICE, 'notice');
  for (const q of SESSION_QUESTIONS) clean(q.text, q.id);
  const answers = [
    { 'red-flag': true },
    { 'red-flag': false, illness: true, 'health-changed': false },
    { 'red-flag': false, illness: false, 'health-changed': true },
    { 'red-flag': false, illness: false, 'health-changed': false },
    {},
  ];
  for (const a of answers) clean(sessionCheck(a).message, JSON.stringify(a));
  const t = Date.UTC(2026, 0, 1);
  for (const outcome of ['all-no', 'not-cleared'] as const)
    clean(
      screeningStatus({ completedAt: t, outcome, formVersion: '2024' }, t)
        .message,
      outcome
    );
  clean(screeningStatus(undefined, t).message, 'none');
});
