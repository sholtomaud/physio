import { BaseComponent } from '../../boba/base-component.ts';
import type { DecodedEvent } from '../../core/protocol/codec.ts';
import type { Manifest } from '../../core/protocol/manifest.ts';
import {
  checkCreep,
  createCollector,
  fitLoadCell,
  makeCalibration,
  CREEP_HOLD_S,
  type CalibrationPoint,
  type Collector,
  type CreepCheck,
  type LoadCellCalibration,
  type LoadCellFit,
} from '../../core/calibration/loadcell.ts';
import { saveCalibration } from '../../storage/calibrations.ts';
import template from './calibration-wizard.html?raw';
import style from './calibration-wizard.css?raw';

/** Quality events that mean samples were lost mid-recording. */
const LOSS = new Set(['gap', 'crc', 'oversize', 'malformed']);

type Recording =
  | { kind: 'point'; massKg: number; collector: Collector }
  | {
      kind: 'hold';
      start: Collector;
      all: Collector;
      fs: number;
      recent: number[];
    };

/**
 * Guides a load-cell calibration (#11). The hub page feeds it decoded
 * events and gets a `calibration` event when a record is saved.
 */
export class CalibrationWizardComponent extends BaseComponent {
  static tagName = 'calibration-wizard';

  #manifest: Manifest | undefined;
  #points: CalibrationPoint[] = [];
  #fit: LoadCellFit | undefined;
  #creep: CreepCheck | undefined;
  #recording: Recording | undefined;

  constructor() {
    super(template, style);
  }

