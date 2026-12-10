# ADR 0003: Sign hub firmware, without burning eFuses by default

Date: 2026-12-09 · Status: proposed

## Context

From #69 a hub takes new firmware over the link it already uses, USB or
Bluetooth. Its firmware decides every number the app records, so an update
from anyone else must be refused (#70). There is no server and no vendor:
the owner builds the firmware and is the only signer. The ESP32-S3 offers
two levels:

- **Signed apps without hardware Secure Boot**
  (`CONFIG_SECURE_SIGNED_APPS_NO_SECURE_BOOT`,
  `CONFIG_SECURE_SIGNED_ON_UPDATE_NO_SECURE_BOOT`). The running app checks an
  update's Secure Boot V2 signature (RSA-3072, PSS) against the public key in
  its own signature block before switching to it. No eFuses are burned. It
  does not stop someone with physical access reinstalling over USB, and with
  the RSA scheme the bootloader does not check the app at boot.
- **Hardware Secure Boot V2**, optionally with flash encryption. The ROM
  checks the bootloader and the bootloader checks the app, against key
  digests burned into eFuses. It survives physical access, but burning is
  permanent: a lost key, or a mistake while enabling it, leaves a hub that
  can never be reprogrammed.

## Decision

Use the first level by default, with RSA-3072 (the scheme the ESP32-S3's
Secure Boot V2 uses, so the same key works if the owner later opts into the
second). The firmware builds unsigned, so the build stays reproducible, and
`release.sh` signs the app with `espsecure sign-data --version 2` using the
owner's key from `make firmware-key`. The key lives in
`firmware/hub/keys/`, which is git-ignored; CI refuses a committed private
key, and signs its artifact with a throwaway key it destroys.

The hub reports its key's SHA-256 (as `espsecure digest-sbv2-public-key`
prints it) in the manifest as `ota.signingKey`. The app reads the key from
the files' signature sector, refuses to send files signed with another key
or unsigned files to a signed hub, and says why. It remembers each hub's key
on first sight and holds updates, with a warning, when a hub reports a
different key, until the user accepts it; a key installed over USB from this
app is expected and not warned about.

Hardware Secure Boot stays opt-in, documented with its irreversibility
first, and is never enabled by anything in this repository.

## Consequences

- An update over the link needs the owner's private key. Losing it means
  reinstalling each hub over USB with a new key; nothing is bricked.
- Key rotation is a USB reinstall, because the hub trusts only the key of
  the app it runs.
- Physical access still allows a reinstall; the app's key-change warning is
  the detection. Owners who need more can opt into hardware Secure Boot.
- Signed images differ on every run (PSS is salted). Reproducibility is
  checked on the unsigned build.
- The app checks the signature block's image digest and key, not the RSA
  signature: the hub does that, and the app's check is for clear messages.
- Only the first signature block counts in this mode; extra blocks for
  rotation would need hardware Secure Boot.
