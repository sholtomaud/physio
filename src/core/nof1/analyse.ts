// The n-of-1 analysis (#33, NF-2): the B − A difference in the primary
// outcome, by regression with AR(1) errors, because daily values from one
// person are autocorrelated and ordinary intervals would be too narrow
// [Kravitz2014]. ρ is estimated by iterated Cochrane–Orcutt [Cochrane1949],
// keeping the first value of each run (Prais–Winsten), then corrected for
// its small-sample bias of about −(1 + 3ρ)/n (Marriott and Pope, as given in
// [Solanas2010]). In simulation (42 days, A-B-A) the 95% interval covers the
// true effect 94% of the time with ρ = 0 and 91% with ρ = 0.8; ignoring ρ
// covers far less (nof1.test.ts). Pure.

import { phaseOf, planChanged, type Plan, type SealedPlan } from './plan.ts';
import { tQuantile } from './stats.ts';

export interface DayValue {
  /** Local date, YYYY-MM-DD. */
  day: string;
  value: number;
}

export type Analysis =
  | {
      status: 'insufficient-data';
      reason: string;
      planChanged: boolean;
    }
  | {
      status: 'analysed';
      /** Mean of B minus mean of A, adjusted for autocorrelation. */
      effect: number;
      interval: [number, number];
      level: number;
      /** The interval an analysis ignoring autocorrelation would give. */
      naiveInterval: [number, number];
      rho: number;
      df: number;
      n: { A: number; B: number };
      /** Values outside the trial's phases, left out. */
      excluded: number;
      conclusion: 'increase' | 'decrease' | 'inconclusive';
      /** True when the plan differs from the one sealed. */
      planChanged: boolean;
      method: string;
    };

const DAY_MS = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

interface Point {
  t: number;
  y: number;
  x: number;
}

/** OLS of y on [c, x] (c the intercept column), via the 2×2 normal equations. */
function ols(rows: { c: number; x: number; y: number }[]) {
  let scc = 0,
    scx = 0,
    sxx = 0,
    scy = 0,
    sxy = 0;
  for (const r of rows) {
    scc += r.c * r.c;
    scx += r.c * r.x;
    sxx += r.x * r.x;
    scy += r.c * r.y;
    sxy += r.x * r.y;
  }
  const det = scc * sxx - scx * scx;
  const b0 = (sxx * scy - scx * sxy) / det;
  const b1 = (scc * sxy - scx * scy) / det;
  let rss = 0;
  for (const r of rows) rss += (r.y - b0 * r.c - b1 * r.x) ** 2;
  // Var(b1) = σ² (XᵀX)⁻¹[1,1] = σ² scc / det
  return { b0, b1, rss, v11: scc / det };
}

function transform(points: Point[], rho: number) {
  return points.map((p, i) => {
    const prev = points[i - 1];
    if (!prev || prev.t !== p.t - 1) {
      const f = Math.sqrt(1 - rho * rho);
      return { c: f, x: f * p.x, y: f * p.y };
    }
    return { c: 1 - rho, x: p.x - rho * prev.x, y: p.y - rho * prev.y };
  });
}

function lag1(points: Point[], b0: number, b1: number): number {
  let num = 0;
  let den = 0;
  for (let i = 0; i < points.length; i++) {
    const e = points[i].y - b0 - b1 * points[i].x;
    den += e * e;
    const prev = points[i - 1];
    if (prev && prev.t === points[i].t - 1)
      num += e * (prev.y - b0 - b1 * prev.x);
  }
  return den > 0 ? Math.max(-0.99, Math.min(0.99, num / den)) : 0;
}

export function analyse(
  sealed: SealedPlan,
  current: Plan,
  data: DayValue[]
): Analysis {
  const plan = sealed.plan;
  const changed = planChanged(sealed, current);
  const level = plan.level ?? 0.95;
  let excluded = 0;
  const byDay = new Map<number, Point>();
  for (const d of data) {
    const ph = Number.isFinite(d.value) ? phaseOf(d.day, plan) : null;
    if (!ph) {
      excluded++;
      continue;
    }
    // One value per day: the last given wins.
    byDay.set(dayNumber(d.day), {
      t: dayNumber(d.day),
      y: d.value,
      x: ph.label === 'B' ? 1 : 0,
    });
  }
  const points = [...byDay.values()].sort((a, b) => a.t - b.t);
  const n = {
    A: points.filter((p) => p.x === 0).length,
    B: points.filter((p) => p.x === 1).length,
  };
  if (n.A < plan.minimumPerPhase || n.B < plan.minimumPerPhase)
    return {
      status: 'insufficient-data',
      reason: `A has ${n.A} and B has ${n.B} values; the plan's minimum is ${plan.minimumPerPhase} each`,
      planChanged: changed,
    };

  const naive = ols(points.map((p) => ({ c: 1, x: p.x, y: p.y })));
  const naiveDf = points.length - 2;
  const naiveSe = Math.sqrt((naive.rss / naiveDf) * naive.v11);
  const tn = tQuantile(1 - (1 - level) / 2, naiveDf);

  let rho = lag1(points, naive.b0, naive.b1);
  let fit = ols(transform(points, rho));
  for (let i = 0; i < 50; i++) {
    const next = lag1(points, fit.b0, fit.b1);
    fit = ols(transform(points, next));
    if (Math.abs(next - rho) < 1e-8) {
      rho = next;
      break;
    }
    rho = next;
  }
  // Small-sample bias correction of ρ [Solanas2010].
  rho = Math.min(0.99, rho + (1 + 3 * rho) / points.length);
  fit = ols(transform(points, rho));
  // One more degree of freedom spent on ρ.
  const df = points.length - 3;
  const se = Math.sqrt((fit.rss / df) * fit.v11);
  const t = tQuantile(1 - (1 - level) / 2, df);
  const interval: [number, number] = [fit.b1 - t * se, fit.b1 + t * se];
  const conclusion =
    interval[0] > 0
      ? 'increase'
      : interval[1] < 0
        ? 'decrease'
        : 'inconclusive';
  return {
    status: 'analysed',
    effect: fit.b1,
    interval,
    level,
    naiveInterval: [naive.b1 - tn * naiveSe, naive.b1 + tn * naiveSe],
    rho,
    df,
    n,
    excluded,
    conclusion,
    planChanged: changed,
    method:
      'B − A by least squares with AR(1) errors (iterated Cochrane–Orcutt, Prais–Winsten first values, bias-corrected ρ), t interval',
  };
}
