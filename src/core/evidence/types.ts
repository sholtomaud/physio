// Shapes of evidence/references.json and evidence/register.json. The JSON
// Schemas in evidence/schemas/ are the contract; these types mirror them.

export type ReferenceKind =
  | 'article'
  | 'book'
  | 'report'
  | 'guidance'
  | 'standard'
  | 'legislation'
  | 'web';

export interface Reference {
  key: string;
  kind: ReferenceKind;
  section: string;
  title: string;
  year?: number;
  doi?: string;
  isbn?: string;
  url?: string;
  citation: string;
  status: 'verified' | 'unverified';
  statusNote?: string;
}

export type Certainty =
  | 'high'
  | 'moderate-high'
  | 'moderate'
  | 'low-moderate'
  | 'low'
  | 'very-low'
  | 'screening'
  | 'none';

export interface Measure {
  id: string;
  name: string;
  method: string;
  methodCite: string[];
  interpretation: string;
  interpretationCite: string[];
  hardware: string;
  certainty: Certainty;
  certaintyNote: string;
  gaps: string[];
}

export interface Intervention {
  id: string;
  name: string;
  tradition: string;
  evidence: string;
  cite: string[];
  certainty: Certainty;
  certaintyNote: string;
  status:
    | 'recommended'
    | 'recommended-nof1'
    | 'recommended-for-indication'
    | 'refer'
    | 'optional'
    | 'evaluated-not-prioritised'
    | 'evaluated-not-supported'
    | 'not-used-for-assessment';
  statusNote: string;
  searchNote?: string;
}

export interface Register {
  measures: Measure[];
  interventions: Intervention[];
}