  #el<T extends HTMLElement>(selector: string): T {
    return this.querySelector<T>(selector)!;
  }

  init() {
    this.delegate('click', '[data-record]', () => this.#startPoint());
    this.delegate('click', '[data-fit]', () => this.#runFit());
    this.delegate('click', '[data-hold]', () => this.#startHold());
    this.delegate('click', '[data-save]', () => void this.#save());
    this.delegate('click', '[data-reset]', () => this.#reset());
    this.delegate('change', '[data-channel]', () => this.#reset());
  }

  set manifest(manifest: Manifest | undefined) {
    if (manifest === this.#manifest) return;
    this.#manifest = manifest;
    const select = this.#el<HTMLSelectElement>('[data-channel]');
    select.replaceChildren(
      ...(manifest?.channels ?? [])
        .filter((c) => c.quantity === 'force')
        .map((c) => {
          const option = document.createElement('option');
          option.value = String(c.id);
          option.textContent = `${c.id}: ${c.sensor}`;
          return option;
        })
    );
    this.#reset();
  }

  get #channel(): number {
    return Number(this.#el<HTMLSelectElement>('[data-channel]').value);
  }

  get #fs(): number {
    return (
      this.#manifest?.channels.find((c) => c.id === this.#channel)?.fs ?? 0
    );
  }

  get #fullScale(): number {
    return Number(this.#el<HTMLInputElement>('[data-full-scale]').value);
  }

  #say(text: string) {
    this.#el('[data-message]').textContent = text;
  }

  #reset() {
    this.#points = [];
    this.#fit = undefined;
    this.#creep = undefined;
    this.#recording = undefined;
    this.#render();
    this.#say('');
  }

  #startPoint() {
    const massKg = Number(this.#el<HTMLInputElement>('[data-mass]').value);
    if (!Number.isFinite(massKg) || massKg < 0)
      return this.#say(
        'Enter the mass in kilograms, 0 for nothing on the cell.'
      );
    if (!this.#fs) return this.#say('Connect a hub first.');
    this.#fit = undefined;
    this.#creep = undefined;
    this.#recording = {
      kind: 'point',
      massKg,
      collector: createCollector(this.#fs),
    };
    this.#render();
    this.#say(`Recording ${massKg} kg for 1 s. Keep the cell still.`);
  }

  #runFit() {
    this.#fit = fitLoadCell(this.#points, this.#fullScale);
    this.#creep = undefined;
    this.#render();
    const f = this.#fit;
    this.#say(
      f.ok
        ? `Fit accepted: r² ${f.r2.toFixed(4)}, largest residual ${f.maxResidualPctFs.toFixed(2)}% of full scale, ${f.gain.toFixed(1)} counts/kg. Put the heaviest mass on and start the hold.`
        : `Fit rejected: ${f.problems.join('; ')}.${Number.isFinite(f.r2) ? ` r² ${f.r2.toFixed(4)}.` : ''}`
    );
  }

  #startHold() {
    const n = this.#fs * CREEP_HOLD_S;
    this.#recording = {
      kind: 'hold',
      start: createCollector(this.#fs),
      all: createCollector(n),
      fs: this.#fs,
      recent: [],
    };
    this.#render();
    this.#say(`Holding for ${CREEP_HOLD_S} s. Don't touch the cell.`);
  }

  /** Called by the hub page with every batch of decoded events. */
  feed(events: DecodedEvent[]) {
    const rec = this.#recording;
    if (!rec) return;
    for (const event of events) {
      if (event.kind === 'quality' && LOSS.has(event.type)) {
        this.#recording = undefined;
        this.#render();
        return this.#say(
          'Data was lost during the recording, so it was discarded. Record it again.'
        );
      }
      if (event.kind !== 'samples' || event.channel !== this.#channel) continue;
      if (rec.kind === 'point') {
        if (rec.collector.push(event.samples)) {
          const { mean } = rec.collector.result();
          this.#points.push({ massKg: rec.massKg, raw: mean });
          this.#recording = undefined;
          this.#render();
          return this.#say(`Recorded ${rec.massKg} kg.`);
        }
      } else {
        rec.start.push(event.samples);
        for (const v of event.samples) {
          rec.recent.push(v);
          if (rec.recent.length > rec.fs) rec.recent.shift();
        }
        if (rec.all.push(event.samples)) return this.#finishHold(rec);
      }
    }
  }

  #finishHold(rec: Extract<Recording, { kind: 'hold' }>) {
    const end = rec.recent.reduce((s, v) => s + v, 0) / rec.recent.length;
    const holdS = rec.all.result().n / rec.fs;
    this.#creep = checkCreep(
      this.#fit!,
      rec.start.result().mean,
      end,
      holdS,
      this.#fullScale
    );
    this.#recording = undefined;
    this.#render();
    const c = this.#creep;
    this.#say(
      c.ok
        ? `Creep check passed: ${c.driftKg} kg drift over ${c.holdS} s (${c.driftPctFs}% of full scale).`
        : `Creep check failed: ${c.problems.join('; ')}.`
    );
  }

  async #save() {
    const manifest = this.#manifest;
    if (!manifest || !this.#fit || !this.#creep) return;
    const temp = this.#el<HTMLInputElement>('[data-temp]').value;
    let cal: LoadCellCalibration;
    try {
      cal = makeCalibration({
        id: crypto.randomUUID(),
        deviceId: manifest.hub,
        channel: this.#channel,
        fullScaleKg: this.#fullScale,
        points: this.#points,
        fit: this.#fit,
        creep: this.#creep,
        performedAt: Date.now(),
        ambientTempC: temp === '' ? null : Number(temp),
      });
      await saveCalibration(cal);
    } catch (error) {
      return this.#say(`Not saved: ${(error as Error).message}`);
    }
    this.dispatchEvent(
      new CustomEvent('calibration', { detail: cal, bubbles: true })
    );
    this.#points = [];
    this.#fit = undefined;
    this.#creep = undefined;
    this.#render();
    this.#say(
      `Saved. This calibration expires ${new Date(cal.expiresAt).toLocaleDateString()}, or sooner if anything on the rig changes.`
    );
  }

  #render() {
    this.#el('[data-points]').replaceChildren(
      ...this.#points.map((p) => {
        const li = document.createElement('li');
        li.textContent = `${p.massKg} kg → ${Math.round(p.raw)} counts`;
        return li;
      })
    );
    const busy = this.#recording !== undefined;
    for (const sel of ['[data-record]', '[data-fit]'])
      this.#el<HTMLButtonElement>(sel).disabled = busy;
    this.#el('[data-hold]').hidden =
      !this.#fit?.ok || busy || this.#creep?.ok === true;
    this.#el('[data-save]').hidden = !this.#creep?.ok;
  }
}

if (!customElements.get(CalibrationWizardComponent.tagName)) {
  customElements.define(
    CalibrationWizardComponent.tagName,
    CalibrationWizardComponent
  );
}
