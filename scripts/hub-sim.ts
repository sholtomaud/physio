// Writes a simulated hub's byte stream (docs/protocol.md) to stdout.
//
//   node scripts/hub-sim.ts [--seconds 5] [--fs 80] [--drop 3,4] \
//     [--duplicate 5] [--corrupt 6] > stream.bin
import { simulateHub } from '../src/core/protocol/simulate.ts';

export function parseArgs(args: string[]) {
  const value = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i === -1 ? undefined : args[i + 1];
  };
  const list = (name: string) =>
    value(name)?.split(',').map(Number).filter(Number.isInteger);
  return {
    seconds: Number(value('seconds') ?? 5),
    fs: Number(value('fs') ?? 80),
    drop: list('drop'),
    duplicate: list('duplicate'),
    corrupt: list('corrupt'),
  };
}

if (import.meta.main)
  process.stdout.write(simulateHub(parseArgs(process.argv.slice(2))));
