// The Secure Boot V2 signature sector that `espsecure sign-data --version 2`
// appends to an app image (#70): the image is padded to a 64 KB boundary and
// followed by one 4 KB sector whose first block is
//   magic 0xE7, version 0x02, 2 reserved, image SHA-256 (32),
//   RSA-3072 public key: n (384), e (4), rinv (384), mdash (4),
//   signature (384), CRC32 (4), padding (16)        = 1216 bytes.
// The hub trusts the SHA-256 of the key field (bytes 36 to 812), the same
// digest `espsecure digest-sbv2-public-key` prints. Pure: callers hash.

export const SIG_SECTOR = 4096;
const KEY_START = 36;
const KEY_END = 36 + 776;

export interface SignatureSector {
  /** The image the signature covers: everything before the sector. */
  signed: Uint8Array;
  /** The SHA-256 the block says the image has. */
  imageDigest: Uint8Array;
  /** The public key field whose SHA-256 is the key's fingerprint. */
  key: Uint8Array;
}

/** The first signature block of a signed app image, or undefined. */
export function signatureSector(
  image: Uint8Array
): SignatureSector | undefined {
  if (image.length < 2 * SIG_SECTOR || image.length % SIG_SECTOR !== 0)
    return undefined;
  const at = image.length - SIG_SECTOR;
  if (image[at] !== 0xe7 || image[at + 1] !== 0x02) return undefined;
  return {
    signed: image.subarray(0, at),
    imageDigest: image.subarray(at + 4, at + 36),
    key: image.subarray(at + KEY_START, at + KEY_END),
  };
}

/** Short form of a key fingerprint for people to compare. */
export const shortKey = (hex: string): string => hex.slice(0, 16);
