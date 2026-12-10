// Recording samples (#25): float32, one file per recording in the origin
// private file system (OPFS), or an IndexedDB record where OPFS is missing.

import { run } from './db.ts';

const DIR = 'samples';

async function dir(): Promise<FileSystemDirectoryHandle | undefined> {
  try {
    const root = await navigator.storage?.getDirectory?.();
    return root
      ? await root.getDirectoryHandle(DIR, { create: true })
      : undefined;
  } catch {
    return undefined;
  }
}

export async function saveSamples(
  id: string,
  samples: Float32Array
): Promise<void> {
  const d = await dir();
  if (d) {
    const handle = await d.getFileHandle(`${id}.f32`, { create: true });
    const w = await handle.createWritable();
    await w.write(samples as Float32Array<ArrayBuffer>);
    await w.close();
    return;
  }
  await run('samples', 'readwrite', (s) => s.put({ id, samples }));
}

export async function loadSamples(
  id: string
): Promise<Float32Array | undefined> {
  const d = await dir();
  if (d) {
    try {
      const file = await (await d.getFileHandle(`${id}.f32`)).getFile();
      return new Float32Array(await file.arrayBuffer());
    } catch {
      // Not in OPFS: it may have been saved before OPFS was available.
    }
  }
  const row = (await run('samples', 'readonly', (s) => s.get(id))) as
    { samples: Float32Array } | undefined;
  return row?.samples;
}
