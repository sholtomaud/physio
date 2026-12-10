// A deterministic differential (DX-1 to DX-5): pre-test odds times the
// likelihood ratios of the observed findings [Deeks2004]. The LLM never
// produces a probability; it reads this output.

import type {
  Accuracy,
  Candidate,
  DiagnoseInput,
  Diagnosis,
  Entry,
  Grade,
  SetAside,
  UsedFinding,
} from './types.ts';

/**
 * Two candidates count as separated when the leader's posterior odds are at
 * least this many times the runner-up's. A Bayes factor of 1 to 3 is "not
 * worth more than a bare mention" [Kass1995, p. 777].
 */
export const SEPARATION_RATIO = 3;

const GRADES: readonly Grade[] = [
  'high',
  'moderate-high',
  'moderate',
  'low-moderate',
  'low',
  'very-low',
];

const lowest = (grades: Grade[]): Grade =>
  grades.reduce((a, b) => (GRADES.indexOf(b) > GRADES.indexOf(a) ? b : a));

const inOpenUnit = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x > 0 && x < 1;
const positive = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x > 0;

/** LR+ = Se/(1−Sp), LR− = (1−Se)/Sp [Deeks2004]; or the published ratios. */
export function likelihoodRatios(a: Accuracy): {
  positive: number;
  negative: number;
} {
  const where = `accuracy of ${a.finding} for ${a.candidate}`;
  if (a.sensitivity !== undefined || a.specificity !== undefined) {
    const se = a.sensitivity;
    const sp = a.specificity;
    const valid = (x: unknown) =>
      typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1;
    if (!valid(se) || !valid(sp))
      throw new Error(
        `${where}: needs both sensitivity and specificity in [0, 1]`
      );
    if (sp === 0 || sp === 1 || se === 0 || se === 1)
      throw new Error(
        `${where}: sensitivity and specificity of exactly 0 or 1 give an infinite or zero ratio`
      );
    return { positive: se! / (1 - sp!), negative: (1 - se!) / sp! };
  }
  if (!positive(a.lrPositive) || !positive(a.lrNegative))
    throw new Error(
      `${where}: needs sensitivity and specificity, or both likelihood ratios above 0`
    );
  return { positive: a.lrPositive, negative: a.lrNegative };
}

function validate(input: DiagnoseInput): void {
  const ids = new Set<string>();
  for (const c of input.candidates) {
    if (ids.has(c.id)) throw new Error(`candidate ${c.id} is listed twice`);
    ids.add(c.id);
    if (!inOpenUnit(c.pretest.p))
      throw new Error(
        `${c.id}: the pre-test probability must be between 0 and 1`
      );
    if (c.pretest.cite.length === 0)
      throw new Error(`${c.id}: the pre-test probability needs a cite`);
    if (c.pretest.population.trim() === '')
      throw new Error(`${c.id}: the pre-test probability needs its population`);
  }
  const pairs = new Set<string>();
  for (const a of input.accuracy) {
    const key = `${a.finding}\u0000${a.candidate}`;
    if (pairs.has(key))
      throw new Error(
        `accuracy of ${a.finding} for ${a.candidate} is given twice`
      );
    pairs.add(key);
    if (a.cite.length === 0)
      throw new Error(
        `accuracy of ${a.finding} for ${a.candidate} needs a cite`
      );
    if (a.population.trim() === '')
      throw new Error(
        `accuracy of ${a.finding} for ${a.candidate} needs the population it was measured in`
      );
    likelihoodRatios(a);
  }
  const seen = new Set<string>();
  for (const o of input.observations) {
    if (seen.has(o.finding))
      throw new Error(`finding ${o.finding} is observed twice`);
    seen.add(o.finding);
  }
}

const odds = (p: number) => p / (1 - p);
const prob = (o: number) => o / (1 + o);

interface Scored {
  entry: Entry;
  odds: number;
}

