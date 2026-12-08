import { BaseComponent } from '../../boba/base-component.ts';
import {
  applyEvents,
  emptySession,
  type SessionState,
} from '../../core/protocol/session.ts';
import { SerialHub, serialSupported } from '../../device/serial.ts';
import template from './hub-page.html?raw';
import style from './hub-page.css?raw';

/** Connects to a sensor hub and shows its manifest, data and data quality. */
export class HubPageComponent extends BaseComponent {
  static tagName = 'hub-page';

  #session: SessionState = emptySession();
  #hub = new SerialHub(
    (events) => {
      this.#session = applyEvents(this.#session, events, Date.now());
      this.#scheduleRender();
    },
    (error) => {
      this.#setConnected(
        false,
        error ? `Disconnected: ${error.message}` : 'Disconnected.'
      );
    }
  );
  #frame = 0;

  constructor() {
    super(template, style);
  }

  #el<T extends HTMLElement>(selector: string): T {
    return this.querySelector<T>(selector)!;
  }

  init() {
    if (!serialSupported()) {
      this.#el('[data-unsupported]').hidden = false;
      this.#el<HTMLButtonElement>('[data-connect]').disabled = true;
    }
    this.delegate('click', '[data-connect]', () => void this.#connect());
    this.delegate(
      'click',
      '[data-disconnect]',
      () => void this.#hub.disconnect()
    );
  }

  disconnectedCallback() {
    void this.#hub.disconnect();
    cancelAnimationFrame(this.#frame);
  }

  async #connect() {
    this.#session = emptySession();
    this.#render();
    try {
      await this.#hub.connect();
      this.#setConnected(true, 'Connected. Waiting for the hub’s manifest…');
    } catch (error) {
      this.#setConnected(
        false,
        `Could not connect: ${(error as Error).message}`
      );
    }
  }

  #setConnected(connected: boolean, message: string) {
    this.#el('[data-connect]').hidden = connected;
    this.#el('[data-disconnect]').hidden = !connected;
    this.#el('[data-state]').textContent = message;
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
    const s = this.#session;
    const hasManifest =
      s.manifest !== undefined || s.manifestProblems.length > 0;
    this.#el('[data-hub]').hidden = !hasManifest;
    this.#el('[data-quality-section]').hidden = s.qualityCount === 0;
    if (s.manifest) this.#el('[data-state]').textContent = 'Connected.';

    const field = (name: string, value: string) => {
      this.#el(`[data-field="${name}"]`).textContent = value;
    };
    field('hub', s.manifest?.hub ?? '');
    field('firmware', s.manifest?.firmware ?? '');
    field(
      'isolation',
      s.manifest
        ? [s.manifest.isolation.kind, s.manifest.isolation.note]
            .filter(Boolean)
            .join(': ')
        : ''
    );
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
        cell('blocks', String(live?.blocks ?? 0));
        cell('last', live ? String(live.last) : '—');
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
