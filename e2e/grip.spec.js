import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

const sim = (...args) =>
  execFileSync(process.execPath, ['scripts/hub-sim.ts', ...args]).toString(
    'base64'
  );
const manifestOnly = sim('--seconds', '0');
// 80 Hz in blocks of 8: 10 blocks a second.
const load = (kg, seconds, startS) =>
  sim(
    '--segments',
    `0:0.5,${kg}:${seconds - 1},0:0.5`,
    '--start-seq',
    String(startS * 10),
    '--start-us',
    String(startS * 1e6),
    '--no-manifest'
  );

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

/** Stores a calibration matching the simulator: 8000 counts + 22000/kg. */
async function seedCalibration(page) {
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('physio', 1);
        open.onupgradeneeded = () =>
          open.result.createObjectStore('calibrations', { keyPath: 'id' });
        open.onsuccess = () => {
          const tx = open.result.transaction('calibrations', 'readwrite');
          const now = Date.now();
          tx.objectStore('calibrations').put({
            id: 'cal-e2e',
            deviceId: 'simulator',
            channel: 0,
            method: 'loadcell-multipoint-v1',
            fullScaleKg: 100,
            points: [],
            fit: { gain: 22000, offset: 8000, r2: 1, maxResidualPctFs: 0 },
            creep: { driftKg: 0, driftPctFs: 0, holdS: 60 },
            performedAt: now,
            expiresAt: now + 30 * 86_400_000,
            ambientTempC: null,
          });
          tx.oncomplete = () => {
            open.result.close(); // or it blocks the app's schema upgrade
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      })
  );
}

test('grip strength: three trials per hand give best, CV and asymmetry (Roberts 2011)', async ({
  page,
}) => {
  await page.addInitScript(controllableSerial);
  await page.goto('/hub');
  await seedCalibration(page);
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  await page.evaluate((b) => window.__push(b), manifestOnly);
  await expect(page.getByRole('region', { name: 'Hub' })).toContainText(
    'simulator'
  );

  await page.getByRole('link', { name: 'Grip' }).click();
  const grip = page.getByRole('region', { name: 'Grip strength' });
  const order = [38, 34, 40, 35, 39, 36]; // right, left, right, left, …
  for (const [i, kg] of order.entries()) {
    await grip.getByRole('button', { name: /^Start trial/ }).click();
    await page.evaluate((b) => window.__push(b), load(kg, 5, i * 5));
    await expect(grip.getByRole('listitem')).toHaveCount(i + 1);
  }
  const results = page.getByRole('table', { name: 'Grip results' });
  await expect(results.getByRole('row', { name: /Best, right/ })).toContainText(
    '40 kg'
  );
  await expect(results.getByRole('row', { name: /Best, left/ })).toContainText(
    '36 kg'
  );
  await expect(results.getByRole('row', { name: /Asymmetry/ })).toContainText(
    '10 %'
  );
  await expect(grip).toContainText('Rate of force development: not computed');
});

test('grip needs a connected, calibrated hub', async ({ page }) => {
  await page.goto('/grip');
  await expect(
    page.getByRole('region', { name: 'Grip strength' })
  ).toContainText('Connect a hub');
  await expect(
    page.getByRole('button', { name: /^Start trial/ })
  ).toBeDisabled();
});
