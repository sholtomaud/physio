// Which firmware updates the app sends to a hub, given who signed them (#70,
// ADR 0003). A hub built with signed apps takes only images signed with the
// key of the app it runs; the app checks that first, so a mismatch is
// explained here instead of ending in a bare `bad-image`. It also remembers
// each hub's key (trust on first use): a hub that reports a different key
// than before had its firmware replaced over USB, which the user should
// know about before trusting its data or sending it anything. Pure.

import { shortKey } from './signature.ts';

export interface TrustInput {
  /** The key that signed the chosen files, null if unsigned. */
  bundleKey: string | null;
  /** What the hub reports: a key, null if its app is unsigned, undefined
   * for firmware from before #70. */
  hubKey: string | null | undefined;
  /** The key this app last saw this hub report, if any. */
  knownKey: string | undefined;
}

export interface TrustDecision {
  /** Whether the app may send the update. */
  allowed: boolean;
  /** What to tell the user. */
  message: string;
  /** The hub reports a different key than before; the user must accept it. */
  keyChanged: boolean;
}

/** The key change, if any, between what the app remembers and the hub. */
export function keyChange(
  hubKey: string | null | undefined,
  knownKey: string | undefined
): string | undefined {
  if (!hubKey || !knownKey || hubKey === knownKey) return undefined;
  return (
    `This hub was signed with key ${shortKey(knownKey)} when this app last saw it, ` +
    `and now reports ${shortKey(hubKey)}: its firmware was reinstalled with another key. ` +
    'If you did not do that, do not trust its data. Accept the new key to update it.'
  );
}

export function decideUpdate(input: TrustInput): TrustDecision {
  const { bundleKey, hubKey } = input;
  const changed = keyChange(hubKey, input.knownKey);
  if (changed) return { allowed: false, message: changed, keyChanged: true };
  const signer = bundleKey ? `key ${shortKey(bundleKey)}` : '';
  if (!hubKey) {
    const takesAny = 'This hub runs unsigned firmware and takes any image.';
    return {
      allowed: true,
      keyChanged: false,
      message: bundleKey
        ? `${takesAny} These files are signed with ${signer}; once updated, the hub takes only images signed with it.`
        : `${takesAny} These files are unsigned too, so anyone who can connect to the hub can replace its firmware.`,
    };
  }
  if (!bundleKey)
    return {
      allowed: false,
      keyChanged: false,
      message: `The hub takes only images signed with key ${shortKey(hubKey)}, and these files are unsigned.`,
    };
  if (bundleKey !== hubKey)
    return {
      allowed: false,
      keyChanged: false,
      message:
        `These files are signed with ${signer}, but the hub takes only key ${shortKey(hubKey)}. ` +
        'To change keys, install over USB (below).',
    };
  return {
    allowed: true,
    keyChanged: false,
    message: `Signed with the hub’s key, ${shortKey(hubKey)}.`,
  };
}

/** How the bundle check describes the signer. */
export function signerText(bundleKey: string | null): string {
  return bundleKey
    ? `Signed with key ${shortKey(bundleKey)}.`
    : 'Unsigned: a hub installed with these files takes updates from anyone who can connect to it.';
}
