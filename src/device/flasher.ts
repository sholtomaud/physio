// Installs hub firmware over Web Serial with Espressif's esptool-js (#68).
// The bundle is checked first by the pure core (src/core/firmware/bundle.ts);
// this module only talks to the chip's ROM bootloader. Images are written
// unchanged ("keep" flash settings), so a signed image stays signed (#70),
// and each image's MD5 is read back from flash and compared.

import {
  ESPLoader,
  Transport,
  getStubJsonByChipName,
  type IEspLoaderTerminal,
} from 'esptool-js';
import { md5 } from '../core/firmware/md5.ts';
import type { FlashPlan } from '../core/firmware/bundle.ts';

/** The ROM bootloader's baud rate. Native USB ignores it, so it is kept. */
const BAUD = 115200;

export interface InstallProgress {
  file: string;
  /** 0 to 1 across all images. */
  fraction: number;
}

type SerialPortLike = ConstructorParameters<typeof Transport>[0];

const serial = () =>
  (
    navigator as unknown as {
      serial?: { requestPort(): Promise<SerialPortLike> };
    }
  ).serial;

/**
 * Loads the ESP32-S3 flasher stub once while online, so the service worker
 * caches it and installing works offline (PL-1).
 */
export function preloadFlasher(): void {
  void getStubJsonByChipName('ESP32-S3').catch(() => undefined);
}

/**
 * Writes the plan's images to a hub in its ROM download mode. Must be called
 * from a user gesture: the browser shows a port picker. Resets the hub into
 * the new firmware when done.
 */
export async function installFirmware(
  plan: FlashPlan,
  onProgress: (p: InstallProgress) => void,
  onLog: (line: string) => void
): Promise<void> {
  const api = serial();
  if (!api) throw new Error('Web Serial is not available in this browser');
  const port = await api.requestPort();
  const transport = new Transport(port);
  const terminal: IEspLoaderTerminal = {
    clean: () => undefined,
    writeLine: (line) => onLog(line),
    write: (text) => onLog(text),
  };
  const loader = new ESPLoader({
    transport,
    baudrate: BAUD,
    romBaudrate: BAUD,
    terminal,
  });
  const total = plan.images.reduce((n, i) => n + i.data.length, 0);
  const before = plan.images.map((_, i) =>
    plan.images.slice(0, i).reduce((n, img) => n + img.data.length, 0)
  );
  try {
    const chip = await loader.main();
    if (!/ESP32-S3/.test(chip))
      throw new Error(
        `This is an ${chip}; the hub firmware is for the ESP32-S3.`
      );
    await loader.writeFlash({
      fileArray: plan.images.map((i) => ({ data: i.data, address: i.address })),
      flashMode: 'keep',
      flashFreq: 'keep',
      flashSize: 'keep',
      eraseAll: false,
      compress: true,
      calculateMD5Hash: md5,
      reportProgress: (index, written, compressedTotal) => {
        const img = plan.images[index];
        const share = compressedTotal ? written / compressedTotal : 1;
        onProgress({
          file: img.file,
          fraction: (before[index] + share * img.data.length) / total,
        });
      },
    });
    // esptool's hard reset: pull EN low through RTS, then release it, so the
    // chip boots the new app.
    await loader.after('custom_reset', undefined, 'R1|W100|R0');
  } finally {
    await transport.disconnect().catch(() => undefined);
  }
}
