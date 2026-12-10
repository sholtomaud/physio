// Resting heart rate persistently below 40 or above 120 bpm with good
// signal quality on repeat: advise prompt clinical review (safety doc §5).
// "On repeat": at least two readings, every one of good quality and every
// one beyond the same limit.

import { GOOD_QUALITY, type RedFlagRule } from './types.ts';

export const LOW_BPM = 40;
export const HIGH_BPM = 120;

export const restingHeartRate: RedFlagRule = {
  id: 'resting-heart-rate',
  version: 1,
  source: 'docs/safety-and-regulatory.md §5',
  check(input) {
    const good = (input.restingHeartRate ?? []).filter(
      (r) => r.quality >= GOOD_QUALITY
    );
    if (good.length < 2) return undefined;
    const low = good.every((r) => r.value < LOW_BPM);
    const high = good.every((r) => r.value > HIGH_BPM);
    if (!low && !high) return undefined;
    return {
      rule: this.id,
      version: this.version,
      urgency: 'prompt-review',
      message: low
        ? 'Your resting heart rate was below 40 beats per minute on repeated good-quality readings. Please see a doctor promptly to have it checked, sooner if you feel faint, dizzy or breathless. Very fit people can have low resting rates, but a doctor should confirm that.'
        : 'Your resting heart rate was above 120 beats per minute on repeated good-quality readings while at rest. Please see a doctor promptly to have it checked. If you also have chest pain, fainting or severe breathlessness, call your local emergency number.',
      cite: [],
      review: 'pending-clinician-review',
    };
  },
};
