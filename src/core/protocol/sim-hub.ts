// A simulated hub with two app slots, for firmware-update tests (#69). It
// follows docs/protocol.md §7 and ESP-IDF's rollback rules the way the
// firmware does (firmware/hub/main/ota.c): an image is written to the slot
// not running, switched to only after its SHA-256 and header check out, boots
// pending verification, self-tests, and is rolled back unless the app
// confirms it in time. Pure: time, SHA-256 and the self-test are injected.

import { appDescription } from '../firmware/bundle.ts';
import { signatureSector } from '../firmware/signature.ts';
import { FRAME_TYPE, encodeFrame, encodeSamples } from './codec.ts';
import { OTA_CHUNK, OTA_RESULT, OTA_TYPE, encodeOtaReply } from './ota.ts';
import { crc16 } from './crc16.ts';

type SlotState = 'empty' | 'new' | 'pending-verify' | 'valid' | 'invalid';
interface Slot {
  image?: Uint8Array;
  version?: string;
  /** Fingerprint of the key that signed it, or null (#70). */
  signingKey?: string | null;
  state: SlotState;
}

export interface SimHubOptions {
  hub?: string;
  /** The version in ota_0, flashed over USB and so valid. */
  version: string;
  /** SHA-256 of `bytes`, synchronously. */
  sha256: (bytes: Uint8Array) => Uint8Array;
  /** Whether a booting image passes its sensor self-test. */
  selfTest?: (version: string) => boolean;
  /** Microseconds a pending image waits for confirm (§7: 120 s). */
  confirmTimeoutUs?: number;
  /** Largest image a slot holds (the firmware's 0x1E0000). */
  slotSize?: number;
  /** #70: the fingerprint of the key that signed the app in ota_0. A hub
   * with one accepts only images signed with the same key, as ESP-IDF's
   * CONFIG_SECURE_SIGNED_ON_UPDATE_NO_SECURE_BOOT does; null or absent is
   * a hub built without signed apps, which takes any image. Absent, the
   * manifest leaves the field out, as hubs from before #70 do. The RSA
   * signature itself is not checked here, only the block and its key. */
  signingKey?: string | null;
}

const HEADER = 6;
const TRAILER = 2;
const MAX_PAYLOAD = 4096;

export class SimulatedHub {
  readonly slots: [Slot, Slot];
  running: 0 | 1 = 0;
  /** Set when the hub restarted: the link drops, as USB does on a reset. */
  restarted = false;
  #opts: Required<Omit<SimHubOptions, 'hub' | 'signingKey'>> &
    Pick<SimHubOptions, 'signingKey'> & { hub: string };
  #rx: number[] = [];
  #rolledBack: string | null = null;
  #update:
    | { size: number; sha: Uint8Array; data: Uint8Array; held: number }
    | undefined;
  #bootedAt = 0;
  #seq = 0;
  #nextBlockUs = 0;

