import { BaseComponent } from '../../boba/base-component.ts';
import { NOTICE } from '../../core/safety/notice.ts';
import template from './app-footer.html?raw';
import style from './app-footer.css?raw';

export class AppFooterComponent extends BaseComponent {
  static tagName = 'app-footer';

  constructor() {
    super(template, style);
  }

  init() {
    this.querySelector('[data-notice]')!.textContent = NOTICE;
  }
}

if (!customElements.get(AppFooterComponent.tagName)) {
  customElements.define(AppFooterComponent.tagName, AppFooterComponent);
}
