import { BaseComponent } from '../../boba/base-component.ts';
import { buildClinicianBundle } from '../../core/vault/clinician.ts';
import { isoWithOffset } from '../../core/vault/records.ts';
import {
  buildVault,
  parseVault,
  type VaultFile,
} from '../../core/vault/vault.ts';
import { readZip, writeZip } from '../../core/vault/zip.ts';
import type { Reference } from '../../core/evidence/types.ts';
import references from '../../../evidence/references.json' with { type: 'json' };
import { collectVault, importVault } from '../../storage/vault.ts';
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

/** Vault export and import, and the clinician export (#25, DP-2, DP-5). */
export class DataPageComponent extends BaseComponent {
  static tagName = 'data-page';

  constructor() {
    super(template, style);
  }

  #el<T extends HTMLElement>(selector: string): T {
    return this.querySelector<T>(selector)!;
  }

  init() {
    const picker = (
      window as unknown as { showDirectoryPicker?: DirectoryPicker }
    ).showDirectoryPicker;
    this.#el('[data-export-folder]').hidden = typeof picker !== 'function';
    this.delegate(
      'click',
      '[data-export-zip]',
      () => void this.#run(() => this.#exportZip())
    );
    this.delegate(
      'click',
      '[data-export-folder]',
      () => void this.#run(() => this.#exportFolder(picker!))
    );
    this.delegate(
      'click',
      '[data-export-clinician]',
      () => void this.#run(() => this.#exportClinician())
    );
    this.delegate('change', '[data-import-zip]', (e) => {
      const input = e.target as HTMLInputElement;
      void this.#run(() => this.#importZip(input));
    });
    this.delegate('change', '[data-import-folder]', (e) => {
      const input = e.target as HTMLInputElement;
      void this.#run(() => this.#importFolder(input));
    });
  }

  async #run(action: () => Promise<string>) {
    this.#show('Working…', []);
    try {
      this.#show(await action(), []);
    } catch (error) {
      this.#show(`That did not work: ${(error as Error).message}`, []);
    }
  }

  #show(message: string, problems: string[]) {
    this.#el('[data-data-status]').textContent = message;
    this.#el('[data-data-problems]').replaceChildren(
      ...problems.map((p) => {
        const li = document.createElement('li');
        li.textContent = p;
        return li;
      })
    );
  }

  #download(files: VaultFile[], name: string) {
    const zip = writeZip(files);
    const url = URL.createObjectURL(
      new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' })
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
    this.#download(files, `physio-vault-${stamp(t.iso)}.zip`);
    return `Vault downloaded: ${files.length} files.`;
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
    this.#download(files, `physio-clinician-${stamp(t.iso)}.zip`);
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
    const message = `${parts.join(', ')}.`;
    this.#show(message, result.problems);
    return message;
  }

  async #importZip(input: HTMLInputElement): Promise<string> {
    const file = input.files?.[0];
    if (!file) return '';
    return this.#import(readZip(new Uint8Array(await file.arrayBuffer())));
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
