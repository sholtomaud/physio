// The hypothesis registry (#74): hypotheses as data, each with an analysis
// plan fixed before data is collected. A plan is sealed when its hypothesis
// moves to `collecting`: its copy in evidence/plans/<id>.plan.json is a test
// file under the proof lock, so changing it needs the allow-test-change label
// and an attestation. Pure.

import { validate, type Schema } from './schema.ts';
import {
  canonicalJson,
  sealPlan,
  validatePlan,
  type Plan,
} from '../nof1/plan.ts';
import { analyse, type Analysis, type DayValue } from '../nof1/analyse.ts';

export const STATUSES = [
  'planned',
  'collecting',
  'analysed',
  'refuted',
  'supported',
  'inconclusive',
] as const;
export type Status = (typeof STATUSES)[number];

export interface AnalysisPlan {
  test: string;
  effectSize: string;
  interval: string;
  /** null when no significance test is used. */
  alpha: number | null;
  minimumData: string;
}

export interface Hypothesis {
  id: string;
  title: string;
  statement: string;
  prediction: string;
  refutation: string;
  /** True when no source in the evidence store supports it yet. */
  conjecture: boolean;
  measures: string[];
  primaryOutcome: string;
  design: 'n-of-1' | 'observational' | 'test-retest' | 'model-comparison';
  readiness: 'testable-now' | 'needs-hardware' | 'needs-model';
  analysisPlan: AnalysisPlan;
  /** The n-of-1 plan, for design n-of-1; required from collecting on. */
  nof1?: Plan;
  status: Status;
  cite: string[];
}

export interface Registry {
  hypotheses: Hypothesis[];
}

export interface SealedHypothesisPlan {
  hypothesis: string;
  /** ISO 8601 with offset. */
  sealedAt: string;
  analysisPlan: AnalysisPlan;
  nof1?: Plan;
}

export interface HypothesisContext {
  schema: Schema;
  measures: Set<string>;
  references: Set<string>;
  /** Sealed plans by hypothesis id, from evidence/plans/. */
  sealed: Map<string, SealedHypothesisPlan>;
}

const planOf = (x: { analysisPlan: AnalysisPlan; nof1?: Plan }) =>
  canonicalJson({ analysisPlan: x.analysisPlan, nof1: x.nof1 });

export function checkHypotheses(
  registry: Registry,
  ctx: HypothesisContext
): string[] {
  const schemaErrors = validate(ctx.schema, registry);
  if (schemaErrors.length) return schemaErrors;
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const h of registry.hypotheses) {
    if (ids.has(h.id)) problems.push(`${h.id} is listed twice`);
    ids.add(h.id);
    for (const m of h.measures)
      if (!ctx.measures.has(m))
        problems.push(`${h.id}: measure ${m} is not in the register`);
    if (!h.measures.includes(h.primaryOutcome))
      problems.push(
        `${h.id}: primaryOutcome ${h.primaryOutcome} is not one of its measures`
      );
    const alpha = h.analysisPlan.alpha;
    if (
      alpha !== null &&
      !(typeof alpha === 'number' && alpha > 0 && alpha < 1)
    )
      problems.push(`${h.id}: alpha must be null or between 0 and 1`);
    for (const k of h.cite)
      if (!ctx.references.has(k))
        problems.push(`${h.id}: ${k} is not in the evidence store`);
    if (h.design === 'n-of-1') {
      if (!h.nof1) {
        if (h.status !== 'planned')
          problems.push(
            `${h.id}: an n-of-1 design needs its nof1 plan before collecting`
          );
      } else {
        for (const p of validatePlan(h.nof1))
          problems.push(`${h.id}: nof1 ${p}`);
        if (h.nof1.outcome !== h.primaryOutcome)
          problems.push(
            `${h.id}: the nof1 outcome is not the primary outcome ${h.primaryOutcome}`
          );
      }
    }
    const sealed = ctx.sealed.get(h.id);
    if (h.status === 'planned') {
      if (sealed)
        problems.push(
          `${h.id}: has a sealed plan but is still planned; set it to collecting`
        );
    } else if (!sealed) {
      problems.push(
        `${h.id}: is ${h.status} but has no sealed plan in evidence/plans/${h.id}.plan.json`
      );
    } else if (planOf(sealed) !== planOf(h)) {
      problems.push(
        `${h.id}: its analysis plan differs from its sealed plan; a change needs the allow-test-change label and an attestation`
      );
    }
  }
  for (const id of ctx.sealed.keys())
    if (!ids.has(id))
      problems.push(`evidence/plans/${id}.plan.json: no hypothesis ${id}`);
  return problems;
}

