// Red flags (#23, SF-1, LM-5, safety doc §5): fixed rules over what the user
// reported and what was measured, computed before any LLM call and shown
// above its output, verbatim. One rule per file, each sealed by proof-lock
// with its test. Their message text is fixed and awaits clinician review
// (SF-5): until then every flag says so.

import { QUALITY_THRESHOLD } from '../../quality/sqi.ts';

export type Urgency =
  /** Crisis resources, shown before anything else. */
  | 'crisis'
  /** Stop and call emergency services. */
  | 'emergency'
  /** Stop the exertion protocol now. */
  | 'stop-protocol'
  /** See a clinician promptly. */
  | 'prompt-review';

/** A reading with its signal quality (0 to 1, src/core/quality/sqi.ts). */
export interface Reading {
  value: number;
  quality: number;
}

/** Everything a rule may look at; each field is optional. */
export interface RedFlagInput {
  /** The session questionnaire's red-flag symptoms, today or now. */
  symptoms?: {
    chestPain?: boolean;
    fainting?: boolean;
    suddenWeaknessOrNumbness?: boolean;
    severeShortnessOfBreath?: boolean;
  };
  /** PHQ-9 item 9 score, 0 to 3. */
  phq9Item9?: number;
  /** Resting heart rate readings in this session, bpm, oldest first. */
  restingHeartRate?: Reading[];
  /** SpO₂ readings in this session, %, oldest first. */
  spo2?: Reading[];
  /** A rhythm screen of an ECG recording. */
  rhythm?: { irregular: boolean; quality: number };
  /** Symptoms reported during an exertion protocol. */
  duringExertion?: { chestPain?: boolean; dizziness?: boolean };
}

export interface RedFlag {
  rule: string;
  version: number;
  urgency: Urgency;
  /** Fixed text, shown verbatim. */
  message: string;
  cite: string[];
  /** SF-5: no message has been reviewed by a clinician yet. */
  review: 'pending-clinician-review';
}

export interface RedFlagRule {
  id: string;
  version: number;
  /** Where the trigger comes from. */
  source: string;
  check(input: RedFlagInput): RedFlag | undefined;
}

/** Readings that count: at or above the quality below which the app
 * withholds a measure. */
export const GOOD_QUALITY = QUALITY_THRESHOLD;
