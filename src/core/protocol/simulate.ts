// A simulated load-cell hub (#9): the byte stream a real hub sends, from a
// deterministic signal, with optional faults. Tests, the e2e suite and
// scripts/hub-sim.ts use it, so they all exercise the real decoder.

import { encodeFrame, encodeSamples, FRAME_TYPE } from './codec.ts';
import { PROTOCOL_VERSION, type Manifest } from './manifest.ts';

export interface SimulatorOptions {
  seconds: number;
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
  const total = Math.round(options.seconds * fs);
  const frames: Uint8Array[] = [
    encodeFrame(
      FRAME_TYPE.manifest,
      new TextEncoder().encode(JSON.stringify(simulatedManifest(fs)))
    ),
  ];
  for (let seq = 0; seq * blockSize < total; seq++) {
    const first = seq * blockSize;
    const samples: number[] = [];
    for (let i = first; i < Math.min(first + blockSize, total); i++)
      samples.push(
        Math.round(offset + (i / fs >= options.seconds / 2 ? stepKg * gain : 0))
      );
    if (options.drop?.includes(seq)) continue;
    const frame = encodeSamples({
      channel: 0,
      seq,
      t0Us: Math.round((first * 1e6) / fs),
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
