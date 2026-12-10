// CSV (RFC 4180) for the vault and clinician export. Pure.

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = Array.isArray(v) ? v.join(' ') : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return (
    [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
  );
}

/** A signal as `time_s,<label> (<unit>)`, one row per sample. */
export function signalCsv(
  samples: ArrayLike<number>,
  fs: number,
  label: string,
  unit: string
): string {
  const rows: unknown[][] = [];
  for (let i = 0; i < samples.length; i++)
    rows.push([+(i / fs).toFixed(6), samples[i]]);
  return toCsv(['time_s', `${label} (${unit})`], rows);
}

/** Reads a signal CSV written by signalCsv back to its samples. */
export function parseSignalCsv(text: string): number[] {
  const lines = text.split(/\r?\n/).filter(Boolean);
  return lines.slice(1).map((l) => Number(l.split(',')[1]));
}
