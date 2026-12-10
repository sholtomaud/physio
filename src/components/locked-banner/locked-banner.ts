import { BaseComponent } from '../../boba/base-component.ts';
import { encryptionHinted, encryptionState } from '../../storage/at-rest.ts';
import template from './locked-banner.html?raw';
import style from './locked-banner.css?raw';

/** Says, on every page, when the data is encrypted and locked (#26). */
export class LockedBannerComponent extends BaseComponent {
  static tagName = 'locked-banner';

  #onChange = () => void this.#render();

  constructor() {
    super(template, style);
  }

  init() {
    window.addEventListener('physio:encryption', this.#onChange);
    void this.#render();
  }

  disconnectedCallback() {
    window.removeEventListener('physio:encryption', this.#onChange);
  }

  async #render() {
    let locked = false;
    // Only open the database when encryption was switched on here.
    if (encryptionHinted())
      try {
        locked = (await encryptionState()) === 'locked';
      } catch {
        // No IndexedDB (e.g. a private window that refuses it).
      }
    this.querySelector<HTMLElement>('[data-locked]')!.hidden = !locked;
  }
}

if (!customElements.get(LockedBannerComponent.tagName)) {
  customElements.define(LockedBannerComponent.tagName, LockedBannerComponent);
}
