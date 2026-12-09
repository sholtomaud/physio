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

export class HubConnection extends EventTarget {
  session: SessionState = emptySession();
  connected = false;
  message = 'Not connected.';
  /** The firmware version last installed from this app, to check on connect. */
  installedFirmware: string | undefined;
  /** Latest calibration per channel of the connected hub. */
  calibrations = new Map<number, LoadCellCalibration>();

  #onClose = (error?: Error) => {
    this.connected = false;
    this.message = error ? `Disconnected: ${error.message}` : 'Disconnected.';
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
    this.session = applyEvents(this.session, events, Date.now());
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
