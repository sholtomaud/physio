import { signatureSector } from './signature.ts';

// A firmware bundle: the files `make firmware` writes (#67, #68). Checks
// it before anything is written to a hub: every image is listed in
// flash_args, present, and matches its SHA-256 in SHA256SUMS; the app
// image is physio-hub for the ESP32-S3; and the images fit and do not
// overlap. Pure: the SHA-256 function is injected.

export interface BundleFile {
  name: string;
  bytes: Uint8Array;
}

export interface FlashSettings {
  flashMode: string;
  flashFreq: string;
  flashSize: string;
}

export interface FlashImage {
  address: number;
  file: string;
  data: Uint8Array;
}

export interface FlashPlan {
  settings: FlashSettings;
  images: FlashImage[];
  /** The app's version (esp_app_desc_t), which the manifest should report. */
  version: string;
  /** SHA-256 of the key that signed the app (#70), or null if unsigned. */
  signingKey: string | null;
}

export type BundleCheck =
  { ok: true; plan: FlashPlan } | { ok: false; problems: string[] };

export const HUB_PROJECT = 'physio-hub';
/** ESP-IDF image header chip_id for the ESP32-S3. */
export const ESP32S3_CHIP_ID = 9;
const SECTOR = 0x1000;

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** Reads esptool's flash_args, as ESP-IDF writes it into build/. */
export function parseFlashArgs(text: string): {
  settings: FlashSettings;
  images: { address: number; file: string }[];
  problems: string[];
} {
  const settings: FlashSettings = {
    flashMode: 'keep',
    flashFreq: 'keep',
    flashSize: 'keep',
  };
  const images: { address: number; file: string }[] = [];
  const problems: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('--')) {
      const words = line.split(/\s+/);
      for (let i = 0; i < words.length - 1; i++) {
        if (words[i] === '--flash-mode' || words[i] === '--flash_mode')
          settings.flashMode = words[i + 1];
        if (words[i] === '--flash-freq' || words[i] === '--flash_freq')
          settings.flashFreq = words[i + 1];
        if (words[i] === '--flash-size' || words[i] === '--flash_size')
          settings.flashSize = words[i + 1];
      }
      continue;
    }
    const m = /^(0x[0-9a-f]+)\s+(\S+)$/i.exec(line);
    if (!m) {
      problems.push(`flash_args: cannot read "${line}"`);
      continue;
    }
    images.push({ address: parseInt(m[1], 16), file: baseName(m[2]) });
  }
  return { settings, images, problems };
}

/** Reads `sha256sum` output into file name → lower-case hex. */
export function parseSha256Sums(text: string): Map<string, string> {
  const sums = new Map<string, string>();
  for (const line of text.split('\n')) {
    const m = /^([0-9a-f]{64})\s+\*?(\S+)\s*$/i.exec(line.trim());
    if (m) sums.set(baseName(m[2]), m[1].toLowerCase());
  }
  return sums;
}

const cString = (b: Uint8Array, at: number, len: number) => {
  const slice = b.subarray(at, at + len);
  const end = slice.indexOf(0);
  return new TextDecoder().decode(end < 0 ? slice : slice.subarray(0, end));
};

/**
 * The app description ESP-IDF puts at the start of the first segment:
 * image header (24 bytes) + segment header (8) + esp_app_desc_t (magic
 * 0xABCD5432, version at +16, project_name at +48, idf_ver at +112).
 */
export function appDescription(
  image: Uint8Array
):
  | { version: string; projectName: string; idfVersion: string; chipId: number }
  | undefined {
  if (image.length < 0xb0 || image[0] !== 0xe9) return undefined;
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  if (view.getUint32(0x20, true) !== 0xabcd5432) return undefined;
  return {
    version: cString(image, 0x30, 32),
    projectName: cString(image, 0x50, 32),
    idfVersion: cString(image, 0x90, 32),
    chipId: view.getUint16(12, true),
  };
}

