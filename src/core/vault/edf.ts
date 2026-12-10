// EDF+ (https://www.edfplus.info/specs/edfplus.html) for one signal: a
// continuous recording (EDF+C) in 1-second data records, with the
// timekeeping annotation signal EDF+ requires. Samples are scaled to 16-bit
// integers between the signal's own minimum and maximum. Pure.

export interface EdfSignal {
  label: string;
  unit: string;
  /** Samples per second; must be a whole number for 1-second records. */
  fs: number;
  samples: ArrayLike<number>;
  transducer?: string;
  prefiltering?: string;
}

export interface EdfOptions {
  /** Recording start, local time fields. */
  start: {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
  };
}

const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];
const DMIN = -32768;
const DMAX = 32767;
const ANNOT_SAMPLES = 30; // 60 bytes per record for the timekeeping TAL

/** ASCII field, space-padded or cut to `n`; non-printable becomes '_'. */
function field(s: string, n: number): string {
  const clean = s.replace(/[^\x20-\x7e]/g, '_');
  return clean.slice(0, n).padEnd(n, ' ');
}

/** A number in at most 8 characters. */
export function edfNumber(x: number): string {
  for (let digits = 6; digits >= 0; digits--) {
    const s = String(Number(x.toFixed(digits)));
    if (s.length <= 8) return s;
  }
  const s = x.toExponential(1);
  if (s.length <= 8) return s;
  throw new RangeError(`${x} does not fit an EDF header field`);
}

const two = (n: number) => String(n).padStart(2, '0');

export function writeEdf(signal: EdfSignal, options: EdfOptions): Uint8Array {
  const { fs, samples } = signal;
  if (!Number.isInteger(fs) || fs <= 0)
    throw new RangeError('EDF+ export needs a whole-number sample rate');
  const n = samples.length;
  const records = Math.max(1, Math.ceil(n / fs));
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    lo = Math.min(lo, samples[i]);
    hi = Math.max(hi, samples[i]);
  }
  if (!Number.isFinite(lo)) [lo, hi] = [-1, 1];
  if (lo === hi) [lo, hi] = [lo - 1, hi + 1];
  // The header holds the bounds as text; scale with the values it states.
  const pmin = Number(edfNumber(lo));
  const pmax = Number(edfNumber(hi));
  const physMin = Math.min(pmin, lo);
  const physMax = Math.max(pmax, hi);

  const s = options.start;
  const ns = 2;
  let h = '';
  h += field('0', 8);
  h += field('X X X X', 80);
  h += field(
    `Startdate ${two(s.day)}-${MONTHS[s.month - 1]}-${s.year} X X X`,
    80
  );
  h += field(`${two(s.day)}.${two(s.month)}.${two(s.year % 100)}`, 8);
  h += field(`${two(s.hour)}.${two(s.minute)}.${two(s.second)}`, 8);
  h += field(String(256 * (ns + 1)), 8);
  h += field('EDF+C', 44);
  h += field(String(records), 8);
  h += field('1', 8);
  h += field(String(ns), 4);
  const per = (a: string, b: string, len: number) =>
    field(a, len) + field(b, len);
  h += per(signal.label, 'EDF Annotations', 16);
  h += per(signal.transducer ?? '', '', 80);
  h += per(signal.unit, '', 8);
  h += per(edfNumber(physMin), '-1', 8);
  h += per(edfNumber(physMax), '1', 8);
  h += per(String(DMIN), String(DMIN), 8);
  h += per(String(DMAX), String(DMAX), 8);
  h += per(signal.prefiltering ?? '', '', 80);
  h += per(String(fs), String(ANNOT_SAMPLES), 8);
  h += per('', '', 32);
  if (h.length !== 256 * (ns + 1)) throw new Error('EDF header length');

  const recordBytes = 2 * (fs + ANNOT_SAMPLES);
  const out = new Uint8Array(h.length + records * recordBytes);
  for (let i = 0; i < h.length; i++) out[i] = h.charCodeAt(i);
  const view = new DataView(out.buffer);
  const scale = (DMAX - DMIN) / (physMax - physMin);
  for (let r = 0; r < records; r++) {
    let at = h.length + r * recordBytes;
    for (let i = 0; i < fs; i++) {
      const k = r * fs + i;
      // The last record is padded with the last sample.
      const x = k < n ? samples[k] : n ? samples[n - 1] : 0;
      const d = Math.round((x - physMin) * scale + DMIN);
      view.setInt16(at, Math.max(DMIN, Math.min(DMAX, d)), true);
      at += 2;
    }
    const tal = `+${r}\x14\x14\x00`;
    for (let i = 0; i < tal.length; i++) out[at + i] = tal.charCodeAt(i);
  }
  return out;
}
