// The app's side of a firmware update (#69, docs/protocol.md §7): which
// frame to send next, given the hub's replies and timeouts. One frame is in
// flight at a time. Pure; the device layer sends the frames and keeps time.

import type { OtaManifest } from './ota.ts';
import {
  OTA_CHUNK,
  OTA_RESULT,
  OTA_TYPE,
  encodeOtaBegin,
  encodeOtaData,
  encodeOtaEmpty,
  otaResultName,
} from './ota.ts';

export interface OtaStep {
  /** The frame to send now, if any. */
  send?: Uint8Array;
  /** Fraction of the image the hub holds, 0 to 1. */
  progress: number;
  /** The hub accepted the image and is restarting into it. */
  done?: boolean;
  error?: string;
}

const REQUEST_NAMES: Record<number, string> = {
  [OTA_TYPE.begin]: 'begin',
  [OTA_TYPE.data]: 'data',
  [OTA_TYPE.end]: 'end',
};

export class OtaUpload {
  #image: Uint8Array;
  #sha: Uint8Array;
  #retries: number;
  #tries = 0;
  #last: Uint8Array | undefined;
  #waiting: number = OTA_TYPE.begin;
  #held = 0;
  #finished = false;

  constructor(image: Uint8Array, sha256: Uint8Array, retries = 5) {
    this.#image = image;
    this.#sha = sha256;
    this.#retries = retries;
  }

  get #progress() {
    return this.#image.length ? this.#held / this.#image.length : 1;
  }

  #send(frame: Uint8Array, waiting: number): OtaStep {
    this.#last = frame;
    this.#waiting = waiting;
    this.#tries = 0;
    return { send: frame, progress: this.#progress };
  }

  #stop(error?: string, done = false): OtaStep {
    this.#finished = true;
    this.#last = undefined;
    return error
      ? { progress: this.#progress, error }
      : { progress: this.#progress, done };
  }

  start(): Uint8Array {
    return this.#send(
      encodeOtaBegin(this.#image.length, this.#sha),
      OTA_TYPE.begin
    ).send!;
  }

  #dataFrom(offset: number): OtaStep {
    if (offset >= this.#image.length)
      return this.#send(encodeOtaEmpty(OTA_TYPE.end), OTA_TYPE.end);
    const chunk = this.#image.subarray(offset, offset + OTA_CHUNK);
    return this.#send(encodeOtaData(offset, chunk), OTA_TYPE.data);
  }

  onReply(reply: { request: number; result: number; next: number }): OtaStep {
    if (this.#finished || reply.request !== this.#waiting)
      return { progress: this.#progress };
    const name = REQUEST_NAMES[reply.request];
    if (
      reply.result === OTA_RESULT.badOffset &&
      reply.request === OTA_TYPE.data
    ) {
      this.#held = Math.min(reply.next, this.#image.length);
      return this.#dataFrom(this.#held);
    }
    if (reply.result !== OTA_RESULT.ok)
      return this.#stop(
        `the hub refused ${name}: ${otaResultName(reply.result)}`
      );
    this.#held = Math.min(reply.next, this.#image.length);
    if (reply.request === OTA_TYPE.end) return this.#stop(undefined, true);
    return this.#dataFrom(this.#held);
  }

  /** No reply in time: resend, or give up after `retries` resends. */
  onTimeout(): OtaStep {
    if (this.#finished || !this.#last) return { progress: this.#progress };
    if (this.#tries >= this.#retries)
      return this.#stop(
        `no answer from the hub after ${this.#retries + 1} tries`
      );
    this.#tries += 1;
    return { send: this.#last, progress: this.#progress };
  }
}

/**
 * The app confirms a new image (§7 step 4) once the hub runs the version it
 * sent, is waiting for confirmation, and samples arrive.
 */
export function shouldConfirm(
  manifest: { firmware: string; ota?: Pick<OtaManifest, 'state'> },
  sentVersion: string,
  sampleBlocks: number
): boolean {
  return (
    manifest.firmware === sentVersion &&
    manifest.ota?.state === 'pending-verify' &&
    sampleBlocks > 0
  );
}
