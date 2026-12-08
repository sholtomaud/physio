import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

const sim = (...args) =>
  execFileSync(process.execPath, ['scripts/hub-sim.ts', ...args]).toString(
    'base64'
  );
const manifestOnly = sim('--seconds', '0');
// Force decaying from 60 kg towards 30 kg, as in an all-out test.
const decay = (k) => Math.round((30 + 30 * Math.exp(-k / 4)) * 100) / 100;
const allOut = sim(
  '--segments',
  Array.from({ length: 24 }, (_, k) => `${decay(k)}:7,0:3`).join(','),
  '--no-manifest'
);
const expectedCf =
  [18, 19, 20, 21, 22, 23].map(decay).reduce((a, b) => a + b, 0) / 6;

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
  await page.getByRole('link', { name: 'Critical force' }).click();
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

test('the test cannot start before the pre-participation screen (SF-4)', async ({
  page,
}) => {
  await connectHub(page);
  const cf = page.getByRole('region', { name: 'Critical force test' });
  await expect(
    cf.getByRole('button', { name: 'Start the test' })
  ).toBeDisabled();
  await expect(cf).toContainText('Complete the pre-participation screen');
});

test('a 4-minute all-out test gives critical force and W′ (MS-6, Giles 2021)', async ({
  page,
}) => {
  await connectHub(page);
  await passScreen(page);
  const cf = page.getByRole('region', { name: 'Critical force test' });
  await cf.getByRole('button', { name: 'Start the test' }).click();
  await expect(cf).toContainText('PULL');
  await page.evaluate((b) => window.__push(b), allOut);

  const results = page.getByRole('table', { name: 'Critical force results' });
  await expect(
    results.getByRole('row', { name: /Critical force/ })
  ).toContainText(`${expectedCf.toFixed(1)} kg`);
  await expect(results.getByRole('row', { name: /Peak force/ })).toContainText(
    '60.0 kg'
  );
  await expect(results.getByRole('row', { name: /W′/ })).toContainText('kg·s');
  await expect(cf).toContainText('6.1 kg');
});

test('stopping the test discards it', async ({ page }) => {
  await connectHub(page);
  await passScreen(page);
  const cf = page.getByRole('region', { name: 'Critical force test' });
  await cf.getByRole('button', { name: 'Start the test' }).click();
  await cf.getByRole('button', { name: 'Stop' }).click();
  await expect(cf).toContainText('Test stopped');
  await expect(
    page.getByRole('table', { name: 'Critical force results' })
  ).toBeHidden();
});
