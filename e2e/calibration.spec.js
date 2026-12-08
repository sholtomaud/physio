import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

// Simulated hub at 80 Hz in blocks of 8 (10 blocks a second), so a segment
// of s seconds starting at t seconds is blocks 10t onwards from t × 10⁶ µs.
const sim = (...args) =>
  execFileSync(process.execPath, ['scripts/hub-sim.ts', ...args]).toString(
    'base64'
  );
const manifestOnly = sim('--seconds', '0');
const load = (kg, seconds, startS) =>
  sim(
    '--segments',
    `${kg}:${seconds}`,
    '--start-seq',
    String(startS * 10),
    '--start-us',
    String(startS * 1e6),
    '--no-manifest'
  );

/** A Web Serial port that the test feeds with window.__push(base64). */
function controllableSerial() {
  let controller;
  const port = {
    readable: null,
    writable: new WritableStream(),
    async open() {
      port.readable = new ReadableStream({ start: (c) => (controller = c) });
    },
    async close() {},
  };
  window.__push = (base64) =>
    controller.enqueue(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
  Object.defineProperty(navigator, 'serial', {
    configurable: true,
    value: { requestPort: async () => port },
  });
}

async function connect(page) {
  await page.addInitScript(controllableSerial);
  await page.goto('/hub');
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  await page.evaluate((b) => window.__push(b), manifestOnly);
  return page.getByRole('region', { name: 'Calibrate' });
}

async function record(page, wizard, kg, startS) {
  await wizard.getByLabel('Known mass (kg)').fill(String(kg));
  await wizard.getByRole('button', { name: 'Record this mass' }).click();
  await page.evaluate((b) => window.__push(b), load(kg, 1.5, startS));
  await expect(
    wizard.getByRole('listitem').filter({ hasText: `${kg} kg` })
  ).toBeVisible();
}

test('a load cell is calibrated with a zero and two masses, checked for creep and saved (MS-1, MS-2)', async ({
  page,
}) => {
  const wizard = await connect(page);
  await wizard.getByLabel('Full scale (kg)').fill('50');
  await record(page, wizard, 0, 0);
  await record(page, wizard, 10, 1.5);
  await record(page, wizard, 20, 3);

  await wizard.getByRole('button', { name: 'Fit' }).click();
  await expect(wizard).toContainText('r² 1.0000');
  await expect(wizard).toContainText('Fit accepted');

  await wizard.getByRole('button', { name: 'Start 60 s hold' }).click();
  await page.evaluate((b) => window.__push(b), load(20, 61, 4.5));
  await expect(wizard).toContainText('Creep check passed');

  await wizard.getByRole('button', { name: 'Save calibration' }).click();
  await expect(wizard).toContainText('Saved');
  await expect(wizard).toContainText('expires');
  // The live table now reads the channel in kilograms.
  await expect(
    page.getByRole('row', { name: /HX711/ }).getByRole('cell').last()
  ).toHaveText('20.00 kg');
});

test('a fit without enough known masses is rejected (MS-1)', async ({
  page,
}) => {
  const wizard = await connect(page);
  await record(page, wizard, 0, 0);
  await record(page, wizard, 10, 1.5);
  await wizard.getByRole('button', { name: 'Fit' }).click();
  await expect(wizard).toContainText('Fit rejected');
  await expect(wizard).toContainText('at least 2 known masses');
  await expect(
    wizard.getByRole('button', { name: 'Start 60 s hold' })
  ).toBeHidden();
});

test('a recording that loses data is discarded (DV-3)', async ({ page }) => {
  const wizard = await connect(page);
  await wizard.getByLabel('Known mass (kg)').fill('0');
  await wizard.getByRole('button', { name: 'Record this mass' }).click();
  await page.evaluate((b) => window.__push(b), load(0, 0.5, 0));
  await page.evaluate((b) => window.__push(b), load(0, 1.5, 1)); // skips blocks 5–9
  await expect(wizard).toContainText('Data was lost during the recording');
  await expect(wizard.getByRole('listitem')).toHaveCount(0);
});
