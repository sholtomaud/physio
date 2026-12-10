// The app's one hub connection, shared by every page (#10, #11, #12). It
// keeps the session state and the channels' calibrations, and announces
// `events` (each decoded batch) and `change` to subscribers.

import type { DecodedEvent } from '../core/protocol/codec.ts';
import {
  applyEvents,
  emptySession,
  type SessionState,
} from '../core/protocol/session.ts';
import {
  isExpired,
  toKg,
  type LoadCellCalibration,
} from '../core/calibration/loadcell.ts';
import { latestCalibration } from '../storage/calibrations.ts';
import { SerialHub, serialSupported } from './serial.ts';
import { BleHub, bluetoothSupported } from './ble.ts';
import type { Transport } from '../core/safety/isolation.ts';
import {
  OtaUpload,
  shouldConfirm,
  type OtaStep,
} from '../core/protocol/ota-upload.ts';
import { OTA_TYPE, encodeOtaEmpty } from '../core/protocol/ota.ts';

/** Where a firmware update over the link stands (#69). */
export interface UpdateState {
  phase: 'idle' | 'sending' | 'restarting' | 'verifying' | 'done' | 'failed';
  version: string;
  /** Fraction of the image the hub holds. */
  progress: number;
  message: string;
}

/** How long to wait for each reply: begin erases the slot, which is slow. */
const REPLY_TIMEOUT_MS: Record<number, number> = {
  [OTA_TYPE.begin]: 30_000,
  [OTA_TYPE.data]: 3_000,
  [OTA_TYPE.end]: 15_000,
};
const LINK_DROPPED =
  'The link dropped during the update. The hub keeps the firmware it was running; connect it and try again.';

/** Tries, a second apart, to reopen the port after the hub restarts. */
const REOPEN_TRIES = 15;

export class HubConnection extends EventTarget {
  session: SessionState = emptySession();
  connected = false;
  message = 'Not connected.';
  /** The firmware version last installed from this app, to check on connect. */
  installedFirmware: string | undefined;
  /** Latest calibration per channel of the connected hub. */
  calibrations = new Map<number, LoadCellCalibration>();

  update: UpdateState = {
    phase: 'idle',
    version: '',
    progress: 0,
    message: '',
  };
  #upload: OtaUpload | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #waiting = 0;

