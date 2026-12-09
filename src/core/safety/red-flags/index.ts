// The red-flag table (#23): every rule, and the order flags are shown in.
// Run before any LLM call; its flags go above the LLM's output, verbatim
// (LM-5). Crisis resources always come first (PHQ-9 item 9).

import { exertionStop } from './exertion-stop.ts';
import { irregularRhythm } from './irregular-rhythm.ts';
import { phq9Item9 } from './phq9-item9.ts';
import { restingHeartRate } from './resting-heart-rate.ts';
import { spo2 } from './spo2.ts';
import { symptoms } from './symptoms.ts';
import type { RedFlag, RedFlagInput, RedFlagRule, Urgency } from './types.ts';

export const RED_FLAG_RULES: readonly RedFlagRule[] = [
  phq9Item9,
  symptoms,
  exertionStop,
  restingHeartRate,
  spo2,
  irregularRhythm,
];

const ORDER: Record<Urgency, number> = {
  crisis: 0,
  emergency: 1,
  'stop-protocol': 2,
  'prompt-review': 3,
};

/** Every flag raised, most urgent first; table order within an urgency. */
export function evaluateRedFlags(input: RedFlagInput): RedFlag[] {
  return RED_FLAG_RULES.flatMap((rule) => {
    const flag = rule.check(input);
    return flag ? [flag] : [];
  }).sort((a, b) => ORDER[a.urgency] - ORDER[b.urgency]);
}
