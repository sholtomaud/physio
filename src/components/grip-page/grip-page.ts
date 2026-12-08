import { BaseComponent } from '../../boba/base-component.ts';
import type { DecodedEvent } from '../../core/protocol/codec.ts';
import {
  forceMeasures,
  gripSummary,
  trialProblems,
} from '../../core/measures/force.ts';
import type { Measure } from '../../core/measures/types.ts';
import { hubConnection } from '../../device/hub-connection.ts';
import template from './grip-page.html?raw';
import style from './grip-page.css?raw';

const HANDS = ['right', 'left', 'right', 'left', 'right', 'left'] as const;
const CAPTURE_S = 5;
const LOSS = new Set(['gap', 'crc', 'oversize', 'malformed']);

interface Trial {
  hand: 'right' | 'left';
  peakKg: number;
  quality: number;
  notes: string[];
  recordingId: string;
}

/** Grip strength: 3 trials per hand on a calibrated load cell (#12). */
export class GripPageComponent extends BaseComponent {
  static tagName = 'grip-page';

  #trials: Trial[] = [];
  #capture: { kg: number[]; n: number; lost: boolean } | undefined;
  #lastRfd = '';
  #onChange = () => this.#render();
  #onEvents = (event: Event) =>
    this.#feed((event as CustomEvent<DecodedEvent[]>).detail);

  constructor() {
    super(template, style);
  }

  #el<T extends HTMLElement>(selector: string): T {
    return this.querySelector<T>(selector)!;
  }

  init() {
    this.delegate('click', '[data-start]', () => this.#start());
    this.delegate('click', '[data-reset]', () => {
      this.#trials = [];
      this.#capture = undefined;
      this.#render();
    });
    this.delegate('change', '[data-channel]', () => this.#render());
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

  /** Why a trial can't start, or '' if it can. */
  #blocker(): string {
    const manifest = hubConnection.session.manifest;
    if (!hubConnection.connected || !manifest)
      return 'Connect a hub on the Hub page first.';
    if (!manifest.channels.some((c) => c.quantity === 'force'))
      return 'This hub has no force channel.';
    if (!hubConnection.validCalibration(this.#channel, Date.now()))
      return 'Calibrate this channel on the Hub page first; it has no valid calibration.';
    return '';
  }

  #start() {
    if (this.#blocker() || this.#trials.length >= HANDS.length) return;
    this.#capture = { kg: [], n: this.#fs * CAPTURE_S, lost: false };
    this.#render();
  }

  #feed(events: DecodedEvent[]) {
    const cap = this.#capture;
    if (!cap) return;
    for (const event of events) {
      if (event.kind === 'quality' && LOSS.has(event.type)) cap.lost = true;
      if (event.kind !== 'samples' || event.channel !== this.#channel) continue;
      const now = Date.now();
      for (const raw of event.samples) {
        if (cap.kg.length >= cap.n) break;
        cap.kg.push(hubConnection.kg(this.#channel, raw, now) ?? NaN);
      }
      if (cap.kg.length >= cap.n) return this.#finish(cap);
    }
    this.#el<HTMLProgressElement>('[data-progress]').value =
      cap.kg.length / cap.n;
  }

  #finish(cap: { kg: number[]; lost: boolean }) {
    this.#capture = undefined;
    const cal = hubConnection.validCalibration(this.#channel, Date.now());
    const input = {
      recordingId: `grip-${Date.now()}-${this.#trials.length + 1}`,
      kg: cap.kg,
      fs: this.#fs,
      calibrationId: cal?.id ?? null,
      calibrationValid: cal !== undefined && cap.kg.every(Number.isFinite),
      dataLost: cap.lost,
      fullScaleKg: cal?.fullScaleKg ?? 0,
    };
    const m = forceMeasures(input);
    this.#lastRfd = m.rfd.unavailable ?? '';
    this.#trials.push({
      hand: HANDS[this.#trials.length],
      peakKg: m.peak.value ?? 0,
      quality: m.peak.quality,
      notes: trialProblems(input),
      recordingId: input.recordingId,
    });
    this.#render();
  }

  #render() {
    const manifest = hubConnection.session.manifest;
    const select = this.#el<HTMLSelectElement>('[data-channel]');
    const forceChannels = (manifest?.channels ?? []).filter(
      (c) => c.quantity === 'force'
    );
    if (select.options.length !== forceChannels.length) {
      select.replaceChildren(
        ...forceChannels.map((c) => {
          const option = document.createElement('option');
          option.value = String(c.id);
          option.textContent = `${c.id}: ${c.sensor}`;
          return option;
        })
      );
    }

    const blocker = this.#blocker();
    const done = this.#trials.length >= HANDS.length;
    const next = HANDS[this.#trials.length];
    const n = Math.floor(this.#trials.length / 2) + 1;
    const start = this.#el<HTMLButtonElement>('[data-start]');
    start.disabled = Boolean(blocker) || done || this.#capture !== undefined;
    start.textContent = done
      ? 'Start trial (all 6 done)'
      : `Start trial: ${next} hand, ${n} of 3`;
    this.#el('[data-status]').textContent =
      blocker ||
      (this.#capture
        ? `Squeeze with your ${next} hand…`
        : done
          ? 'All six trials recorded.'
          : `Ready for your ${next} hand.`);
    const progress = this.#el<HTMLProgressElement>('[data-progress]');
    progress.hidden = this.#capture === undefined;
    if (!this.#capture) progress.value = 0;

    this.#el('[data-trials]').replaceChildren(
      ...this.#trials.map((t) => {
        const li = document.createElement('li');
        li.textContent = `${t.hand}: ${t.peakKg.toFixed(1)} kg${t.notes.length ? ` (unusable: ${t.notes.join('; ')})` : ''}`;
        return li;
      })
    );

    const results = this.#el('[data-results]');
    results.hidden = !done;
    if (!done) return;
    const summary = gripSummary({
      right: this.#trials
        .filter((t) => t.hand === 'right')
        .map((t) => t.peakKg),
      left: this.#trials.filter((t) => t.hand === 'left').map((t) => t.peakKg),
      recordingIds: this.#trials.map((t) => t.recordingId),
      calibrationId:
        hubConnection.validCalibration(this.#channel, Date.now())?.id ?? null,
      quality: Math.min(...this.#trials.map((t) => t.quality)),
    });
    const rows: [string, Measure][] = [
      ['Best, right hand', summary.bestRight],
      ['Best, left hand', summary.bestLeft],
      ['Best overall', summary.best],
      ['Variation across trials (CV), right', summary.cvRight],
      ['Variation across trials (CV), left', summary.cvLeft],
      ['Asymmetry', summary.asymmetry],
    ];
    this.#el('[data-rows]').replaceChildren(
      ...rows.map(([label, m]) => {
        const tr = document.createElement('tr');
        for (const text of [
          label,
          `${m.value} ${m.unit}`,
          m.quality === 1 ? 'good' : 'unusable',
        ]) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.append(td);
        }
        return tr;
      })
    );
    this.#el('[data-rfd]').textContent =
      `Rate of force development: ${this.#lastRfd}.`;
  }
}

if (!customElements.get(GripPageComponent.tagName)) {
  customElements.define(GripPageComponent.tagName, GripPageComponent);
}
