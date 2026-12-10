import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { SimulatedHub } from '../src/core/protocol/sim-hub.ts';
import { keyOf, release } from './support/firmware-release.js';
import { simPort } from './support/sim-port.js';

// Signed firmware updates (#70, ADR 0003): a hub built with signed apps
// takes only images signed with its key; the app checks the key before it
// sends anything, and warns when a hub reports a different key than before.

const sha256 = (b) => new Uint8Array(createHash('sha256').update(b).digest());

async function setUp(page, { hubKey, filesKey, knownKey }) {
  const hub = new SimulatedHub({
    version: '0.3.0',
    sha256,
    signingKey: hubKey,
  });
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
  await page.addInitScript(simPort, {});
  if (knownKey)
    await page.addInitScript(
      (k) =>
        localStorage.setItem(
          'physio.hub-keys',
          JSON.stringify({ 'sim-hub': k })
        ),
      knownKey
    );
  await page.goto('/hub');
  await page
    .getByRole('region', { name: 'Install firmware' })
    .getByLabel('Firmware files')
    .setInputFiles(release('0.4.0', 0x2800, filesKey));
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  const update = page.getByRole('region', { name: 'Firmware update' });
  await expect(update).toContainText('Running 0.3.0 from ota_0 (valid).');
  return { hub, update };
}

test('files signed with the hub’s key update it (#70)', async ({ page }) => {
  test.setTimeout(60_000);
  const { hub, update } = await setUp(page, { hubKey: keyOf(1), filesKey: 1 });
  await expect(
    page.getByRole('region', { name: 'Install firmware' })
  ).toContainText(`Signed with key ${keyOf(1).slice(0, 16)}.`);
  await expect(update).toContainText(
    `Signed with the hub’s key, ${keyOf(1).slice(0, 16)}.`
  );
  await update.getByRole('button', { name: 'Update firmware' }).click();
  await expect(update.getByRole('status')).toContainText(
    'Updated to firmware 0.4.0, confirmed and kept.',
    { timeout: 30_000 }
  );
  expect(hub.version).toBe('0.4.0');
});

test('files signed with another key are not sent (#70)', async ({ page }) => {
  const { hub, update } = await setUp(page, { hubKey: keyOf(1), filesKey: 2 });
  await expect(update).toContainText(
    `but the hub takes only key ${keyOf(1).slice(0, 16)}`
  );
  await expect(
    update.getByRole('button', { name: 'Update firmware' })
  ).toBeDisabled();
  expect(hub.slots[1].state).toBe('empty');
});

test('unsigned files are not sent to a signed hub (#70)', async ({ page }) => {
  const { update } = await setUp(page, { hubKey: keyOf(1) });
  await expect(
    page.getByRole('region', { name: 'Install firmware' })
  ).toContainText('Unsigned: a hub installed with these files');
  await expect(update).toContainText('these files are unsigned');
  await expect(
    update.getByRole('button', { name: 'Update firmware' })
  ).toBeDisabled();
});

test('a hub reporting a new key is held until the key is accepted (#70)', async ({
  page,
}) => {
  const { update } = await setUp(page, {
    hubKey: keyOf(1),
    filesKey: 1,
    knownKey: keyOf(2),
  });
  await expect(update).toContainText(
    'its firmware was reinstalled with another key'
  );
  const updateButton = update.getByRole('button', { name: 'Update firmware' });
  await expect(updateButton).toBeDisabled();
  await update.getByRole('button', { name: 'Accept new key' }).click();
  await expect(updateButton).toBeEnabled();
  await expect(
    update.getByRole('button', { name: 'Accept new key' })
  ).toBeHidden();
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem('physio.hub-keys'))
    )
  ).toEqual({ 'sim-hub': keyOf(1) });
});
