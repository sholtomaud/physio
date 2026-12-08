import { BaseComponent } from '../../boba/base-component.ts';
import {
  screeningStatus,
  sessionCheck,
  SESSION_QUESTIONS,
  type ParqOutcome,
  type ScreeningRecord,
  type SessionQuestionId,
} from '../../core/safety/screening.ts';
import {
  clearScreening,
  latestScreening,
  saveScreening,
} from '../../storage/screening.ts';
import template from './exertion-screen.html?raw';
import style from './exertion-screen.css?raw';

/**
 * The pre-participation screen (#27, SF-4). Dispatches `screen-cleared`
 * when the PAR-Q+ clearance holds and today's check passes; until then a
 * host page must not start an exertion protocol.
 */
export class ExertionScreenComponent extends BaseComponent {
  static tagName = 'exertion-screen';

  #record: ScreeningRecord | undefined;
  #redo = false;
  /** True once this session's check has passed. */
  cleared = false;

  constructor() {
    super(template, style);
  }

  #el<T extends HTMLElement>(selector: string): T {
    return this.querySelector<T>(selector)!;
  }

  init() {
    const proto = this.#el<HTMLTemplateElement>('[data-question]');
    this.#el('[data-questions]').replaceChildren(
      ...SESSION_QUESTIONS.map((q) => {
        const set = proto.content.firstElementChild!.cloneNode(
          true
        ) as HTMLElement;
        set.querySelector('legend')!.textContent = q.text;
        const [yes, no] = set.querySelectorAll('input');
        for (const input of [yes, no]) input.name = q.id;
        yes.value = 'yes';
        no.value = 'no';
        return set;
      })
    );
    this.addEventListener('submit', (event) => {
      event.preventDefault();
      const form = event.target as HTMLFormElement;
      if (form.matches('[data-parq]')) void this.#saveParq(form);
      if (form.matches('[data-session]')) void this.#check(form);
    });
    this.delegate('click', '[data-redo]', () => {
      this.#redo = true;
      this.#render();
    });
    void this.#load();
  }

  async #load() {
    this.#record = await latestScreening().catch(() => undefined);
    this.#render();
  }

  async #saveParq(form: HTMLFormElement) {
    const data = new FormData(form);
    const outcome = data.get('outcome') as ParqOutcome;
    const record: ScreeningRecord = {
      completedAt: Date.now(),
      outcome,
      formVersion: String(data.get('formVersion') ?? ''),
      ...(outcome === 'cleared-after-follow-up'
        ? { clearedBy: data.get('clearedBy') as ScreeningRecord['clearedBy'] }
        : {}),
    };
    await saveScreening(record);
    this.#record = record;
    this.#redo = false;
    this.#setResult('', false);
    this.#render();
  }

  async #check(form: HTMLFormElement) {
    const data = new FormData(form);
    const answers: Partial<Record<SessionQuestionId, boolean>> = {};
    for (const q of SESSION_QUESTIONS) {
      const v = data.get(q.id);
      if (v !== null) answers[q.id] = v === 'yes';
    }
    const result = sessionCheck(answers);
    if (result.severity === 'rescreen') {
      await clearScreening();
      this.#record = undefined;
      this.#render();
    }
    this.cleared = result.allowed;
    this.#setResult(result.message, result.severity === 'emergency');
    if (result.allowed)
      this.dispatchEvent(new CustomEvent('screen-cleared', { bubbles: true }));
  }

  #setResult(message: string, emergency: boolean) {
    const result = this.#el('[data-result]');
    result.textContent = message;
    if (emergency) result.setAttribute('role', 'alert');
    else result.removeAttribute('role');
  }

  #render() {
    const status = screeningStatus(this.#record, Date.now());
    this.#el('[data-status]').textContent = status.message;
    this.#el('[data-parq]').hidden = status.allowed && !this.#redo;
    this.#el('[data-session]').hidden = !status.allowed || this.#redo;
    if (!status.allowed) this.cleared = false;
  }
}

if (!customElements.get(ExertionScreenComponent.tagName)) {
  customElements.define(
    ExertionScreenComponent.tagName,
    ExertionScreenComponent
  );
}
