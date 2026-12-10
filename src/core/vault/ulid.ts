// ULIDs (https://github.com/ulid/spec): 48-bit millisecond time and 80 bits
// of entropy in 26 Crockford base-32 characters, so IDs sort by creation
// time. Pure: the caller passes the time and the entropy.

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const ULID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export function ulid(timeMs: number, entropy: Uint8Array): string {
  if (!Number.isInteger(timeMs) || timeMs < 0 || timeMs > 2 ** 48 - 1)
    throw new RangeError('ULID time must be an integer from 0 to 2^48 - 1 ms');
  if (entropy.length < 10)
    throw new RangeError('ULID needs 10 bytes of entropy');
  let time = '';
  let t = timeMs;
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  // 80 bits → 16 characters, 5 bits at a time, most significant first.
  let rand = '';
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < 10; i++) {
    acc = (acc << 8) | entropy[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      rand += ALPHABET[(acc >> bits) & 31];
    }
    acc &= (1 << bits) - 1;
  }
  return time + rand;
}

/** The millisecond time a ULID encodes. */
export function ulidTime(id: string): number {
  let t = 0;
  for (const c of id.slice(0, 10)) t = t * 32 + ALPHABET.indexOf(c);
  return t;
}
