// Web Bluetooth transports (#19, DV-1, DV-4). The only layer that touches
// navigator.bluetooth; decoding is the pure core's job.
//
// - BleHub: the hub protocol (docs/protocol.md) over the Nordic UART
//   Service, a widely used GATT service for a byte stream: the hub notifies
//   on TX and the app writes to RX.
// - HeartRateStrap: the standard Heart Rate service (0x180D), from any
//   compliant chest strap, with RR intervals for HRV.

import { createDecoder, type DecodedEvent } from '../core/protocol/codec.ts';
import {
  parseHeartRateMeasurement,
  type HeartRateMeasurement,
} from '../core/protocol/heart-rate.ts';

export const HUB_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const HUB_RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const HUB_TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

/** The parts of Web Bluetooth these transports use. */
interface CharacteristicLike extends EventTarget {
  value?: DataView;
  startNotifications(): Promise<unknown>;
  writeValue(value: Uint8Array): Promise<void>;
}
interface ServiceLike {
  getCharacteristic(uuid: string): Promise<CharacteristicLike>;
}
interface ServerLike {
  getPrimaryService(uuid: string): Promise<ServiceLike>;
}
interface DeviceLike extends EventTarget {
  name?: string;
  gatt?: { connect(): Promise<ServerLike>; disconnect(): void };
}
interface BluetoothLike {
  requestDevice(options: {
    filters: { services: string[] }[];
  }): Promise<DeviceLike>;
}

const bluetoothApi = (): BluetoothLike | undefined =>
  (navigator as unknown as { bluetooth?: BluetoothLike }).bluetooth ??
  undefined;

export const bluetoothSupported = (): boolean => bluetoothApi() !== undefined;

const bytesOf = (c: CharacteristicLike) => {
  const v = c.value!;
  return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
};

async function open(service: string) {
  const bt = bluetoothApi();
  if (!bt) throw new Error('Web Bluetooth is not available in this browser');
  const device = await bt.requestDevice({ filters: [{ services: [service] }] });
  if (!device.gatt) throw new Error('the device has no GATT server');
  const server = await device.gatt.connect();
  return { device, service: await server.getPrimaryService(service) };
}

/** Asks a hub to send its manifest again (docs/protocol.md §1). */
const MANIFEST_REQUEST = new Uint8Array([0x4d]);

/** Bytes per write to the hub's RX characteristic: the default ATT MTU (23)
 * less its 3-byte header, which every BLE link supports. */
const BLE_WRITE = 20;

export class BleHub {
  #device: DeviceLike | undefined;
  #rx: CharacteristicLike | undefined;
  #onEvents: (events: DecodedEvent[]) => void;
  #onClose: (error?: Error) => void;
  #onDisconnected = () => this.#closed();

  constructor(
    onEvents: (events: DecodedEvent[]) => void,
    onClose: (error?: Error) => void
  ) {
    this.#onEvents = onEvents;
    this.#onClose = onClose;
  }

  /** Must be called from a user gesture: the browser shows a picker. */
  async connect(): Promise<void> {
    const { device, service } = await open(HUB_SERVICE);
    this.#device = device;
    device.addEventListener('gattserverdisconnected', this.#onDisconnected);
    const tx = await service.getCharacteristic(HUB_TX);
    const decoder = createDecoder();
    tx.addEventListener('characteristicvaluechanged', () => {
      const events = decoder.push(bytesOf(tx));
      if (events.length) this.#onEvents(events);
    });
    await tx.startNotifications();
    const rx = await service.getCharacteristic(HUB_RX);
    this.#rx = rx;
    await rx.writeValue(MANIFEST_REQUEST);
  }

  #writes: Promise<void> = Promise.resolve();

  /** Sends bytes to the hub's RX characteristic, in MTU-sized writes, in
   * order: GATT allows one operation at a time. */
  send(bytes: Uint8Array): Promise<void> {
    const write = this.#writes.then(async () => {
      if (!this.#rx || !this.#device)
        throw new Error('the hub is not connected');
      for (let at = 0; at < bytes.length; at += BLE_WRITE)
        await this.#rx.writeValue(bytes.slice(at, at + BLE_WRITE));
    });
    this.#writes = write.catch(() => undefined);
    return write;
  }

  /** Bluetooth needs the picker again after a restart. */
  async reopen(): Promise<void> {
    throw new Error('reconnect the hub over Bluetooth');
  }

  async disconnect(): Promise<void> {
    this.#device?.gatt?.disconnect();
    this.#closed();
  }

  #closed() {
    const device = this.#device;
    if (!device) return;
    this.#device = undefined;
    this.#rx = undefined;
    device.removeEventListener('gattserverdisconnected', this.#onDisconnected);
    this.#onClose();
  }
}

export class HeartRateStrap extends EventTarget {
  name = '';
  connected = false;
  #device: DeviceLike | undefined;

  /** Must be called from a user gesture. Dispatches `measurement`
   * (detail: HeartRateMeasurement) and `change`. */
  async connect(): Promise<void> {
    const { device, service } = await open('heart_rate');
    this.#device = device;
    this.name = device.name ?? 'Heart-rate strap';
    device.addEventListener('gattserverdisconnected', () => {
      this.connected = false;
      this.dispatchEvent(new Event('change'));
    });
    const hr = await service.getCharacteristic('heart_rate_measurement');
    hr.addEventListener('characteristicvaluechanged', () => {
      let detail: HeartRateMeasurement;
      try {
        detail = parseHeartRateMeasurement(bytesOf(hr));
      } catch {
        return; // a malformed packet is dropped, never guessed at
      }
      this.dispatchEvent(new CustomEvent('measurement', { detail }));
    });
    await hr.startNotifications();
    this.connected = true;
    this.dispatchEvent(new Event('change'));
  }

  disconnect() {
    this.#device?.gatt?.disconnect();
    this.connected = false;
    this.dispatchEvent(new Event('change'));
  }
}

export const heartRateStrap = new HeartRateStrap();
