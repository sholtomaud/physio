// What the app knows about a connected hub, built from decoded events
// (DV-1 to DV-3). Pure: the caller passes the arrival time.

import type { DecodedEvent, QualityType } from './codec.ts';
import { validateManifest, type Manifest } from './manifest.ts';
import {
  blockedChannels,
  type BlockedChannel,
  type Transport,
} from '../safety/isolation.ts';

export const QUALITY_LOG_LIMIT = 500;

export interface QualityRecord {
  type: QualityType | 'no-manifest' | 'unknown-channel' | 'isolation';
  channel?: number;
  detail: string;
  /** Host time the event arrived, in ms (injected). */
  atMs: number;
}

export interface ChannelState {
  blocks: number;
  samples: number;
  /** Latest raw sample. */
  last: number;
  /** Hub time of the latest block's first sample, in µs. */
  lastT0Us: number;
}

export interface SessionState {
  /** How the hub is connected; the isolation guard depends on it. */
  transport: Transport;
  manifest?: Manifest;
  /** Electrode channels the isolation guard refuses (DV-6), with how many
   * samples were dropped. Their samples never reach `channels` or a page. */
  blocked: (BlockedChannel & { dropped: number })[];
  manifestProblems: string[];
  channels: Record<number, ChannelState>;
  /** The most recent quality events, at most QUALITY_LOG_LIMIT. */
  quality: QualityRecord[];
  /** Every quality event since connecting, including those dropped from the log. */
  qualityCount: number;
  status: string[];
}

export const emptySession = (transport: Transport = 'usb'): SessionState => ({
  transport,
  blocked: [],
  manifestProblems: [],
  channels: {},
  quality: [],
  qualityCount: 0,
  status: [],
});

export function applyEvents(
  state: SessionState,
  events: DecodedEvent[],
  atMs: number
): SessionState {
  const next: SessionState = {
    ...state,
    channels: { ...state.channels },
    quality: [...state.quality],
    status: [...state.status],
    blocked: state.blocked.map((b) => ({ ...b })),
  };
  const record = (q: Omit<QualityRecord, 'atMs'>) => {
    next.quality.push({ ...q, atMs });
    next.qualityCount += 1;
  };
  for (const event of events) {
    if (event.kind === 'manifest') {
      const { manifest, problems } = validateManifest(event.manifest);
      next.manifest = manifest;
      next.manifestProblems = problems;
      next.blocked = manifest
        ? blockedChannels(manifest, next.transport).map((b) => ({
            ...b,
            dropped: 0,
          }))
        : [];
    } else if (event.kind === 'status') {
      next.status.push(event.message);
    } else if (event.kind === 'quality') {
      const { kind: _kind, ...rest } = event;
      record(rest);
    } else if (event.kind === 'ota') {
      // Firmware-update replies are the updater's (hub-connection.ts).
      continue;
    } else if (!next.manifest) {
      record({
        type: 'no-manifest',
        channel: event.channel,
        detail: 'samples before a valid manifest were dropped',
      });
    } else if (!next.manifest.channels.some((c) => c.id === event.channel)) {
      record({
        type: 'unknown-channel',
        channel: event.channel,
        detail: `channel ${event.channel} is not in the manifest`,
      });
    } else if (next.blocked.some((b) => b.channel === event.channel)) {
      const blocked = next.blocked.find((b) => b.channel === event.channel)!;
      if (blocked.dropped === 0)
        record({
          type: 'isolation',
          channel: event.channel,
          detail: `samples refused: ${blocked.reason}`,
        });
      blocked.dropped += event.samples.length;
    } else {
      const before = next.channels[event.channel];
      next.channels[event.channel] = {
        blocks: (before?.blocks ?? 0) + 1,
        samples: (before?.samples ?? 0) + event.samples.length,
        last: event.samples.length
          ? event.samples[event.samples.length - 1]
          : (before?.last ?? 0),
        lastT0Us: event.t0Us,
      };
    }
  }
  if (next.quality.length > QUALITY_LOG_LIMIT)
    next.quality = next.quality.slice(-QUALITY_LOG_LIMIT);
  return next;
}
