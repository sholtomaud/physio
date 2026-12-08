// A derived measure (MS-3): value, unit, quality and provenance, so every
// number the app or the LLM sees says where it came from and how far to
// trust it.

export interface Provenance {
  /** Algorithm id, e.g. "force/peak". */
  algorithm: string;
  version: number;
  calibrationId: string | null;
  recordingIds: string[];
}

export interface Measure {
  /** null when the measure could not be computed; see `unavailable`. */
  value: number | null;
  unit: string;
  /** 0 = unusable, 1 = no known problem. */
  quality: number;
  provenance: Provenance;
  /** Why quality is below 1, in words. */
  notes: string[];
  /** Why the value is null. */
  unavailable?: string;
  /** Evidence-store keys for the method. */
  citations: string[];
  /** Smallest detectable change (MS-7), or null without a reliability source. */
  smallestDetectableChange: number | null;
}
