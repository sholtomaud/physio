// Writes a simulated hub's byte stream (docs/protocol.md) to stdout.
//
//   node scripts/hub-sim.ts [--seconds 5] [--fs 80] [--drop 3,4] \
//     [--duplicate 5] [--corrupt 6] > stream.bin
//   node scripts/hub-sim.ts --segments 0:2,5:2 [--start-seq 40] \
//     [--start-us 4000000] [--no-manifest] > more.bin
//   node scripts/hub-sim.ts --ecg [--isolation battery|isolated-usb|none]
import { simulateHub } from '../src/core/protocol/simulate.ts';
import {
  ISOLATION_KINDS,
  type IsolationKind,
} from '../src/core/protocol/manifest.ts';

function isolation(kind: string | undefined): IsolationKind {
  if (!(ISOLATION_KINDS as readonly (string | undefined)[]).includes(kind))
    throw new Error(`--isolation must be one of ${ISOLATION_KINDS.join(', ')}`);
  return kind as IsolationKind;
}

export function parseArgs(args: string[]) {
  const value = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i === -1 ? undefined : args[i + 1];
  };
  const list = (name: string) =>
    value(name)?.split(',').map(Number).filter(Number.isInteger);
  const segments = value('segments')
    ?.split(',')
    .map((part) => part.split(':').map(Number))
    .map(([kg, seconds]) => ({ kg, seconds }));
  return {
    seconds: Number(value('seconds') ?? 5),
    fs: Number(value('fs') ?? 80),
    drop: list('drop'),
    duplicate: list('duplicate'),
    corrupt: list('corrupt'),
    segments,
    startSeq: Number(value('start-seq') ?? 0),
    startUs: Number(value('start-us') ?? 0),
    manifest: !args.includes('--no-manifest'),
    // Only when given, so the default options stay as they were.
    ...(args.includes('--ecg') ? { ecg: true } : {}),
    ...(value('isolation') === undefined
      ? {}
      : { isolation: isolation(value('isolation')) }),
  };
}

if (import.meta.main)
  process.stdout.write(simulateHub(parseArgs(process.argv.slice(2))));
