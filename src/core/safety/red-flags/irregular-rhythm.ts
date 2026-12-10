// An irregular rhythm on a good-quality ECG: advise prompt clinical review
// with an ECG, naming atrial fibrillation as a possibility with its
// uncertainty, since screening tools give false positives [Perez2019]
// (safety doc §5).

import { GOOD_QUALITY, type RedFlagRule } from './types.ts';

export const irregularRhythm: RedFlagRule = {
  id: 'irregular-rhythm',
  version: 1,
  source: 'docs/safety-and-regulatory.md §5; [Perez2019]',
  check(input) {
    const r = input.rhythm;
    if (!r || !r.irregular || r.quality < GOOD_QUALITY) return undefined;
    return {
      rule: this.id,
      version: this.version,
      urgency: 'prompt-review',
      message:
        'Your ECG recording showed an irregular rhythm. One possible cause is atrial fibrillation, which needs a doctor to diagnose: screening devices like this one also flag rhythms that turn out to be normal. Please see a doctor promptly and ask for an ECG. If you have chest pain, fainting or severe breathlessness, call your local emergency number.',
      cite: ['Perez2019'],
      review: 'pending-clinician-review',
    };
  },
};
