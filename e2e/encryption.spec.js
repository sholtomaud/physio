import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { readZip } from '../src/core/vault/zip.ts';
import { parseVault } from '../src/core/vault/vault.ts';

// Encryption at rest and encrypted vault exports (#26, DP-3).

const PASS = 'correct horse battery staple';
const REC = '01JF0000000000000000000001';
const OPFS = '01JF0000000000000000000002';

/** Seeds the stores; resolves true when the OPFS sample file was written. */
async function seed(page) {
  return page.evaluate(
    async ([REC, OPFS]) => {
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open('physio');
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
      await put('records', {
        schemaVersion: 1,
        id: REC,
        kind: 'recording',
        createdAt: '2026-12-09T08:30:00.000+11:00',
        data: { label: 'ECG I', fs: 4, unit: 'mV', samples: 4 },
      });
      await put('samples', {
        id: REC,
        samples: new Float32Array([0.25, 0.5, -0.5, 1]),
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
      await put('records', {
        schemaVersion: 1,
        id: OPFS,
        kind: 'recording',
        createdAt: '2026-12-09T08:31:00.000+11:00',
        data: { label: 'PPG', fs: 2, unit: 'au', samples: 2 },
      });
      // WebKit's ephemeral (test) sessions have no usable OPFS: getDirectory
      // rejects with UnknownError. The app then keeps samples in IndexedDB
      // (src/storage/samples.ts), so the seed does the same there.
      let root;
      try {
        root = await navigator.storage.getDirectory();
      } catch {
        root = undefined;
      }
      if (!root) {
        await put('samples', {
          id: OPFS,
          samples: new Float32Array([1.5, -2]),
        });
        db.close();
        return false;
      }
      db.close();
      const dir = await root.getDirectoryHandle('samples', { create: true });
      const w = await (
        await dir.getFileHandle(`${OPFS}.f32`, { create: true })
      ).createWritable();
      await w.write(new Float32Array([1.5, -2]));
      await w.close();
      return true;
    },
    [REC, OPFS]
  );
}

/** What is stored, as stored, for comparing before and after. */
const raw = (page) =>
  page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('physio');
      r.onsuccess = () => resolve(r.result);
    });
    const all = (store) =>
      new Promise((resolve) => {
        const g = db.transaction(store).objectStore(store).getAll();
        g.onsuccess = () => resolve(g.result);
      });
    const out = {};
    for (const s of ['checkins', 'records', 'samples', 'meta'])
      out[s] = JSON.stringify(await all(s), (_k, v) =>
        v instanceof Uint8Array || v instanceof Float32Array ? Array.from(v) : v
      );
    db.close();
    return out;
  });

const download = async (page, name) => {
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name }).click(),
  ]);
  return {
    name: d.suggestedFilename(),
    bytes: new Uint8Array(fs.readFileSync(await d.path())),
  };
};

async function openData(page) {
  await page.goto('/data');
  await expect(page.locator('[data-enc-state]')).toHaveText(
    'Off: data on this device is not encrypted.'
  );
}

