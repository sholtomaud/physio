// The manifest a hub sends on connect (DV-2): what it is, which channels it
// streams, and how it is isolated from mains. docs/protocol.md §4.

import { validateOta, type OtaManifest } from './ota.ts';

export const PROTOCOL_VERSION = 1;

export const ISOLATION_KINDS = ['battery', 'isolated-usb', 'none'] as const;
export type IsolationKind = (typeof ISOLATION_KINDS)[number];

export interface ChannelSpec {
  /** 0–255, unique within the hub; sample frames carry it. */
  id: number;
  /** Part number of the front end, e.g. "HX711". */
  sensor: string;
  /** What the channel measures before calibration, e.g. "force". */
  quantity: string;
  /** Unit of the raw samples; "count" for ADC codes. */
  unit: string;
  /** Sample rate in Hz. */
  fs: number;
  adcBits: number;
  /** The calibration record this channel was last calibrated with, if any. */
  calibrationId: string | null;
}

export interface Manifest {
  protocol: number;
  hub: string;
  firmware: string;
  isolation: { kind: IsolationKind; note?: string };
  channels: ChannelSpec[];
  /** Present when the hub can be updated over its link (§7, #69). */
  ota?: OtaManifest;
}

export interface ManifestResult {
  manifest?: Manifest;
  problems: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isText = (v: unknown) => typeof v === 'string' && v.length > 0;

/** Checks an untrusted manifest. Problems are listed in a fixed order. */
export function validateManifest(value: unknown): ManifestResult {
  if (!isObject(value)) return { problems: ['manifest: must be an object'] };
  const problems: string[] = [];
  if (value.protocol !== PROTOCOL_VERSION)
    problems.push(
      `protocol: expected ${PROTOCOL_VERSION}, got ${String(value.protocol)}`
    );
  for (const field of ['hub', 'firmware'])
    if (!isText(value[field])) problems.push(`${field}: must be a string`);

  const isolation = value.isolation;
  if (
    !isObject(isolation) ||
    !(ISOLATION_KINDS as readonly unknown[]).includes(isolation.kind)
  )
    problems.push(
      `isolation.kind: must be one of ${ISOLATION_KINDS.join(', ')}`
    );

  const channels = value.channels;
  if (!Array.isArray(channels) || channels.length === 0)
    problems.push('channels: must be a non-empty array');
  else {
    const seen = new Set<unknown>();
    channels.forEach((c: unknown, i) => {
      const at = `channels[${i}]`;
      if (!isObject(c)) {
        problems.push(`${at}: must be an object`);
        return;
      }
      if (
        !Number.isInteger(c.id) ||
        (c.id as number) < 0 ||
        (c.id as number) > 255
      )
        problems.push(`${at}.id: must be an integer from 0 to 255`);
      else if (seen.has(c.id))
        problems.push(`${at}.id: duplicate channel id ${String(c.id)}`);
      seen.add(c.id);
      for (const field of ['sensor', 'quantity', 'unit'])
        if (!isText(c[field]))
          problems.push(`${at}.${field}: must be a string`);
      if (typeof c.fs !== 'number' || !(c.fs > 0) || !Number.isFinite(c.fs))
        problems.push(`${at}.fs: must be a positive number`);
      if (
        !Number.isInteger(c.adcBits) ||
        (c.adcBits as number) < 1 ||
        (c.adcBits as number) > 32
      )
        problems.push(`${at}.adcBits: must be an integer from 1 to 32`);
      if (c.calibrationId !== null && !isText(c.calibrationId))
        problems.push(`${at}.calibrationId: must be a string or null`);
    });
  }
  problems.push(...validateOta(value.ota));
  return problems.length
    ? { problems }
    : { manifest: value as unknown as Manifest, problems };
}