function score(
  c: Candidate,
  input: DiagnoseInput,
  byPair: Map<string, Accuracy>
): Scored {
  let o = odds(c.pretest.p);
  const forList: UsedFinding[] = [];
  const against: UsedFinding[] = [];
  const hypothesesOnly: SetAside[] = [];
  const unused: SetAside[] = [];
  const grades: Grade[] = [c.pretest.certainty];
  const cite = [...c.pretest.cite];
  for (const obs of input.observations) {
    const a = byPair.get(`${obs.finding}\u0000${c.id}`);
    if (!a) {
      unused.push({
        finding: obs.finding,
        reason: `No accuracy data for ${obs.finding} in ${c.name}; it does not move the probability.`,
      });
      continue;
    }
    if (
      obs.source === 'physio-hardware' &&
      obs.hardwareAccuracyRecorded !== true
    ) {
      hypothesesOnly.push({
        finding: obs.finding,
        reason: `Measured by physio's own hardware, whose accuracy against a reference is not recorded; it may raise a hypothesis but not move a probability (DX-3).`,
      });
      continue;
    }
    const lrs = likelihoodRatios(a);
    const lr = obs.present ? lrs.positive : lrs.negative;
    o *= lr;
    const used: UsedFinding = {
      finding: obs.finding,
      present: obs.present,
      lr,
      cite: a.cite,
      population: a.population,
      certainty: a.certainty,
    };
    grades.push(a.certainty);
    for (const k of a.cite) if (!cite.includes(k)) cite.push(k);
    if (lr > 1) forList.push(used);
    else if (lr < 1) against.push(used);
  }
  return {
    odds: o,
    entry: {
      candidate: c.id,
      name: c.name,
      pretest: c.pretest,
      postTest: prob(o),
      for: forList,
      against,
      hypothesesOnly,
      unused,
      certainty: lowest(grades),
      confirmatoryTest: c.confirmatoryTest,
      cite,
    },
  };
}

function bestDiscriminator(
  a: Candidate,
  b: Candidate,
  input: DiagnoseInput,
  byPair: Map<string, Accuracy>
): string | undefined {
  const observed = new Set(input.observations.map((o) => o.finding));
  const findings = [
    ...new Set(
      input.accuracy.map((x) => x.finding).filter((f) => !observed.has(f))
    ),
  ].sort();
  let best: string | undefined;
  let bestSpread = 0;
  for (const f of findings) {
    const la = byPair.get(`${f}\u0000${a.id}`);
    const lb = byPair.get(`${f}\u0000${b.id}`);
    if (!la && !lb) continue;
    const ra = la ? likelihoodRatios(la) : { positive: 1, negative: 1 };
    const rb = lb ? likelihoodRatios(lb) : { positive: 1, negative: 1 };
    const spread = Math.max(
      Math.abs(Math.log(ra.positive / rb.positive)),
      Math.abs(Math.log(ra.negative / rb.negative))
    );
    if (spread > bestSpread) {
      bestSpread = spread;
      best = f;
    }
  }
  return best;
}

export function diagnose(input: DiagnoseInput): Diagnosis {
  validate(input);
  const byPair = new Map<string, Accuracy>();
  for (const a of input.accuracy)
    byPair.set(`${a.finding}\u0000${a.candidate}`, a);
  const scored = input.candidates
    .map((c, i) => ({ ...score(c, input, byPair), c, i }))
    .sort((x, y) => y.odds - x.odds || x.i - y.i);

  const assumptions = [
    'Findings are treated as independent given each candidate; correlated findings overstate the evidence.',
    'Each pre-test probability and accuracy figure applies only to the population it was measured in.',
  ];

  let separated = true;
  let separation =
    scored.length === 1 ? `One candidate: ${scored[0].c.name}.` : '';
  let nextTest: Diagnosis['nextTest'];
  if (scored.length > 1) {
    const [top, second] = scored;
    const ratio = top.odds / second.odds;
    separated = ratio >= SEPARATION_RATIO;
    if (separated) {
      separation = `${top.c.name} leads ${second.c.name} by an odds ratio of ${ratio.toFixed(1)} (at least ${SEPARATION_RATIO}).`;
    } else {
      separation = `The evidence cannot separate ${top.c.name} and ${second.c.name} (odds ratio ${ratio.toFixed(1)}, below ${SEPARATION_RATIO}).`;
      const f = bestDiscriminator(top.c, second.c, input, byPair);
      const tests = `${top.c.confirmatoryTest} for ${top.c.name}; ${second.c.confirmatoryTest} for ${second.c.name}`;
      nextTest = f
        ? {
            finding: f,
            why: `${f} has the most different likelihood ratios between the two. The confirmatory tests are ${tests}.`,
          }
        : {
            finding: top.c.confirmatoryTest,
            why: `No recorded finding separates them. The confirmatory tests are ${tests}.`,
          };
    }
  }

  return {
    entries: scored.map((s) => s.entry),
    separated,
    separation,
    nextTest,
    assumptions,
    evidence: input.evidence,
  };
}
