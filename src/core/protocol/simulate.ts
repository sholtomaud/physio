// A simulated load-cell hub (#9): the byte stream a real hub sends, from a
// deterministic signal, with optional faults. Tests, the e2e suite and
// scripts/hub-sim.ts use it, so they all exercise the real decoder.

import { encodeFrame, encodeSamples, FRAME_TYPE } from './codec.ts';
import {
  PROTOCOL_VERSION,
  type IsolationKind,
  type Manifest,
} from './manifest.ts';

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
  /** Also stream an AD8232 ECG channel (id 1, 250 Hz, 12-bit). */
  ecg?: boolean;
  /** The isolation the hub declares (default battery). */
  isolation?: IsolationKind;
}

export const SIM_ECG = { id: 1, fs: 250, baseline: 2048, rPeak: 3000 };

/** A synthetic ECG at 60 beats a minute: baseline, with a 20 ms R wave
 * starting every second at 0.5 s. Enough to see the channel, not physiology. */
export function simulatedEcg(i: number): number {
  const t = (i / SIM_ECG.fs) % 1;
  return t >= 0.5 && t < 0.52 ? SIM_ECG.rPeak : SIM_ECG.baseline;
}

export function simulatedManifest(
  fs: number,
  options: { ecg?: boolean; isolation?: IsolationKind } = {}
): Manifest {
  return {
    protocol: PROTOCOL_VERSION,
    hub: 'simulator',
    firmware: '0.1.0-sim',
    isolation: {
      kind: options.isolation ?? 'battery',
      note: 'Simulated; no hardware.',
    },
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
      ...(options.ecg
        ? [
            {
              id: SIM_ECG.id,
              sensor: 'AD8232',
              quantity: 'ecg',
              unit: 'count',
              fs: SIM_ECG.fs,
              adcBits: 12,
              calibrationId: null,
            },
          ]
        : []),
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
        new TextEncoder().encode(JSON.stringify(simulatedManifest(fs, options)))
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
  if (options.ecg) {
    // ECG blocks follow the force blocks: the decoder tracks each channel's
    // sequence on its own, so order between channels does not matter.
    const n = Math.round(t * SIM_ECG.fs);
    const ecgBlock = 25;
    const first = Math.round((startUs * SIM_ECG.fs) / 1e6);
    for (let b = 0; b * ecgBlock < n; b++) {
      const samples: number[] = [];
      for (let i = b * ecgBlock; i < Math.min((b + 1) * ecgBlock, n); i++)
        samples.push(simulatedEcg(first + i));
      frames.push(
        encodeSamples({
          channel: SIM_ECG.id,
          seq: Math.round(first / ecgBlock) + b,
          t0Us: startUs + Math.round((b * ecgBlock * 1e6) / SIM_ECG.fs),
          samples,
        })
      );
    }
  }
  const out = new Uint8Array(frames.reduce((n, f) => n + f.length, 0));
  let at = 0;
  for (const f of frames) {
    out.set(f, at);
    at += f.length;
  }
  return out;
}
