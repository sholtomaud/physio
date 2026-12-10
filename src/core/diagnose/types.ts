// Types for the diagnose engine (DX-1 to DX-5, docs/requirements.md).

/** GRADE-style certainty, highest first. */
export type Grade =
  'high' | 'moderate-high' | 'moderate' | 'low-moderate' | 'low' | 'very-low';

export interface Pretest {
  /** Pre-test probability, strictly between 0 and 1. */
  p: number;
  cite: string[];
  /** The population the prevalence was measured in. */
  population: string;
  certainty: Grade;
}

export interface Candidate {
  id: string;
  name: string;
  pretest: Pretest;
  /** The test that would settle this candidate, e.g. spirometry. */
  confirmatoryTest: string;
}

/**
 * Published accuracy of a finding for one candidate: either sensitivity and
 * specificity, or the two likelihood ratios.
 */
export interface Accuracy {
  finding: string;
  candidate: string;
  sensitivity?: number;
  specificity?: number;
  lrPositive?: number;
  lrNegative?: number;
  cite: string[];
  population: string;
  certainty: Grade;
}

export type ObservationSource = 'entered' | 'questionnaire' | 'physio-hardware';

export interface Observation {
  finding: string;
  present: boolean;
  source: ObservationSource;
  /** For physio-hardware findings: has accuracy against a reference been recorded (E10)? */
  hardwareAccuracyRecorded?: boolean;
}

export interface EvidenceStamp {
  version: string;
  date: string;
}

export interface DiagnoseInput {
  candidates: Candidate[];
  accuracy: Accuracy[];
  observations: Observation[];
  evidence: EvidenceStamp;
}

export interface UsedFinding {
  finding: string;
  present: boolean;
  lr: number;
  cite: string[];
  population: string;
  certainty: Grade;
}

export interface SetAside {
  finding: string;
  reason: string;
}

export interface Entry {
  candidate: string;
  name: string;
  pretest: Pretest;
  postTest: number;
  for: UsedFinding[];
  against: UsedFinding[];
  hypothesesOnly: SetAside[];
  unused: SetAside[];
  /** The lowest certainty among the pre-test and the accuracy data used. */
  certainty: Grade;
  confirmatoryTest: string;
  cite: string[];
}

export interface Diagnosis {
  entries: Entry[];
  separated: boolean;
  separation: string;
  nextTest?: { finding: string; why: string };
  assumptions: string[];
  evidence: EvidenceStamp;
}
