import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { readZip } from '../src/core/vault/zip.ts';
import { parseVault } from '../src/core/vault/vault.ts';

// The vault and clinician export (#25, DP-2, DP-5), against data seeded
// straight into IndexedDB. Every request outside the app fails the test.

const REC = '01JF0000000000000000000001';
const MEAS = '01JF0000000000000000000002';

async function offline(page) {
  const outside = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (
      url.hostname === 'localhost' ||
      url.protocol === 'blob:' ||
      url.protocol === 'data:'
    )
      return route.continue();
    outside.push(url.href);
    return route.abort();
  });
  return outside;
}

async function seed(page) {
  await page.evaluate(
    async ({ REC, MEAS }) => {
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open('physio', 4);
        // As src/storage/db.ts does, when the app has not opened it yet.
        r.onupgradeneeded = () => {
          const d = r.result;
          for (const [name, keyPath] of [
            ['calibrations', 'id'],
            ['screening', 'completedAt'],
            ['checkins', 'day'],
            ['samples', 'id'],
          ])
            if (!d.objectStoreNames.contains(name))
              d.createObjectStore(name, { keyPath });
          if (!d.objectStoreNames.contains('records'))
            d.createObjectStore('records', { keyPath: 'id' }).createIndex(
              'kind',
              'kind'
            );
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const put = (store, value) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).put(value);
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
      const at = '2026-12-09T08:30:00.000+11:00';
      await put('records', {
        schemaVersion: 1,
        id: REC,
        kind: 'recording',
        createdAt: at,
        data: { label: 'ECG I', fs: 4, unit: 'mV', samples: 8 },
      });
      await put('records', {
        schemaVersion: 1,
        id: MEAS,
        kind: 'measure',
        createdAt: at,
        data: {
          key: 'hrv.rmssd_ms',
          value: 42,
          unit: 'ms',
          quality: 0.9,
          provenance: {
            algorithm: 'hrv/rmssd',
            version: 1,
            calibrationId: null,
            recordingIds: [REC],
          },
          citations: ['TaskForce1996'],
          notes: [],
        },
      });
      await put('samples', {
        id: REC,
        samples: new Float32Array([0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5]),
      });
      await put('checkins', {
        day: '2026-12-08',
        context: {
          posture: 'lying',
          fasting: true,
          caffeine: false,
          alcohol: false,
          exercise: false,
          sleepHours: 7,
          illness: false,
        },
        rmssd: 40,
        restingHr: 55,
        temperatureC: null,
        quality: 0.9,
      });
      db.close();
    },
    { REC, MEAS }
  );
}

async function openData(page) {
  await page.goto('/data');
  await expect(page.locator('data-page h1')).toHaveText('Your data');
}

const download = async (page, name) => {
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ]);
  return { name: d.suggestedFilename(), path: await d.path() };
};

test('the vault downloads with the notice, records, CSV and EDF+, and imports back (DP-2)', async ({
  page,
}) => {
  const outside = await offline(page);
  await openData(page);
  await seed(page);
  const d = await download(page, 'Download vault (.zip)');
  expect(d.name).toMatch(/^physio-vault-\d{4}-\d{2}-\d{2}\.zip$/);
  const entries = readZip(new Uint8Array(fs.readFileSync(d.path)));
  const paths = entries.map((e) => e.path);
  expect(paths).toContain(`physio-vault/signals/${REC}.edf`);
  expect(paths).toContain(`physio-vault/signals/${REC}.csv`);
  const readme = new TextDecoder().decode(
    entries.find((e) => e.path === 'physio-vault/README.md').data
  );
  expect(readme).toMatch(/self-built, uncertified diagnostic tool/);
  const parsed = parseVault(entries);
  expect(parsed.problems).toEqual([]);
  expect(parsed.records.map((r) => r.kind).sort()).toEqual([
    'checkin',
    'measure',
    'recording',
  ]);
  expect(parsed.samples.get(REC)).toEqual([0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5]);

  // Into an empty app: everything comes back.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.deleteDatabase('physio');
        r.onsuccess = r.onerror = r.onblocked = resolve;
      })
  );
  await page.reload();
  await page.locator('[data-import-zip]').setInputFiles(d.path);
  await expect(page.getByRole('status')).toHaveText(
    'Imported 3 new records, 0 already here.'
  );
  // Again: nothing changes.
  await page.locator('[data-import-zip]').setInputFiles([]);
  await page.locator('[data-import-zip]').setInputFiles(d.path);
  await expect(page.getByRole('status')).toHaveText(
    'Imported 0 new records, 3 already here.'
  );
  const again = readZip(
    new Uint8Array(
      fs.readFileSync((await download(page, 'Download vault (.zip)')).path)
    )
  );
  expect(parseVault(again).samples.get(REC)).toEqual([
    0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5,
  ]);
  expect(outside).toEqual([]);
});

test('the clinician export carries the notice, measures with algorithms, references and raw data (DP-5)', async ({
  page,
}) => {
  const outside = await offline(page);
  await openData(page);
  await seed(page);
  const d = await download(page, 'Download clinician export (.zip)');
  expect(d.name).toMatch(/^physio-clinician-/);
  const entries = readZip(new Uint8Array(fs.readFileSync(d.path)));
  const file = (p) =>
    new TextDecoder().decode(
      entries.find((e) => e.path === `physio-clinician/${p}`).data
    );
  expect(file('README.md')).toMatch(/^> physio is a self-built, uncertified/);
  expect(file('measures.csv')).toContain(
    `hrv.rmssd_ms,42,ms,0.9,hrv/rmssd,1,,${REC},TaskForce1996`
  );
  expect(JSON.parse(file('algorithms.json'))).toEqual(['hrv/rmssd@1']);
  expect(file('references.md')).toMatch(/\*\*TaskForce1996\*\*: /);
  expect(entries.map((e) => e.path)).toContain(
    `physio-clinician/physio-vault/signals/${REC}.edf`
  );
  expect(outside).toEqual([]);
});

test('with the File System Access API, the vault goes to a chosen folder', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__written = {};
    const dir = (prefix) => ({
      getDirectoryHandle: async (name) => dir(`${prefix}${name}/`),
      getFileHandle: async (name) => ({
        createWritable: async () => ({
          write: async (data) =>
            (window.__written[`${prefix}${name}`] = data.length),
          close: async () => {},
        }),
      }),
    });
    window.showDirectoryPicker = async () => dir('');
  });
  await openData(page);
  await seed(page);
  await page.getByRole('button', { name: 'Export vault to a folder' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Vault written to the folder you chose'
  );
  const written = await page.evaluate(() => Object.keys(window.__written));
  expect(written).toContain('physio-vault/manifest.json');
  expect(written).toContain(`physio-vault/signals/${REC}.edf`);
});

test('a file that is not a vault is refused with a reason', async ({
  page,
}) => {
  await openData(page);
  await page.locator('[data-import-zip]').setInputFiles({
    name: 'notes.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('not a zip at all'),
  });
  await expect(page.getByRole('status')).toHaveText(
    'That did not work: not a zip file'
  );
});
