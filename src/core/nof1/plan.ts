// An n-of-1 trial's pre-registered plan (#33, NF-1): outcome, phases and
// analysis fixed before the first phase starts [Kravitz2014]. Pure.

export type PhaseLabel = 'A' | 'B';

export interface Plan {
  id: string;
  /** The hypothesis it tests, e.g. "H2" in docs/theory.md. */
  hypothesis?: string;
  /** The register measure id of the primary outcome. */
  outcome: string;
  /** The predicted direction of B against A. */
  direction: 'increase' | 'decrease';
  phases: { label: PhaseLabel; days: number }[];
  /** The first day of the first phase, YYYY-MM-DD (local). */
  start: string;
  /** Fewest values a phase label needs before the analysis runs. */
  minimumPerPhase: number;
  /** Two-sided interval level; 0.95 when absent. */
  level?: number;
}

export interface SealedPlan {
  plan: Plan;
  /** ISO 8601; must be before the first phase starts. */
  sealedAt: string;
  /** The plan as sealed, in canonical JSON. */
  canonical: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

export function validatePlan(p: Plan): string[] {
  const problems: string[] = [];
  if (!p.id) problems.push('id: required');
  if (!p.outcome) problems.push('outcome: name the primary outcome measure');
  if (p.direction !== 'increase' && p.direction !== 'decrease')
    problems.push('direction: increase or decrease');
  if (!Array.isArray(p.phases) || p.phases.length < 2)
    problems.push('phases: at least an A and a B phase');
  else {
    for (let i = 0; i < p.phases.length; i++) {
      const ph = p.phases[i];
      if (ph.label !== 'A' && ph.label !== 'B')
        problems.push(`phases[${i}]: label A or B`);
      if (!(Number.isInteger(ph.days) && ph.days >= 1))
        problems.push(`phases[${i}]: days must be a whole number above 0`);
      if (i > 0 && ph.label === p.phases[i - 1].label)
        problems.push('phases: A and B must alternate');
    }
    const labels = new Set(p.phases.map((x) => x.label));
    if (!labels.has('A') || !labels.has('B'))
      problems.push('phases: need both A and B');
  }
  if (!DATE.test(p.start) || Number.isNaN(dayNumber(p.start)))
    problems.push('start: a date, YYYY-MM-DD');
  if (!(Number.isInteger(p.minimumPerPhase) && p.minimumPerPhase >= 3))
    problems.push('minimumPerPhase: a whole number of 3 or more');
  if (p.level !== undefined && !(p.level > 0.5 && p.level < 1))
    problems.push('level: between 0.5 and 1');
  return problems;
}

/** Which phase `day` falls in, or null outside the trial. */
export function phaseOf(
  day: string,
  p: Plan
): { index: number; label: PhaseLabel } | null {
  let offset = dayNumber(day) - dayNumber(p.start);
  if (!(offset >= 0)) return null;
  for (let i = 0; i < p.phases.length; i++) {
    if (offset < p.phases[i].days)
      return { index: i, label: p.phases[i].label };
    offset -= p.phases[i].days;
  }
  return null;
}

export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v)
      .sort()
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map(
        (k) =>
          `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`
      )
      .join(',')}}`;
  return JSON.stringify(v);
}

/** Seal a plan; refused once its first phase has started. */
export function sealPlan(p: Plan, sealedAt: string): SealedPlan {
  const problems = validatePlan(p);
  if (problems.length) throw new Error(problems.join('; '));
  const at = Date.parse(sealedAt);
  if (Number.isNaN(at)) throw new Error('sealedAt: not a time');
  // sealedAt is ISO 8601 with the person's own offset, so its date part is
  // their local date, the same calendar as the plan's start.
  if (sealedAt.slice(0, 10) >= p.start)
    throw new Error(
      'a plan must be sealed before its first phase starts (NF-1)'
    );
  return { plan: structuredClone(p), sealedAt, canonical: canonicalJson(p) };
}

export const planChanged = (sealed: SealedPlan, current: Plan): boolean =>
  canonicalJson(current) !== sealed.canonical;
