// The standard Bluetooth Heart Rate Measurement characteristic (0x2A37) of
// the Heart Rate service (0x180D), as any compliant chest strap sends it
// (#19, DV-4). Pure: bytes in, numbers out.
//
// Flags byte: bit 0 heart rate is uint16 (else uint8); bits 1–2 sensor
// contact (bit 2 = supported, bit 1 = detected); bit 3 energy expended
// (uint16 kJ) present; bit 4 RR intervals present, each uint16 in 1/1024 s.
// All multi-byte fields are little-endian.

export interface HeartRateMeasurement {
  bpm: number;
  contact: 'unsupported' | 'detected' | 'not-detected';
  energyKj?: number;
  /** RR intervals in milliseconds, oldest first. */
  rrMs: number[];
}

export function parseHeartRateMeasurement(
  bytes: Uint8Array
): HeartRateMeasurement {
  const need = (n: number) => {
    if (bytes.length < n)
      throw new Error(
        `heart rate measurement too short: ${bytes.length} bytes`
      );
  };
  need(2);
  const flags = bytes[0];
  const u16 = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  let at = 1;
  let bpm: number;
  if (flags & 0x01) {
    need(3);
    bpm = u16(1);
    at = 3;
  } else {
    bpm = bytes[1];
    at = 2;
  }
  const contact =
    flags & 0x04 ? (flags & 0x02 ? 'detected' : 'not-detected') : 'unsupported';
  const out: HeartRateMeasurement = { bpm, contact, rrMs: [] };
  if (flags & 0x08) {
    need(at + 2);
    out.energyKj = u16(at);
    at += 2;
  }
  if (flags & 0x10) {
    need(at + 2);
    if ((bytes.length - at) % 2) need(bytes.length + 1); // a half interval
    for (; at < bytes.length; at += 2)
      out.rrMs.push(Math.round((u16(at) * 1_000_000) / 1024) / 1000);
  }
  return out;
}

/** Accumulates RR intervals from a strap for an HRV segment. */
export class RrCollector {
  rrMs: number[] = [];
  contactLost = false;

  add(m: HeartRateMeasurement) {
    if (m.contact === 'not-detected') this.contactLost = true;
    this.rrMs.push(...m.rrMs);
  }

  /** Seconds covered by the intervals so far. */
  get seconds(): number {
    return Math.round(this.rrMs.reduce((a, b) => a + b, 0)) / 1000;
  }
}
