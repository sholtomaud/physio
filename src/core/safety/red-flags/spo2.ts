// SpO₂ below 92% on repeat with good signal: advise clinical review; never
// use a normal SpO₂ to reassure, because pulse oximeters can read high,
// more so on darker skin [Sjoding2020] (safety doc §5).

import { GOOD_QUALITY, type RedFlagRule } from './types.ts';

export const LOW_SPO2 = 92;

export const spo2: RedFlagRule = {
  id: 'spo2',
  version: 1,
  source: 'docs/safety-and-regulatory.md §5; [Sjoding2020]',
  check(input) {
    const good = (input.spo2 ?? []).filter((r) => r.quality >= GOOD_QUALITY);
    if (good.length < 2 || !good.every((r) => r.value < LOW_SPO2))
      return undefined;
    return {
      rule: this.id,
      version: this.version,
      urgency: 'prompt-review',
      message:
        'Your blood oxygen (SpO₂) read below 92% on repeated good-quality readings. Please get it checked by a doctor promptly, and call your local emergency number if you are breathless, confused or your lips look blue. Home pulse oximeters can read higher than the true value, especially on darker skin, so a normal reading does not rule a problem out.',
      cite: ['Sjoding2020'],
      review: 'pending-clinician-review',
    };
  },
};
