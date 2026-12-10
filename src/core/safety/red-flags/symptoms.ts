// Chest pain or pressure, fainting, sudden weakness or numbness, or severe
// shortness of breath, reported in a questionnaire: stop the session and
// advise emergency services (safety doc §5).

import type { RedFlagRule } from './types.ts';

export const symptoms: RedFlagRule = {
  id: 'symptoms',
  version: 1,
  source: 'docs/safety-and-regulatory.md §5',
  check(input) {
    const s = input.symptoms;
    if (
      !s ||
      !(
        s.chestPain ||
        s.fainting ||
        s.suddenWeaknessOrNumbness ||
        s.severeShortnessOfBreath
      )
    )
      return undefined;
    return {
      rule: this.id,
      version: this.version,
      urgency: 'emergency',
      message:
        'Stop the session. Chest pain or pressure, fainting, sudden weakness or numbness, or severe shortness of breath can be signs of an emergency. If you have any of these now, call your local emergency number.',
      cite: [],
      review: 'pending-clinician-review',
    };
  },
};
