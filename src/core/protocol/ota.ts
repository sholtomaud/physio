// Firmware updates over the hub link (#69, docs/protocol.md §7): the frames
// the app sends, the hub's reply, and the manifest's `ota` field. Pure.

import { encodeFrame, FRAME_TYPE } from './codec.ts';

export const OTA_TYPE = {
  begin: 0x10,
  data: 0x11,
  end: 0x12,
  abort: 0x13,
  confirm: 0x14,
  reply: FRAME_TYPE.otaReply,
} as const;

export const OTA_RESULT = {
  ok: 0,
  badState: 1,
  badOffset: 2,
  tooLarge: 3,
  flashError: 4,
  badHash: 5,
  badImage: 6,
  badLength: 7,
  malformed: 8,
} as const;

const RESULT_NAMES = [
  'ok',
  'bad-state',
  'bad-offset',
  'too-large',
  'flash-error',
  'bad-hash',
  'bad-image',
  'bad-length',
  'malformed',
];

export const otaResultName = (result: number): string =>
  RESULT_NAMES[result] ?? `result ${result}`;

/** Image bytes per data frame. */
export const OTA_CHUNK = 1024;
export const OTA_REPLY_LENGTH = 6;

const u32 = (v: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v, true);
  return b;
};

export function encodeOtaBegin(size: number, sha256: Uint8Array): Uint8Array {
  if (sha256.length !== 32) throw new Error('SHA-256 must be 32 bytes');
  const p = new Uint8Array(36);
  p.set(u32(size));
  p.set(sha256, 4);
  return encodeFrame(OTA_TYPE.begin, p);
}

export function encodeOtaData(offset: number, bytes: Uint8Array): Uint8Array {
  if (bytes.length === 0 || bytes.length > OTA_CHUNK)
    throw new Error(`data frames carry 1 to ${OTA_CHUNK} bytes`);
  const p = new Uint8Array(4 + bytes.length);
  p.set(u32(offset));
  p.set(bytes, 4);
  return encodeFrame(OTA_TYPE.data, p);
}

/** end, abort or confirm: frames with no payload. */
export const encodeOtaEmpty = (type: number): Uint8Array =>
  encodeFrame(type, new Uint8Array(0));

/** The hub's reply; the app only decodes it, the simulator sends it. */
export function encodeOtaReply(request: number, result: number, next: number) {
  const p = new Uint8Array(OTA_REPLY_LENGTH);
  p[0] = request;
  p[1] = result;
  p.set(u32(next), 2);
  return encodeFrame(OTA_TYPE.reply, p);
}

export interface OtaManifest {
  slot: 'ota_0' | 'ota_1';
  state: 'valid' | 'pending-verify';
  previous: string | null;
  rolledBack: string | null;
  /** SHA-256 of the key that signed the running app, null if unsigned;
   * absent on hubs from before #70. */
  signingKey?: string | null;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const textOrNull = (v: unknown) =>
  v === null || (typeof v === 'string' && v.length > 0);

/** Problems with a manifest's optional `ota` field (§7). */
export function validateOta(value: unknown): string[] {
  if (value === undefined) return [];
  if (!isObject(value)) return ['ota: must be an object'];
  const problems: string[] = [];
  if (value.slot !== 'ota_0' && value.slot !== 'ota_1')
    problems.push('ota.slot: must be ota_0 or ota_1');
  if (value.state !== 'valid' && value.state !== 'pending-verify')
    problems.push('ota.state: must be valid or pending-verify');
  if (!textOrNull(value.previous))
    problems.push('ota.previous: must be a string or null');
  if (!textOrNull(value.rolledBack))
    problems.push('ota.rolledBack: must be a string or null');
  // #70: optional, so hubs from before signing still validate.
  if (
    value.signingKey !== undefined &&
    value.signingKey !== null &&
    !(
      typeof value.signingKey === 'string' &&
      /^[0-9a-f]{64}$/.test(value.signingKey)
    )
  )
    problems.push('ota.signingKey: must be 64 lowercase hex digits or null');
  return problems;
}
