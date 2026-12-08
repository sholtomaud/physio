// Standard IIR filters for physiological signals (#16). Second-order
// sections from the "Audio EQ Cookbook" (R. Bristow-Johnson) bilinear
// designs, run in transposed direct form II. Pure.

export interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function design(
  b: [number, number, number],
  a: [number, number, number]
): Biquad {
  return {
    b0: b[0] / a[0],
    b1: b[1] / a[0],
    b2: b[2] / a[0],
    a1: a[1] / a[0],
    a2: a[2] / a[0],
  };
}

const omega = (f: number, fs: number) => {
  if (!(f > 0 && f < fs / 2))
    throw new Error(`corner ${f} Hz must be between 0 and fs/2 (${fs / 2} Hz)`);
  const w = (2 * Math.PI * f) / fs;
  return { cos: Math.cos(w), sin: Math.sin(w) };
};

/** Second-order low-pass; q = 1/√2 is Butterworth (−3 dB at fc). */
export function lowpass(fc: number, fs: number, q = Math.SQRT1_2): Biquad {
  const { cos, sin } = omega(fc, fs);
  const alpha = sin / (2 * q);
  return design(
    [(1 - cos) / 2, 1 - cos, (1 - cos) / 2],
    [1 + alpha, -2 * cos, 1 - alpha]
  );
}

/** Second-order high-pass; q = 1/√2 is Butterworth (−3 dB at fc). */
export function highpass(fc: number, fs: number, q = Math.SQRT1_2): Biquad {
  const { cos, sin } = omega(fc, fs);
  const alpha = sin / (2 * q);
  return design(
    [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2],
    [1 + alpha, -2 * cos, 1 - alpha]
  );
}

/** Notch at f0 (mains: 50 or 60 Hz). Higher q is narrower. */
export function notch(f0: number, fs: number, q = 30): Biquad {
  const { cos, sin } = omega(f0, fs);
  const alpha = sin / (2 * q);
  return design([1, -2 * cos, 1], [1 + alpha, -2 * cos, 1 - alpha]);
}

/** Runs one section from rest. */
export function applyBiquad(c: Biquad, x: ArrayLike<number>): Float64Array {
  const y = new Float64Array(x.length);
  let z1 = 0;
  let z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const out = c.b0 * x[i] + z1;
    z1 = c.b1 * x[i] - c.a1 * out + z2;
    z2 = c.b2 * x[i] - c.a2 * out;
    y[i] = out;
  }
  return y;
}

export function cascade(
  sections: Biquad[],
  x: ArrayLike<number>
): Float64Array {
  let y: Float64Array = Float64Array.from(x);
  for (const s of sections) y = applyBiquad(s, y);
  return y;
}

/** Forward, then backward: zero phase, squared magnitude. For recordings,
 * not live streams. */
export function filtfilt(
  sections: Biquad[],
  x: ArrayLike<number>
): Float64Array {
  const forward = cascade(sections, x).reverse();
  return cascade(sections, forward).reverse();
}

/** Zero-phase band-pass from a Butterworth high-pass and low-pass. */
export function bandpass(
  x: ArrayLike<number>,
  fs: number,
  lowHz: number,
  highHz: number
): Float64Array {
  return filtfilt([highpass(lowHz, fs), lowpass(highHz, fs)], x);
}

/** Baseline wander removal: a zero-phase 0.5 Hz Butterworth high-pass. */
export function removeBaseline(
  x: ArrayLike<number>,
  fs: number,
  cornerHz = 0.5
): Float64Array {
  return filtfilt([highpass(cornerHz, fs)], x);
}
