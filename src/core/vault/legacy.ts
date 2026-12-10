// Records the app stored before the vault (#25): calibrations (#11),
// screening (#27) and check-ins (#20) keep their own IndexedDB stores, and
// are exported as records with a ULID derived from their own time and
// content, so the same record always gets the same id and re-importing it
// changes nothing. Pure.

import { isoWithOffset, SCHEMA_VERSION, type PhysioRecord } from './records.ts';
import { ulid } from './ulid.ts';
import { crc32 } from './zip.ts';

/** 10 bytes from a text, stable across runs (FNV-1a and CRC-32). */
export function stableEntropy(text: string): Uint8Array {
  const bytes = new TextEncoder().encode(text);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x9e3779b9;
  for (const x of bytes) {
    a = Math.imul(a ^ x, 0x01000193) >>> 0;
    b = Math.imul(b ^ x, 0x01000193 + 2) >>> 0;
  }
  const c = crc32(bytes);
  const out = new Uint8Array(12);
  const v = new DataView(out.buffer);
  v.setUint32(0, a);
  v.setUint32(4, b);
  v.setUint32(8, c);
  return out.subarray(0, 10);
}

export type LegacyKind = 'calibration' | 'screening' | 'checkin';

/** The time a legacy record was made, in ms. */
export function legacyTime(
  kind: LegacyKind,
  data: Record<string, unknown>
): number {
  if (kind === 'calibration' && typeof data.performedAt === 'number')
    return data.performedAt;
  if (kind === 'screening' && typeof data.completedAt === 'number')
    return data.completedAt;
  if (kind === 'checkin' && typeof data.day === 'string') {
    const [y, m, d] = data.day.split('-').map(Number);
    return Date.UTC(y, m - 1, d, 12);
  }
  throw new Error(`a ${kind} record has no time`);
}

export function wrapLegacy(
  kind: LegacyKind,
  data: Record<string, unknown>,
  offsetMinutes: number
): PhysioRecord {
  const t = legacyTime(kind, data);
  return {
    schemaVersion: SCHEMA_VERSION,
    id: ulid(t, stableEntropy(`${kind}:${JSON.stringify(data)}`)),
    kind,
    createdAt: isoWithOffset(t, offsetMinutes),
    data,
  };
}
