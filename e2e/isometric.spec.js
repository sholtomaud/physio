import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

const sim = (...args) =>
  execFileSync(process.execPath, ['scripts/hub-sim.ts', ...args]).toString(
    'base64'
  );
const manifestOnly = sim('--seconds', '0');
// One 5 s effort: rest, `kg` for 4 s, rest; continuing the stream.
const effort = (kg, startS) =>
  sim(
    '--segments',
    `0:0.5,${kg}:4,0:0.5`,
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

async function seedCalibration(page) {
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('physio', 2);
        open.onupgradeneeded = () => {
          open.result.createObjectStore('calibrations', { keyPath: 'id' });
          open.result.createObjectStore('screening', {
            keyPath: 'completedAt',
          });
        };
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
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      })
  );
}

async function connectHub(page) {
  await page.addInitScript(controllableSerial);
  await page.goto('/hub');
  await seedCalibration(page);
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  await page.evaluate((b) => window.__push(b), manifestOnly);
  await expect(page.getByRole('region', { name: 'Hub' })).toContainText(
    'simulator'
  );
  await page.getByRole('link', { name: 'Isometric' }).click();
}

async function passScreen(page) {
  const screen = page.getByRole('region', { name: 'Pre-participation screen' });
  await screen.getByLabel('NO to every question').check();
  await screen.getByRole('button', { name: 'Save PAR-Q+ result' }).click();
  await expect(screen.getByRole('status')).toContainText('clearance on record');
  for (const group of await screen.getByRole('group').all())
    await group.getByLabel('No', { exact: true }).check();
  await screen.getByRole('button', { name: 'Check' }).click();
  await expect(screen).toContainText('Cleared for this session.');
}

test('three isometric efforts give peak force, torque, best and mean (#47)', async ({
  page,
}) => {
  await connectHub(page);
  await passScreen(page);
  const iso = page.getByRole('region', { name: 'Isometric strength test' });
  await iso.getByLabel('Joint action').fill('Knee extension, right');
  await iso.getByLabel('Lever arm (m)').fill('0.35');
  await iso.getByLabel('Strap angle to the segment (°)').fill('90');
  for (const [i, kg] of [28, 30, 29].entries()) {
    await iso.getByRole('button', { name: /^Start effort/ }).click();
    await page.evaluate((b) => window.__push(b), effort(kg, i * 5));
    await expect(iso.getByRole('listitem')).toHaveCount(i + 1);
  }
  const results = page.getByRole('table', { name: 'Isometric results' });
  // 30 kg × 9.80665 × 0.35 m = 103.0 N·m; mean of 28, 30, 29 kg = 99.5 N·m.
  await expect(results.getByRole('row', { name: /Best torque/ })).toContainText(
    '103 N·m'
  );
  await expect(results.getByRole('row', { name: /Mean torque/ })).toContainText(
    '99.5 N·m'
  );
  await expect(iso).toContainText('Knee extension, right');
});

test('a strap far from perpendicular is refused', async ({ page }) => {
  await connectHub(page);
  await passScreen(page);
  const iso = page.getByRole('region', { name: 'Isometric strength test' });
  await iso.getByLabel('Joint action').fill('Hip abduction, left');
  await iso.getByLabel('Strap angle to the segment (°)').fill('20');
  await expect(
    iso.getByRole('button', { name: /^Start effort/ })
  ).toBeDisabled();
  await expect(iso).toContainText('more than 30° from perpendicular');
});

test('isometric efforts need the pre-participation screen (SF-4)', async ({
  page,
}) => {
  await connectHub(page);
  const iso = page.getByRole('region', { name: 'Isometric strength test' });
  await expect(
    iso.getByRole('button', { name: /^Start effort/ })
  ).toBeDisabled();
  await expect(iso).toContainText('Complete the pre-participation screen');
});
