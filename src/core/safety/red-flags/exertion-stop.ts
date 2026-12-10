// Chest pain or dizziness during an exertion protocol: stop the protocol
// (safety doc §5, "exercise test stop criteria").

import type { RedFlagRule } from './types.ts';

export const exertionStop: RedFlagRule = {
  id: 'exertion-stop',
  version: 1,
  source: 'docs/safety-and-regulatory.md §5',
  check(input) {
    const e = input.duringExertion;
    if (!e || !(e.chestPain || e.dizziness)) return undefined;
    return {
      rule: this.id,
      version: this.version,
      urgency: 'stop-protocol',
      message:
        'Stop the test now and rest. Chest pain or dizziness during exertion is a reason to stop. If chest pain does not settle within a few minutes of rest, or you feel faint, call your local emergency number.',
      cite: [],
      review: 'pending-clinician-review',
    };
  },
};
