import { BaseComponent } from '../../boba/base-component.ts';
import type { DecodedEvent } from '../../core/protocol/codec.ts';
import {
  isometricEffort,
  isometricSummary,
  perpendicularShare,
} from '../../core/measures/isometric.ts';
import type { Measure } from '../../core/measures/types.ts';
import { hubConnection } from '../../device/hub-connection.ts';
import type { ExertionScreenComponent } from '../exertion-screen/exertion-screen.ts';
import '../exertion-screen/exertion-screen.ts';
import template from './isometric-page.html?raw';
import style from './isometric-page.css?raw';

const LOSS = new Set(['gap', 'crc', 'oversize', 'malformed']);
const EFFORTS = 3;
const EFFORT_S = 5;

interface Capture {
  kg: number[];
  n: number;
  lost: boolean;
}

interface Effort {
  peakN: Measure;
  torque: Measure;
}

/** Isometric strength on the strap rig (#47), behind the screen (#27). */
export class IsometricPageComponent extends BaseComponent {
  static tagName = 'isometric-page';

  #capture: Capture | undefined;
  #efforts: Effort[] = [];
  #message = '';
  #onChange = () => this.#render();
  #onEvents = (event: Event) =>
    this.#feed((event as CustomEvent<DecodedEvent[]>).detail);

  constructor() {
    super(template, style);
  }

