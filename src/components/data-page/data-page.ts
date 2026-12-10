import { BaseComponent } from '../../boba/base-component.ts';
import { buildClinicianBundle } from '../../core/vault/clinician.ts';
import { isoWithOffset } from '../../core/vault/records.ts';
import {
  buildVault,
  parseVault,
  type VaultFile,
} from '../../core/vault/vault.ts';
import { readZip, writeZip } from '../../core/vault/zip.ts';
import { isSealedFile, openFile, sealFile } from '../../core/crypto/sealed.ts';
import type { Reference } from '../../core/evidence/types.ts';
import references from '../../../evidence/references.json' with { type: 'json' };
import { collectVault, importVault } from '../../storage/vault.ts';
import {
  disableEncryption,
  enableEncryption,
  encryptionState,
  lock,
  unlock,
} from '../../storage/at-rest.ts';
import { sampleFiles } from '../../storage/samples.ts';
import template from './data-page.html?raw';
import style from './data-page.css?raw';

type DirectoryPicker = (options?: {
  mode?: 'readwrite';
}) => Promise<FileSystemDirectoryHandle>;

const now = () => {
  const ms = Date.now();
  return { ms, iso: isoWithOffset(ms, -new Date(ms).getTimezoneOffset()) };
};

const stamp = (iso: string) => iso.slice(0, 10);
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Vault export and import, the clinician export (#25, DP-2, DP-5), and
 * encryption at rest (#26, DP-3). */
export class DataPageComponent extends BaseComponent {
  static tagName = 'data-page';

  #problems: string[] = [];
  #onEncryption = () => void this.#renderEncryption();

  constructor() {
    super(template, style);
  }

  #el<T extends HTMLElement>(selector: string): T {
    return this.querySelector<T>(selector)!;
  }

  #value(selector: string): string {
    return this.#el<HTMLInputElement>(selector).value;
  }

  #clear(...selectors: string[]) {
    for (const s of selectors) this.#el<HTMLInputElement>(s).value = '';
  }

  init() {
    const picker = (
      window as unknown as { showDirectoryPicker?: DirectoryPicker }
    ).showDirectoryPicker;
    this.#el('[data-export-folder]').hidden = typeof picker !== 'function';
    const on = (selector: string, action: () => Promise<string>) =>
      this.delegate('click', selector, () => void this.#run(action));
    on('[data-export-zip]', () => this.#exportZip());
    on('[data-export-folder]', () => this.#exportFolder(picker!));
    on('[data-export-clinician]', () => this.#exportClinician());
    on('[data-enc-enable]', () => this.#enable());
    on('[data-enc-unlock]', async () => {
      await unlock(this.#value('[data-enc-passphrase]'));
      this.#clear('[data-enc-passphrase]');
      return 'Unlocked for this tab.';
    });
    on('[data-enc-lock]', async () => {
      lock();
      return 'Locked.';
    });
    on('[data-enc-disable]', async () => {
      await disableEncryption(sampleFiles);
      return 'Encryption is off: your data is stored unencrypted on this device again.';
    });
    this.delegate('change', '[data-import-zip]', (e) => {
      const input = e.target as HTMLInputElement;
      void this.#run(() => this.#importZip(input));
    });
    this.delegate('change', '[data-import-folder]', (e) => {
      const input = e.target as HTMLInputElement;
      void this.#run(() => this.#importFolder(input));
    });
    window.addEventListener('physio:encryption', this.#onEncryption);
    void this.#renderEncryption();
  }

  disconnectedCallback() {
    window.removeEventListener('physio:encryption', this.#onEncryption);
  }

  async #run(action: () => Promise<string>) {
    this.#problems = [];
    this.#show('Working…');
    try {
      this.#show(await action());
    } catch (error) {
      this.#show(`That did not work: ${(error as Error).message}`);
    }
  }

  #show(message: string) {
    this.#el('[data-data-status]').textContent = message;
    this.#el('[data-data-problems]').replaceChildren(
      ...this.#problems.map((p) => {
        const li = document.createElement('li');
        li.textContent = p;
        return li;
      })
    );
  }

  async #renderEncryption() {
    const state = await encryptionState();
    this.#el('[data-enc-state]').textContent =
      state === 'off'
        ? 'Off: data on this device is not encrypted.'
        : state === 'locked'
          ? 'On and locked: enter your passphrase to use your data.'
          : 'On, and unlocked for this tab.';
    this.#el('[data-enc-off]').hidden = state !== 'off';
    this.#el('[data-enc-locked]').hidden = state !== 'locked';
    this.#el('[data-enc-unlocked]').hidden = state !== 'unlocked';
  }

  async #enable(): Promise<string> {
    const passphrase = this.#value('[data-enc-new]');
    if (passphrase !== this.#value('[data-enc-confirm]'))
      return 'The two passphrases differ.';
    await enableEncryption(passphrase, sampleFiles);
    this.#clear('[data-enc-new]', '[data-enc-confirm]');
    return 'Encryption is on: your data on this device is encrypted, and unlocked for this tab.';
  }

  async #download(files: VaultFile[], name: string, passphrase = '') {
    let bytes = writeZip(files);
    let type = 'application/zip';
    if (passphrase) {
      bytes = await sealFile(crypto.subtle, passphrase, bytes, random);
      type = 'application/octet-stream';
      name = `${name}.sealed`;
    }
    const url = URL.createObjectURL(
      new Blob([bytes as Uint8Array<ArrayBuffer>], { type })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async #exportZip(): Promise<string> {
    const t = now();
    const files = buildVault(await collectVault(), t.iso);
    const passphrase = this.#value('[data-vault-passphrase]');
    await this.#download(files, `physio-vault-${stamp(t.iso)}.zip`, passphrase);
    return passphrase
      ? `Encrypted vault downloaded: ${files.length} files. Keep the passphrase: without it the file cannot be opened.`
      : `Vault downloaded: ${files.length} files.`;
  }

  async #exportFolder(picker: DirectoryPicker): Promise<string> {
    const t = now();
    const files = buildVault(await collectVault(), t.iso);
    const root = await picker({ mode: 'readwrite' });
    for (const f of files) {
      const parts = f.path.split('/');
      let dir = root;
      for (const p of parts.slice(0, -1))
        dir = await dir.getDirectoryHandle(p, { create: true });
      const w = await (
        await dir.getFileHandle(parts.at(-1)!, { create: true })
      ).createWritable();
      await w.write(f.data as Uint8Array<ArrayBuffer>);
      await w.close();
    }
    return `Vault written to the folder you chose: ${files.length} files in physio-vault/.`;
  }

  async #exportClinician(): Promise<string> {
    const t = now();
    const files = buildClinicianBundle(
      await collectVault(),
      (references as { references: Reference[] }).references,
      t.iso
    );
    await this.#download(files, `physio-clinician-${stamp(t.iso)}.zip`);
    return 'Clinician export downloaded.';
  }

  async #import(files: VaultFile[]): Promise<string> {
    const result = await importVault(parseVault(files));
    const parts = [
      `Imported ${result.added} new records`,
      `${result.unchanged} already here`,
    ];
    if (result.conflicts.length)
      parts.push(
        `${result.conflicts.length} kept as they were here because the vault's copy differs`
      );
    this.#problems = result.problems;
    return `${parts.join(', ')}.`;
  }

  async #importZip(input: HTMLInputElement): Promise<string> {
    const file = input.files?.[0];
    if (!file) return '';
    let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
    if (isSealedFile(bytes)) {
      const passphrase = this.#value('[data-vault-passphrase]');
      if (!passphrase)
        return 'This vault is encrypted: enter its passphrase above, then choose the file again.';
      // A wrong passphrase stops here, before anything is read or written.
      bytes = await openFile(crypto.subtle, passphrase, bytes);
    }
    return this.#import(readZip(bytes));
  }

  async #importFolder(input: HTMLInputElement): Promise<string> {
    const files = await Promise.all(
      Array.from(input.files ?? []).map(async (f) => ({
        path: f.webkitRelativePath || f.name,
        data: new Uint8Array(await f.arrayBuffer()),
      }))
    );
    return this.#import(files);
  }
}

if (!customElements.get(DataPageComponent.tagName)) {
  customElements.define(DataPageComponent.tagName, DataPageComponent);
}
