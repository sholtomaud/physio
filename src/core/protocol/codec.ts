// The hub's framed byte protocol (DV-1, DV-3), specified in
// docs/protocol.md. Pure: the encoder serves the simulator and tests, and
// the decoder turns any byte stream into frames and data-quality events.
// Lost data is reported, never interpolated.

import { crc16 } from './crc16.ts';

export const SYNC = [0xa5, 0x5a] as const;
export const FRAME_VERSION = 1;
/** Largest payload a hub may send; a larger length means a corrupt header. */
export const MAX_PAYLOAD = 4096;
const HEADER = 6; // sync (2) + version (1) + type (1) + length (2)
const TRAILER = 2; // crc16
const SAMPLE_HEADER = 15; // channel (1) + seq (4) + t0_us (8) + n (2)

export const FRAME_TYPE = {
  manifest: 0x01,
  samples: 0x02,
  status: 0x03,
  /** The hub's answer to a firmware-update frame (§7, ota.ts). */
  otaReply: 0x15,
} as const;

export interface SampleBlock {
  channel: number;
  /** Per-channel block counter, starting at 0 and wrapping at 2^32. */
  seq: number;
  /** Hub clock at the first sample, in microseconds since the hub booted. */
  t0Us: number;
  samples: ArrayLike<number>;
}

export type QualityType =
  | 'resync'
  | 'crc'
  | 'version'
  | 'oversize'
  | 'unknown-type'
  | 'malformed'
  | 'gap'
  | 'duplicate';

export type DecodedEvent =
  | { kind: 'manifest'; manifest: unknown }
  | {
      kind: 'samples';
      channel: number;
      seq: number;
      t0Us: number;
      samples: Int32Array;
    }
  | { kind: 'status'; message: string }
  | { kind: 'ota'; request: number; result: number; next: number }
  | { kind: 'quality'; type: QualityType; channel?: number; detail: string };

/** Wraps a payload in a frame: sync, version, type, length, payload, CRC. */
export function encodeFrame(
  type: number,
  payload: Uint8Array,
  version = FRAME_VERSION
): Uint8Array {
  const frame = new Uint8Array(HEADER + payload.length + TRAILER);
  const view = new DataView(frame.buffer);
  frame.set(SYNC, 0);
  frame[2] = version;
  frame[3] = type;
  view.setUint16(4, payload.length, true);
  frame.set(payload, HEADER);
  view.setUint16(
    HEADER + payload.length,
    crc16(frame.subarray(2, HEADER + payload.length)),
    true
  );
  return frame;
}

export function encodeSamples(block: SampleBlock): Uint8Array {
  const n = block.samples.length;
  const payload = new Uint8Array(SAMPLE_HEADER + 4 * n);
  const view = new DataView(payload.buffer);
  view.setUint8(0, block.channel);
  view.setUint32(1, block.seq >>> 0, true);
  view.setBigUint64(5, BigInt(block.t0Us), true);
  view.setUint16(13, n, true);
  for (let i = 0; i < n; i++)
    view.setInt32(SAMPLE_HEADER + 4 * i, block.samples[i], true);
  return encodeFrame(FRAME_TYPE.samples, payload);
}

export interface Decoder {
  /** Feeds bytes as they arrive; returns the events they complete. */
  push(bytes: Uint8Array): DecodedEvent[];
}

const quality = (
  type: QualityType,
  detail: string,
  channel?: number
): DecodedEvent =>
  channel === undefined
    ? { kind: 'quality', type, detail }
    : { kind: 'quality', type, channel, detail };

