// A simulated load-cell hub (#9): the byte stream a real hub sends, from a
// deterministic signal, with optional faults. Tests, the e2e suite and
// scripts/hub-sim.ts use it, so they all exercise the real decoder.

import { encodeFrame, encodeSamples, FRAME_TYPE } from './codec.ts';
import { PROTOCOL_VERSION, type Manifest } from './manifest.ts';

export interface Segment {
  kg: number;
  seconds: number;
}

export interface SimulatorOptions {
  /** Length of the default signal: at rest, then `stepKg` from half-way. */
  seconds?: number;
  /** Instead of the default signal: constant loads, one after another. */
  segments?: Segment[];
  /** Continue an earlier stream: first block number and hub time. */
  startSeq?: number;
  startUs?: number;
  /** Send the manifest first (default true). */
  manifest?: boolean;
  /** Sample rate in Hz; an HX711 runs at 10 or 80. */
  fs?: number;
  blockSize?: number;
  /** Raw counts with nothing on the cell. */
  offset?: number;
  /** Counts per kilogram. */
  gain?: number;
  /** Load applied from half-way through, in kilograms. */
  stepKg?: number;
  /** Block numbers to leave out, send twice, or send with a flipped byte. */
  drop?: number[];
  duplicate?: number[];
  corrupt?: number[];
}

export function simulatedManifest(fs: number): Manifest {
  return {
    protocol: PROTOCOL_VERSION,
    hub: 'simulator',
    firmware: '0.1.0-sim',
    isolation: { kind: 'battery', note: 'Simulated; no hardware.' },
    channels: [
      {
        id: 0,
        sensor: 'HX711',
        quantity: 'force',
        unit: 'count',
        fs,
        adcBits: 24,
        calibrationId: null,
      },
    ],
  };
}

export function simulateHub(options: SimulatorOptions): Uint8Array {
  const fs = options.fs ?? 80;
  const blockSize = options.blockSize ?? 8;
  const offset = options.offset ?? 8000;
  const gain = options.gain ?? 22000;
  const stepKg = options.stepKg ?? 20;
  const seconds = options.seconds ?? 0;
  const segments = options.segments ?? [
    { kg: 0, seconds: seconds / 2 },
    { kg: stepKg, seconds: seconds / 2 },
  ];
  // Sample i's load: the segment it falls in, by its start time.
  const ends: number[] = [];
  let t = 0;
  for (const seg of segments) ends.push((t += seg.seconds));
  const total = Math.round(t * fs);
  const loadAt = (i: number) => {
    const at = i / fs;
    const k = ends.findIndex((end) => at < end - 1e-9);
    return segments[k === -1 ? segments.length - 1 : k].kg;
  };
  const startSeq = options.startSeq ?? 0;
  const startUs = options.startUs ?? 0;
  const frames: Uint8Array[] = [];
  if (options.manifest ?? true)
    frames.push(
      encodeFrame(
        FRAME_TYPE.manifest,
        new TextEncoder().encode(JSON.stringify(simulatedManifest(fs)))
      )
    );
  for (let block = 0; block * blockSize < total; block++) {
    const seq = startSeq + block;
    const first = block * blockSize;
    const samples: number[] = [];
    for (let i = first; i < Math.min(first + blockSize, total); i++)
      samples.push(Math.round(offset + loadAt(i) * gain));
    if (options.drop?.includes(seq)) continue;
    const frame = encodeSamples({
      channel: 0,
      seq,
      t0Us: startUs + Math.round((first * 1e6) / fs),
      samples,
    });
    if (options.corrupt?.includes(seq)) frame[frame.length - 3] ^= 0xff;
    frames.push(frame);
    if (options.duplicate?.includes(seq)) frames.push(frame);
  }
  const out = new Uint8Array(frames.reduce((n, f) => n + f.length, 0));
  let at = 0;
  for (const f of frames) {
    out.set(f, at);
    at += f.length;
  }
  return out;
}
