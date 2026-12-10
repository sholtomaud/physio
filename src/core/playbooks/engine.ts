// The playbook engine (#21, EV-2, EV-3, EV-6): given measures, context and a
// playbook, the findings, each with its statement, citations, certainty,
// kind and caveats. Pure and deterministic: the same input and playbook
// version give the same result, and nothing is read from the clock, the
// network or storage. Conditions are data compared field by field; nothing
// in a playbook is ever evaluated as code.

import type {
  Caveat,
  Condition,
  FactValue,
  Finding,
  Norms,
  Playbook,
  PlaybookInput,
  PlaybookResult,
  PlaybookSet,
  SetResult,
  Stratum,
} from './types.ts';

const NORM_FACTS = new Set(['z', 'percentile']);

/** Standard normal CDF (Abramowitz and Stegun 7.1.26, |error| < 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** The first stratum that matches the person's sex and age, if any. */
export function findStratum(
  norms: Norms,
  context: PlaybookInput['context']
): Stratum | undefined {
  const sex = context.sex;
  const age = context.age;
  return (norms.strata ?? []).find(
    (s) =>
      (s.sex === undefined || s.sex === sex) &&
      (s.ageMin === undefined ||
        (typeof age === 'number' && age >= s.ageMin)) &&
      (s.ageMax === undefined || (typeof age === 'number' && age <= s.ageMax))
  );
}

function compare(a: FactValue, op: string, b: FactValue): boolean {
  switch (op) {
    case '==':
      return a === b;
    case '!=':
      return a !== b;
  }
  if (typeof a !== 'number' || typeof b !== 'number') return false;
  switch (op) {
    case '<':
      return a < b;
    case '<=':
      return a <= b;
    case '>':
      return a > b;
    case '>=':
      return a >= b;
    default:
      return false;
  }
}

/** A condition against the facts. A missing fact makes a comparison false. */
export function holds(c: Condition, facts: Record<string, FactValue>): boolean {
  if (c.all) return c.all.every((x) => holds(x, facts));
  if (c.any) return c.any.some((x) => holds(x, facts));
  if (c.fact === undefined || c.op === undefined || c.value === undefined)
    return false;
  if (!Object.hasOwn(facts, c.fact)) return false;
  return compare(facts[c.fact], c.op, c.value);
}

/** Every fact a condition names. */
export function factsNamed(c: Condition): string[] {
  if (c.all) return c.all.flatMap(factsNamed);
  if (c.any) return c.any.flatMap(factsNamed);
  return c.fact === undefined ? [] : [c.fact];
}

export function runPlaybook(
  playbook: Playbook,
  input: PlaybookInput
): PlaybookResult {
  const result = (
    withheld: string[],
    facts: Record<string, FactValue> = {},
    findings: Finding[] = []
  ): PlaybookResult => ({
    playbook: playbook.id,
    version: playbook.version,
    findings,
    withheld,
    facts,
  });

  const m = input.measures[playbook.measure];
  if (!m) return result([`No ${playbook.measure} measure to interpret.`]);
  if (m.value === null)
    return result([
      `${playbook.measure} could not be computed${m.unavailable ? `: ${m.unavailable}` : ''}.`,
    ]);
  if (m.quality < playbook.requires.quality)
    return result([
      `${playbook.measure} quality ${m.quality} is below the ${playbook.requires.quality} this playbook needs${m.notes.length ? ` (${m.notes.join('; ')})` : ''}.`,
    ]);
  const missing = (playbook.requires.context ?? []).filter(
    (k) => !Object.hasOwn(input.context, k)
  );
  if (missing.length)
    return result([`Needs ${missing.join(', ')} to interpret.`]);

  const facts: Record<string, FactValue> = {
    value: m.value,
    quality: m.quality,
  };
  for (const [k, v] of Object.entries(input.context)) facts[`context.${k}`] = v;
  for (const [id, other] of Object.entries(input.measures)) {
    if (other.value !== null) facts[`${id}.value`] = other.value;
    facts[`${id}.quality`] = other.quality;
  }

  // Norm comparison, and E5: a reading from another instrument is compared
  // only with the caveat beside it.
  const withheld: string[] = [];
  let instrumentCaveat: Caveat | undefined;
  if (playbook.norms) {
    const n = playbook.norms;
    const stratum = findStratum(n, input.context);
    if (!n.strata) {
      // Cut-offs only: rules marked norm compare with them.
    } else if (!stratum || stratum.sd <= 0)
      withheld.push(
        'No normative group matches this person, so no norm comparison.'
      );
    else {
      const z = (m.value - stratum.mean) / stratum.sd;
      facts.z = z;
      facts.percentile = 100 * normalCdf(z);
    }
    const same =
      m.instrument !== undefined &&
      (m.instrument === n.instrument ||
        (n.validatedInstruments ?? []).includes(m.instrument));
    if (!same)
      instrumentCaveat = {
        text: n.instrumentCaveat.text,
        cite: [...n.instrumentCaveat.cite],
      };
  }

  const findings: Finding[] = [];
  for (const rule of playbook.rules) {
    if (!holds(rule.when, facts)) continue;
    const usesNorm =
      rule.norm === true ||
      factsNamed(rule.when).some((f) => NORM_FACTS.has(f));
    findings.push({
      playbook: playbook.id,
      version: playbook.version,
      rule: rule.id,
      statement: rule.say,
      cite: [
        ...rule.cite,
        ...(usesNorm && playbook.norms ? playbook.norms.cite : []),
      ].filter((k, i, all) => all.indexOf(k) === i),
      certainty: rule.certainty,
      kind: rule.kind,
      caveats:
        usesNorm && instrumentCaveat
          ? [{ ...instrumentCaveat, cite: [...instrumentCaveat.cite] }]
          : [],
    });
  }
  return result(withheld, facts, findings);
}

/** Runs each playbook of a set, in order, on the same input. */
export function runSet(
  set: PlaybookSet,
  playbooks: ReadonlyMap<string, Playbook>,
  input: PlaybookInput
): SetResult {
  return {
    set: set.id,
    version: set.version,
    results: set.includes.map((id) => {
      const pb = playbooks.get(id);
      if (!pb)
        throw new Error(
          `playbook set ${set.id} includes unknown playbook ${id}`
        );
      return runPlaybook(pb, input);
    }),
  };
}
