// Recording samples (#25): float32, one file per recording in the origin
// private file system (OPFS), or an IndexedDB record where OPFS is missing.
// Sealed like everything else when encryption is on (#26).

import {
  getValue,
  openFileBytes,
  putValue,
  sealFileBytes,
  type SampleFiles,
} from './at-rest.ts';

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

async function writeFile(
  d: FileSystemDirectoryHandle,
  name: string,
  data: Uint8Array
) {
  const handle = await d.getFileHandle(name, { create: true });
  const w = await handle.createWritable();
  await w.write(data as Uint8Array<ArrayBuffer>);
  await w.close();
}

export async function saveSamples(
  id: string,
  samples: Float32Array
): Promise<void> {
  const d = await dir();
  if (d) {
    const bytes = new Uint8Array(
      samples.buffer,
      samples.byteOffset,
      samples.byteLength
    );
    await writeFile(d, `${id}.f32`, await sealFileBytes(id, bytes));
    return;
  }
  await putValue('samples', { id, samples });
}

export async function loadSamples(
  id: string
): Promise<Float32Array | undefined> {
  const d = await dir();
  if (d) {
    let raw: Uint8Array | undefined;
    try {
      const file = await (await d.getFileHandle(`${id}.f32`)).getFile();
      raw = new Uint8Array(await file.arrayBuffer());
    } catch {
      // Not in OPFS: it may have been saved before OPFS was available.
    }
    if (raw) {
      const plain = await openFileBytes(id, raw);
      return new Float32Array(plain.slice().buffer);
    }
  }
  const row = await getValue<{ samples: Float32Array }>('samples', id);
  return row?.samples;
}

/** Every sample file in OPFS, for switching encryption on or off. */
export const sampleFiles: SampleFiles = {
  async list() {
    const d = await dir();
    if (!d) return [];
    const out: Awaited<ReturnType<SampleFiles['list']>> = [];
    for await (const [name, handle] of d as unknown as AsyncIterable<
      [string, FileSystemHandle]
    >) {
      if (handle.kind !== 'file' || !name.endsWith('.f32')) continue;
      out.push({
        id: name.slice(0, -4),
        read: async () =>
          new Uint8Array(
            await (
              await (handle as FileSystemFileHandle).getFile()
            ).arrayBuffer()
          ),
        write: (b) => writeFile(d, name, b),
      });
    }
    return out;
  },
};