  constructor(options: SimHubOptions) {
    this.#opts = {
      hub: 'sim-hub',
      selfTest: () => true,
      confirmTimeoutUs: 120_000_000,
      slotSize: 0x1e0000,
      ...options,
    };
    this.slots = [
      {
        version: options.version,
        state: 'valid',
        signingKey: options.signingKey ?? null,
      },
      { state: 'empty' },
    ];
  }

  get version(): string {
    return this.slots[this.running].version ?? '?';
  }

  get state(): SlotState {
    return this.slots[this.running].state;
  }

  /** What the bootloader does on reset; returns the manifest frame. */
  boot(nowUs: number): Uint8Array {
    this.restarted = false;
    this.#update = undefined;
    this.#rx = [];
    for (;;) {
      const slot = this.slots[this.running];
      if (slot.state === 'new') slot.state = 'pending-verify';
      else if (slot.state === 'pending-verify') {
        // Reset before confirm: the bootloader goes back (ESP-IDF rollback).
        this.#rollBack();
        continue;
      }
      if (
        slot.state === 'pending-verify' &&
        !this.#opts.selfTest(slot.version!)
      ) {
        this.#rollBack();
        continue;
      }
      break;
    }
    this.#bootedAt = nowUs;
    this.#nextBlockUs = nowUs;
    return this.#manifestFrame();
  }

  #rollBack() {
    const slot = this.slots[this.running];
    slot.state = 'invalid';
    this.#rolledBack = slot.version ?? null;
    this.running = this.running === 0 ? 1 : 0;
  }

  /** The fingerprint of the key that signed an image whose block matches
   * it, or null. */
  #imageKey(image: Uint8Array): string | null {
    const sector = signatureSector(image);
    if (!sector) return null;
    if (!equal(this.#opts.sha256(sector.signed), sector.imageDigest))
      return null;
    return hex(this.#opts.sha256(sector.key));
  }

  #manifest() {
    const other = this.slots[this.running === 0 ? 1 : 0];
    return {
      protocol: 1,
      hub: this.#opts.hub,
      firmware: this.version,
      isolation: { kind: 'isolated-usb', note: 'simulated' },
      channels: [
        {
          id: 0,
          sensor: 'HX711',
          quantity: 'force',
          unit: 'count',
          fs: 80,
          adcBits: 24,
          calibrationId: null,
        },
      ],
      ota: {
        slot: this.running === 0 ? 'ota_0' : 'ota_1',
        state: this.state === 'pending-verify' ? 'pending-verify' : 'valid',
        previous:
          other.state === 'valid' || other.state === 'invalid'
            ? (other.version ?? null)
            : null,
        rolledBack: this.#rolledBack,
        ...(this.#opts.signingKey !== undefined
          ? { signingKey: this.slots[this.running].signingKey ?? null }
          : {}),
      },
    };
  }

  #manifestFrame(): Uint8Array {
    return encodeFrame(
      FRAME_TYPE.manifest,
      new TextEncoder().encode(JSON.stringify(this.#manifest()))
    );
  }

  /** Samples every 100 ms, and the confirm deadline. */
  tick(nowUs: number): Uint8Array {
    if (this.restarted) return new Uint8Array(0);
    if (
      this.state === 'pending-verify' &&
      nowUs - this.#bootedAt > this.#opts.confirmTimeoutUs
    ) {
      // ESP-IDF: esp_ota_mark_app_invalid_rollback_and_reboot()
      this.#rollBack();
      this.restarted = true;
      return new Uint8Array(0);
    }
    const out: Uint8Array[] = [];
    while (nowUs >= this.#nextBlockUs) {
      out.push(
        encodeSamples({
          channel: 0,
          seq: this.#seq++,
          t0Us: this.#nextBlockUs,
          samples: Array.from({ length: 8 }, () => 8000),
        })
      );
      this.#nextBlockUs += 100_000;
    }
    return concat(out);
  }

  /** Bytes from the app; returns the hub's answers. */
  receive(bytes: Uint8Array): Uint8Array {
    const out: Uint8Array[] = [];
    for (const b of bytes) {
      if (this.restarted) break;
      if (this.#rx.length === 0 && b !== 0xa5) {
        if (b === 0x4d) out.push(this.#manifestFrame()); // 'M'
        continue;
      }
      if (this.#rx.length === 1 && b !== 0x5a) {
        this.#rx = b === 0xa5 ? [b] : [];
        continue;
      }
      this.#rx.push(b);
      if (this.#rx.length < HEADER) continue;
      const len = this.#rx[4] | (this.#rx[5] << 8);
      if (len > MAX_PAYLOAD) {
        this.#rx = [];
        continue;
      }
      if (this.#rx.length < HEADER + len + TRAILER) continue;
      const frame = Uint8Array.from(this.#rx);
      this.#rx = [];
      const crc = frame[HEADER + len] | (frame[HEADER + len + 1] << 8);
      if (crc16(frame.subarray(2, HEADER + len)) !== crc || frame[2] !== 1)
        continue; // damaged: never answered, the app resends
      const reply = this.#handle(
        frame[3],
        frame.subarray(HEADER, HEADER + len)
      );
      if (reply) out.push(reply);
    }
    return concat(out);
  }

  #reply(request: number, result: number) {
    return encodeOtaReply(request, result, this.#update?.held ?? 0);
  }

  #handle(type: number, p: Uint8Array): Uint8Array | undefined {
    const view = new DataView(p.buffer, p.byteOffset, p.byteLength);
    const other = this.running === 0 ? 1 : 0;
    switch (type) {
      case OTA_TYPE.begin: {
        if (p.length !== 36) return this.#reply(type, OTA_RESULT.malformed);
        const size = view.getUint32(0, true);
        this.#update = undefined;
        if (size === 0 || size > this.#opts.slotSize)
          return this.#reply(type, OTA_RESULT.tooLarge);
        this.slots[other] = { state: 'empty' }; // erased
        this.#update = {
          size,
          sha: p.slice(4, 36),
          data: new Uint8Array(size),
          held: 0,
        };
        return this.#reply(type, OTA_RESULT.ok);
      }
      case OTA_TYPE.data: {
        const u = this.#update;
        if (!u) return this.#reply(type, OTA_RESULT.badState);
        if (p.length < 5 || p.length > 4 + OTA_CHUNK)
          return this.#reply(type, OTA_RESULT.malformed);
        const offset = view.getUint32(0, true);
        if (offset !== u.held) return this.#reply(type, OTA_RESULT.badOffset);
        const chunk = p.subarray(4);
        if (u.held + chunk.length > u.size)
          return this.#reply(type, OTA_RESULT.tooLarge);
        u.data.set(chunk, u.held);
        u.held += chunk.length;
        return this.#reply(type, OTA_RESULT.ok);
      }
      case OTA_TYPE.end: {
        const u = this.#update;
        if (!u) return this.#reply(type, OTA_RESULT.badState);
        if (u.held !== u.size) return this.#reply(type, OTA_RESULT.badLength);
        const sha = this.#opts.sha256(u.data);
        if (!equal(sha, u.sha)) {
          this.#update = undefined;
          return encodeOtaReply(type, OTA_RESULT.badHash, u.held);
        }
        const desc = appDescription(u.data);
        const key = this.#imageKey(u.data);
        const trusted = this.slots[this.running].signingKey;
        if (!desc || (trusted && key !== trusted)) {
          this.#update = undefined;
          return encodeOtaReply(type, OTA_RESULT.badImage, u.held);
        }
        this.slots[other] = {
          image: u.data,
          version: desc.version,
          state: 'new',
          signingKey: key,
        };
        this.#update = undefined;
        this.running = other; // otadata now points at the new slot
        this.restarted = true; // esp_restart()
        return encodeOtaReply(type, OTA_RESULT.ok, u.held);
      }
      case OTA_TYPE.abort:
        this.#update = undefined;
        return this.#reply(type, OTA_RESULT.ok);
      case OTA_TYPE.confirm:
        if (this.state !== 'pending-verify')
          return this.#reply(type, OTA_RESULT.badState);
        this.slots[this.running].state = 'valid';
        this.#rolledBack = null;
        return concat([
          this.#reply(type, OTA_RESULT.ok),
          this.#manifestFrame(),
        ]);
      default:
        return undefined;
    }
  }
}

function hex(b: Uint8Array) {
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

function equal(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
