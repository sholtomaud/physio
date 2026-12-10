// Web Serial transport for a sensor hub (#10, DV-1). The only layer that
// touches the port; decoding is the pure core's job (docs/protocol.md).

import { createDecoder, type DecodedEvent } from '../core/protocol/codec.ts';

/** The parts of the Web Serial API this transport uses. */
export interface SerialPortLike {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
}

interface SerialLike {
  requestPort(): Promise<SerialPortLike>;
}

const serialApi = (): SerialLike | undefined =>
  (navigator as unknown as { serial?: SerialLike }).serial ?? undefined;

export const serialSupported = (): boolean => serialApi() !== undefined;

/** Asks a hub to send its manifest again (docs/protocol.md §1). */
const MANIFEST_REQUEST = new Uint8Array([0x4d]);

export class SerialHub {
  #port: SerialPortLike | undefined;
  /** The port last opened, to reopen after the hub restarts (#69). */
  #lastPort: SerialPortLike | undefined;
  #reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  #onEvents: (events: DecodedEvent[]) => void;
  #onClose: (error?: Error) => void;

  constructor(
    onEvents: (events: DecodedEvent[]) => void,
    onClose: (error?: Error) => void
  ) {
    this.#onEvents = onEvents;
    this.#onClose = onClose;
  }

  get connected(): boolean {
    return this.#port !== undefined;
  }

  /** Must be called from a user gesture: the browser shows a port picker. */
  async connect(): Promise<void> {
    const serial = serialApi();
    if (!serial) throw new Error('Web Serial is not available in this browser');
    await this.#open(await serial.requestPort());
  }

  /**
   * Opens the port used last, with no picker: after a firmware update the
   * hub restarts and its USB port drops and comes back (#69).
   */
  async reopen(): Promise<void> {
    if (!this.#lastPort) throw new Error('no port to reopen');
    await this.#open(this.#lastPort);
  }

  async #open(port: SerialPortLike): Promise<void> {
    await port.open({ baudRate: 115200 });
    this.#port = port;
    this.#lastPort = port;
    await this.send(MANIFEST_REQUEST);
    void this.#read(port);
  }

  #writes: Promise<void> = Promise.resolve();

  /** Sends bytes to the hub (docs/protocol.md §1, §7). Writes go out in
   * order, one at a time: a reply can arrive before the last write settles. */
  send(bytes: Uint8Array): Promise<void> {
    const write = this.#writes.then(async () => {
      const writer = this.#port?.writable?.getWriter();
      if (!writer) throw new Error('the hub is not connected');
      try {
        await writer.write(bytes);
      } finally {
        writer.releaseLock();
      }
    });
    this.#writes = write.catch(() => undefined);
    return write;
  }

  async #read(port: SerialPortLike): Promise<void> {
    const decoder = createDecoder();
    let failure: Error | undefined;
    try {
      while (port.readable && this.#port === port) {
        const reader = port.readable.getReader();
        this.#reader = reader;
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            const events = decoder.push(value);
            if (events.length) this.#onEvents(events);
          }
        } finally {
          reader.releaseLock();
        }
      }
    } catch (error) {
      failure = error as Error; // e.g. the hub was unplugged
    }
    if (this.#port === port) await this.#close(failure);
  }

  async disconnect(): Promise<void> {
    await this.#close();
  }

  async #close(error?: Error): Promise<void> {
    const port = this.#port;
    if (!port) return;
    this.#port = undefined;
    try {
      await this.#reader?.cancel();
    } catch {
      // The stream may already be closed.
    }
    await port.close().catch(() => undefined);
    this.#onClose(error);
  }
}