test('encrypting stores nothing readable, survives a wrong passphrase, and turns off again (DP-3)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openData(page);
  const opfs = await seed(page);
  const section = page.getByRole('region', {
    name: 'Encryption on this device',
  });
  const status = page.locator('data-page [role="status"]');

  // Too short, then mismatched: nothing changes.
  await section.getByLabel('Passphrase (at least 12 characters)').fill('short');
  await section.getByLabel('Again').fill('short');
  await section.getByRole('button', { name: 'Encrypt my data' }).click();
  await expect(status).toHaveText(
    'That did not work: Use a passphrase of at least 12 characters.'
  );

  await section.getByLabel('Passphrase (at least 12 characters)').fill(PASS);
  await section.getByLabel('Again').fill(PASS);
  await section.getByRole('button', { name: 'Encrypt my data' }).click();
  await expect(status).toHaveText(/^Encryption is on/, { timeout: 30_000 });

  const sealed = await raw(page);
  expect(sealed.checkins).toContain('__sealed');
  expect(sealed.checkins).not.toContain('rmssd');
  expect(sealed.records).toContain('"kind":"recording"');
  expect(sealed.records).not.toContain('ECG I');
  expect(sealed.samples).not.toContain('0.25');
  const opfsHead = () =>
    page.evaluate(async (id) => {
      const dir = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle('samples');
      const file = await (await dir.getFileHandle(`${id}.f32`)).getFile();
      return Array.from(
        new Uint8Array(await file.arrayBuffer()).subarray(0, 4)
      );
    }, OPFS);
  if (opfs) expect(await opfsHead()).toEqual([0x50, 0x53, 0x45, 0x31]); // "PSE1"

  // A reload locks it; the banner says so on every page.
  await page.reload();
  await expect(page.getByRole('region', { name: 'Data locked' })).toBeVisible();
  await expect(page.locator('[data-enc-state]')).toHaveText(/On and locked/);

  // A wrong passphrase changes nothing.
  await section
    .getByLabel('Passphrase', { exact: true })
    .fill('not the passphrase');
  await section.getByRole('button', { name: 'Unlock' }).click();
  await expect(status).toHaveText(
    'That did not work: Wrong passphrase, or the data was changed.',
    { timeout: 30_000 }
  );
  expect(await raw(page)).toEqual(sealed);

  await section.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await section.getByRole('button', { name: 'Unlock' }).click();
  await expect(status).toHaveText('Unlocked for this tab.', {
    timeout: 30_000,
  });
  await expect(page.getByRole('region', { name: 'Data locked' })).toBeHidden();

  // Unlocked, the data reads as before.
  const vault = parseVault(
    readZip((await download(page, 'Download vault (.zip)')).bytes)
  );
  expect(vault.records.find((r) => r.kind === 'checkin').data.rmssd).toBe(40);
  expect(vault.samples.get(REC)).toEqual([0.25, 0.5, -0.5, 1]);
  expect(vault.samples.get(OPFS)).toEqual([1.5, -2]);

  await section.getByRole('button', { name: 'Turn encryption off' }).click();
  await expect(status).toHaveText(/^Encryption is off/);
  const plain = await raw(page);
  expect(plain.checkins).toContain('"rmssd":40');
  expect(plain.checkins).not.toContain('__sealed');
  expect(plain.meta).toBe('[]');
  if (opfs) expect(await opfsHead()).toEqual([0, 0, 0xc0, 0x3f]); // 1.5 as float32
});

test('a vault downloaded with a passphrase imports only with it (DP-3)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openData(page);
  await seed(page);
  await page
    .getByLabel('Passphrase for the download or import (optional)')
    .fill(PASS);
  const d = await download(page, 'Download vault (.zip)');
  expect(d.name).toMatch(/\.zip\.sealed$/);
  const text = new TextDecoder().decode(d.bytes);
  expect(JSON.parse(text).format).toBe('physio-sealed');
  expect(text).not.toContain('rmssd');

  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.deleteDatabase('physio');
        r.onsuccess = r.onerror = r.onblocked = resolve;
      })
  );
  await page.reload();
  const status = page.locator('data-page [role="status"]');
  const file = {
    name: d.name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(d.bytes),
  };
  const input = page.locator('[data-import-zip]');
  await input.setInputFiles(file);
  await expect(status).toHaveText(
    /This vault is encrypted: enter its passphrase/
  );
  await page
    .getByLabel('Passphrase for the download or import (optional)')
    .fill('wrong passphrase!');
  await input.setInputFiles([]);
  await input.setInputFiles(file);
  await expect(status).toHaveText(
    'That did not work: Wrong passphrase, or the data was changed.',
    { timeout: 30_000 }
  );
  await page
    .getByLabel('Passphrase for the download or import (optional)')
    .fill(PASS);
  await input.setInputFiles([]);
  await input.setInputFiles(file);
  await expect(status).toHaveText('Imported 3 new records, 0 already here.', {
    timeout: 30_000,
  });
});
