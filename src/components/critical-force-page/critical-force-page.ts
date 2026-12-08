import { BaseComponent } from '../../boba/base-component.ts';
import type { DecodedEvent } from '../../core/protocol/codec.ts';
import {
  CF_PROTOCOL,
  criticalForce,
  cfSmallestDetectableChange,
} from '../../core/measures/critical-force.ts';
import type { Measure } from '../../core/measures/types.ts';
import { hubConnection } from '../../device/hub-connection.ts';
import type { ExertionScreenComponent } from '../exertion-screen/exertion-screen.ts';
import '../exertion-screen/exertion-screen.ts';
import template from './critical-force-page.html?raw';
import style from './critical-force-page.css?raw';

const LOSS = new Set(['gap', 'crc', 'oversize', 'malformed']);
const { contractions, onS, offS } = CF_PROTOCOL;
const TOTAL_S = contractions * (onS + offS);

interface Run {
  kg: number[];
  n: number;
  lost: boolean;
  phase: string;
}

/** The 4-minute all-out critical force test (#13), behind the screen (#27). */
export class CriticalForcePageComponent extends BaseComponent {
  static tagName = 'critical-force-page';

  #run: Run | undefined;
  #message = '';
  #audio: AudioContext | undefined;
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
    this.delegate('click', '[data-stop]', () => {
      this.#run = undefined;
      this.#message = 'Test stopped. Nothing was recorded.';
      this.#render();
    });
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
    this.#run = undefined;
    void this.#audio?.close();
    this.#audio = undefined;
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

  #blocker(): string {
    if (!this.#screen.cleared)
      return 'Complete the pre-participation screen above first.';
    const manifest = hubConnection.session.manifest;
    if (!hubConnection.connected || !manifest)
      return 'Connect a hub on the Hub page first.';
    if (!hubConnection.validCalibration(this.#channel, Date.now()))
      return 'Calibrate this channel on the Hub page first; it has no valid calibration.';
    return '';
  }

  #beep(high: boolean) {
    try {
      this.#audio ??= new AudioContext();
      const osc = this.#audio.createOscillator();
      osc.frequency.value = high ? 880 : 440;
      osc.connect(this.#audio.destination);
      osc.start();
      osc.stop(this.#audio.currentTime + 0.15);
    } catch {
      // No audio: the visual cue is enough.
    }
  }

  #start() {
    if (this.#blocker()) return;
    this.#message = '';
    this.#run = {
      kg: [],
      n: Math.round(TOTAL_S * this.#fs),
      lost: false,
      phase: '',
    };
    this.#el('[data-results]').hidden = true;
    this.#beep(true);
    this.#render();
  }

  #feed(events: DecodedEvent[]) {
    const run = this.#run;
    if (!run) return;
    for (const event of events) {
      if (event.kind === 'quality' && LOSS.has(event.type)) run.lost = true;
      if (event.kind !== 'samples' || event.channel !== this.#channel) continue;
      const now = Date.now();
      for (const raw of event.samples) {
        if (run.kg.length >= run.n) break;
        run.kg.push(hubConnection.kg(this.#channel, raw, now) ?? NaN);
      }
      if (run.kg.length >= run.n) return this.#finish(run);
    }
    this.#renderRun();
  }

  /** Phase from the number of samples so far, so cues follow the hub's clock. */
  #renderRun() {
    const run = this.#run;
    if (!run) return;
    const t = run.kg.length / this.#fs;
    const k = Math.min(contractions - 1, Math.floor(t / (onS + offS)));
    const inCycle = t - k * (onS + offS);
    const pulling = inCycle < onS;
    const phase = pulling ? 'PULL' : 'REST';
    if (run.phase && phase !== run.phase) this.#beep(pulling);
    run.phase = phase;
    const left = Math.ceil((pulling ? onS : onS + offS) - inCycle);
    this.#el('[data-phase]').textContent = phase;
    this.#el('[data-count]').textContent =
      `Pull ${k + 1} of ${contractions} · ${left} s`;
    this.#el<HTMLProgressElement>('[data-progress]').value =
      run.kg.length / run.n;
  }

  #finish(run: Run) {
    this.#run = undefined;
    const cal = hubConnection.validCalibration(this.#channel, Date.now());
    const result = criticalForce({
      recordingId: `cf-${Date.now()}`,
      kg: run.kg,
      fs: this.#fs,
      calibrationId: cal?.id ?? null,
      calibrationValid: cal !== undefined && run.kg.every(Number.isFinite),
      dataLost: run.lost,
      fullScaleKg: cal?.fullScaleKg ?? 0,
    });
    this.#message = 'Test complete.';
    const rows: [string, Measure][] = [
      ['Critical force', result.cf],
      ['W′ (impulse above critical force)', result.wPrime],
      ['Peak force', result.peak],
    ];
    this.#el('[data-rows]').replaceChildren(
      ...rows.map(([label, m]) => {
        const tr = document.createElement('tr');
        const value =
          m.value === null
            ? `not computed: ${m.unavailable ?? ''}`
            : `${m.value.toFixed(1)} ${m.unit}`;
        for (const text of [
          label,
          value,
          m.quality === 1 ? 'good' : `unusable: ${m.notes.join('; ')}`,
        ]) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.append(td);
        }
        return tr;
      })
    );
    this.#el('[data-sdc]').textContent =
      `A change in critical force smaller than ${cfSmallestDetectableChange()} kg between tests is within the test's measurement error (Baláš et al. 2024), so it is not a detectable change.`;
    this.#el('[data-means]').textContent = result.contractionMeans.length
      ? `Mean of each pull (kg): ${result.contractionMeans.map((m) => m.toFixed(1)).join(', ')}`
      : '';
    this.#el('[data-results]').hidden = false;
    this.#beep(false);
    this.#render();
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
    const running = this.#run !== undefined;
    const blocker = this.#blocker();
    this.#el<HTMLButtonElement>('[data-start]').disabled =
      Boolean(blocker) || running;
    this.#el('[data-start]').hidden = running;
    this.#el('[data-stop]').hidden = !running;
    this.#el('[data-run]').hidden = !running;
    this.#el('[data-cf-status]').textContent =
      blocker || this.#message || (running ? 'Test running.' : 'Ready.');
    if (running) this.#renderRun();
  }
}

if (!customElements.get(CriticalForcePageComponent.tagName)) {
  customElements.define(
    CriticalForcePageComponent.tagName,
    CriticalForcePageComponent
  );
}