const SIZE_UNITS: Record<string, number> = { KB: 1024, MB: 1024 * 1024 };
const flashBytes = (size: string): number | undefined => {
  const m = /^(\d+)(KB|MB)$/.exec(size);
  return m ? Number(m[1]) * SIZE_UNITS[m[2]] : undefined;
};

const hex = (n: number) => `0x${n.toString(16)}`;

export async function checkBundle(
  files: BundleFile[],
  sha256: (bytes: Uint8Array) => Promise<string>
): Promise<BundleCheck> {
  const byName = new Map(files.map((f) => [baseName(f.name), f.bytes]));
  const text = (name: string) => {
    const b = byName.get(name);
    return b ? new TextDecoder().decode(b) : undefined;
  };
  const problems: string[] = [];
  const argsText = text('flash_args');
  const sumsText = text('SHA256SUMS');
  if (argsText === undefined)
    problems.push(
      'flash_args is missing: choose every file in the firmware folder.'
    );
  if (sumsText === undefined)
    problems.push(
      'SHA256SUMS is missing: without it the images cannot be checked.'
    );
  if (argsText === undefined || sumsText === undefined)
    return { ok: false, problems };

  const args = parseFlashArgs(argsText);
  const sums = parseSha256Sums(sumsText);
  problems.push(...args.problems);
  if (args.images.length === 0) problems.push('flash_args lists no images.');

  const images: FlashImage[] = [];
  for (const { address, file } of args.images) {
    const data = byName.get(file);
    if (!data) {
      problems.push(`${file} is missing.`);
      continue;
    }
    const expected = sums.get(file);
    if (!expected) {
      problems.push(`${file} has no SHA-256 in SHA256SUMS.`);
      continue;
    }
    const actual = await sha256(data);
    if (actual !== expected) {
      problems.push(
        `${file} does not match its SHA-256 in SHA256SUMS: it is damaged or not from this build.`
      );
      continue;
    }
    images.push({ address, file, data });
  }

  // Layout: sector-aligned, no overlaps, inside the flash.
  const end = flashBytes(args.settings.flashSize);
  const sorted = [...images].sort((a, b) => a.address - b.address);
  sorted.forEach((img, i) => {
    if (img.address % SECTOR !== 0)
      problems.push(
        `${img.file} at ${hex(img.address)} is not on a 4 KB sector boundary.`
      );
    const next = sorted[i + 1];
    if (next && img.address + img.data.length > next.address)
      problems.push(`${img.file} and ${next.file} overlap.`);
    if (end !== undefined && img.address + img.data.length > end)
      problems.push(
        `${img.file} runs past the end of the ${args.settings.flashSize} flash.`
      );
  });

  const apps = images
    .map((img) => ({ img, desc: appDescription(img.data) }))
    .filter((a) => a.desc !== undefined);
  if (apps.length !== 1)
    problems.push(`Expected one app image, found ${apps.length}.`);
  const desc = apps[0]?.desc;
  if (desc && desc.projectName !== HUB_PROJECT)
    problems.push(`The app is "${desc.projectName}", not ${HUB_PROJECT}.`);
  if (desc && desc.chipId !== ESP32S3_CHIP_ID)
    problems.push(
      `The app is built for chip ${desc.chipId}, not the ESP32-S3 (${ESP32S3_CHIP_ID}).`
    );

  // A signed app (#70): the block's image digest must match the image.
  let signingKey: string | null = null;
  const sector = apps[0] ? signatureSector(apps[0].img.data) : undefined;
  if (sector) {
    const toHex = (b: Uint8Array) =>
      Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    if ((await sha256(sector.signed)) !== toHex(sector.imageDigest))
      problems.push(
        'The app’s signature block does not match the image: it was changed after signing.'
      );
    else signingKey = await sha256(sector.key);
  }

  if (problems.length || !desc) return { ok: false, problems };
  return {
    ok: true,
    plan: {
      settings: args.settings,
      images,
      version: desc.version,
      signingKey,
    },
  };
}
