import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { encodeFrame, FRAME_TYPE } from '../src/core/protocol/codec.ts';
import { fakeEspRom } from './support/esp-rom.js';

// Installing hub firmware from the Hub page over a fake ESP32-S3 (#68).

const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** A minimal ESP-IDF app image for physio-hub at `version`. */
function appImage(version) {
  const b = Buffer.alloc(0x3000, 0x5a);
  b.fill(0, 0, 0xb0);
  b[0] = 0xe9;
  b[12] = 9; // ESP32-S3
  b.writeUInt32LE(0xabcd5432, 0x20);
  b.write(version, 0x30);
  b.write('physio-hub', 0x50);
  b.write('v6.1.1', 0x90);
  return b;
}

function release(version = '0.3.0') {
  const bins = {
    'bootloader.bin': Buffer.alloc(0x500, 0x11),
    'partition-table.bin': Buffer.alloc(0xc00, 0x22),
    'ota_data_initial.bin': Buffer.alloc(0x2000, 0xff),
    'physio-hub.bin': appImage(version),
  };
  const sums = Object.entries(bins)
    .map(([n, b]) => `${sha256(b)}  ${n}`)
    .join('\n');
  const flashArgs = [
    '--flash-mode dio --flash-freq 80m --flash-size 4MB',
    '0x0 bootloader.bin',
    '0x8000 partition-table.bin',
    '0xd000 ota_data_initial.bin',
    '0x10000 physio-hub.bin',
  ].join('\n');
  return {
    bins,
    files: [
      ...Object.entries(bins).map(([name, buffer]) => ({
        name,
        mimeType: 'application/octet-stream',
        buffer,
      })),
      { name: 'SHA256SUMS', mimeType: 'text/plain', buffer: Buffer.from(sums) },
      {
        name: 'flash_args',
        mimeType: 'text/plain',
        buffer: Buffer.from(flashArgs),
      },
    ],
  };
}

const manifest = (firmware) =>
  Buffer.from(
    encodeFrame(
      FRAME_TYPE.manifest,
      new TextEncoder().encode(
        JSON.stringify({
          protocol: 1,
          hub: 'hub-01',
          firmware,
          isolation: { kind: 'isolated-usb', note: 'ADuM3160' },
          channels: [
            {
              id: 0,
              sensor: 'HX711',
              quantity: 'force',
              unit: 'count',
              fs: 80,
              adcBits: 24,
              calibrationId: null,
            },
          ],
        })
      )
    )
  ).toString('base64');

async function setUp(page, options) {
  await page.exposeFunction('__md5', (base64) =>
    createHash('md5').update(Buffer.from(base64, 'base64')).digest('hex')
  );
  await page.addInitScript(fakeEspRom, options);
  await page.goto('/hub');
}

test('installs checked firmware and verifies the hub reports it (#68)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await setUp(page, { manifestBase64: manifest('0.3.0') });
  const { bins, files } = release('0.3.0');
  const section = page.getByRole('region', { name: 'Install firmware' });
  const install = section.getByRole('button', { name: 'Install firmware' });
  await expect(install).toBeDisabled();

  await section.getByLabel('Firmware files').setInputFiles(files);
  await expect(section).toContainText(
    'Firmware 0.3.0 checked: 4 images match SHA256SUMS.'
  );
  await install.click();
  await expect(section.getByRole('status')).toContainText(
    'Installed firmware 0.3.0',
    {
      timeout: 45_000,
    }
  );

  // What is in the fake flash is exactly what was chosen.
  const flashed = await page.evaluate(() => {
    const f = window.__esp.flash;
    const b64 = (a, n) => btoa(String.fromCharCode(...f.subarray(a, a + n)));
    return {
      boot: b64(0x0, 0x500),
      table: b64(0x8000, 0xc00),
      app: b64(0x10000, 0x3000),
      resets: window.__esp.state.resets,
    };
  });
  expect(sha256(Buffer.from(flashed.boot, 'base64'))).toBe(
    sha256(bins['bootloader.bin'])
  );
  expect(sha256(Buffer.from(flashed.table, 'base64'))).toBe(
    sha256(bins['partition-table.bin'])
  );
  expect(sha256(Buffer.from(flashed.app, 'base64'))).toBe(
    sha256(bins['physio-hub.bin'])
  );
  expect(flashed.resets).toBe(1);

  // Reconnecting shows the hub runs what was installed.
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  const hub = page.getByRole('region', { name: 'Hub' });
  await expect(hub).toContainText('0.3.0');
  await expect(hub).toContainText('matches what was installed');
});

