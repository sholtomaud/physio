import { BaseComponent } from '../../boba/base-component.ts';
import {
  ANALYTES,
  PANELS,
  analyte,
  toCanonical,
  type ClinicalNote,
  type LabResult,
} from '../../core/labs/labs.ts';
import type { PhysioRecord } from '../../core/vault/records.ts';
import {
  resultRecords,
  saveClinicalNote,
  saveLabResult,
} from '../../storage/labs.ts';
import template from './results-page.html?raw';
import style from './results-page.css?raw';

const number = (s: FormDataEntryValue | null): number | undefined =>
  typeof s === 'string' && s.trim() !== '' ? Number(s) : undefined;
const text = (s: FormDataEntryValue | null): string | undefined =>
  typeof s === 'string' && s.trim() !== '' ? s.trim() : undefined;

/** Round to 3 significant figures for display. */
const sig = (x: number) => Number(x.toPrecision(3)).toString();

const RANGE_TEXT = {
  below: 'below the report’s range',
  within: 'within the report’s range',
  above: 'above the report’s range',
} as const;

/** Lab and clinician results entered by hand (#43, llm-needs §5.2). */
export class ResultsPageComponent extends BaseComponent {
  static tagName = 'results-page';

  constructor() {
    super(template, style);
  }

  #form(selector: string): HTMLFormElement {
    return this.querySelector<HTMLFormElement>(selector)!;
  }

  init() {
    const select = this.#form('[data-lab]').elements.namedItem(
      'analyte'
    ) as HTMLSelectElement;
    for (const panel of PANELS) {
      const group = document.createElement('optgroup');
      group.label = panel;
      for (const a of ANALYTES.filter((x) => x.panel === panel)) {
        const o = document.createElement('option');
        o.value = a.id;
        o.textContent = a.name;
        group.append(o);
      }
      select.append(group);
    }
    this.#fillUnits();
    this.addEventListener('change', (e) => {
      if ((e.target as HTMLElement).getAttribute('name') === 'analyte')
        this.#fillUnits();
    });
    this.delegate('submit', '[data-lab]', (e) => {
      e.preventDefault();
      void this.#saveLab();
    });
    this.delegate('submit', '[data-note]', (e) => {
      e.preventDefault();
      void this.#saveNote();
    });
  }

  connected() {
    void this.#render();
  }

  #fillUnits() {
    const form = this.#form('[data-lab]');
    const id = (form.elements.namedItem('analyte') as HTMLSelectElement).value;
    const unit = form.elements.namedItem('unit') as HTMLSelectElement;
    unit.replaceChildren(
      ...(analyte(id)?.units ?? []).map((u) => {
        const o = document.createElement('option');
        o.value = u;
        o.textContent = u;
        return o;
      })
    );
  }

  async #saveLab() {
    const form = this.#form('[data-lab]');
    const error = this.querySelector<HTMLElement>('[data-lab-error]')!;
    const f = new FormData(form);
    const unit = String(f.get('unit'));
    const low = number(f.get('refLow'));
    const high = number(f.get('refHigh'));
    const value = number(f.get('value'));
    const result: LabResult = {
      analyte: String(f.get('analyte')),
      value: value ?? Number.NaN,
      unit,
      takenOn: String(f.get('takenOn') ?? ''),
      source: f.get('source') === 'clinician' ? 'clinician' : 'lab',
      fasting: f.get('fasting') === 'on',
    };
    const sourceName = text(f.get('sourceName'));
    if (sourceName) result.sourceName = sourceName;
    if (low !== undefined || high !== undefined)
      result.reference = { low, high, unit };
    try {
      await saveLabResult(result);
      error.textContent = '';
      form.reset();
      this.#fillUnits();
      await this.#render();
    } catch (e) {
      error.textContent = `Not saved: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  async #saveNote() {
    const form = this.#form('[data-note]');
    const error = this.querySelector<HTMLElement>('[data-note-error]')!;
    const f = new FormData(form);
    const note: ClinicalNote = {
      type: String(f.get('type')) as ClinicalNote['type'],
      text: String(f.get('text') ?? ''),
      madeOn: String(f.get('madeOn') ?? ''),
    };
    const clinician = text(f.get('clinician'));
    if (clinician) note.clinician = clinician;
    try {
      await saveClinicalNote(note);
      error.textContent = '';
      form.reset();
      await this.#render();
    } catch (e) {
      error.textContent = `Not saved: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  async #render() {
    let records: PhysioRecord[];
    try {
      records = await resultRecords();
    } catch {
      return; // locked: the banner explains
    }
    const labs = records
      .filter((r) => r.kind === 'labresult')
      .map((r) => r.data as unknown as LabResult)
      .sort((a, b) => b.takenOn.localeCompare(a.takenOn));
    this.querySelector('[data-lab-rows]')!.replaceChildren(
      ...labs.map((r) => this.#row(r))
    );
    const notes = records
      .filter((r) => r.kind === 'clinicalnote')
      .map((r) => r.data as unknown as ClinicalNote)
      .sort((a, b) => b.madeOn.localeCompare(a.madeOn));
    this.querySelector('[data-notes]')!.replaceChildren(
      ...notes.map((n) => {
        const li = document.createElement('li');
        const who = n.clinician ? `, ${n.clinician}` : '';
        li.textContent = `${n.madeOn} (${n.type}${who}): ${n.text}`;
        return li;
      })
    );
  }

  #row(r: LabResult): HTMLTableRowElement {
    const a = analyte(r.analyte)!;
    const si = toCanonical(a.id, r.value, r.unit);
    let range = '';
    if (r.reference) {
      const lo = r.reference.low;
      const hi = r.reference.high;
      const flag =
        lo !== undefined && r.value < lo
          ? 'below'
          : hi !== undefined && r.value > hi
            ? 'above'
            : 'within';
      range = `${lo ?? ''}–${hi ?? ''} ${r.reference.unit}, ${RANGE_TEXT[flag]}`;
    }
    const tr = document.createElement('tr');
    for (const cell of [
      r.takenOn,
      a.name,
      `${r.value} ${r.unit}`,
      `${sig(si)} ${a.canonicalUnit}`,
      range,
    ]) {
      const td = document.createElement('td');
      td.textContent = cell;
      tr.append(td);
    }
    return tr;
  }
}

if (!customElements.get(ResultsPageComponent.tagName)) {
  customElements.define(ResultsPageComponent.tagName, ResultsPageComponent);
}
