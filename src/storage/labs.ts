// Lab results and clinician notes (#43), as records on this device. They go
// through the at-rest helpers like every other record, so encryption covers
// them, and nothing here touches the network.

import type { PhysioRecord } from '../core/vault/records.ts';
import {
  validateClinicalNote,
  validateLabResult,
  type ClinicalNote,
  type LabResult,
} from '../core/labs/labs.ts';
import { allRecords, newRecord, putRecord } from './records.ts';

export async function saveLabResult(r: LabResult): Promise<PhysioRecord> {
  const problems = validateLabResult(r);
  if (problems.length) throw new Error(problems.join('; '));
  const rec = newRecord('labresult', { ...r } as LabResult &
    Record<string, unknown>);
  await putRecord(rec);
  return rec;
}

export async function saveClinicalNote(n: ClinicalNote): Promise<PhysioRecord> {
  const problems = validateClinicalNote(n);
  if (problems.length) throw new Error(problems.join('; '));
  const rec = newRecord('clinicalnote', { ...n } as ClinicalNote &
    Record<string, unknown>);
  await putRecord(rec);
  return rec;
}

/** Lab results and clinician notes, as records. */
export async function resultRecords(): Promise<PhysioRecord[]> {
  return (await allRecords()).filter(
    (r) => r.kind === 'labresult' || r.kind === 'clinicalnote'
  );
}
