import { BaseComponent } from '../../boba/base-component.ts';
import type { DecodedEvent } from '../../core/protocol/codec.ts';
import { hubConnection } from '../../device/hub-connection.ts';
import {
  appDescription,
  checkBundle,
  type BundleFile,
  type FlashPlan,
} from '../../core/firmware/bundle.ts';
import {
  decideUpdate,
  keyChange,
  signerText,
} from '../../core/firmware/trust.ts';
import {
  expectHubKey,
  expectedHubKey,
  knownHubKey,
  rememberHubKey,
} from '../../storage/hub-keys.ts';
import type { CalibrationWizardComponent } from '../calibration-wizard/calibration-wizard.ts';
import '../calibration-wizard/calibration-wizard.ts';
import template from './hub-page.html?raw';
import style from './hub-page.css?raw';

const flasher = () => import('../../device/flasher.ts');

export class HubPageComponent extends BaseComponent {
  static tagName = 'hub-page';

  #frame = 0;
  #plan: FlashPlan | undefined;
  #installing = false;
  #onChange = () => this.#scheduleRender();
  #onEvents = (event: Event) => {
    this.#wizard.manifest = hubConnection.session.manifest;
    this.#wizard.feed((event as CustomEvent<DecodedEvent[]>).detail);
  };

  constructor() {
    super(template, style);
  }

  #el<T extends HTMLElement>(selector: string): T {
    return this.querySelector<T>(selector)!;
  }

  get #wizard(): CalibrationWizardComponent {
    return this.#el<CalibrationWizardComponent>('[data-wizard]');
  }

  init() {
    if (!hubConnection.supported) {
      this.#el('[data-unsupported]').hidden = false;
      this.#el<HTMLButtonElement>('[data-connect]').disabled = true;
    }
    if (!hubConnection.bluetoothSupported) {
      this.#el('[data-no-bluetooth]').hidden = false;
      this.#el<HTMLButtonElement>('[data-connect-ble]').disabled = true;
    }
    this.delegate(
      'click',
      '[data-connect]',
      () => void hubConnection.connect('usb')
    );
    this.delegate(
      'click',
      '[data-connect-ble]',
      () => void hubConnection.connect('ble')
    );
    this.delegate(
      'click',
      '[data-disconnect]',
      () => void hubConnection.disconnect()
    );
    this.delegate('change', '[data-firmware-files]', (event) => {
      const input = event.target as HTMLInputElement;
      void this.#checkFiles(Array.from(input.files ?? []));
    });
    this.delegate('click', '[data-install]', () => void this.#install());
    this.delegate('click', '[data-update]', () => void this.#update());
    this.delegate('click', '[data-accept-key]', () => {
      const m = hubConnection.session.manifest;
      if (m?.ota?.signingKey) rememberHubKey(m.hub, m.ota.signingKey);
      this.#renderUpdate();
    });
    // The installer (esptool-js) loads on its own, after the page, and once
    // loaded the service worker keeps it for offline use (PL-1).
    if (hubConnection.supported) void flasher().then((m) => m.preloadFlasher());
    this.addEventListener('calibration', (event) =>
      hubConnection.setCalibration((event as CustomEvent).detail)
    );
  }

  async #checkFiles(chosen: File[]) {
    this.#plan = undefined;
    this.#renderInstall([], '');
    if (chosen.length === 0) return;
    const files: BundleFile[] = await Promise.all(
      chosen.map(async (f) => ({
        name: f.name,
        bytes: new Uint8Array(await f.arrayBuffer()),
      }))
    );
    const sha256 = async (bytes: Uint8Array) =>
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            'SHA-256',
            bytes as Uint8Array<ArrayBuffer>
          )
        ),
        (b) => b.toString(16).padStart(2, '0')
      ).join('');
    const result = await checkBundle(files, sha256);
    if (!result.ok) {
      this.#renderInstall(result.problems, '');
      return;
    }
    this.#plan = result.plan;
    this.#renderInstall(
      [],
      `Firmware ${result.plan.version} checked: ${result.plan.images.length} images match SHA256SUMS. ${signerText(result.plan.signingKey)}`
    );
  }

  #renderInstall(problems: string[], ready: string) {
    this.#el('[data-firmware-problems]').replaceChildren(
      ...problems.map((p) => {
        const li = document.createElement('li');
        li.textContent = p;
        return li;
      })
    );
    const readyEl = this.#el('[data-firmware-ready]');
    readyEl.textContent = ready;
    readyEl.hidden = ready === '';
    this.#el<HTMLButtonElement>('[data-install]').disabled =
      !this.#plan || this.#installing || !hubConnection.supported;
    this.#renderUpdate();
  }

  async #update() {
    const app = this.#plan?.images.find((i) => appDescription(i.data));
    if (!app || !this.#plan) return;
    const sha = new Uint8Array(
      await crypto.subtle.digest('SHA-256', app.data as Uint8Array<ArrayBuffer>)
    );
    try {
      hubConnection.updateFirmware(app.data, sha, this.#plan.version);
    } catch (error) {
      this.#el('[data-update-state]').textContent = (error as Error).message;
    }
  }

  async #install() {
    const plan = this.#plan;
    if (!plan || this.#installing) return;
    this.#installing = true;
    this.#renderInstall(
      [],
      this.#el('[data-firmware-ready]').textContent ?? ''
    );
    const state = this.#el('[data-install-state]');
    const progress = this.#el<HTMLProgressElement>('[data-install-progress]');
    const log = this.#el('[data-install-log]');
    log.textContent = '';
    log.hidden = false;
    progress.value = 0;
    progress.hidden = false;
    state.textContent = 'Connecting to the hub’s bootloader…';
    try {
      // The port can only be open once: let go of a USB hub connection first.
      if (hubConnection.connected) await hubConnection.disconnect();
      const { installFirmware } = await flasher();
      await installFirmware(
        plan,
        ({ file, fraction }) => {
          progress.value = fraction;
          state.textContent = `Writing ${file}… ${Math.round(fraction * 100)}%`;
        },
        (line) => {
          log.textContent += line.endsWith('\n') ? line : `${line}\n`;
        }
      );
      progress.value = 1;
      hubConnection.expectFirmware(plan.version);
      // A hub reinstalled over USB may now report another key: expected.
      expectHubKey(plan.signingKey);
      state.textContent = `Installed firmware ${plan.version}, and the flash matches what was written. The hub restarted: connect it to check its version.`;
    } catch (error) {
      state.textContent = `Install failed: ${(error as Error).message}. Nothing is lost: put the hub in download mode (below) and try again.`;
    } finally {
      this.#installing = false;
      this.#renderInstall(
        [],
        this.#el('[data-firmware-ready]').textContent ?? ''
      );
    }
  }

  /** Remembers the key a hub reports the first time, or after it was
   * reinstalled over USB with that key (trust on first use, ADR 0003). */
  #noteHubKey(hub: string, key: string | null | undefined) {
    if (!key) return;
    const known = knownHubKey(hub);
    if (known === key) return;
    if (!known || expectedHubKey() === key) {
      rememberHubKey(hub, key);
      expectHubKey(null);
    }
  }

  #renderUpdate() {
    const s = hubConnection.session;
    const u = hubConnection.update;
    const ota = s.manifest?.ota;
    if (s.manifest) this.#noteHubKey(s.manifest.hub, ota?.signingKey);
    const known = s.manifest ? knownHubKey(s.manifest.hub) : undefined;
    const changed = keyChange(ota?.signingKey, known);
    const trust =
      this.#plan && ota
        ? decideUpdate({
            bundleKey: this.#plan.signingKey,
            hubKey: ota.signingKey,
            knownKey: known,
          })
        : undefined;
    const trustEl = this.#el('[data-update-trust]');
    trustEl.textContent = changed ?? trust?.message ?? '';
    trustEl.className =
      changed || (trust && !trust.allowed)
        ? 'text-sm text-red-700 dark:text-red-400'
        : 'text-sm';
    this.#el('[data-accept-key]').hidden = !changed;
    const busy = u.phase === 'sending' || u.phase === 'restarting';
    this.#el('[data-update-section]').hidden = !ota && u.phase === 'idle';
    this.#el('[data-ota-state]').textContent = ota
      ? [
          `Running ${s.manifest!.firmware} from ${ota.slot} (${ota.state}).`,
          ota.previous ? `The other slot holds ${ota.previous}.` : '',
          ota.rolledBack ? `${ota.rolledBack} was rolled back.` : '',
        ]
          .filter(Boolean)
          .join(' ')
      : '';
    this.#el<HTMLButtonElement>('[data-update]').disabled =
      !this.#plan ||
      !ota ||
      !hubConnection.connected ||
      busy ||
      !trust?.allowed;
    const progress = this.#el<HTMLProgressElement>('[data-update-progress]');
    progress.hidden = u.phase === 'idle';
    progress.value = u.progress;
    this.#el('[data-update-state]').textContent = u.message;
  }

  connected() {
    hubConnection.addEventListener('change', this.#onChange);
    hubConnection.addEventListener('events', this.#onEvents);
    this.#wizard.manifest = hubConnection.session.manifest;
    this.#render();
  }

  disconnectedCallback() {
    hubConnection.removeEventListener('change', this.#onChange);
    hubConnection.removeEventListener('events', this.#onEvents);
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  #scheduleRender() {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.#render();
    });
  }

  // Device data is untrusted: it only ever reaches the page as text.
  #render() {
    const s = hubConnection.session;
    this.#el('[data-connect]').hidden = hubConnection.connected;
    this.#el('[data-connect-ble]').hidden = hubConnection.connected;
    this.#el('[data-disconnect]').hidden = !hubConnection.connected;
    this.#el('[data-state]').textContent = hubConnection.message;
    const hasManifest =
      s.manifest !== undefined || s.manifestProblems.length > 0;
    this.#el('[data-hub]').hidden = !hasManifest;
    this.#wizard.hidden = !s.manifest;
    this.#el('[data-quality-section]').hidden = s.qualityCount === 0;

    const field = (name: string, value: string) => {
      this.#el(`[data-field="${name}"]`).textContent = value;
    };
    field('hub', s.manifest?.hub ?? '');
    field('firmware', s.manifest?.firmware ?? '');
    const expected = hubConnection.installedFirmware;
    const check = this.#el('[data-firmware-check]');
    check.textContent =
      !expected || !s.manifest
        ? ''
        : s.manifest.firmware === expected
          ? '(matches what was installed)'
          : `(expected ${expected} from the install: install it again)`;
    check.className =
      expected && s.manifest && s.manifest.firmware !== expected
        ? 'ml-2 text-red-700 dark:text-red-400'
        : 'ml-2 text-teal-800 dark:text-teal-300';
    field('transport', s.transport === 'ble' ? 'Bluetooth' : 'USB');
    field(
      'isolation',
      s.manifest
        ? [s.manifest.isolation.kind, s.manifest.isolation.note]
            .filter(Boolean)
            .join(': ')
        : ''
    );
    this.#el('[data-isolation-guard]').hidden = s.blocked.length === 0;
    this.#renderUpdate();
    this.#el('[data-problems]').replaceChildren(
      ...s.manifestProblems.map((p) => {
        const li = document.createElement('li');
        li.textContent = `Manifest rejected: ${p}`;
        return li;
      })
    );

    const rowTemplate = this.#el<HTMLTemplateElement>('[data-channel-row]');
    this.#el('[data-channels]').replaceChildren(
      ...(s.manifest?.channels ?? []).map((c) => {
        const row = rowTemplate.content.firstElementChild!.cloneNode(
          true
        ) as HTMLElement;
        const live = s.channels[c.id];
        const cell = (col: string, text: string) => {
          row.querySelector(`[data-col="${col}"]`)!.textContent = text;
        };
        cell('id', String(c.id));
        cell('sensor', `${c.sensor} (${c.quantity})`);
        cell('fs', `${c.fs} Hz`);
        const refused = s.blocked.find((b) => b.channel === c.id);
        if (refused) {
          cell('blocks', 'refused');
          cell('last', `Refused: ${refused.reason}.`);
          return row;
        }
        cell('blocks', String(live?.blocks ?? 0));
        const kg = live
          ? hubConnection.kg(c.id, live.last, Date.now())
          : undefined;
        const hasCal = hubConnection.calibrations.has(c.id);
        cell(
          'last',
          !live
            ? '—'
            : kg !== undefined
              ? `${kg.toFixed(2)} kg`
              : `${live.last} counts${hasCal ? ' (calibration expired)' : ''}`
        );
        return row;
      })
    );

    this.#el('[data-testid="quality-count"]').textContent = String(
      s.qualityCount
    );
    this.#el('[data-quality]').replaceChildren(
      ...s.quality.slice(-50).map((q) => {
        const li = document.createElement('li');
        const channel = q.channel === undefined ? '' : ` ch${q.channel}`;
        li.textContent = `${q.type}${channel}: ${q.detail}`;
        return li;
      })
    );
  }
}

if (!customElements.get(HubPageComponent.tagName)) {
  customElements.define(HubPageComponent.tagName, HubPageComponent);
}
