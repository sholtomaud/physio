// The diagnostic knowledge base (#41): one JSON file per presentation in
// evidence/diagnosis/, checked in CI (scripts/diagnosis-kb.test.ts) and
// turned into input for the diagnose engine. Pure: the caller reads files.

import { validate, type Schema } from '../evidence/schema.ts';
import { diagnose } from './diagnose.ts';
import type {
  Accuracy,
  Candidate,
  DiagnoseInput,
  Observation,
} from './types.ts';

export interface Finding {
  id: string;
  /** The register measure that observes it. */
  measure: string;
  definition: string;
}

export interface KnowledgeBase {
  id: string;
  version: string;
  presentation: string;
  /** Where the pre-test probabilities apply. */
  setting: string;
  findings: Finding[];
  candidates: (Candidate & { pretest: { note?: string } })[];
  accuracy: (Accuracy & { reference?: string; note?: string })[];
}

export interface KnowledgeContext {
  schema: Schema;
  /** Reference key → its status in the evidence store. */
  references: Map<string, 'verified' | 'unverified'>;
  /** Measure ids in the evidence register. */
  measures: Set<string>;
}

/** Every problem with one knowledge base file; empty when it is usable. */
export function checkKnowledge(
  kb: KnowledgeBase,
  ctx: KnowledgeContext
): string[] {
  const schemaErrors = validate(ctx.schema, kb);
  if (schemaErrors.length) return schemaErrors;
  const problems: string[] = [];

  const cites = (where: string, keys: string[]) => {
    for (const k of keys) {
      const status = ctx.references.get(k);
      if (!status) problems.push(`${where}: ${k} is not in the evidence store`);
      else if (status !== 'verified')
        problems.push(`${where}: ${k} is not verified`);
    }
  };

  const findings = new Set<string>();
  for (const f of kb.findings) {
    if (findings.has(f.id)) problems.push(`finding ${f.id} is defined twice`);
    findings.add(f.id);
    if (!ctx.measures.has(f.measure))
      problems.push(
        `finding ${f.id}: measure ${f.measure} is not in the register`
      );
  }
  const candidates = new Set(kb.candidates.map((c) => c.id));
  for (const c of kb.candidates) cites(`pre-test of ${c.id}`, c.pretest.cite);
  for (const a of kb.accuracy) {
    const where = `accuracy of ${a.finding} for ${a.candidate}`;
    if (!findings.has(a.finding))
      problems.push(`${where}: finding ${a.finding} is not defined`);
    if (!candidates.has(a.candidate))
      problems.push(`${where}: candidate ${a.candidate} is not defined`);
    cites(where, a.cite);
  }

  try {
    diagnose(inputFrom([kb], [], 'check'));
  } catch (e) {
    problems.push(e instanceof Error ? e.message : String(e));
  }
  return problems;
}

/** Engine input from one or more knowledge bases and the person's findings. */
export function inputFrom(
  kbs: KnowledgeBase[],
  observations: Observation[],
  date: string
): DiagnoseInput {
  return {
    candidates: kbs.flatMap((k) => k.candidates),
    accuracy: kbs.flatMap((k) => k.accuracy),
    observations,
    evidence: {
      version: kbs.map((k) => `${k.id}@${k.version}`).join(', '),
      date,
    },
  };
}