  #onClose = (error?: Error) => {
    this.connected = false;
    this.message = error ? `Disconnected: ${error.message}` : 'Disconnected.';
    if (this.update.phase === 'sending') this.#updateFailed(LINK_DROPPED);
    else if (this.update.phase === 'restarting') void this.#reopen();
    this.#changed();
  };
  #transports = {
    usb: new SerialHub((events) => this.#receive(events), this.#onClose),
    ble: new BleHub((events) => this.#receive(events), this.#onClose),
  };
  #active: Transport = 'usb';

  /** USB (Web Serial) is available. */
  get supported(): boolean {
    return serialSupported();
  }

  get bluetoothSupported(): boolean {
    return bluetoothSupported();
  }

  async connect(transport: Transport = 'usb'): Promise<void> {
    this.session = emptySession(transport);
    this.calibrations.clear();
    this.#active = transport;
    try {
      await this.#transports[transport].connect();
      this.connected = true;
      this.message = 'Connected. Waiting for the hub’s manifest…';
    } catch (error) {
      this.message = `Could not connect: ${(error as Error).message}`;
    }
    this.#changed();
  }

  /**
   * Sends a new app image to the connected hub's other slot (docs/protocol.md
   * §7), then follows it through the restart and confirms it once it runs and
   * streams. `version` is the image's own (esp_app_desc_t).
   */
  updateFirmware(image: Uint8Array, sha256: Uint8Array, version: string) {
    if (!this.connected || !this.session.manifest?.ota)
      throw new Error('connect a hub that takes updates first');
    if (this.update.phase === 'sending' || this.update.phase === 'restarting')
      throw new Error('an update is already running');
    this.#upload = new OtaUpload(image, sha256);
    this.update = {
      phase: 'sending',
      version,
      progress: 0,
      message: `Sending firmware ${version}…`,
    };
    this.#sendFrame(this.#upload.start(), OTA_TYPE.begin);
    this.#changed();
  }

  #sendFrame(frame: Uint8Array, waiting: number) {
    this.#waiting = waiting;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(
      () => this.#onStep(this.#upload?.onTimeout()),
      REPLY_TIMEOUT_MS[waiting] ?? 3_000
    );
    this.#transports[this.#active]
      .send(frame)
      .catch(() => this.#updateFailed(LINK_DROPPED));
  }

  #onStep(step: OtaStep | undefined) {
    if (!step || this.update.phase !== 'sending') return;
    this.update = { ...this.update, progress: step.progress };
    if (step.error) {
      this.#updateFailed(
        `Update failed: ${step.error}. The hub keeps the firmware it was running.`
      );
      return;
    }
    if (step.done) {
      clearTimeout(this.#timer);
      this.update = {
        ...this.update,
        phase: 'restarting',
        progress: 1,
        message: 'The hub accepted the image and is restarting into it…',
      };
    } else if (step.send) this.#sendFrame(step.send, step.send[3]);
    this.#changed();
  }

  #updateFailed(message: string) {
    clearTimeout(this.#timer);
    this.#upload = undefined;
    this.update = { ...this.update, phase: 'failed', message };
    this.#changed();
  }

  /** After the restart, reopens the same port (USB) without a picker. */
  async #reopen() {
    const transport = this.#active;
    for (let i = 0; i < REOPEN_TRIES; i++) {
      await new Promise((r) => setTimeout(r, i === 0 ? 300 : 1000));
      if (this.update.phase !== 'restarting') return;
      try {
        this.session = emptySession(transport);
        await this.#transports[transport].reopen();
        this.connected = true;
        this.message = 'Reconnected. Waiting for the hub’s manifest…';
        this.update = {
          ...this.update,
          phase: 'verifying',
          message: 'Checking the new firmware…',
        };
        this.#changed();
        return;
      } catch {
        // The hub is still restarting.
      }
    }
    this.#updateFailed(
      'The hub did not come back. Connect it to see which firmware it runs.'
    );
  }

  /** Follows a restarted hub's manifest: confirm, or report a rollback. */
  #verify() {
    const m = this.session.manifest;
    if (this.update.phase !== 'verifying' || !m) return;
    const v = this.update.version;
    if (m.firmware !== v) {
      this.#updateFailed(
        m.ota?.rolledBack === v
          ? `Firmware ${v} failed its checks on the hub and was rolled back. The hub runs ${m.firmware} again.`
          : `The hub still runs ${m.firmware}, not ${v}.`
      );
      return;
    }
    if (m.ota?.state === 'valid') {
      this.update = {
        ...this.update,
        phase: 'done',
        message: `Updated to firmware ${v}, confirmed and kept.`,
      };
      return;
    }
    const blocks = Object.values(this.session.channels).reduce(
      (n, c) => n + c.blocks,
      0
    );
    if (shouldConfirm(m, v, blocks) && this.#waiting !== OTA_TYPE.confirm) {
      this.#waiting = OTA_TYPE.confirm;
      void this.#transports[this.#active]
        .send(encodeOtaEmpty(OTA_TYPE.confirm))
        .catch(() => (this.#waiting = 0));
    }
  }

  /** Records what was installed so the next manifest can be checked (#68). */
  expectFirmware(version: string) {
    this.installedFirmware = version;
    this.#changed();
  }

  disconnect(): Promise<void> {
    return this.#transports[this.#active].disconnect();
  }

  setCalibration(cal: LoadCellCalibration) {
    this.calibrations.set(cal.channel, cal);
    this.#changed();
  }

  /** The channel's calibration if it is still valid at `nowMs`. */
  validCalibration(channel: number, nowMs: number) {
    const cal = this.calibrations.get(channel);
    return cal && !isExpired(cal, nowMs) ? cal : undefined;
  }

  /** Converts raw counts to kg, or undefined without a valid calibration. */
  kg(channel: number, raw: number, nowMs: number): number | undefined {
    const cal = this.validCalibration(channel, nowMs);
    return cal ? toKg(cal, raw) : undefined;
  }

  #receive(events: DecodedEvent[]) {
    const before = this.session.manifest;
    for (const e of events)
      if (e.kind === 'ota' && e.request === this.#waiting && this.#upload)
        this.#onStep(this.#upload.onReply(e));
    this.session = applyEvents(this.session, events, Date.now());
    this.#verify();
    if (this.session.manifest) this.message = 'Connected.';
    if (this.session.manifest !== before) void this.#loadCalibrations();
    // The isolation guard (DV-6): refused channels never reach a page.
    const blocked = new Set(this.session.blocked.map((b) => b.channel));
    const allowed = blocked.size
      ? events.filter((e) => e.kind !== 'samples' || !blocked.has(e.channel))
      : events;
    this.dispatchEvent(new CustomEvent('events', { detail: allowed }));
    this.#changed();
  }

  async #loadCalibrations() {
    const manifest = this.session.manifest;
    this.calibrations.clear();
    if (!manifest) return;
    for (const c of manifest.channels) {
      const cal = await latestCalibration(manifest.hub, c.id).catch(
        () => undefined
      );
      if (cal) this.calibrations.set(c.id, cal);
    }
    this.#changed();
  }

  #changed() {
    this.dispatchEvent(new Event('change'));
  }
}

export const hubConnection = new HubConnection();