const GENERATED =
  '<!-- Generated from evidence/hypotheses.json by `npm run evidence:docs`. Do not edit by hand. -->';

export function renderHypotheses(registry: Registry): string {
  const out = [
    '# Hypotheses',
    '',
    GENERATED,
    '',
    'The registry behind [the thesis](theory.md). Each analysis plan is fixed',
    'before data is collected: when a hypothesis moves to *collecting*, its plan',
    'is sealed in `evidence/plans/` under the proof lock. Results stay on the',
    "person's device; only the status is recorded here.",
    '',
  ];
  for (const h of registry.hypotheses) {
    const p = h.analysisPlan;
    out.push(
      `## ${h.id}. ${h.title}`,
      '',
      `Status: **${h.status}** · ${h.readiness.replace(/-/g, ' ')} · design: ${h.design}${h.conjecture ? ' · **Conjecture**' : ''}`,
      '',
      h.statement,
      '',
      `- **Prediction:** ${h.prediction}`,
      `- **Refuted if:** ${h.refutation}`,
      `- **Measures:** ${h.measures.map((m) => `\`${m}\``).join(', ')} (primary: \`${h.primaryOutcome}\`)`,
      `- **Analysis:** ${p.test}; effect size: ${p.effectSize}; interval: ${p.interval}${p.alpha === null ? '' : `; α = ${p.alpha}`}; minimum data: ${p.minimumData}`
    );
    if (h.nof1)
      out.push(
        `- **Phases:** ${h.nof1.phases.map((x) => `${x.label} ${x.days} d`).join(', ')}, from ${h.nof1.start}`
      );
    if (h.cite.length)
      out.push(`- **Sources:** ${h.cite.map((k) => `[${k}]`).join(', ')}`);
    out.push('');
  }
  return out.join('\n');
}

export interface SealedRun {
  hypothesis: string;
  analysis: Analysis;
  /** The registry's plan differs from the sealed one. */
  underChangedPlan: boolean;
  suggestedStatus: Exclude<Status, 'planned' | 'collecting'>;
}

/** Run the sealed plan (never the current one) on the person's data. */
export function runSealed(
  sealed: SealedHypothesisPlan,
  current: Hypothesis,
  data: DayValue[]
): SealedRun {
  if (!sealed.nof1)
    throw new Error(
      `${sealed.hypothesis}: only n-of-1 plans run here; other designs are analysed in their own tools`
    );
  const nof1 = sealPlan(sealed.nof1, sealed.sealedAt);
  const analysis = analyse(nof1, sealed.nof1, data);
  const underChangedPlan = planOf(sealed) !== planOf(current);
  let suggestedStatus: SealedRun['suggestedStatus'] = 'analysed';
  if (analysis.status === 'analysed')
    suggestedStatus =
      analysis.conclusion === 'inconclusive'
        ? 'inconclusive'
        : analysis.conclusion === sealed.nof1.direction
          ? 'supported'
          : 'refuted';
  return {
    hypothesis: sealed.hypothesis,
    analysis: { ...analysis, planChanged: underChangedPlan },
    underChangedPlan,
    suggestedStatus,
  };
}
