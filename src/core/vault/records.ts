// The data model's records (#25, architecture §7): every record is JSON with
// a schemaVersion, a ULID, its kind, and an ISO 8601 creation time with
// offset; the kind's own fields are in `data`. Pure.

import { ULID_PATTERN } from './ulid.ts';

export const SCHEMA_VERSION = 1;

export const RECORD_KINDS = [
  'person',
  'device',
  'calibration',
  'session',
  'recording',
  'measure',
  'response',
  'finding',
  'redflag',
  'assessment',
  'checkin',
  'screening',
  'labresult',
  'clinicalnote',
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

export interface PhysioRecord<D = Record<string, unknown>> {
  schemaVersion: number;
  id: string;
  kind: RecordKind;
  /** ISO 8601 with offset, e.g. 2026-12-09T08:30:00.000+11:00. */
  createdAt: string;
  data: D;
}

/** A recording's data: where its samples are, and how to read them. */
export interface RecordingData {
  sessionId?: string;
  deviceId?: string;
  channel?: number;
  label: string;
  fs: number;
  unit: string;
  calibrationId?: string | null;
  /** Number of samples, stored separately as float32. */
  samples: number;
  quality?: number;
}

const ISO_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

/** `ms` as ISO 8601 in a zone `offsetMinutes` east of UTC. */
export function isoWithOffset(ms: number, offsetMinutes: number): string {
  const local = new Date(ms + offsetMinutes * 60_000)
    .toISOString()
    .slice(0, 23);
  if (offsetMinutes === 0) return `${local}Z`;
  const sign = offsetMinutes > 0 ? '+' : '-';
  const a = Math.abs(offsetMinutes);
  const hh = String(Math.floor(a / 60)).padStart(2, '0');
  const mm = String(a % 60).padStart(2, '0');
  return `${local}${sign}${hh}:${mm}`;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function validateRecord(value: unknown): string[] {
  if (!isObject(value)) return ['record: must be an object'];
  const problems: string[] = [];
  if (value.schemaVersion !== SCHEMA_VERSION)
    problems.push(`schemaVersion: must be ${SCHEMA_VERSION}`);
  if (typeof value.id !== 'string' || !ULID_PATTERN.test(value.id))
    problems.push('id: must be a ULID');
  if (!(RECORD_KINDS as readonly unknown[]).includes(value.kind))
    problems.push(`kind: must be one of ${RECORD_KINDS.join(', ')}`);
  if (
    typeof value.createdAt !== 'string' ||
    !ISO_WITH_OFFSET.test(value.createdAt)
  )
    problems.push('createdAt: must be ISO 8601 with an offset');
  if (!isObject(value.data)) problems.push('data: must be an object');
  else if (value.kind === 'recording') {
    const d = value.data;
    if (!(typeof d.fs === 'number' && d.fs > 0))
      problems.push('data.fs: must be above 0');
    if (!(Number.isInteger(d.samples) && (d.samples as number) >= 0))
      problems.push('data.samples: must be a whole number');
    if (typeof d.unit !== 'string')
      problems.push('data.unit: must be a string');
    if (typeof d.label !== 'string')
      problems.push('data.label: must be a string');
  }
  const extra = Object.keys(value).filter(
    (k) => !['schemaVersion', 'id', 'kind', 'createdAt', 'data'].includes(k)
  );
  if (extra.length) problems.push(`unexpected: ${extra.join(', ')}`);
  return problems;
}
