// QRS detection against the MIT-BIH Arrhythmia Database [Moody2001], from
// PhysioNet [Goldberger2000] (#16, requirement MS-4). CI runs it
// (.github/workflows/qrs-validation.yml) and fails if sensitivity or
// positive predictive value drops below the floors in
// validation/qrs-floors.json, which the proof lock seals.
//
//   node scripts/mitdb.ts fetch [--dir .cache/mitdb]   # download and verify
//   node scripts/mitdb.ts check [--dir .cache/mitdb]   # detect, score, gate
//
// The data are ODC-BY 1.0 (PhysioNet). They are downloaded, never committed.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  decodeFormat212,
  isBeat,
  parseAnnotations,
  parseHeader,
} from '../src/core/io/wfdb.ts';
import { panTompkins } from '../src/core/dsp/qrs.ts';
import { matchBeats, type BeatMatch } from '../src/core/dsp/match.ts';

export interface RecordResult extends BeatMatch {
  record: string;
}

export interface Floors {
  sensitivity: number;
  ppv: number;
  recordSensitivity: number;
  recordPpv: number;
}

interface Config {
  database: string;
  lead: string;
  windowS: number;
  records: string[];
  floors: Floors;
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** Every floor the results miss, in a fixed order; empty means pass. */
export function checkFloors(results: RecordResult[], floors: Floors): string[] {
  const sum = (k: 'tp' | 'fn' | 'fp') => results.reduce((a, r) => a + r[k], 0);
  const tp = sum('tp');
  const se = tp / (tp + sum('fn'));
  const ppv = tp / (tp + sum('fp'));
  const out: string[] = [];
  if (se < floors.sensitivity)
    out.push(
      `gross sensitivity ${r4(se)} is below the floor ${floors.sensitivity}`
    );
  if (ppv < floors.ppv)
    out.push(`gross PPV ${r4(ppv)} is below the floor ${floors.ppv}`);
  for (const r of results) {
    if (r.sensitivity < floors.recordSensitivity)
      out.push(
        `record ${r.record}: sensitivity ${r4(r.sensitivity)} is below the floor ${floors.recordSensitivity}`
      );
    if (r.ppv < floors.recordPpv)
      out.push(
        `record ${r.record}: PPV ${r4(r.ppv)} is below the floor ${floors.recordPpv}`
      );
  }
  return out;
}

const VFON = 32;
const VFOFF = 33;

/**
 * Ventricular flutter and fibrillation episodes, from VFON to VFOFF marks.
 * The database annotates no beats inside them, so detections there have no
 * reference to match; beat-by-beat comparison leaves them out, as the
 * WFDB `bxb` tool does by default.
 */
export function flutterEpisodes(
  annotations: { sample: number; code: number }[],
  end: number
): [number, number][] {
  const out: [number, number][] = [];
  let on: number | undefined;
  for (const a of annotations) {
    if (a.code === VFON && on === undefined) on = a.sample;
    else if (a.code === VFOFF && on !== undefined) {
      out.push([on, a.sample]);
      on = undefined;
    }
  }
  if (on !== undefined) out.push([on, end]);
  return out;
}

export function scoreRecord(
  dir: string,
  record: string,
  config: Config
): RecordResult {
  const header = parseHeader(
    fs.readFileSync(path.join(dir, `${record}.hea`), 'utf8')
  );
  const lead = header.signals.findIndex((s) => s.name === config.lead);
  if (lead === -1)
    throw new Error(`record ${record} has no ${config.lead} lead`);
  const signals = decodeFormat212(
    new Uint8Array(fs.readFileSync(path.join(dir, header.signals[lead].file))),
    header.signals.length
  );
  const annotations = parseAnnotations(
    new Uint8Array(fs.readFileSync(path.join(dir, `${record}.atr`)))
  );
  const episodes = flutterEpisodes(annotations, signals[lead].length);
  const outside = (t: number) => !episodes.some(([a, b]) => t >= a && t <= b);
  const reference = annotations
    .filter((a) => isBeat(a.code))
    .map((a) => a.sample)
    .filter(outside);
  const detected = panTompkins(signals[lead], header.fs).filter(outside);
  return {
    record,
    ...matchBeats(reference, detected, Math.round(config.windowS * header.fs)),
  };
}

async function download(url: string): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url);
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
    if (attempt >= 4 || (res.status !== 429 && res.status < 500))
      throw new Error(`${url}: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
}

async function fetchAll(dir: string, config: Config) {
  const base = `https://physionet.org/files/${config.database}/`;
  fs.mkdirSync(dir, { recursive: true });
  const sums = new Map(
    new TextDecoder()
      .decode(await download(`${base}SHA256SUMS.txt`))
      .split('\n')
      .map((l) => l.trim().split(/\s+/))
      .filter((p) => p.length === 2)
      .map(([hash, name]) => [name, hash])
  );
  for (const record of config.records)
    for (const ext of ['hea', 'dat', 'atr']) {
      const name = `${record}.${ext}`;
      const file = path.join(dir, name);
      const sha = (b: Uint8Array) =>
        crypto.createHash('sha256').update(b).digest('hex');
      if (fs.existsSync(file) && sha(fs.readFileSync(file)) === sums.get(name))
        continue;
      const bytes = await download(base + name);
      if (sha(bytes) !== sums.get(name))
        throw new Error(
          `${name}: SHA-256 does not match PhysioNet's SHA256SUMS.txt`
        );
      fs.writeFileSync(file, bytes);
    }
}

function check(dir: string, config: Config): number {
  const results = config.records.map((r) => scoreRecord(dir, r, config));
  const pct = (x: number) => (100 * x).toFixed(2).padStart(6);
  console.log('record     TP    FN    FP   Se %  PPV %');
  for (const r of results)
    console.log(
      `${r.record.padEnd(6)} ${String(r.tp).padStart(6)} ${String(r.fn).padStart(5)} ${String(r.fp).padStart(5)} ${pct(r.sensitivity)} ${pct(r.ppv)}`
    );
  const sum = (k: 'tp' | 'fn' | 'fp') => results.reduce((a, r) => a + r[k], 0);
  const tp = sum('tp');
  console.log(
    `total  ${String(tp).padStart(6)} ${String(sum('fn')).padStart(5)} ${String(sum('fp')).padStart(5)} ${pct(tp / (tp + sum('fn')))} ${pct(tp / (tp + sum('fp')))}`
  );
  const failures = checkFloors(results, config.floors);
  for (const f of failures) console.error(`FLOOR: ${f}`);
  if (!failures.length) console.log('All QRS detection floors hold.');
  return failures.length ? 1 : 0;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--dir');
  const dir = at === -1 ? '.cache/mitdb' : args[at + 1];
  const config = JSON.parse(
    fs.readFileSync('validation/qrs-floors.json', 'utf8')
  ) as Config;
  if (args[0] === 'fetch') await fetchAll(dir, config);
  else if (args[0] === 'check') process.exitCode = check(dir, config);
  else {
    console.error('usage: node scripts/mitdb.ts fetch|check [--dir DIR]');
    process.exitCode = 2;
  }
}
