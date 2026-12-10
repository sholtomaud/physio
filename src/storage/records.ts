// The data model's records in IndexedDB (#25), keyed by ULID. Kept on this
// device; the vault export is the backup.

import type { PhysioRecord, RecordKind } from '../core/vault/records.ts';
import { ulid } from '../core/vault/ulid.ts';
import { isoWithOffset, SCHEMA_VERSION } from '../core/vault/records.ts';
import { getAllValues, putValue } from './at-rest.ts';

export const putRecord = (r: PhysioRecord) => putValue('records', r);

export const allRecords = () => getAllValues<PhysioRecord>('records');

/** A new record of `kind` made now, with a fresh ULID. */
export function newRecord<D extends Record<string, unknown>>(
  kind: RecordKind,
  data: D
): PhysioRecord<D> {
  const now = Date.now();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: ulid(now, crypto.getRandomValues(new Uint8Array(10))),
    kind,
    createdAt: isoWithOffset(now, -new Date(now).getTimezoneOffset()),
    data,
  };
}
