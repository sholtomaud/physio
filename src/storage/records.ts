// The data model's records in IndexedDB (#25), keyed by ULID. Kept on this
// device; the vault export is the backup.

import type { PhysioRecord, RecordKind } from '../core/vault/records.ts';
import { ulid } from '../core/vault/ulid.ts';
import { isoWithOffset, SCHEMA_VERSION } from '../core/vault/records.ts';
import { run } from './db.ts';

export const putRecord = (r: PhysioRecord) =>
  run('records', 'readwrite', (s) => s.put(r)).then(() => undefined);

export const allRecords = () =>
  run('records', 'readonly', (s) => s.getAll()) as Promise<PhysioRecord[]>;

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
