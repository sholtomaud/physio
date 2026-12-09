import { BaseComponent } from '../../boba/base-component.ts';
import type { DecodedEvent } from '../../core/protocol/codec.ts';
import { hubConnection } from '../../device/hub-connection.ts';
import type { CalibrationWizardComponent } from '../calibration-wizard/calibration-wizard.ts';
import '../calibration-wizard/calibration-wizard.ts';
import template from './hub-page.html?raw';
import style from './hub-page.css?raw';

export class HubPageComponent extends BaseComponent {
  static tagName = 'hub-page';

  #frame = 0;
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
    this.addEventListener('calibration', (event) =>
      hubConnection.setCalibration((event as CustomEvent).detail)
    );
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
