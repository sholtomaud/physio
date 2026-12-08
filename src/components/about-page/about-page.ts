import { BaseComponent } from '../../boba/base-component.ts';
import template from './about-page.html?raw';
import style from './about-page.css?raw';

export class AboutPageComponent extends BaseComponent {
  static tagName = 'about-page';

  constructor() {
    super(template, style);
  }

  init() {}
}

if (!customElements.get(AboutPageComponent.tagName)) {
  customElements.define(AboutPageComponent.tagName, AboutPageComponent);
}
