// The electrical isolation guard (DV-6, #15). Electrodes on the skin are a
// conductive path into the body; a hub wired to a mains-powered computer
// puts that computer's leakage and fault currents on the same path. The
// IEC 60601-1 approach is isolation between the patient and mains, so
// physio streams electrode channels only from a hub that declares it.
//
// The manifest's isolation is the hub's *declaration*, not a measurement
// (docs/protocol.md §4); the build guide says what makes it true.
// Pure: the caller says how the hub is connected.

import type { Manifest } from '../protocol/manifest.ts';

/** Channel quantities that put a conductive electrode on the skin. Optical
 * sensors (PPG) and load cells do not. */
export const ELECTRODE_QUANTITIES = ['ecg', 'eda'] as const;

/** `usb`: Web Serial, a galvanic link to the computer. `ble`: radio only. */
export type Transport = 'usb' | 'ble';

export interface BlockedChannel {
  channel: number;
  reason: string;
}

export function isElectrode(quantity: string): boolean {
  return (ELECTRODE_QUANTITIES as readonly string[]).includes(quantity);
}

/** The electrode channels that must not stream from this hub. */
export function blockedChannels(
  manifest: Manifest,
  transport: Transport
): BlockedChannel[] {
  const kind = manifest.isolation.kind;
  let reason = '';
  if (kind === 'none')
    reason =
      'the hub declares no isolation from mains, so electrode channels are refused on any connection';
  else if (transport === 'usb' && kind !== 'isolated-usb')
    reason =
      'over USB, electrode channels need a USB isolator, declared as "isolated-usb"; a battery hub on a USB cable is still wired to the computer and its charger';
  if (!reason) return [];
  return manifest.channels
    .filter((c) => isElectrode(c.quantity))
    .map((c) => ({ channel: c.id, reason }));
}