export function createDecoder(): Decoder {
  let buffer = new Uint8Array(0);
  const lastSeq = new Map<number, number>();
  const text = new TextDecoder('utf-8', { fatal: true });

  function samples(payload: Uint8Array): DecodedEvent[] {
    if (payload.length < SAMPLE_HEADER)
      return [
        quality('malformed', `sample payload of ${payload.length} bytes`),
      ];
    const view = new DataView(
      payload.buffer,
      payload.byteOffset,
      payload.byteLength
    );
    const channel = view.getUint8(0);
    const seq = view.getUint32(1, true);
    const t0Us = Number(view.getBigUint64(5, true));
    const n = view.getUint16(13, true);
    if (payload.length !== SAMPLE_HEADER + 4 * n)
      return [
        quality(
          'malformed',
          `${n} samples in ${payload.length} bytes`,
          channel
        ),
      ];
    const events: DecodedEvent[] = [];
    const last = lastSeq.get(channel);
    if (last !== undefined) {
      const ahead = (seq - last) >>> 0; // distance forward, modulo 2^32
      if (ahead === 0 || ahead > 0x7fffffff)
        return [
          quality(
            'duplicate',
            `seq ${seq} after ${last}; block dropped`,
            channel
          ),
        ];
      if (ahead > 1)
        events.push(
          quality(
            'gap',
            `expected seq ${(last + 1) >>> 0}, got ${seq}: ${ahead - 1} block${ahead - 1 === 1 ? '' : 's'} missing`,
            channel
          )
        );
    }
    lastSeq.set(channel, seq);
    const values = new Int32Array(n);
    for (let i = 0; i < n; i++)
      values[i] = view.getInt32(SAMPLE_HEADER + 4 * i, true);
    events.push({ kind: 'samples', channel, seq, t0Us, samples: values });
    return events;
  }

  function payloadEvents(type: number, payload: Uint8Array): DecodedEvent[] {
    if (type === FRAME_TYPE.samples) return samples(payload);
    if (type === FRAME_TYPE.otaReply) {
      if (payload.length !== 6)
        return [quality('malformed', `OTA reply of ${payload.length} bytes`)];
      const view = new DataView(
        payload.buffer,
        payload.byteOffset,
        payload.byteLength
      );
      return [
        {
          kind: 'ota',
          request: payload[0],
          result: payload[1],
          next: view.getUint32(2, true),
        },
      ];
    }
    if (type === FRAME_TYPE.manifest || type === FRAME_TYPE.status) {
      let body: string;
      try {
        body = text.decode(payload);
      } catch {
        return [quality('malformed', 'payload is not UTF-8')];
      }
      if (type === FRAME_TYPE.status)
        return [{ kind: 'status', message: body }];
      try {
        return [{ kind: 'manifest', manifest: JSON.parse(body) as unknown }];
      } catch {
        return [quality('malformed', 'manifest is not valid JSON')];
      }
    }
    return [quality('unknown-type', `frame type 0x${type.toString(16)}`)];
  }

  return {
    push(bytes) {
      const joined = new Uint8Array(buffer.length + bytes.length);
      joined.set(buffer);
      joined.set(bytes, buffer.length);
      const events: DecodedEvent[] = [];
      let at = 0;
      let skipped = 0;
      // Bytes skipped after a bad frame belong to that frame's error.
      let afterError = false;
      const flushSkipped = () => {
        if (skipped && !afterError)
          events.push(
            quality(
              'resync',
              `skipped ${skipped} byte${skipped === 1 ? '' : 's'}`
            )
          );
        skipped = 0;
      };
      while (joined.length - at >= 2) {
        if (joined[at] !== SYNC[0] || joined[at + 1] !== SYNC[1]) {
          at += 1;
          skipped += 1;
          continue;
        }
        if (joined.length - at < HEADER) break;
        const version = joined[at + 2];
        const type = joined[at + 3];
        const length = joined[at + 4] | (joined[at + 5] << 8);
        if (length > MAX_PAYLOAD) {
          flushSkipped();
          events.push(quality('oversize', `payload length ${length}`));
          afterError = true;
          at += 2;
          continue;
        }
        const end = at + HEADER + length + TRAILER;
        if (joined.length < end) break;
        const expected = joined[end - 2] | (joined[end - 1] << 8);
        if (crc16(joined.subarray(at + 2, end - TRAILER)) !== expected) {
          flushSkipped();
          events.push(
            quality(
              'crc',
              `CRC mismatch in a type 0x${type.toString(16)} frame`
            )
          );
          afterError = true;
          at += 2; // a corrupt length must not swallow good frames
          continue;
        }
        flushSkipped();
        afterError = false;
        if (version !== FRAME_VERSION)
          events.push(quality('version', `frame version ${version}`));
        else
          events.push(
            ...payloadEvents(type, joined.slice(at + HEADER, end - TRAILER))
          );
        at = end;
      }
      flushSkipped();
      buffer = joined.slice(at);
      return events;
    },
  };
}
