// Playbooks (#21, architecture §5): versioned data that turns a measure into
// findings. evidence/schemas/playbook.schema.json is the contract; these
// types mirror it.

import type { Certainty } from '../evidence/types.ts';
import type { Measure } from '../measures/types.ts';

export type FindingKind = 'association' | 'causal' | 'screening';
export type Op = '<' | '<=' | '>' | '>=' | '==' | '!=';
export type FactValue = number | string | boolean;

/** A comparison of one fact, or all/any of several conditions. */
export interface Condition {
  fact?: string;
  op?: Op;
  value?: FactValue;
  all?: Condition[];
  any?: Condition[];
}

export interface Rule {
  id: string;
  when: Condition;
  say: string;
  cite: string[];
  certainty: Certainty;
  kind: FindingKind;
  /** Compares with a cut-off from the norms' source (EV-6), though it names
   * no z or percentile. */
  norm?: boolean;
}

/** A normative group: mean and SD of the measure on the norm's instrument. */
export interface Stratum {
  sex?: 'female' | 'male';
  /** Inclusive lower and upper age, in years. */
  ageMin?: number;
  ageMax?: number;
  mean: number;
  sd: number;
  note?: string;
}

export interface Norms {
  cite: string[];
  /** The instrument the norm was derived on, e.g. "Jamar dynamometer". */
  instrument: string;
  /** Instruments validated against it, whose readings may be compared. */
  validatedInstruments?: string[];
  /** E5: shown on every finding that compares with the norm on another
   * instrument. */
  instrumentCaveat: { text: string; cite: string[] };
  /** Mean and SD by group, for z and percentile; absent for cut-offs only. */
  strata?: Stratum[];
}

export interface Playbook {
  id: string;
  version: string;
  title: string;
  /** The register measure this playbook interprets. */
  measure: string;
  requires: { quality: number; context?: string[] };
  norms?: Norms;
  rules: Rule[];
  remeasureAfterDays?: number;
}

/** A measure as the engine takes it: with the instrument it was taken on. */
export interface MeasureInput extends Measure {
  instrument?: string;
}

export interface PlaybookInput {
  /** The playbook's measure, by register id; others may be named in facts. */
  measures: Record<string, MeasureInput>;
  /** About the person or the session, e.g. sex, age. */
  context: Record<string, FactValue>;
}

export interface Caveat {
  text: string;
  cite: string[];
}

export interface Finding {
  playbook: string;
  version: string;
  rule: string;
  statement: string;
  cite: string[];
  certainty: Certainty;
  kind: FindingKind;
  caveats: Caveat[];
}

export interface PlaybookResult {
  playbook: string;
  version: string;
  findings: Finding[];
  /** Why the playbook said nothing, if it did not run. */
  withheld: string[];
  /** The facts the rules were evaluated against, for the report. */
  facts: Record<string, FactValue>;
}

/** Playbooks run together, e.g. the Baseline (ConOps S1). */
export interface PlaybookSet {
  id: string;
  version: string;
  title: string;
  includes: string[];
}

export interface SetResult {
  set: string;
  version: string;
  results: PlaybookResult[];
}
