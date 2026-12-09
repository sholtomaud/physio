import { BaseComponent } from '../../boba/base-component.ts';
import {
  RrCollector,
  type HeartRateMeasurement,
} from '../../core/protocol/heart-rate.ts';
import { hrv, HRV_SEGMENT_S } from '../../core/measures/hrv.ts';
import type { Measure } from '../../core/measures/types.ts';
import { bluetoothSupported, heartRateStrap } from '../../device/ble.ts';
import template from './hrv-page.html?raw';
import style from './hrv-page.css?raw';

const LABELS: [string, string][] = [
  ['meanHr', 'Mean heart rate'],
  ['rmssd', 'RMSSD'],
  ['sdnn', 'SDNN'],
  ['pnn50', 'pNN50'],
  ['lf', 'LF power'],
  ['hf', 'HF power'],
  ['lfHf', 'LF/HF'],
];

/** A 5-minute resting HRV recording from a chest strap (#17, #19). */
export class HrvPageComponent extends BaseComponent {
  static tagName = 'hrv-page';

  #recording: RrCollector | undefined;
  #last: HeartRateMeasurement | undefined;
  #message = '';
  #onChange = () => this.#render();
  #onMeasurement = (event: Event) =>
    this.#measure((event as CustomEvent<HeartRateMeasurement>).detail);

  constructor() {
    super(template, style);
  }

  #el<T extends HTMLElement>(selector: string): T {
    return this.querySelector<T>(selector)!;
  }

  init() {
    if (!bluetoothSupported()) {
      this.#el('[data-no-bluetooth]').hidden = false;
      this.#el<HTMLButtonElement>('[data-strap]').disabled = true;
    }
    this.delegate('click', '[data-strap]', () => void this.#connect());
    this.delegate('click', '[data-record]', () => {
      this.#recording = new RrCollector();
      this.#message = '';
      this.#el('[data-results]').hidden = true;
      this.#render();
    });
    this.delegate('click', '[data-cancel]', () => {
      this.#recording = undefined;
      this.#message = 'Recording cancelled. Nothing was kept.';
      this.#render();
    });
  }

  connected() {
    heartRateStrap.addEventListener('change', this.#onChange);
    heartRateStrap.addEventListener('measurement', this.#onMeasurement);
    this.#render();
  }

  disconnectedCallback() {
    heartRateStrap.removeEventListener('change', this.#onChange);
    heartRateStrap.removeEventListener('measurement', this.#onMeasurement);
    this.#recording = undefined;
  }

  async #connect() {
    try {
      await heartRateStrap.connect();
    } catch (error) {
      this.#message = `Could not connect: ${(error as Error).message}`;
    }
    this.#render();
  }

  #measure(m: HeartRateMeasurement) {
    this.#last = m;
    const rec = this.#recording;
    if (rec) {
      rec.add(m);
      if (rec.seconds >= HRV_SEGMENT_S) return this.#finish(rec);
    }
    this.#render();
  }

  #finish(rec: RrCollector) {
    this.#recording = undefined;
    const result = hrv({
      rrMs: rec.rrMs,
      recordingId: `hrv-${rec.rrMs.length}`,
    });
    this.#el('[data-rows]').replaceChildren(
      ...LABELS.map(([key, label]) => {
        const m = (result as Record<string, Measure>)[key];
        const tr = document.createElement('tr');
        const value =
          m.value === null
            ? `not computed: ${m.unavailable ?? ''}`
            : `${m.value} ${m.unit}`;
        for (const text of [
          label,
          value,
          m.quality === 1 ? 'good' : 'unusable',
        ]) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.append(td);
        }
        return tr;
      })
    );
    const notes = [...result.rmssd.notes];
    if (rec.contactLost)
      notes.push('the strap reported lost skin contact during the recording');
    this.#el('[data-notes]').textContent = notes.join('. ');
    this.#el('[data-results]').hidden = false;
    this.#message = 'Recording complete.';
    this.#render();
  }

  #render() {
    const rec = this.#recording;
    const strap = this.#el<HTMLButtonElement>('[data-strap]');
    strap.textContent = heartRateStrap.connected
      ? `Connected: ${heartRateStrap.name}`
      : 'Connect a heart-rate strap';
    strap.disabled = !bluetoothSupported() || heartRateStrap.connected;
    this.#el<HTMLButtonElement>('[data-record]').disabled =
      !heartRateStrap.connected || rec !== undefined;
    this.#el('[data-cancel]').hidden = rec === undefined;
    const progress = this.#el<HTMLProgressElement>('[data-progress]');
    progress.hidden = rec === undefined;
    if (rec) progress.value = Math.min(1, rec.seconds / HRV_SEGMENT_S);
    this.#el('[data-live]').textContent = this.#last
      ? `${this.#last.bpm} bpm${this.#last.contact === 'not-detected' ? ' (no skin contact)' : ''}`
      : '';
    this.#el('[data-hrv-status]').textContent =
      this.#message ||
      (rec
        ? `Recording: ${Math.floor(rec.seconds)} of ${HRV_SEGMENT_S} s of RR intervals.`
        : heartRateStrap.connected
          ? 'Ready. Sit still, then start the recording.'
          : 'Connect a heart-rate strap to begin.');
  }
}

if (!customElements.get(HrvPageComponent.tagName)) {
  customElements.define(HrvPageComponent.tagName, HrvPageComponent);
}
