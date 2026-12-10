import { BaseComponent } from '../../boba/base-component.ts';
import {
  RrCollector,
  type HeartRateMeasurement,
} from '../../core/protocol/heart-rate.ts';
import { hrv, HRV_SEGMENT_S } from '../../core/measures/hrv.ts';
import {
  checkInTrend,
  validateContext,
  type CheckIn,
  type SessionContext,
} from '../../core/checkin/checkin.ts';
import { bluetoothSupported, heartRateStrap } from '../../device/ble.ts';
import { allCheckIns, saveCheckIn } from '../../storage/checkins.ts';
import { checkInSeries, gsskExport } from '../../core/export/gssk.ts';
import template from './checkin-page.html?raw';
import style from './checkin-page.css?raw';

/** Local date as YYYY-MM-DD. */
const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The 5-minute morning check-in (#20, ConOps S2). */
export class CheckinPageComponent extends BaseComponent {
  static tagName = 'checkin-page';

  #recording: { rr: RrCollector; context: SessionContext } | undefined;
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
    this.delegate('click', '[data-strap]', () => void this.#connect());
    this.delegate('click', '[data-record]', () => this.#start());
    this.delegate('click', '[data-export-csv]', () => void this.#export('csv'));
    this.delegate(
      'click',
      '[data-export-json]',
      () => void this.#export('json')
    );
    const to = new Date();
    const from = new Date(to.getTime() - 89 * 86_400_000);
    this.#input('exportFrom').value = localDay(from);
    this.#input('exportTo').value = localDay(to);
    this.delegate('click', '[data-cancel]', () => {
      this.#recording = undefined;
      this.#message = 'Check-in cancelled. Nothing was saved.';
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

  get #context(): SessionContext {
    const form = this.#el<HTMLFormElement>('[data-context]');
    const data = new FormData(form);
    const sleep = String(data.get('sleep') ?? '');
    return {
      posture: String(data.get('posture')) as SessionContext['posture'],
      fasting: data.has('fasting'),
      caffeine: data.has('caffeine'),
      alcohol: data.has('alcohol'),
      exercise: data.has('exercise'),
      illness: data.has('illness'),
      sleepHours: sleep === '' ? null : Number(sleep),
    };
  }

  get #temperature(): number | null {
    const v = this.#el<HTMLInputElement>('[name="temperature"]').value;
    return v === '' ? null : Number(v);
  }

  async #connect() {
    try {
      await heartRateStrap.connect();
    } catch (error) {
      this.#message = `Could not connect: ${(error as Error).message}`;
    }
    this.#render();
  }

  #start() {
    const context = this.#context;
    const problems = validateContext(context);
    if (problems.length) {
      this.#message = `Check the questions: ${problems.join('; ')}.`;
      return this.#render();
    }
    this.#recording = { rr: new RrCollector(), context };
    this.#message = '';
    this.#el('[data-results]').hidden = true;
    this.#render();
  }

  #measure(m: HeartRateMeasurement) {
    this.#last = m;
    const rec = this.#recording;
    if (rec) {
      rec.rr.add(m);
      if (rec.rr.seconds >= HRV_SEGMENT_S) return void this.#finish(rec);
    }
    this.#render();
  }

  async #finish(rec: { rr: RrCollector; context: SessionContext }) {
    this.#recording = undefined;
    const day = localDay(new Date());
    const result = hrv({ rrMs: rec.rr.rrMs, recordingId: `checkin-${day}` });
    const usable = result.rmssd.quality === 1;
    const checkIn: CheckIn = {
      day,
      context: rec.context,
      rmssd: usable ? result.rmssd.value : null,
      restingHr: usable ? result.meanHr.value : null,
      temperatureC: this.#temperature,
      quality: result.rmssd.quality,
    };
    try {
      await saveCheckIn(checkIn);
      this.#message = 'Check-in saved.';
    } catch (error) {
      this.#message = `The check-in could not be saved: ${(error as Error).message}`;
    }
    const trend = checkInTrend(await allCheckIns().catch(() => [checkIn]), day);
    const rows: [string, string][] = [
      [
        'Resting heart rate',
        checkIn.restingHr === null ? 'not usable' : `${checkIn.restingHr} bpm`,
      ],
      ['RMSSD', checkIn.rmssd === null ? 'not usable' : `${checkIn.rmssd} ms`],
      [
        'Temperature',
        checkIn.temperatureC === null
          ? 'not entered'
          : `${checkIn.temperatureC} °C`,
      ],
    ];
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
    this.#el('[data-trend]').replaceChildren(
      ...trend.statements.map((s) => {
        const li = document.createElement('li');
        li.textContent = s;
        return li;
      })
    );
    const notes = [...result.rmssd.notes];
    if (rec.rr.contactLost) notes.push('the strap reported lost skin contact');
    this.#el('[data-notes]').textContent = notes.join('. ');
    this.#el('[data-results]').hidden = false;
    this.#render();
  }

  #input(name: string): HTMLInputElement {
    return this.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  }

  /** Check-ins as GSSK Studio observations (#75); read only when asked. */
  async #export(kind: 'csv' | 'json') {
    const status = this.#el('[data-export-status]');
    const from = this.#input('exportFrom').value;
    const to = this.#input('exportTo').value;
    try {
      const { csv, sidecar } = gsskExport(checkInSeries(await allCheckIns()), {
        series: ['resting-heart-rate', 'rmssd'],
        from,
        to,
        time: { unit: 'days', origin: from },
        includeAll: this.#input('exportAll').checked,
      });
      const blob =
        kind === 'csv'
          ? new Blob([csv], { type: 'text/csv' })
          : new Blob([JSON.stringify(sidecar, null, 2)], {
              type: 'application/json',
            });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `physio-checkins-${from}-to-${to}${kind === 'csv' ? '.csv' : '.provenance.json'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 0);
      status.textContent = `${sidecar.series.map((s) => `${s.column}: ${s.count} days`).join(', ')}.`;
    } catch (e) {
      status.textContent = `Not exported: ${e instanceof Error ? e.message : String(e)}`;
    }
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
    if (rec) progress.value = Math.min(1, rec.rr.seconds / HRV_SEGMENT_S);
    this.#el('[data-live]').textContent = this.#last
      ? `${this.#last.bpm} bpm`
      : '';
    this.#el('[data-ci-status]').textContent =
      this.#message ||
      (rec
        ? `Recording: ${Math.floor(rec.rr.seconds)} of ${HRV_SEGMENT_S} s. Stay still.`
        : !bluetoothSupported()
          ? 'This browser cannot reach a Bluetooth strap. Use Chrome or Edge.'
          : heartRateStrap.connected
            ? 'Ready. Answer the questions, then start.'
            : 'Connect a heart-rate strap to begin.');
  }
}

if (!customElements.get(CheckinPageComponent.tagName)) {
  customElements.define(CheckinPageComponent.tagName, CheckinPageComponent);
}
