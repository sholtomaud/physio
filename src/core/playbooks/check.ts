// Static checks on a playbook (#21, EV-2): its shape against the JSON
// Schema, every citation key in the evidence store, its measure in the
// register, and every condition well formed and naming facts the engine
// provides. A playbook that fails any of these never runs.

import { validate, type Schema } from '../evidence/schema.ts';
import type { Condition, Playbook } from './types.ts';

export interface CheckContext {
  schema: Schema;
  referenceKeys: ReadonlySet<string>;
  /** Keys in the store not yet checked against their source: a playbook
   * may not cite them (#22). */
  unverifiedKeys?: ReadonlySet<string>;
  registerMeasures: ReadonlySet<string>;
}

const ORDERING = new Set(['<', '<=', '>', '>=']);

function conditionProblems(
  c: Condition,
  at: string,
  okFact: (f: string) => string | undefined
): string[] {
  const kinds = [
    c.fact !== undefined || c.op !== undefined || c.value !== undefined,
    !!c.all,
    !!c.any,
  ].filter(Boolean).length;
  if (kinds !== 1)
    return [
      `${at}: a condition is one comparison (fact, op, value), or all, or any`,
    ];
  if (c.all)
    return c.all.flatMap((x, i) =>
      conditionProblems(x, `${at}.all[${i}]`, okFact)
    );
  if (c.any)
    return c.any.flatMap((x, i) =>
      conditionProblems(x, `${at}.any[${i}]`, okFact)
    );
  const problems: string[] = [];
  if (c.fact === undefined || c.op === undefined || c.value === undefined)
    return [`${at}: a comparison needs fact, op and value`];
  const t = typeof c.value;
  if (t !== 'number' && t !== 'string' && t !== 'boolean')
    problems.push(`${at}.value: must be a number, string or boolean`);
  if (ORDERING.has(c.op) && t !== 'number')
    problems.push(`${at}: ${c.op} compares numbers only`);
  const bad = okFact(c.fact);
  if (bad) problems.push(`${at}.fact: ${bad}`);
  return problems;
}

export function checkPlaybook(value: unknown, ctx: CheckContext): string[] {
  const shape = validate(ctx.schema, value);
  if (shape.length) return shape;
  const pb = value as Playbook;
  const problems: string[] = [];
  const cites = (keys: string[], at: string) => {
    for (const k of keys)
      if (!ctx.referenceKeys.has(k))
        problems.push(`${at}: ${k} is not in evidence/references.json`);
      else if (ctx.unverifiedKeys?.has(k))
        problems.push(`${at}: ${k} is not verified`);
  };

  if (!ctx.registerMeasures.has(pb.measure))
    problems.push(
      `$.measure: ${pb.measure} is not a measure in evidence/register.json`
    );
  if (pb.requires.quality > 1)
    problems.push('$.requires.quality: must be at most 1');

  if (pb.norms) {
    cites(pb.norms.cite, '$.norms.cite');
    cites(pb.norms.instrumentCaveat.cite, '$.norms.instrumentCaveat.cite');
    (pb.norms.strata ?? []).forEach((s, i) => {
      if (s.sd <= 0) problems.push(`$.norms.strata[${i}].sd: must be above 0`);
      if (
        s.ageMin !== undefined &&
        s.ageMax !== undefined &&
        s.ageMin > s.ageMax
      )
        problems.push(`$.norms.strata[${i}]: ageMin is above ageMax`);
    });
    const uses = (k: string) => (pb.requires.context ?? []).includes(k);
    const strata = pb.norms.strata ?? [];
    if (strata.some((s) => s.sex !== undefined) && !uses('sex'))
      problems.push('$.requires.context: strata by sex need "sex"');
    if (
      strata.some((s) => s.ageMin !== undefined || s.ageMax !== undefined) &&
      !uses('age')
    )
      problems.push('$.requires.context: strata by age need "age"');
  }

  const okFact = (f: string): string | undefined => {
    if (f === 'value' || f === 'quality') return undefined;
    if (f === 'z' || f === 'percentile')
      return pb.norms ? undefined : `${f} needs norms`;
    const ctxKey = /^context\.(.+)$/.exec(f);
    if (ctxKey)
      return (pb.requires.context ?? []).includes(ctxKey[1])
        ? undefined
        : `${f} is not in requires.context`;
    const other = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.(value|quality)$/.exec(f);
    if (other)
      return ctx.registerMeasures.has(other[1])
        ? undefined
        : `${other[1]} is not a register measure`;
    return `unknown fact ${f}`;
  };

  const ids = new Set<string>();
  pb.rules.forEach((r, i) => {
    const at = `$.rules[${i}]`;
    if (ids.has(r.id)) problems.push(`${at}.id: ${r.id} is used twice`);
    ids.add(r.id);
    cites(r.cite, `${at}.cite`);
    if (r.norm && !pb.norms) problems.push(`${at}.norm: needs norms`);
    problems.push(
      ...wordingProblems(r.say, r.kind).map((p) => `${at}.say: ${p}`)
    );
    problems.push(...conditionProblems(r.when, `${at}.when`, okFact));
  });
  return problems;
}

// E4: only a rule of kind "causal" may say a measure causes or changes an
// outcome. These are the wordings that claim it.
const CAUSAL =
  /(?<!-)\b(causes?|caused|will|leads? to|prevents?|protects?|reduces? your|increases? your|lowers? your|raises? your|because of)\b/i;

/** Problems with a statement's wording for its kind (#22, E4). */
export function wordingProblems(say: string, kind: string): string[] {
  if (kind === 'causal') return [];
  const m = CAUSAL.exec(say);
  return m ? [`"${m[0]}" claims cause in a ${kind} statement (E4)`] : [];
}