test('a hub reporting another version after install is flagged (#68)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await setUp(page, { manifestBase64: manifest('0.2.0') });
  const section = page.getByRole('region', { name: 'Install firmware' });
  await section
    .getByLabel('Firmware files')
    .setInputFiles(release('0.3.0').files);
  await section.getByRole('button', { name: 'Install firmware' }).click();
  await expect(section.getByRole('status')).toContainText(
    'Installed firmware 0.3.0',
    {
      timeout: 45_000,
    }
  );
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  await expect(page.getByRole('region', { name: 'Hub' })).toContainText(
    'expected 0.3.0 from the install'
  );
});

test('an image that does not match SHA256SUMS is never written (#68)', async ({
  page,
}) => {
  await setUp(page, {});
  const { files } = release('0.3.0');
  const app = files.find((f) => f.name === 'physio-hub.bin');
  app.buffer = Buffer.from(app.buffer);
  app.buffer[0x2000] ^= 0xff;
  const section = page.getByRole('region', { name: 'Install firmware' });
  await section.getByLabel('Firmware files').setInputFiles(files);
  await expect(section).toContainText(
    'physio-hub.bin does not match its SHA-256'
  );
  await expect(
    section.getByRole('button', { name: 'Install firmware' })
  ).toBeDisabled();
  expect(await page.evaluate(() => window.__esp.state.commands.length)).toBe(0);
});

test('a write that does not read back fails and explains recovery (#68)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await setUp(page, { corrupt: true });
  const section = page.getByRole('region', { name: 'Install firmware' });
  await section
    .getByLabel('Firmware files')
    .setInputFiles(release('0.3.0').files);
  await section.getByRole('button', { name: 'Install firmware' }).click();
  const status = section.getByRole('status');
  await expect(status).toContainText('Install failed', { timeout: 45_000 });
  await expect(status).toContainText('MD5');
  await expect(status).toContainText('download mode');
  await section.getByText('If the hub will not start or connect').click();
  await expect(section).toContainText('Hold the BOOT button');
});

test('installs firmware offline once the Hub page has been opened (PL-1)', async ({
  page,
  context,
}, testInfo) => {
  test.skip(
    testInfo.project.name === 'chromium',
    'the service worker is only registered in production builds'
  );
  test.setTimeout(60_000);
  await setUp(page, { manifestBase64: manifest('0.3.0') });
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The installer and the ESP32-S3 flasher stub are cached.
  await expect
    .poll(
      () =>
        page.evaluate(async () =>
          (await (await caches.open('physio-v1')).keys()).map((r) => r.url)
        ),
      { timeout: 15_000 }
    )
    .toEqual(
      expect.arrayContaining([
        expect.stringMatching(/flasher-.*\.js$/),
        expect.stringMatching(/esp32s3-.*\.js$/),
      ])
    );

  await context.setOffline(true);
  await page.reload();
  const section = page.getByRole('region', { name: 'Install firmware' });
  await section
    .getByLabel('Firmware files')
    .setInputFiles(release('0.3.0').files);
  await section.getByRole('button', { name: 'Install firmware' }).click();
  await expect(section.getByRole('status')).toContainText(
    'Installed firmware 0.3.0',
    {
      timeout: 45_000,
    }
  );
});
