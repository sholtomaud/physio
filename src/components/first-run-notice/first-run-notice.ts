import { BaseComponent } from '../../boba/base-component.ts';
import { NOTICE, NOTICE_VERSION } from '../../core/safety/notice.ts';
import { acknowledgeNotice, noticeAcknowledged } from '../../storage/notice.ts';
import template from './first-run-notice.html?raw';
import style from './first-run-notice.css?raw';

/** The uncertified-tool notice on first run, until acknowledged (SF-2). */
export class FirstRunNoticeComponent extends BaseComponent {
  static tagName = 'first-run-notice';

  constructor() {
    super(template, style);
  }

  init() {
    const section = this.querySelector<HTMLElement>('[data-notice-section]')!;
    this.querySelector('[data-notice-text]')!.textContent = NOTICE;
    section.hidden = noticeAcknowledged(NOTICE_VERSION);
    this.delegate('click', '[data-acknowledge]', () => {
      acknowledgeNotice(NOTICE_VERSION);
      section.hidden = true;
    });
  }
}

if (!customElements.get(FirstRunNoticeComponent.tagName)) {
  customElements.define(
    FirstRunNoticeComponent.tagName,
    FirstRunNoticeComponent
  );
}
