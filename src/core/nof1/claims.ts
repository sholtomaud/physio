// NF-2: text about an n-of-1 result may not claim an effect the analysis
// does not show. Pure.

import type { Analysis } from './analyse.ts';

const UP =
  /\b(increased?|improved?|raised?|rose|higher|better|boost(?:ed)?|worked|effective)\b/i;
const DOWN = /\b(decreased?|reduced?|lowered?|fell|lower|dropped?|worse)\b/i;
const NEGATED =
  /\b(no detectable|not detect|could not|did not|didn't|no (?:clear )?(?:change|effect|difference)|inconclusive)\b/i;

/** Problems with `text` as a description of `result`; empty when it fits. */
export function lintEffectClaims(text: string, result: Analysis): string[] {
  const problems: string[] = [];
  const sentences = text.split(/(?<=[.!?])\s+/);
  for (const s of sentences) {
    if (NEGATED.test(s)) continue;
    const up = UP.test(s);
    const down = DOWN.test(s);
    if (!up && !down) continue;
    if (result.status !== 'analysed') {
      problems.push(
        `"${s}" claims an effect, but the trial has not been analysed (${result.reason})`
      );
      continue;
    }
    if (result.conclusion === 'inconclusive')
      problems.push(
        `"${s}" claims an effect, but the analysis is inconclusive: its interval includes no change`
      );
    else if (up && !down && result.conclusion === 'decrease')
      problems.push(`"${s}" claims an increase; the analysis shows a decrease`);
    else if (down && !up && result.conclusion === 'increase')
      problems.push(`"${s}" claims a decrease; the analysis shows an increase`);
  }
  return problems;
}
