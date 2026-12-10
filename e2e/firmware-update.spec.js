import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { SimulatedHub } from '../src/core/protocol/sim-hub.ts';
import { release } from './support/firmware-release.js';
import { simPort } from './support/sim-port.js';

// Firmware updates over the hub link, against the simulated two-slot hub
// (#69, docs/protocol.md §7).

const sha256 = (b) => new Uint8Array(createHash('sha256').update(b).digest());

async function setUp(page, hubOptions = {}, portOptions = {}) {
  const hub = new SimulatedHub({ version: '0.3.0', sha256, ...hubOptions });
  const now = () => Math.round(performance.now() * 1000);
  const out = (bytes) => ({
    bytes: Buffer.from(bytes).toString('base64'),
    restarted: hub.restarted,
  });
  await page.exposeFunction('__simOpen', () => out(hub.boot(now())));
  await page.exposeFunction('__simWrite', (b64) =>
    out(hub.receive(new Uint8Array(Buffer.from(b64, 'base64'))))
  );
  await page.exposeFunction('__simTick', () => out(hub.tick(now())));
  await page.addInitScript(simPort, portOptions);
  await page.goto('/hub');
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  await expect(page.getByRole('region', { name: 'Hub' })).toContainText(
    '0.3.0'
  );
  const update = page.getByRole('region', { name: 'Firmware update' });
  await expect(update).toContainText('Running 0.3.0 from ota_0 (valid).');
  await page
    .getByRole('region', { name: 'Install firmware' })
    .getByLabel('Firmware files')
    .setInputFiles(release('0.3.1', 0x2800));
  return { hub, update };
}

test('an update switches slots, is confirmed and kept (#69)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { hub, update } = await setUp(page);
  await update.getByRole('button', { name: 'Update firmware' }).click();
  await expect(update.getByRole('status')).toContainText(
    'Updated to firmware 0.3.1, confirmed and kept.',
    { timeout: 30_000 }
  );
  await expect(update).toContainText(
    'Running 0.3.1 from ota_1 (valid). The other slot holds 0.3.0.'
  );
  await expect(page.getByRole('region', { name: 'Hub' })).toContainText(
    '0.3.1'
  );
  expect(hub.version).toBe('0.3.1');
  expect(hub.state).toBe('valid');
  expect(await page.evaluate(() => window.__simLink.opens)).toBe(2); // reopened, no picker
});

test('an update cut off mid-write leaves the old firmware running (#69)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  // Begin plus three data frames, then the cable is pulled.
  const { hub, update } = await setUp(page, {}, { dropAfterWrites: 5 });
  await update.getByRole('button', { name: 'Update firmware' }).click();
  await expect(update.getByRole('status')).toContainText(
    'The link dropped during the update. The hub keeps the firmware it was running'
  );
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  await expect(page.getByRole('region', { name: 'Hub' })).toContainText(
    '0.3.0'
  );
  expect(hub.version).toBe('0.3.0');
});

test('an image failing its self-test is rolled back and reported (#69)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { hub, update } = await setUp(page, { selfTest: (v) => v !== '0.3.1' });
  await update.getByRole('button', { name: 'Update firmware' }).click();
  await expect(update.getByRole('status')).toContainText(
    'Firmware 0.3.1 failed its checks on the hub and was rolled back. The hub runs 0.3.0 again.',
    { timeout: 30_000 }
  );
  await expect(update).toContainText('0.3.1 was rolled back.');
  expect(hub.version).toBe('0.3.0');
});

test('an image whose hash does not match is refused and nothing switches (#69)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  // A hub that reads back other bytes than it was sent (bad flash).
  const { hub, update } = await setUp(page, {
    sha256: () => new Uint8Array(32),
  });
  await update.getByRole('button', { name: 'Update firmware' }).click();
  await expect(update.getByRole('status')).toContainText(
    'Update failed: the hub refused end: bad-hash. The hub keeps the firmware it was running.'
  );
  expect(hub.version).toBe('0.3.0');
  expect(hub.restarted).toBe(false);
});
