// Reading PhysioNet WFDB records (#16): the header, format-212 signal files
// and MIT-format annotation files, as used by the MIT-BIH Arrhythmia
// Database [Moody2001] on PhysioNet [Goldberger2000]. Only what the QRS
// validation needs. Pure: bytes in, numbers out.
//
// Format reference: the WFDB Programmer's Guide, header(5), signal(5) and
// annot(5) pages.

export interface SignalSpec {
  file: string;
  format: number;
  /** ADC units per physical unit (mV). */
  gain: number;
  baseline: number;
  name: string;
}

export interface Header {
  record: string;
  fs: number;
  samples: number;
  signals: SignalSpec[];
}

export function parseHeader(text: string): Header {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  const [record, count, fs, samples] = lines[0].split(/\s+/);
  const signals = lines.slice(1, 1 + Number(count)).map((line) => {
    const f = line.split(/\s+/);
    return {
      file: f[0],
      format: Number.parseInt(f[1], 10),
      gain: Number.parseFloat(f[2]),
      baseline: Number(f[4]),
      name: f.slice(8).join(' '),
    };
  });
  return {
    record,
    fs: Number.parseFloat(fs),
    samples: Number(samples),
    signals,
  };
}

/** Format 212: pairs of 12-bit two's-complement samples packed in 3 bytes,
 * signals interleaved sample by sample. */
export function decodeFormat212(bytes: Uint8Array, nSignals: number) {
  const total = Math.floor((bytes.length * 2) / 3);
  const perSignal = Math.floor(total / nSignals);
  const out = Array.from({ length: nSignals }, () => new Int16Array(perSignal));
  const signed = (v: number) => (v & 0x800 ? v - 0x1000 : v);
  for (let k = 0; k < perSignal * nSignals; k++) {
    const at = Math.floor(k / 2) * 3;
    const v =
      k % 2 === 0
        ? bytes[at] | ((bytes[at + 1] & 0x0f) << 8)
        : bytes[at + 2] | ((bytes[at + 1] & 0xf0) << 4);
    out[k % nSignals][Math.floor(k / nSignals)] = signed(v);
  }
  return out;
}

export interface Annotation {
  sample: number;
  code: number;
}

const SKIP = 59;
const NUM = 60;
const SUB = 61;
const CHN = 62;
const AUX = 63;

/** MIT format: 16-bit little-endian words, code in the top 6 bits and the
 * time since the previous annotation in the low 10. */
export function parseAnnotations(bytes: Uint8Array): Annotation[] {
  const out: Annotation[] = [];
  let sample = 0;
  let i = 0;
  const word = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  while (i + 1 < bytes.length) {
    const w = word(i);
    i += 2;
    const code = w >> 10;
    const low = w & 0x3ff;
    if (code === 0 && low === 0) break;
    if (code === SKIP) {
      // A 32-bit interval follows: high 16 bits first, each word little-endian.
      sample += (word(i) << 16) + word(i + 2);
      i += 4;
    } else if (code === AUX) i += low + (low % 2);
    else if (code === NUM || code === SUB || code === CHN) continue;
    else {
      sample += low;
      out.push({ sample, code });
    }
  }
  return out;
}

/** Annotation codes that mark a QRS complex (wfdb's ecgcodes.h): normal,
 * bundle branch blocks, aberrant, ventricular and supraventricular ectopics,
 * fusion, escapes, paced, unclassifiable and R-on-T beats. */
const BEATS = new Set([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 25, 30, 34, 35, 38, 41,
]);

export function isBeat(code: number): boolean {
  return BEATS.has(code);
}