  #el<T extends HTMLElement>(selector: string): T {
    return this.querySelector<T>(selector)!;
  }

  get #screen(): ExertionScreenComponent {
    return this.#el<ExertionScreenComponent>('exertion-screen');
  }

  init() {
    this.delegate('click', '[data-start]', () => this.#start());
    this.delegate('click', '[data-reset]', () => {
      this.#efforts = [];
      this.#message = '';
      this.#render();
    });
    this.delegate('input', 'input', () => this.#render());
    this.addEventListener('screen-cleared', () => this.#render());
  }

  connected() {
    hubConnection.addEventListener('change', this.#onChange);
    hubConnection.addEventListener('events', this.#onEvents);
    this.#render();
  }

  disconnectedCallback() {
    hubConnection.removeEventListener('change', this.#onChange);
    hubConnection.removeEventListener('events', this.#onEvents);
    this.#capture = undefined;
  }

  get #channel(): number {
    return Number(this.#el<HTMLSelectElement>('[data-channel]').value);
  }

  get #fs(): number {
    return (
      hubConnection.session.manifest?.channels.find(
        (c) => c.id === this.#channel
      )?.fs ?? 0
    );
  }

  get #setup() {
    return {
      leverM: Number(this.#el<HTMLInputElement>('[data-lever]').value),
      strapToSegmentDeg: Number(
        this.#el<HTMLInputElement>('[data-angle]').value
      ),
    };
  }

  get #joint(): string {
    return this.#el<HTMLInputElement>('[data-joint]').value.trim();
  }

  #blocker(): string {
    if (!this.#screen.cleared)
      return 'Complete the pre-participation screen above first.';
    const manifest = hubConnection.session.manifest;
    if (!hubConnection.connected || !manifest)
      return 'Connect a hub on the Hub page first.';
    if (!hubConnection.validCalibration(this.#channel, Date.now()))
      return 'Calibrate this channel on the Hub page first; it has no valid calibration.';
    const { leverM, strapToSegmentDeg } = this.#setup;
    if (!(leverM > 0)) return 'Enter the lever arm in metres.';
    try {
      perpendicularShare(strapToSegmentDeg);
    } catch (error) {
      const text = (error as Error).message;
      return `${text[0].toUpperCase()}${text.slice(1)}.`;
    }
    if (!this.#joint)
      return 'Name the joint action, e.g. "Knee extension, right".';
    return '';
  }

  #start() {
    if (this.#blocker() || this.#efforts.length >= EFFORTS) return;
    this.#message = '';
    this.#capture = {
      kg: [],
      n: Math.round(EFFORT_S * this.#fs),
      lost: false,
    };
    this.#render();
  }

  #feed(events: DecodedEvent[]) {
    const capture = this.#capture;
    if (!capture) return;
    for (const event of events) {
      if (event.kind === 'quality' && LOSS.has(event.type)) capture.lost = true;
      if (event.kind !== 'samples' || event.channel !== this.#channel) continue;
      const now = Date.now();
      for (const raw of event.samples) {
        if (capture.kg.length >= capture.n) break;
        capture.kg.push(hubConnection.kg(this.#channel, raw, now) ?? NaN);
      }
      if (capture.kg.length >= capture.n) return this.#finishEffort(capture);
    }
    this.#el<HTMLProgressElement>('[data-progress]').value =
      capture.kg.length / capture.n;
  }

  #finishEffort(capture: Capture) {
    this.#capture = undefined;
    const cal = hubConnection.validCalibration(this.#channel, Date.now());
    const effort = isometricEffort(
      {
        recordingId: `iso-${Date.now()}`,
        kg: capture.kg,
        fs: this.#fs,
        calibrationId: cal?.id ?? null,
        calibrationValid:
          cal !== undefined && capture.kg.every(Number.isFinite),
        dataLost: capture.lost,
        fullScaleKg: cal?.fullScaleKg ?? 0,
      },
      this.#setup
    );
    this.#efforts.push(effort);
    const li = document.createElement('li');
    li.textContent =
      effort.torque.quality === 1
        ? `${effort.peakN.value} N, ${effort.torque.value} N·m`
        : `unusable: ${effort.torque.notes.join('; ')}`;
    this.#el('[data-trials]').append(li);
    if (this.#efforts.length === EFFORTS) this.#showResults();
    else
      this.#message = `Effort ${this.#efforts.length} recorded. Rest, then start the next.`;
    this.#render();
  }

  #showResults() {
    const usable = this.#efforts.every(
      (e) => e.torque.quality === 1 && e.torque.value !== null
    );
    this.#el('[data-joint-result]').textContent = this.#joint;
    let rows: [string, string][];
    if (usable) {
      const torque = isometricSummary(
        this.#efforts.map((e) => e.torque.value!)
      );
      const force = isometricSummary(this.#efforts.map((e) => e.peakN.value!));
      rows = [
        ['Best torque', `${torque.best} N·m`],
        ['Mean torque', `${torque.mean} N·m`],
        ['Best peak force', `${force.best} N`],
        ['Mean peak force', `${force.mean} N`],
      ];
      this.#message = 'Three efforts recorded.';
    } else {
      rows = [['Result', 'not computed: one or more efforts were unusable']];
      this.#message = 'Three efforts recorded, but not all were usable.';
    }
    this.#el('[data-rows]').replaceChildren(
      ...rows.map((cells) => {
        const tr = document.createElement('tr');
        for (const text of cells) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.append(td);
        }
        return tr;
      })
    );
    this.#el('[data-results]').hidden = false;
  }

  #render() {
    const select = this.#el<HTMLSelectElement>('[data-channel]');
    const force = (hubConnection.session.manifest?.channels ?? []).filter(
      (c) => c.quantity === 'force'
    );
    if (select.options.length !== force.length)
      select.replaceChildren(
        ...force.map((c) => {
          const option = document.createElement('option');
          option.value = String(c.id);
          option.textContent = `${c.id}: ${c.sensor}`;
          return option;
        })
      );
    const capturing = this.#capture !== undefined;
    const done = this.#efforts.length >= EFFORTS;
    const blocker = this.#blocker();
    const start = this.#el<HTMLButtonElement>('[data-start]');
    start.textContent = `Start effort ${Math.min(this.#efforts.length + 1, EFFORTS)} of ${EFFORTS}`;
    start.disabled = Boolean(blocker) || capturing || done;
    this.#el('[data-reset]').hidden = this.#efforts.length === 0 || capturing;
    this.#el('[data-progress]').hidden = !capturing;
    if (this.#efforts.length === 0) {
      this.#el('[data-trials]').replaceChildren();
      this.#el('[data-results]').hidden = true;
    }
    this.#el('[data-iso-status]').textContent =
      blocker ||
      this.#message ||
      (capturing ? 'Push or pull as hard as you can.' : 'Ready.');
  }
}

if (!customElements.get(IsometricPageComponent.tagName)) {
  customElements.define(IsometricPageComponent.tagName, IsometricPageComponent);
}
