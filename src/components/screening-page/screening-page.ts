import { BaseComponent } from '../../boba/base-component.ts';
import '../exertion-screen/exertion-screen.ts';
import template from './screening-page.html?raw';
import style from './screening-page.css?raw';

export class ScreeningPageComponent extends BaseComponent {
  static tagName = 'screening-page';

  constructor() {
    super(template, style);
  }
}

if (!customElements.get(ScreeningPageComponent.tagName)) {
  customElements.define(ScreeningPageComponent.tagName, ScreeningPageComponent);
}
