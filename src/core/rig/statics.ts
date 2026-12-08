// Statics for the suspension rig (#46): a person lying on a board hung from
// straps (or resting on load cells), each strap's tension measured by a
// calibrated cell. In the sagittal plane, the vertical reactions give the
// whole-body centre of mass, and the shift in it when one segment moves gives
// that segment's mass: the reaction-board principle, as in [Pataky2003].
// Positions are along the body's long axis, in metres. Pure.
//
// Uncertainties are first-order propagation of independent standard
// deviations. They are the rig's own error budget, not published values.

const G = 9.80665;
const rad = (deg: number) => (deg * Math.PI) / 180;

export interface Support {
  /** Where the strap meets the board, along the body axis (m). */
  x: number;
  /** Calibrated tension along the strap (kg). */
  kg: number;
  /** Strap angle from vertical, in the sagittal plane (degrees). */
  angleDeg: number;
  /** SD of the tension (e.g. from the calibration residuals), kg. */
  sdKg?: number;
  /** SD of the attachment position, m. */
  sdX?: number;
}

export function verticalKg(s: Support): number {
  if (!(Math.abs(s.angleDeg) < 90))
    throw new Error('strap angle must be under 90° from vertical');
  return s.kg * Math.cos(rad(s.angleDeg));
}

export interface ComResult {
  massKg: number;
  comX: number;
  sdMassKg: number;
  sdComX: number;
}

/** Centre of mass of what lies on the board, less the board's own mass. */
export function centreOfMass(
  supports: Support[],
  board: { massKg: number; comX: number } = { massKg: 0, comX: 0 }
): ComResult {
  if (supports.length < 2) throw new Error('need at least 2 supports');
  const v = supports.map(verticalKg);
  const total = v.reduce((a, b) => a + b, 0);
  const massKg = total - board.massKg;
  if (!(massKg > 0))
    throw new Error('no load on the board beyond its own mass');
  const moment =
    v.reduce((a, vi, i) => a + vi * supports[i].x, 0) -
    board.massKg * board.comX;
  const comX = moment / massKg;
  let varCom = 0;
  let varMass = 0;
  supports.forEach((s, i) => {
    const sdV = (s.sdKg ?? 0) * Math.cos(rad(s.angleDeg));
    varMass += sdV ** 2;
    varCom += (((s.x - comX) / massKg) * sdV) ** 2;
    varCom += ((v[i] / massKg) * (s.sdX ?? 0)) ** 2;
  });
  return {
    massKg,
    comX,
    sdMassKg: Math.sqrt(varMass),
    sdComX: Math.sqrt(varCom),
  };
}

/**
 * Mass of one segment from the whole-body centre of mass before and after it
 * moves: m × Δx_segment = W × Δx_body. The segment's own shift comes from an
 * IMU or camera, never from force alone.
 */
export function segmentMass(input: {
  bodyKg: number;
  comBefore: number;
  comAfter: number;
  /** How far the segment's own centre of mass moved along the axis (m). */
  segmentShiftX: number;
  sdCom: number;
  sdShift: number;
}): { massKg: number; sdMassKg: number } {
  const { bodyKg: W, comBefore, comAfter, segmentShiftX: dx } = input;
  if (!(Math.abs(dx) > 1e-6))
    throw new Error('the segment must move along the body axis');
  const massKg = (W * (comAfter - comBefore)) / dx;
  const sdMassKg = Math.sqrt(
    2 * ((W / dx) * input.sdCom) ** 2 + ((massKg / dx) * input.sdShift) ** 2
  );
  return { massKg, sdMassKg };
}

/**
 * Passive joint stiffness: the least-squares slope of torque (strap force ×
 * lever arm) against joint angle as a strap shortens in steps.
 */
export function passiveStiffness(
  points: { angleDeg: number; kg: number }[],
  leverM: number
): { nmPerRad: number; r2: number; maxAngleDeg: number } {
  if (points.length < 3) throw new Error('need at least 3 angle steps');
  const xs = points.map((p) => rad(p.angleDeg));
  const ys = points.map((p) => p.kg * G * leverM);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  if (sxx === 0) throw new Error('the joint angle did not change');
  return {
    nmPerRad: sxy / sxx,
    r2: syy === 0 ? 0 : (sxy * sxy) / (sxx * syy),
    maxAngleDeg: Math.max(...points.map((p) => p.angleDeg)),
  };
}
