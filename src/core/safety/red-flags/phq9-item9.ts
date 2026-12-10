// PHQ-9 item 9 above 0: thoughts that you would be better off dead or of
// hurting yourself. Crisis resources come first, before any other output
// (safety doc §5) [Kroenke2001].

import type { RedFlagRule } from './types.ts';

export const phq9Item9: RedFlagRule = {
  id: 'phq9-item9',
  version: 1,
  source: 'docs/safety-and-regulatory.md §5; PHQ-9 [Kroenke2001]',
  check(input) {
    if (input.phq9Item9 === undefined || !(input.phq9Item9 > 0))
      return undefined;
    return {
      rule: this.id,
      version: this.version,
      urgency: 'crisis',
      message:
        'You said you have had thoughts of being better off dead or of hurting yourself. You do not have to deal with this alone. If you might act on these thoughts or are in danger now, call your local emergency number. You can also talk to a crisis line today: findahelpline.com lists free, confidential lines by country. Please also tell your doctor or someone you trust.',
      cite: ['Kroenke2001'],
      review: 'pending-clinician-review',
    };
  },
};
