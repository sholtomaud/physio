import { test, expect } from '@playwright/test';
import fs from 'node:fs';

// Check-ins exported as GSSK Studio observations (#75): a CSV and its
// provenance sidecar, both made on the device.

const day = (offset) => {
  const d = new Date(Date.now() - offset * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const context = {
  posture: 'lying',
  fasting: true,
  caffeine: false,
  alcohol: false,
  exercise: false,
  sleepHours: 7,
  illness: false,
};

async function seed(page, rows) {
  await page.evaluate(
    (rows) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('physio');
        open.onupgradeneeded = () => {
          if (!open.result.objectStoreNames.contains('checkins'))
            open.result.createObjectStore('checkins', { keyPath: 'day' });
        };
        open.onsuccess = () => {
          const tx = open.result.transaction('checkins', 'readwrite');
          for (const r of rows) tx.objectStore('checkins').put(r);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    rows
  );
}

test('check-ins download as a GSSK Studio CSV with empty cells for missing days, and a provenance sidecar', async ({
  page,
}) => {
  const outside = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'localhost' || url.protocol === 'data:')
      return route.continue();
    outside.push(url.href);
    return route.abort();
  });
  await page.goto('/');
  await seed(page, [
    {
      day: day(2),
      context,
      rmssd: 40,
      restingHr: 60,
      temperatureC: null,
      quality: 1,
    },
    {
      day: day(1),
      context,
      rmssd: null,
      restingHr: null,
      temperatureC: null,
      quality: 0.3,
    },
    {
      day: day(0),
      context,
      rmssd: 44.5,
      restingHr: 58,
      temperatureC: null,
      quality: 1,
    },
  ]);
  await page.goto('/check-in');

  const section = page.getByRole('region', { name: 'Export for GSSK Studio' });
  await section.getByLabel('From').fill(day(2));
  await section.getByLabel('To').fill(day(0));

  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    section.getByRole('button', { name: 'Download CSV' }).click(),
  ]);
  expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/);
  const csv = fs.readFileSync(await csvDownload.path(), 'utf8');
  expect(csv).toBe(
    'time_days,resting-heart-rate,rmssd\r\n0,60,40\r\n1,,\r\n2,58,44.5\r\n'
  );

  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    section.getByRole('button', { name: 'Download provenance' }).click(),
  ]);
  const sidecar = JSON.parse(
    fs.readFileSync(await jsonDownload.path(), 'utf8')
  );
  expect(sidecar.time).toEqual({
    column: 'time_days',
    unit: 'days',
    origin: day(2),
  });
  expect(sidecar.series.map((s) => [s.column, s.unit, s.count])).toEqual([
    ['resting-heart-rate', 'bpm', 2],
    ['rmssd', 'ms', 2],
  ]);
  expect(outside).toEqual([]);
});
