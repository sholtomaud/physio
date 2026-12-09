// Runs a hypothesis's sealed n-of-1 plan on the person's own data (#74).
//
//   node scripts/hypotheses.ts analyse <id> <data.csv>
//
// data.csv has a heading row and two columns, day (YYYY-MM-DD) and value,
// for the hypothesis's primary outcome (physio's GSSK export can be cut down
// to this). The result is printed and written to private/results/<id>.json,
// which git ignores: results are personal health data and never go into the
// repository. Only the suggested status is meant for evidence/hypotheses.json.
import fs from 'node:fs';
import path from 'node:path';
import {
  runSealed,
  type Registry,
  type SealedHypothesisPlan,
} from '../src/core/evidence/hypotheses.ts';
import type { DayValue } from '../src/core/nof1/analyse.ts';

export function readDayValues(text: string): DayValue[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  return lines.slice(1).flatMap((line) => {
    const [day, value] = line.split(/[,;\t]/).map((c) => c.trim());
    return day && value !== undefined && value !== ''
      ? [{ day, value: Number(value) }]
      : [];
  });
}

function main(args: string[]): number {
  const [command, id, file] = args;
  if (command !== 'analyse' || !id || !file) {
    console.error('usage: node scripts/hypotheses.ts analyse <id> <data.csv>');
    return 2;
  }
  const root = process.cwd();
  const registry = JSON.parse(
    fs.readFileSync(path.join(root, 'evidence/hypotheses.json'), 'utf8')
  ) as Registry;
  const current = registry.hypotheses.find((h) => h.id === id);
  const planFile = path.join(root, 'evidence/plans', `${id}.plan.json`);
  if (!current || !fs.existsSync(planFile)) {
    console.error(`${id}: no such hypothesis, or no sealed plan`);
    return 1;
  }
  const sealed = JSON.parse(
    fs.readFileSync(planFile, 'utf8')
  ) as SealedHypothesisPlan;
  const run = runSealed(
    sealed,
    current,
    readDayValues(fs.readFileSync(file, 'utf8'))
  );
  const out = path.join(root, 'private/results', `${id}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify(run, null, 2)}\n`);
  console.log(JSON.stringify(run, null, 2));
  if (run.underChangedPlan)
    console.log('\nNOTE: the registry plan differs from the sealed one.');
  console.log(`\nWrote ${path.relative(root, out)} (not committed).`);
  return 0;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
