// Scoring a beat detector against reference annotations (#16). Sealed by
// the proof lock with the MIT-BIH check, so the score cannot be changed to
// flatter the detector. Pure.

export interface BeatMatch {
  tp: number;
  fn: number;
  fp: number;
  sensitivity: number;
  ppv: number;
}

/**
 * Beat-by-beat comparison: each reference beat matches the nearest unmatched
 * detection within `tolerance` samples. Sensitivity = TP / (TP + FN) and
 * positive predictive value = TP / (TP + FP).
 */
export function matchBeats(
  reference: number[],
  detected: number[],
  tolerance: number
): BeatMatch {
  const used = new Uint8Array(detected.length);
  let tp = 0;
  let j = 0;
  for (const r of reference) {
    while (j < detected.length && detected[j] < r - tolerance) j++;
    let best = -1;
    for (let k = j; k < detected.length && detected[k] <= r + tolerance; k++)
      if (
        !used[k] &&
        (best === -1 ||
          Math.abs(detected[k] - r) < Math.abs(detected[best] - r))
      )
        best = k;
    if (best !== -1) {
      used[best] = 1;
      tp++;
    }
  }
  const fn = reference.length - tp;
  const fp = detected.length - tp;
  return {
    tp,
    fn,
    fp,
    sensitivity: reference.length ? tp / reference.length : 1,
    ppv: detected.length ? tp / detected.length : 1,
  };
}
